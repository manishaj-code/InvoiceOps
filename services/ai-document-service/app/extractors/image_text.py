"""Reads an uploaded JPEG or PNG with OCR, in memory (docs/31)."""

from app.core.limits import LocalLimits
from app.extractors.image_check import check_image
from app.extractors.local_errors import no_text_found
from app.extractors.local_result import build_response
from app.extractors.ocr import (
    OCR_NAME,
    REFERENCE_WIDTH_POINTS,
    ocr_version,
    read_lines,
    to_page_text,
)
from app.extractors.page_images import decode_image
from app.schemas.local import LocalEngine, LocalExtractionResponse


def read_image(data: bytes, limits: LocalLimits) -> LocalExtractionResponse:
    check_image(data, limits)  # refuse an oversized image from its header, before decoding
    image = decode_image(data)
    height, width = image.shape[:2]
    lines = read_lines(image)
    if not lines:
        raise no_text_found()
    page = to_page_text(lines, 1, width, height, REFERENCE_WIDTH_POINTS)
    engine = LocalEngine(name=OCR_NAME, version=ocr_version(), ocr=ocr_version())
    return build_response([page], [], engine, OCR_NAME)
