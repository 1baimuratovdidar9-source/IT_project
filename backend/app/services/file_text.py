"""Text extraction from library files (PDF, DOCX, TXT, MD) for in-library search."""
from __future__ import annotations

import io
import re
import zipfile
from xml.etree import ElementTree

MAX_TEXT_CHARS = 200_000
MAX_DOCX_XML_BYTES = 4 * 1024 * 1024
SEARCHABLE_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
SNIPPET_RADIUS = 90

_DOCX_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _extension(name: str) -> str:
    if "." not in name:
        return ""
    return "." + name.rsplit(".", 1)[1].strip().lower()


def _docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            with archive.open("word/document.xml") as handle:
                xml = handle.read(MAX_DOCX_XML_BYTES)
        root = ElementTree.fromstring(xml)
        lines: list[str] = []
        for paragraph in root.iter(_DOCX_NS + "p"):
            line = "".join(node.text or "" for node in paragraph.iter(_DOCX_NS + "t"))
            if line.strip():
                lines.append(line)
        return "\n".join(lines)
    except Exception:
        return ""


def _pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                return ""
        pages: list[str] = []
        total = 0
        for page in reader.pages:
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            pages.append(text)
            total += len(text)
            if total >= MAX_TEXT_CHARS:
                break
        return "\n".join(pages)
    except Exception:
        return ""


def extract_text(name: str, data: bytes) -> str | None:
    """Extract plain text for searchable files. Returns None for non-text file types."""
    ext = _extension(name)
    if ext not in SEARCHABLE_EXTENSIONS:
        return None
    if ext in (".txt", ".md"):
        text = data.decode("utf-8", errors="ignore")
    elif ext == ".docx":
        text = _docx_text(data)
    else:
        text = _pdf_text(data)
    return text[:MAX_TEXT_CHARS]


def make_snippet(text: str | None, query: str | None, radius: int = SNIPPET_RADIUS) -> str | None:
    """Return a short piece of text around the first match, or None if not found."""
    needle = (query or "").strip().lower()
    if not text or not needle:
        return None
    index = text.lower().find(needle)
    if index < 0:
        return None
    start = max(0, index - radius)
    end = min(len(text), index + len(needle) + radius)
    piece = re.sub(r"\s+", " ", text[start:end]).strip()
    prefix = "… " if start > 0 else ""
    suffix = " …" if end < len(text) else ""
    return f"{prefix}{piece}{suffix}"
