"""Layout helpers of the local field mapper (docs/31): label/value texts that the column
splitter kept together, and dates printed over two lines.

Both are rules on printed text and positions only; nothing is guessed. Labels come from the
same dictionary as the mapper (`local_labels.match_rule`).
"""

import re
from collections.abc import Sequence

from app.extractors.local_labels import LabelRule, ValueKind, accepts, match_rule, normalise_label
from app.extractors.pdf_words import Segment

# Only identifiers and dates are split out of one text block: their value shape is strict. A
# free-text label such as "Terms" must not swallow the sentence that follows it.
_SPLIT_KINDS = frozenset({ValueKind.IDENT, ValueKind.DATE})
_YEAR = re.compile(r"\d{4}")
# The year of a wrapped date sits directly below, within this many font sizes.
_WRAP_REACH = 1.6


def split_merged_label(segment: Segment) -> tuple[Segment, Segment, LabelRule] | None:
    """ "Invoice number VZPX7WDV-0017" (no colon, tight gap) as its label, value and rule."""
    words = segment.words
    for end in range(1, len(words)):
        label = segment.part(0, end)
        normalised, _ = normalise_label(label.text)
        rule = match_rule(normalised)
        value = segment.part(end)
        if rule and rule.kind in _SPLIT_KINDS and accepts(rule.kind, value.text):
            return label, value, rule
    return None


def starts_with_label(segment: Segment) -> bool:
    """Whether the text begins with a known label, so it is a label line, not a name."""
    words = segment.words
    for end in range(1, len(words) + 1):
        normalised, _ = normalise_label(segment.part(0, end).text.rstrip(":"))
        rule = match_rule(normalised)
        if rule and rule.kind in _SPLIT_KINDS:
            return True
    return False


def wrapped_date(first: Segment, segments: Sequence[Segment]) -> tuple[Segment, Segment] | None:
    """A date cut after its day ("December 12,") and the year printed right below it."""
    if not first.text.rstrip().endswith(","):
        return None
    for below in segments:
        close = 0 <= below.top - first.bottom <= _WRAP_REACH * first.size
        if (
            below.line > first.line
            and close
            and abs(below.x0 - first.x0) <= first.size
            and _YEAR.fullmatch(below.text.strip())
        ):
            joined = Segment(first.page, first.line, first.words + below.words)
            return (joined, below) if accepts(ValueKind.DATE, joined.text) else None
    return None
