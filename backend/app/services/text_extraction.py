"""Turns an uploaded Knowledge Base file into plain text, one string per "page".

Ten file types are read: PDF, DOCX, TXT, MD, HTML, JSON, CSV, XLSX, XLS, PPTX. The file EXTENSION
decides the reader (a browser's content type is unreliable, e.g. a .csv often arrives as
application/vnd.ms-excel); the content type is only a fallback for the three types that were
accepted before 2026-11-20 (PDF, DOCX, TXT).

"Page" means: a PDF page, a spreadsheet sheet, a slide, or the whole file for the rest. The router
chunks each page and records the page number in Pinecone when a file has more than one.

Spreadsheet rows are written as "column: value; column: value" so a question that names a column
("what is the due amount for customer X") can match the right row.

Errors carry a message safe to show the user:
- UnsupportedFileType: the extension is not one of the ten.
- UnreadableFile: the file is damaged, too big to read safely, or holds no readable text (for
  example a scanned PDF, which would need OCR).
"""

import csv
import io
import json
import zipfile
from datetime import date, datetime, time
from html.parser import HTMLParser

import docx
from pypdf import PdfReader

SUPPORTED_LABEL = "PDF, DOCX, TXT, MD, HTML, JSON, CSV, XLSX, XLS, PPTX"

# One spreadsheet or CSV may hold at most this many data rows (all sheets together). Beyond it the
# upload would take minutes to embed and hold the whole table in memory, so it is refused, not cut.
MAX_TABLE_ROWS = 20_000
# A .xlsx/.pptx/.docx is a zip. Refuse one that would expand past this (a "zip bomb" is tiny to upload, huge to open).
MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024

_EXTENSION_KIND = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".txt": "text",
    ".md": "text",
    ".markdown": "text",
    ".html": "html",
    ".htm": "html",
    ".json": "json",
    ".csv": "csv",
    ".xlsx": "xlsx",
    ".xls": "xls",
    ".pptx": "pptx",
}
_CONTENT_TYPE_KIND = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "text",
}


class UnsupportedFileType(Exception):
    def __init__(self, content_type: str, filename: str):
        super().__init__(f"'{filename}' is not a supported file type. Supported types: {SUPPORTED_LABEL}.")


class UnreadableFile(Exception):
    """The file is of a supported type but cannot be turned into text. The message is user-facing."""


def _kind(filename: str, content_type: str) -> str | None:
    lower = filename.lower()
    for extension, kind in _EXTENSION_KIND.items():
        if lower.endswith(extension):
            return kind
    return _CONTENT_TYPE_KIND.get(content_type)


def _decode(data: bytes) -> str:
    """UTF-8 (with or without a BOM) first, then Windows-1252, which is what Excel's "CSV" export uses."""
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _check_zip(data: bytes, label: str) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            total = sum(info.file_size for info in archive.infolist())
    except zipfile.BadZipFile as exc:
        raise UnreadableFile(f"This is not a valid {label} file (it may be damaged or renamed from another format).") from exc
    if total > MAX_UNCOMPRESSED_BYTES:
        raise UnreadableFile(f"This {label} file is too large to read safely once opened. Split it into smaller files.")


def _cell_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    return str(value).strip()


def _table_to_text(rows, *, title: str | None, budget: list[int]) -> str:
    """rows: iterable of lists of cell values. The first non-empty row is the header.
    `budget` is a one-item list holding how many data rows may still be read across the whole file."""
    lines: list[str] = [f"Sheet: {title}"] if title else []
    header: list[str] | None = None
    for row in rows:
        cells = [_cell_text(c) for c in row]
        if not any(cells):
            continue
        if header is None:
            header = [c or f"column {i + 1}" for i, c in enumerate(cells)]
            continue
        budget[0] -= 1
        if budget[0] < 0:
            raise UnreadableFile(f"This file has more than {MAX_TABLE_ROWS:,} data rows. Split it into smaller files.")
        parts = [f"{header[i] if i < len(header) else f'column {i + 1}'}: {c}" for i, c in enumerate(cells) if c]
        lines.append("; ".join(parts))
    if header is None:
        return ""  # a sheet with nothing in it
    if len(lines) == (1 if title else 0):
        # a header and no data rows: keep the column names so the file is not "empty"
        lines.append("Columns: " + ", ".join(header))
    return "\n".join(lines)


def _read_pdf(data: bytes) -> list[str]:
    try:
        reader = PdfReader(io.BytesIO(data))
        pages = [page.extract_text() or "" for page in reader.pages]
    except Exception as exc:  # pypdf raises many types for damaged or encrypted files
        raise UnreadableFile("This PDF could not be read (it may be damaged or password protected).") from exc
    if not any(p.strip() for p in pages):
        raise UnreadableFile("This PDF has no readable text. It looks like a scan or image; text-based PDFs only (no OCR).")
    return pages


def _read_docx(data: bytes) -> list[str]:
    _check_zip(data, "DOCX")
    try:
        document = docx.Document(io.BytesIO(data))
    except Exception as exc:
        raise UnreadableFile("This DOCX could not be read (it may be damaged).") from exc
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    return ["\n".join(parts)]


def _read_text(data: bytes) -> list[str]:
    return [_decode(data)]


