"""Postal addresses of a digital invoice, from the lines printed under a name (docs/31).

An address is the run of plain lines directly beneath the vendor name or the "Bill To" name:
same left edge, no wider gap than a line space. It ends at a labelled line ("Tax ID: ..."),
a line with other columns beside it, a gap, or a line already used as a field. A run with no
digit is prose, not an address. Nothing is invented: lines are joined exactly as printed and
the box is the union of their boxes.
"""

from collections.abc import Callable, Sequence

from app.extractors.pdf_words import Segment

_LEFT_EDGE = 0.6  # a line belongs to the block when its left edge is within this many font sizes
_LINE_PITCH = 2.2  # the largest top-to-top distance of two lines of one block, in font sizes
_MAX_LINES = 6  # a longer run is a paragraph of text, not an address
_MAX_LINE_WORDS = 10  # a longer line is a sentence, not an address line


def address_lines(
    segments: Sequence[Segment], anchor: Segment, skip: Callable[[Segment], bool]
) -> list[Segment]:
    """The lines under `anchor` that form its address, in reading order; empty when none."""
    columns: dict[int, int] = {}
    for segment in segments:
        columns[segment.line] = columns.get(segment.line, 0) + 1
    below = sorted((s for s in segments if s.line > anchor.line), key=lambda s: s.top)
    block: list[Segment] = []
    previous = anchor
    for segment in below:
        if columns[segment.line] > 1 and abs(segment.x0 - anchor.x0) > _LEFT_EDGE * anchor.size:
            continue  # text of another column on this line
        if (
            abs(segment.x0 - anchor.x0) > _LEFT_EDGE * anchor.size
            or segment.top - previous.top > _LINE_PITCH * previous.size
            or skip(segment)
            or len(block) == _MAX_LINES
            or len(segment.words) > _MAX_LINE_WORDS
        ):
            break
        block.append(segment)
        previous = segment
    # A street number or postal code is what makes lines an address rather than prose.
    return block if any(ch.isdigit() for line in block for ch in line.text) else []


def joined(lines: Sequence[Segment]) -> Segment:
    """One segment spanning all the lines, for the union box."""
    return Segment(lines[0].page, lines[0].line, tuple(w for line in lines for w in line.words))


def printed_text(lines: Sequence[Segment]) -> str:
    return ", ".join(line.text for line in lines)
