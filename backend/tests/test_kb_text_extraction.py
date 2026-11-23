"""Knowledge Base file readers: the ten supported types, and the clear refusals. Fixtures are built in
memory (no binary files committed). No network."""

import io
import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services import text_extraction as te
from app.services.text_extraction import UnreadableFile, UnsupportedFileType, extract_pages


def _join(pages: list[str]) -> str:
    return "\n".join(pages)


# ---- plain text family -----------------------------------------------------------------------


def test_txt_and_md_are_read_as_text():
    assert extract_pages("a.txt", "text/plain", b"hello world") == ["hello world"]
    assert "# Title" in _join(extract_pages("notes.MD", "", b"# Title\n\nbody"))


def test_text_falls_back_to_windows_1252_for_excel_style_bytes():
    assert extract_pages("a.txt", "", "café".encode("cp1252")) == ["café"]


def test_html_drops_scripts_and_styles_and_keeps_text():
    html = b"<html><head><style>p{color:red}</style><script>alert(1)</script></head><body><h1>Refund policy</h1><p>Within 7 days.</p></body></html>"
    text = _join(extract_pages("p.html", "text/html", html))
    assert "Refund policy" in text and "Within 7 days." in text
    assert "alert" not in text and "color:red" not in text


def test_json_list_of_records_becomes_one_line_per_record():
    data = json.dumps([{"name": "Asha", "due": 1200}, {"name": "Ravi", "due": 0, "tags": ["a", "b"]}]).encode()
    text = _join(extract_pages("c.json", "application/json", data))
    assert "name: Asha; due: 1200" in text
    assert 'tags: ["a", "b"]' in text


def test_json_object_is_pretty_printed_and_invalid_json_is_refused():
    assert '"a": 1' in _join(extract_pages("c.json", "", b'{"a": 1}'))
    with pytest.raises(UnreadableFile, match="not valid JSON"):
        extract_pages("c.json", "", b"{oops")


# ---- spreadsheets ---------------------------------------------------------------------------------


def test_csv_rows_carry_their_column_names():
    csv_bytes = b"customer,due_amount\nAsha,1200\nRavi,300\n"
    text = _join(extract_pages("d.csv", "text/csv", csv_bytes))
    assert "customer: Asha; due_amount: 1200" in text
    assert "customer: Ravi; due_amount: 300" in text


def test_csv_detects_semicolons_and_excels_cp1252_encoding():
    text = _join(extract_pages("d.csv", "", "nom;ville\nRené;Paris\n".encode("cp1252")))
    assert "nom: René; ville: Paris" in text


def test_csv_with_only_a_header_keeps_the_column_names_and_empty_csv_is_refused():
    assert "Columns: a, b" in _join(extract_pages("d.csv", "", b"a,b\n"))
    with pytest.raises(UnreadableFile, match="no readable text"):
        extract_pages("d.csv", "", b"\n\n")


def test_csv_over_the_row_cap_is_refused_not_cut(monkeypatch):
    monkeypatch.setattr(te, "MAX_TABLE_ROWS", 3)
    with pytest.raises(UnreadableFile, match="more than 3 data rows"):
        extract_pages("d.csv", "", b"a\n1\n2\n3\n4\n")


def _xlsx_bytes() -> bytes:
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Customers"
    ws.append(["customer", "due_amount", "paid"])
    ws.append(["Asha", 1200.0, True])
    ws.append([None, None, None])
    ws.append(["Ravi", 300, False])
    ws2 = wb.create_sheet("Empty")  # a sheet with nothing in it
    assert ws2.title == "Empty"
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def test_xlsx_one_page_per_sheet_with_column_names_and_whole_numbers():
    pages = extract_pages("d.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", _xlsx_bytes())
    assert len(pages) == 2
    assert "Sheet: Customers" in pages[0]
    assert "customer: Asha; due_amount: 1200; paid: yes" in pages[0]  # 1200.0 prints as 1200
    assert "customer: Ravi; due_amount: 300; paid: no" in pages[0]
    assert pages[1] == ""  # the empty sheet keeps its page number


def test_xlsx_that_is_not_a_zip_or_expands_too_far_is_refused(monkeypatch):
    with pytest.raises(UnreadableFile, match="not a valid XLSX"):
        extract_pages("d.xlsx", "", b"this is not a zip")
    monkeypatch.setattr(te, "MAX_UNCOMPRESSED_BYTES", 10)
    with pytest.raises(UnreadableFile, match="too large to read safely"):
        extract_pages("d.xlsx", "", _xlsx_bytes())


