"""Builds small, valid PDFs with a text layer, so tests can use layouts of their own.

Text is Helvetica at given positions; `top` is measured from the top of the page like the
coordinates the service reports. Nothing here is a real document.
"""

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from PIL import Image

TextItem = tuple[float, float, float, str]  # x, top, font size, text


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def make_pdf(
    pages: list[list[TextItem]],
    *,
    width: int = 595,
    height: int = 842,
    rotate: int = 0,
) -> bytes:
    objects: list[str] = ["<< /Type /Catalog /Pages 2 0 R >>", ""]  # pages tree filled below
    objects.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    kids: list[str] = []
    for items in pages:
        stream = "\n".join(
            f"BT /F1 {size} Tf {x} {height - top - size} Td ({_escape(text)}) Tj ET"
            for x, top, size, text in items
        )
        content_no = len(objects) + 2
        page_no = len(objects) + 1
        kids.append(f"{page_no} 0 R")
        rotation = f" /Rotate {rotate}" if rotate else ""
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width} {height}]{rotation} "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_no} 0 R >>"
        )
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(kids)} >>"

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    return bytes(out)


# --- image-based documents, for the OCR tests -------------------------------------------------

_PIXELS_PER_POINT = 200 / 72  # 200 DPI


def render_image(
    items: list[TextItem],
    *,
    width: int = 595,
    height: int = 842,
    blur: float = 0.0,
    noise: float = 0.0,
    skew: float = 0.0,
) -> "Image.Image":
    """The same layout as `make_pdf`, drawn as pixels; blur, noise and skew imitate a poor scan."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    scale = _PIXELS_PER_POINT
    image = Image.new("RGB", (round(width * scale), round(height * scale)), "white")
    draw = ImageDraw.Draw(image)
    for x, top, size, text in items:
        draw.text(
            (x * scale, top * scale),
            text,
            fill="black",
            font=ImageFont.load_default(size=size * scale),
        )
    if skew:
        image = image.rotate(skew, expand=True, fillcolor=(255, 255, 255))
    if blur:
        image = image.filter(ImageFilter.GaussianBlur(blur))
    if noise:
        import numpy as np

        rng = np.random.default_rng(7)  # fixed seed: the same "scan" every run
        grain = rng.normal(0, noise, (image.height, image.width, 1))
        image = Image.fromarray(np.clip(np.asarray(image) + grain, 0, 255).astype("uint8"))
    return image


def png_bytes(image: "Image.Image") -> bytes:
    import io

    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def image_pdf(image: "Image.Image") -> bytes:
    """A PDF whose one page is only a picture: no text layer, like a scan."""
    import io

    buffer = io.BytesIO()
    image.save(buffer, "PDF", resolution=200)
    return buffer.getvalue()


def join_pdfs(*documents: bytes) -> bytes:
    """One PDF made of the first page of each document."""
    import io

    import pypdfium2

    combined = pypdfium2.PdfDocument.new()
    for data in documents:
        combined.import_pages(pypdfium2.PdfDocument(data), [0])
    buffer = io.BytesIO()
    combined.save(buffer)
    return buffer.getvalue()
