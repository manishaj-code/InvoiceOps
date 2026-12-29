"""Words of a page grouped into lines and column segments (docs/31).

The words come from a digital PDF's text layer or from OCR. Coordinates are in the page's own
frame (points), so a rotated page keeps its rotated size; they are normalised to 0-1 only when
a field is built.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from statistics import median
from typing import Any, TypeVar

from app.schemas.expense import FieldOrigin

# Items on one line share a vertical centre; the tolerance is a share of the smaller font size
# so a 20 pt title and an 18 pt name on the same baseline stay on one line.
_LINE_TOLERANCE = 0.6
# A gap wider than this share of the font size separates columns (word gaps are about 0.3).
_COLUMN_GAP = 0.9

T = TypeVar("T")


@dataclass(frozen=True)
class Word:
    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    size: float
    confidence: float | None = None  # 0-100, from OCR only; PDF text has none


@dataclass(frozen=True)
class Segment:
    """Words of one line with no column gap between them: a label, a value or a cell."""

    page: int
    line: int
    words: tuple[Word, ...]

    @property
    def text(self) -> str:
        return " ".join(word.text for word in self.words)

    @property
    def x0(self) -> float:
        return min(word.x0 for word in self.words)

    @property
    def x1(self) -> float:
        return max(word.x1 for word in self.words)

    @property
    def top(self) -> float:
        return min(word.top for word in self.words)

    @property
    def bottom(self) -> float:
        return max(word.bottom for word in self.words)

    @property
    def size(self) -> float:
        return max(word.size for word in self.words)

    @property
    def confidence(self) -> float | None:
        """The weakest recognition score of the words, never an average; None for PDF text."""
        scores = [w.confidence for w in self.words if w.confidence is not None]
        return min(scores) if scores else None

    @property
    def origin(self) -> FieldOrigin:
        return FieldOrigin.OCR if self.confidence is not None else FieldOrigin.TEXT_LAYER

    def part(self, start: int, end: int | None = None) -> "Segment":
        """A run of this segment's words, for example only the value after a colon."""
        return Segment(self.page, self.line, self.words[start:end])


@dataclass(frozen=True)
class PageText:
    number: int
    width: float
    height: float
    segments: tuple[Segment, ...]
    ignored_words: int  # not horizontal, so not read
    rotation: int = 0  # the page's /Rotate value in degrees
    read_by_ocr: bool = False


def group_by_line(
    items: Sequence[T], centre: Callable[[T], float], size: Callable[[T], float]
) -> list[list[T]]:
    """Items grouped into lines by vertical centre, top to bottom."""
    lines: list[list[T]] = []
    for item in sorted(items, key=centre):
        if lines:
            line = lines[-1]
            line_centre = median(centre(i) for i in line)
            reference = min(size(item), max(size(i) for i in line))
            if abs(centre(item) - line_centre) <= _LINE_TOLERANCE * reference:
                line.append(item)
                continue
        lines.append([item])
    return lines


def _word(raw: dict[str, Any]) -> Word:
    return Word(
        str(raw["text"]),
        float(raw["x0"]),
        float(raw["x1"]),
        float(raw["top"]),
        float(raw["bottom"]),
        float(raw["size"]),
    )


def page_text(page: Any, number: int) -> PageText:
    """Segments of one pdfplumber page, in reading order (top to bottom, left to right)."""
    raw_words = page.extract_words(extra_attrs=["size", "upright"])
    words = [_word(w) for w in raw_words if w["upright"] and str(w["text"]).strip()]
    ignored = len(raw_words) - len(words)

    segments: list[Segment] = []
    lines = group_by_line(words, lambda w: (w.top + w.bottom) / 2, lambda w: w.size)
    for index, line in enumerate(lines):
        run: list[Word] = []
        for word in sorted(line, key=lambda w: w.x0):
            if run and word.x0 - run[-1].x1 > _COLUMN_GAP * max(word.size, run[-1].size):
                segments.append(Segment(number, index, tuple(run)))
                run = []
            run.append(word)
        segments.append(Segment(number, index, tuple(run)))
    rotation = int(getattr(page, "rotation", 0) or 0) % 360
    return PageText(
        number, float(page.width), float(page.height), tuple(segments), ignored, rotation
    )
