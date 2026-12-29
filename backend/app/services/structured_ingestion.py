"""Parse tabular and JSON uploads into independent, lossless records.

CSV is inherently untyped, so its cells remain strings (including leading zeroes).
JSON keeps its native types. Excel keeps native values, except simple zero-padded
number formats, which are identifiers represented as strings. A JSON object with
object-valued arrays produces a parent record for its own fields and one record
per child object; the child carries its path and parent fields separately.
"""

from __future__ import annotations

import csv
import io
import json
import re
from dataclasses import dataclass
from datetime import date, datetime, time
from typing import Any

from app.services.text_extraction import (
    MAX_TABLE_ROWS,
    UnreadableFile,
    _check_zip,
    _decode,
)

MAX_RECORD_CHARS = 8000
STRUCTURED_EXTENSIONS = (".json", ".csv", ".xlsx", ".xls")
_PADDED_INTEGER = re.compile(r"^0{2,}$")


@dataclass(frozen=True)
class StructuredRecord:
    values: dict[str, Any]
    text: str
    path: str
    sheet: str | None = None
    row_number: int | None = None
    parent: dict[str, Any] | None = None


def is_structured(filename: str) -> bool:
    return filename.lower().endswith(STRUCTURED_EXTENSIONS)


def _json_safe(value: Any) -> Any:
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    raise UnreadableFile("This dataset contains a field type that cannot be indexed safely.")


def _record(values: dict[str, Any], path: str, sheet: str | None = None,
            row_number: int | None = None, parent: dict[str, Any] | None = None) -> StructuredRecord:
    safe = _json_safe(values)
    parent_safe = _json_safe(parent) if parent else None
    body = {"fields": safe}
    if parent_safe:
        body["parent"] = parent_safe
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if len(text) > MAX_RECORD_CHARS:
        raise UnreadableFile(f"A structured record at {path} exceeds {MAX_RECORD_CHARS:,} characters. Split that record before uploading.")
    return StructuredRecord(safe, text, path, sheet, row_number, parent_safe)


def _headers(cells: list[Any]) -> list[str]:
    names = [str(value).strip() if value is not None else "" for value in cells]
    names = [name or f"column {i + 1}" for i, name in enumerate(names)]
    if len(names) != len(set(names)):
        raise UnreadableFile("This table has duplicate column headers. Rename them so no values are overwritten.")
    return names


def _rows(rows, sheet: str | None, budget: list[int]) -> list[StructuredRecord]:
    header = None
    result = []
    for number, cells in enumerate(rows, start=1):
        cells = list(cells)
        if not any(value is not None and str(value).strip() for value in cells):
            continue
        if header is None:
            header = _headers(cells)
            continue
        budget[0] -= 1
        if budget[0] < 0:
            raise UnreadableFile(f"This file has more than {MAX_TABLE_ROWS:,} data rows. Split it into smaller files.")
        names = header + [f"column {i + 1}" for i in range(len(header), len(cells))]
        if len(names) != len(set(names)):
            raise UnreadableFile("This table has duplicate column headers after an irregular row. Rename the columns.")
        values = {name: (cells[i] if i < len(cells) else None) for i, name in enumerate(names)}
        result.append(_record(values, f"/{sheet or 'rows'}/{number}", sheet, number))
    return result