class _HtmlText(HTMLParser):
    _SKIP = {"script", "style", "noscript", "template", "svg"}
    _BLOCK = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "table", "ul", "ol", "header", "footer"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in self._SKIP:
            self._skip_depth += 1
        elif tag in self._BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self._SKIP:
            self._skip_depth = max(0, self._skip_depth - 1)
        elif tag in self._BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self._skip_depth:
            self.parts.append(data)


def _read_html(data: bytes) -> list[str]:
    parser = _HtmlText()
    parser.feed(_decode(data))
    parser.close()
    lines = (" ".join(line.split()) for line in "".join(parser.parts).splitlines())
    return ["\n".join(line for line in lines if line)]


def _flat(value) -> str:
    return _cell_text(value) if not isinstance(value, (dict, list)) else json.dumps(value, ensure_ascii=False)


def _read_json(data: bytes) -> list[str]:
    try:
        parsed = json.loads(_decode(data))
    except ValueError as exc:
        raise UnreadableFile("This JSON file is not valid JSON.") from exc
    if isinstance(parsed, list) and parsed and all(isinstance(item, dict) for item in parsed):
        if len(parsed) > MAX_TABLE_ROWS:
            raise UnreadableFile(f"This JSON file has more than {MAX_TABLE_ROWS:,} records. Split it into smaller files.")
        return ["\n".join("; ".join(f"{k}: {_flat(v)}" for k, v in item.items() if _flat(v)) for item in parsed)]
    return [json.dumps(parsed, indent=2, ensure_ascii=False)]


def _read_csv(data: bytes) -> list[str]:
    text = _decode(data)
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text, newline=""), dialect)
    try:
        return [_table_to_text(reader, title=None, budget=[MAX_TABLE_ROWS])]
    except csv.Error as exc:
        raise UnreadableFile(f"This CSV file could not be read: {exc}") from exc


def _read_xlsx(data: bytes) -> list[str]:
    _check_zip(data, "XLSX")
    from openpyxl import load_workbook

    budget = [MAX_TABLE_ROWS]
    try:
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:
        raise UnreadableFile("This XLSX could not be read (it may be damaged or password protected).") from exc
    try:
        return [_table_to_text(sheet.iter_rows(values_only=True), title=sheet.title, budget=budget) for sheet in workbook.worksheets]
    finally:
        workbook.close()


def _read_xls(data: bytes) -> list[str]:
    import xlrd

    budget = [MAX_TABLE_ROWS]
    try:
        book = xlrd.open_workbook(file_contents=data, on_demand=True)
    except Exception as exc:
        raise UnreadableFile("This XLS could not be read (it may be damaged, password protected, or not a real .xls file).") from exc

    def cell_value(cell):
        if cell.ctype == xlrd.XL_CELL_DATE:
            try:
                return xlrd.xldate_as_datetime(cell.value, book.datemode)
            except Exception:
                return cell.value
        if cell.ctype == xlrd.XL_CELL_ERROR:
            return None
        return cell.value

    try:
        pages = []
        for index in range(book.nsheets):
            sheet = book.sheet_by_index(index)
            rows = ([cell_value(c) for c in sheet.row(r)] for r in range(sheet.nrows))
            pages.append(_table_to_text(rows, title=sheet.name, budget=budget))
        return pages
    finally:
        book.release_resources()


def _shape_text(shape) -> list[str]:
    out: list[str] = []
    if getattr(shape, "shapes", None) is not None:  # a group of shapes
        for child in shape.shapes:
            out.extend(_shape_text(child))
    if getattr(shape, "has_text_frame", False) and shape.has_text_frame:
        out.extend(p.text for p in shape.text_frame.paragraphs if p.text.strip())
    if getattr(shape, "has_table", False) and shape.has_table:
        for row in shape.table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                out.append(" | ".join(cells))
    return out


def _read_pptx(data: bytes) -> list[str]:
    _check_zip(data, "PPTX")
    from pptx import Presentation

    try:
        presentation = Presentation(io.BytesIO(data))
    except Exception as exc:
        raise UnreadableFile("This PPTX could not be read (it may be damaged or password protected).") from exc
    pages = []
    for number, slide in enumerate(presentation.slides, start=1):
        lines = [f"Slide {number}"]
        for shape in slide.shapes:
            lines.extend(_shape_text(shape))
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                lines.append(f"Notes: {notes}")
        pages.append("\n".join(lines))
    return pages


_READERS = {
    "pdf": _read_pdf,
    "docx": _read_docx,
    "text": _read_text,
    "html": _read_html,
    "json": _read_json,
    "csv": _read_csv,
    "xlsx": _read_xlsx,
    "xls": _read_xls,
    "pptx": _read_pptx,
}


def extract_pages(filename: str, content_type: str, data: bytes) -> list[str]:
    """Returns a list of page texts (index 0 = page 1). Non-paginated formats return a
    single-element list. Empty/unreadable pages are kept as empty strings to preserve
    correct page numbering for the pages around them. Raises UnsupportedFileType or UnreadableFile."""
    kind = _kind(filename, content_type)
    if kind is None:
        raise UnsupportedFileType(content_type, filename)
    pages = _READERS[kind](data)
    if not any(p.strip() for p in pages):
        raise UnreadableFile("This file has no readable text.")
    return pages
