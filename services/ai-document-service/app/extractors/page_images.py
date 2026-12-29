"""Page images for OCR, made in memory (docs/31): rendered PDF pages and decoded uploads.

numpy, pypdfium2 and Pillow are imported here, not at module level, so the service starts
without the optional local libraries installed.
"""

from typing import Any

from app.core.limits import LocalLimits
from app.extractors.local_errors import unreadable
from app.extractors.ocr import MAX_LONG_SIDE


def render_page(document: Any, index: int, limits: LocalLimits) -> Any:
    """An RGB array of one PDF page at the configured DPI, never above the long-side cap."""
    page = document[index]
    width, height = page.get_size()
    scale = min(limits.render_dpi / 72, MAX_LONG_SIDE / max(width, height))
    bitmap = page.render(scale=scale)
    return bitmap.to_numpy()[:, :, 2::-1]  # pdfium gives BGR(A); the OCR step takes RGB


def decode_image(data: bytes) -> Any:
    """An RGB array of an uploaded image, upright and no larger than the long-side cap."""
    import io

    import numpy as np
    from PIL import Image, ImageOps, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(data)) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError) as error:
        raise unreadable("it is damaged or is not a supported image") from error
    factor = MAX_LONG_SIDE / max(image.size)
    if factor < 1:
        image = image.resize(
            (round(image.width * factor), round(image.height * factor)), Image.Resampling.LANCZOS
        )
    return np.asarray(image)
