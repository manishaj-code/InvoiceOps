"""OCR of a page image in memory (docs/31).

RapidOCR on ONNX Runtime with its bundled models: no download at run time, no temporary file.
The engine reports one box and one recognition score per text line, so a value that shares an
OCR line with its label is cited by the whole line's box; no finer box is estimated.
"""

import re
from dataclasses import dataclass
from importlib.metadata import version
from typing import Any

from app.extractors.local_errors import no_text_layer
from app.extractors.pdf_words import PageText, Segment, Word, group_by_line

OCR_NAME = "rapidocr-onnxruntime"
# Pages and photos are brought to this long side (pixels) before OCR: the spike measured about
# 2 GB for a 12 MP photo, and A4 at 200 DPI (2339 px) is already below it.
MAX_LONG_SIDE = 2500
REFERENCE_WIDTH_POINTS = 595.0  # an image has no physical size: assume A4 width
# The engine drops a text line scoring below this (its own default is 0.5). A lone digit such as
# a quantity "1" scores about 0.5 and was lost, which left the Qty column of a table empty. At
# 0.3 those digits are kept; every line still carries its real score and values read by OCR are
# always sent to review (docs/32).
MIN_TEXT_SCORE = 0.3


@dataclass(frozen=True)
class OcrLine:
    text: str
    x0: float
    top: float
    x1: float
    bottom: float
    score: float  # 0-100


def ocr_version() -> str:
    return f"{OCR_NAME} {version(OCR_NAME)}"


def read_lines(image: Any) -> list[OcrLine]:
    """Text lines found in an RGB image array (rows, columns, 3)."""
    try:
        from rapidocr_onnxruntime import RapidOCR
    except ImportError as error:
        raise no_text_layer() from error  # OCR is not installed in this build

    result, _ = RapidOCR(text_score=MIN_TEXT_SCORE)(image[:, :, ::-1])  # the engine expects BGR
    lines: list[OcrLine] = []
    for box, text, score in result or []:
        if not str(text).strip():
            continue
        xs = [float(point[0]) for point in box]
        ys = [float(point[1]) for point in box]
        lines.append(
            OcrLine(str(text).strip(), min(xs), min(ys), max(xs), max(ys), float(score) * 100)
        )
    return lines


_TIME = re.compile(r"\d:\d")


def _tokens(text: str) -> list[str]:
    """Words of an OCR line. "GSTIN:29AAA" (the space was lost) becomes "GSTIN:" and "29AAA"."""
    tokens: list[str] = []
    for token in text.split():
        colon = token.find(":")
        inside = 0 < colon < len(token) - 1
        if inside and not _TIME.search(token[colon - 1 : colon + 2]):
            tokens.extend([token[: colon + 1], token[colon + 1 :]])
        else:
            tokens.append(token)
    return tokens


def _words(line: OcrLine, scale: float) -> tuple[Word, ...]:
    """The line's words. Each cites the whole line's box: no finer box is estimated."""
    score = min(100.0, max(0.0, line.score))
    box = (line.x0 * scale, line.x1 * scale, line.top * scale, line.bottom * scale)
    size = (line.bottom - line.top) * scale
    return tuple(
        Word(token, box[0], box[1], box[2], box[3], size, score) for token in _tokens(line.text)
    )


def to_page_text(
    lines: list[OcrLine], number: int, pixel_width: int, pixel_height: int, width_points: float
) -> PageText:
    """OCR lines as segments in a point frame, so the field mapper treats every source alike."""
    scale = width_points / pixel_width
    read = [words for words in (_words(line, scale) for line in lines) if words]
    rows = group_by_line(read, lambda w: (w[0].top + w[0].bottom) / 2, lambda w: w[0].size)
    segments = [
        Segment(number, index, words)
        for index, row in enumerate(rows)
        for words in sorted(row, key=lambda w: w[0].x0)
    ]
    return PageText(
        number,
        width_points,
        pixel_height * scale,
        tuple(segments),
        ignored_words=0,
        read_by_ocr=True,
    )