def test_xls_rows_are_read_through_xlrd():
    import xlrd

    def cell(ctype, value):
        return SimpleNamespace(ctype=ctype, value=value)

    rows = [
        [cell(xlrd.XL_CELL_TEXT, "customer"), cell(xlrd.XL_CELL_TEXT, "due_amount")],
        [cell(xlrd.XL_CELL_TEXT, "Asha"), cell(xlrd.XL_CELL_NUMBER, 1200.0)],
    ]
    sheet = SimpleNamespace(name="Sheet1", nrows=len(rows), row=lambda r: rows[r])
    book = SimpleNamespace(nsheets=1, datemode=0, sheet_by_index=lambda i: sheet, release_resources=lambda: None)
    with patch("xlrd.open_workbook", return_value=book):
        pages = extract_pages("old.xls", "application/vnd.ms-excel", b"ignored")
    assert "customer: Asha; due_amount: 1200" in pages[0]


def test_xls_that_is_not_really_an_xls_is_refused():
    with pytest.raises(UnreadableFile, match="could not be read"):
        extract_pages("old.xls", "", b"not an xls file at all")


# ---- Office documents and PDF ----------------------------------------------------------------------------


def test_docx_reads_paragraphs_and_tables():
    import docx

    document = docx.Document()
    document.add_paragraph("Return policy")
    table = document.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text = "Days"
    table.rows[0].cells[1].text = "7"
    out = io.BytesIO()
    document.save(out)
    text = _join(extract_pages("p.docx", "", out.getvalue()))
    assert "Return policy" in text and "Days | 7" in text


def test_pptx_one_page_per_slide_with_text_and_notes():
    from pptx import Presentation

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])  # title only
    slide.shapes.title.text = "Pricing plans"
    slide.notes_slide.notes_text_frame.text = "Mention the annual discount"
    out = io.BytesIO()
    prs.save(out)
    pages = extract_pages("deck.pptx", "", out.getvalue())
    assert len(pages) == 1
    assert "Slide 1" in pages[0] and "Pricing plans" in pages[0] and "Notes: Mention the annual discount" in pages[0]


def _text_pdf(text: str) -> bytes:
    """A one-page PDF with real text, built with correct byte offsets so pypdf reads it normally."""
    stream = f"BT /F1 12 Tf 20 100 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length " + str(len(stream)).encode() + b">>\nstream\n" + stream + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_at = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode() + b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += f"trailer\n<</Size {len(objects) + 1}/Root 1 0 R>>\nstartxref\n{xref_at}\n%%EOF\n".encode()
    return bytes(out)


_TEXT_PDF = _text_pdf("Hello PDF world")


def test_pdf_with_text_is_read_and_a_scanned_pdf_is_refused():
    assert "Hello PDF world" in _join(extract_pages("a.pdf", "application/pdf", _TEXT_PDF))

    from pypdf import PdfWriter

    blank = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.write(blank)
    with pytest.raises(UnreadableFile, match="no readable text"):
        extract_pages("scan.pdf", "application/pdf", blank.getvalue())


def test_a_damaged_pdf_is_refused_with_a_clear_message():
    with pytest.raises(UnreadableFile, match="PDF could not be read"):
        extract_pages("a.pdf", "application/pdf", b"%PDF-1.4 garbage")


# ---- unsupported ------------------------------------------------------------------------------------


@pytest.mark.parametrize("name", ["old.doc", "app.exe", "photo.png", "noextension"])
def test_other_types_are_unsupported_with_the_list_of_supported_ones(name):
    with pytest.raises(UnsupportedFileType) as err:
        extract_pages(name, "application/octet-stream", b"x")
    assert "PDF, DOCX, TXT, MD, HTML, JSON, CSV, XLSX, XLS, PPTX" in str(err.value)


def test_extension_decides_not_the_browsers_content_type():
    # browsers often send a .csv as application/vnd.ms-excel
    assert "a: 1" in _join(extract_pages("d.csv", "application/vnd.ms-excel", b"a\n1\n"))


def test_pdf_docx_txt_are_still_accepted_by_content_type_alone():
    assert extract_pages("upload", "text/plain", b"hi") == ["hi"]
