"""Documents the caller attaches to a call: turn a file into plain text the agent can use as reference."""

from __future__ import annotations

import io
import re
import zipfile
from xml.etree import ElementTree

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_DOC_CHARS = 12_000  # per document
MAX_TOTAL_CHARS = 12_000  # all documents of one call or one hint (agent metadata stays small)

TEXT_EXT = {"txt", "md", "markdown", "csv", "json", "log", "tsv"}
IMAGE_MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}
SUPPORTED = sorted(TEXT_EXT | {"pdf", "docx"} | set(IMAGE_MIME))


class UnsupportedFile(ValueError):
    pass


def ext_of(name: str) -> str:
    m = re.search(r"\.([A-Za-z0-9]+)$", name)
    return m.group(1).lower() if m else ""


def _decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "cp1251"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return "\n\n".join((page.extract_text() or "").strip() for page in reader.pages)


def _docx_text(data: bytes) -> str:
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = ElementTree.fromstring(z.read("word/document.xml"))
    paragraphs = []
    for p in root.iter(f"{ns}p"):
        text = "".join(t.text or "" for t in p.iter(f"{ns}t"))
        if text.strip():
            paragraphs.append(text.strip())
    return "\n".join(paragraphs)


async def extract_text(name: str, data: bytes, translator=None) -> tuple[str, bool]:
    """Return (text, truncated). Raises UnsupportedFile for formats we cannot read."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise UnsupportedFile("Файл больше 10 МБ")
    ext = ext_of(name)
    if ext in TEXT_EXT:
        text = _decode(data)
    elif ext == "pdf":
        try:
            text = _pdf_text(data)
        except Exception as e:  # corrupted or encrypted
            raise UnsupportedFile("Не получилось прочитать PDF") from e
        if not text.strip() and translator is not None:
            text = ""  # scanned PDF: no text layer; the user can attach pictures instead
    elif ext == "docx":
        try:
            text = _docx_text(data)
        except Exception as e:
            raise UnsupportedFile("Не получилось прочитать DOCX") from e
    elif ext in IMAGE_MIME:
        if translator is None or not translator.enabled:
            raise UnsupportedFile("Картинки читает Gemini, а GOOGLE_API_KEY не задан")
        text = await translator.read_image(data, IMAGE_MIME[ext])
    else:
        raise UnsupportedFile(f"Формат .{ext or '?'} не поддерживается. Подойдут: {', '.join(SUPPORTED)}")
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        raise UnsupportedFile("В файле не нашлось текста")
    truncated = len(text) > MAX_DOC_CHARS
    return text[:MAX_DOC_CHARS], truncated


def render_for_agent(docs: list[dict]) -> str:
    """Documents as one block of reference text, within the total limit."""
    out, left = [], MAX_TOTAL_CHARS
    for d in docs:
        if left <= 200:
            out.append(f"### {d['name']}\n(не поместился в контекст)")
            continue
        body = d["text"][:left]
        left -= len(body)
        out.append(f"### {d['name']}\n{body}")
    return "\n\n".join(out)
