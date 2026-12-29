"""Header-only checks of an uploaded image, before anything is decoded (docs/31).

Pillow reads the size from the file header, so a decompression bomb (a small file that
decodes to hundreds of megapixels) is refused without allocating its pixels.
"""

import io

from PIL import Image, UnidentifiedImageError

from app.core.limits import LocalLimits
from app.extractors.local_errors import unreadable


def check_image(data: bytes, limits: LocalLimits) -> tuple[int, int]:
    """The image's (width, height), or a LocalFailure when it is unreadable or too large."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            width, height = image.size
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise unreadable("it is damaged or is not a supported image") from error
    if width * height > limits.max_image_pixels:
        raise unreadable(
            f"the image is {width}x{height} pixels, above the "
            f"{limits.max_image_pixels // 1_000_000} megapixel limit"
        )
    return width, height
