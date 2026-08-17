import io

import docx
from pypdf import PdfReader


class UnsupportedFileType(Exception):
    def __init__(self, content_type: str, filename: str):
        super().__init__(f"Unsupported file type '{content_type}' for '{filename}'")


def extract_pages(filename: str, content_type: str, data: bytes) -> list[str]:
    """Returns a list of page texts (index 0 = page 1). Non-paginated formats return a
    single-element list. Empty/unreadable pages are kept as empty strings to preserve
    correct page numbering for the pages around them."""
    lower = filename.lower()

    if lower.endswith(".pdf") or content_type == "application/pdf":
        reader = PdfReader(io.BytesIO(data))
        return [page.extract_text() or "" for page in reader.pages]

    if lower.endswith(".docx") or content_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        document = docx.Document(io.BytesIO(data))
        return ["\n".join(p.text for p in document.paragraphs)]

    if lower.endswith(".txt") or content_type == "text/plain":
        return [data.decode("utf-8", errors="ignore")]

    raise UnsupportedFileType(content_type, filename)
