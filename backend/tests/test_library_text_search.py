"""Library text search: PDF, DOCX, TXT and MD files are searched by name and inner text."""
from __future__ import annotations

import base64
import io
import zipfile

from app.services.file_text import extract_text, make_snippet


def _docx_bytes(text: str) -> bytes:
    body = f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>'
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", body)
    return buffer.getvalue()


def _pdf_bytes(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("latin-1")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_at = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n".encode()
    return bytes(out)


def _upload(client, headers, name: str, data: bytes, content_type: str = "application/octet-stream"):
    response = client.post(
        "/api/library/files",
        json={
            "name": name,
            "content_type": content_type,
            "data_base64": base64.b64encode(data).decode(),
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["file"]


def test_extract_and_snippet_helpers():
    assert extract_text("notes.md", "# Теорема\nПифагора".encode()) == "# Теорема\nПифагора"
    assert extract_text("photo.png", b"\x89PNG") is None
    assert "градусов" in (extract_text("geo.docx", _docx_bytes("Сумма углов треугольника равна 180 градусов")) or "")
    pdf_text = extract_text("book.pdf", _pdf_bytes("Pythagoras theorem"))
    assert pdf_text is not None and "Pythagoras" in pdf_text
    assert extract_text("broken.pdf", b"%PDF-broken") == ""
    snippet = make_snippet("Первая строка. Теорема Пифагора верна. Последняя строка.", "пифагора")
    assert snippet is not None and "Пифагора" in snippet


def test_library_search_finds_text_in_txt_docx_pdf(client, register):
    headers, _ = register("library-search@example.com")
    txt = _upload(client, headers, "notes.txt", "Квадрат гипотенузы равен сумме квадратов катетов.".encode(), "text/plain")
    docx = _upload(
        client,
        headers,
        "lesson.docx",
        _docx_bytes("Формула площади круга: S равно пи умножить на радиус в квадрате."),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    pdf = _upload(client, headers, "book.pdf", _pdf_bytes("Pythagoras theorem and its converse"), "application/pdf")
    _upload(client, headers, "scan.png", b"\x89PNG\r\n\x1a\n" + b"0" * 50, "image/png")

    # Text inside TXT, DOCX and PDF is found and comes back with a snippet.
    found = client.get("/api/library/files", params={"q": "гипотенузы"}, headers=headers).json()
    assert found["count"] == 1
    assert found["files"][0]["id"] == txt["id"]
    assert "гипотенузы" in found["files"][0]["snippet"]

    found_docx = client.get("/api/library/files", params={"q": "радиус"}, headers=headers).json()
    assert [f["id"] for f in found_docx["files"]] == [docx["id"]]
    assert "радиус" in found_docx["files"][0]["snippet"]

    found_pdf = client.get("/api/library/files", params={"q": "pythagoras"}, headers=headers).json()
    assert [f["id"] for f in found_pdf["files"]] == [pdf["id"]]
    assert "Pythagoras" in found_pdf["files"][0]["snippet"]

    # Search also matches the file name.
    by_name = client.get("/api/library/files", params={"q": "lesson"}, headers=headers).json()
    assert [f["id"] for f in by_name["files"]] == [docx["id"]]
    assert by_name["files"][0]["snippet"] is None

    # Nothing found -> empty list; no query -> all files; no snippet without a query.
    assert client.get("/api/library/files", params={"q": "нетакогослова"}, headers=headers).json()["count"] == 0
    all_files = client.get("/api/library/files", headers=headers).json()
    assert all_files["count"] == 4
    assert all(item["snippet"] is None for item in all_files["files"])

    # Another learner cannot find this user's files.
    other_headers, _ = register("library-search-other@example.com")
    assert client.get("/api/library/files", params={"q": "гипотенузы"}, headers=other_headers).json()["count"] == 0

    # Image files match by name only and have no text snippet.
    images = client.get("/api/library/files", params={"q": "png"}, headers=headers).json()
    assert [f["name"] for f in images["files"]] == ["scan.png"]
    assert images["files"][0]["snippet"] is None