def _csv(data: bytes) -> list[StructuredRecord]:
    content = _decode(data)
    try:
        dialect = csv.Sniffer().sniff(content[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    try:
        return _rows(csv.reader(io.StringIO(content, newline=""), dialect), None, [MAX_TABLE_ROWS])
    except csv.Error as exc:
        raise UnreadableFile("This CSV file could not be read.") from exc


def _excel_value(value: Any, number_format: str) -> Any:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and float(value).is_integer():
        fmt = number_format.split(";")[0].strip()
        if _PADDED_INTEGER.fullmatch(fmt):
            return str(int(value)).zfill(len(fmt))
    return _json_safe(value)


def _xlsx(data: bytes) -> list[StructuredRecord]:
    _check_zip(data, "XLSX")
    from openpyxl import load_workbook

    try:
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:
        raise UnreadableFile("This XLSX could not be read (it may be damaged or password protected).") from exc
    result, budget = [], [MAX_TABLE_ROWS]
    try:
        for sheet in book.worksheets:
            rows = ([_excel_value(cell.value, cell.number_format) for cell in row]
                    for row in sheet.iter_rows())
            result.extend(_rows(rows, sheet.title, budget))
    except UnreadableFile:
        raise
    except Exception as exc:
        raise UnreadableFile("This XLSX could not be read completely (it may be damaged).") from exc
    finally:
        book.close()
    return result


def _xls(data: bytes) -> list[StructuredRecord]:
    import xlrd

    try:
        book = xlrd.open_workbook(file_contents=data, on_demand=True, formatting_info=True)
    except Exception as exc:
        raise UnreadableFile("This XLS could not be read (it may be damaged or password protected).") from exc
    result, budget = [], [MAX_TABLE_ROWS]
    try:
        for sheet in book.sheets():
            def rows(sheet=sheet):
                for index in range(sheet.nrows):
                    values = []
                    for cell in sheet.row(index):
                        value = None if cell.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK, xlrd.XL_CELL_ERROR) else cell.value
                        if cell.ctype == xlrd.XL_CELL_BOOLEAN:
                            value = bool(value)
                        elif cell.ctype == xlrd.XL_CELL_DATE:
                            value = xlrd.xldate_as_datetime(value, book.datemode).isoformat()
                        elif cell.ctype == xlrd.XL_CELL_NUMBER:
                            fmt = book.format_map[book.xf_list[cell.xf_index].format_key].format_str
                            value = _excel_value(value, fmt)
                        values.append(value)
                    yield values
            result.extend(_rows(rows(), sheet.name, budget))
    except UnreadableFile:
        raise
    except Exception as exc:
        raise UnreadableFile("This XLS could not be read completely (it may be damaged).") from exc
    finally:
        book.release_resources()
    return result


def _pointer(path: str, key: str) -> str:
    return path + "/" + key.replace("~", "~0").replace("/", "~1")


def _json(data: bytes) -> list[StructuredRecord]:
    def unique_pairs(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise UnreadableFile("This JSON file contains duplicate object keys. Rename them so no values are overwritten.")
            result[key] = value
        return result
    try:
        root = json.loads(_decode(data), object_pairs_hook=unique_pairs,
                          parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
    except UnreadableFile:
        raise
    except (ValueError, UnicodeError) as exc:
        raise UnreadableFile("This JSON file is not valid JSON.") from exc
    result: list[StructuredRecord] = []

    def visit(node: Any, path: str, parent: dict[str, Any] | None = None) -> None:
        if len(result) >= MAX_TABLE_ROWS:
            raise UnreadableFile(f"This JSON file has more than {MAX_TABLE_ROWS:,} records. Split it into smaller files.")
        if isinstance(node, list):
            for i, child in enumerate(node):
                visit(child, _pointer(path, str(i)), parent)
            return
        if isinstance(node, dict):
            # Find child collections even inside nested objects. Preserve the
            # remaining nested object as a value; never flatten its field names.
            children: list[tuple[str, list]] = []
            def without_children(value: dict, current_path: str) -> dict:
                kept = {}
                for key, item in value.items():
                    child_path = _pointer(current_path, key)
                    if isinstance(item, list) and any(isinstance(x, (dict, list)) for x in item):
                        children.append((child_path, item))
                    elif isinstance(item, dict):
                        nested = without_children(item, child_path)
                        if nested:
                            kept[key] = nested
                    else:
                        kept[key] = item
                return kept
            values = without_children(node, path)
            if values:
                result.append(_record(values, path or "/", parent=parent))
            lineage = {"path": path or "/", "fields": _json_safe(values), "parent": parent} if values else parent
            for child_path, children_list in children:
                for i, child in enumerate(children_list):
                    visit(child, _pointer(child_path, str(i)), lineage)
            return
        result.append(_record({"value": node}, path or "/", parent=parent))

    visit(root, "")
    return result


def parse_structured(filename: str, data: bytes) -> list[StructuredRecord]:
    suffix = filename.lower().rsplit(".", 1)[-1]
    readers = {"json": _json, "csv": _csv, "xlsx": _xlsx, "xls": _xls}
    if suffix not in readers:
        raise UnreadableFile("This file is not a supported structured dataset.")
    try:
        records = readers[suffix](data)
    except RecursionError as exc:
        raise UnreadableFile("This dataset is nested too deeply to index safely.") from exc
    if not records:
        raise UnreadableFile("This dataset has no data records (it may contain only headers or empty sheets).")
    return records
