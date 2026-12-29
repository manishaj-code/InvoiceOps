"""The ship-to block of a digital invoice (docs/31): the lines printed under a "Ship To" label.

The recipient's name is part of the block and is kept as printed. Nothing is read without the
label, and a block without a digit is not taken as an address.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass

from app.extractors.local_address import address_lines
from app.extractors.pdf_words import PageText, Segment

_LABEL = re.compile(
    r"^(ship(ped|ping)?\s*(to|address)|deliver(y|ed)?\s*(to|address))\s*:?$", re.IGNORECASE
)


@dataclass(frozen=True)
class ShipTo:
    label: Segment
    lines: tuple[Segment, ...]


def find_ship_to(page: PageText, skip: Callable[[Segment], bool]) -> ShipTo | None:
    """The first ship-to label of the page with an address under it, or None."""
    for segment in page.segments:
        if not _LABEL.match(segment.text.strip()):
            continue
        lines = address_lines(page.segments, segment, skip)
        if lines:
            return ShipTo(segment, tuple(lines))
    return None
