"""Which of a school's statuses says what it did on a live day: one rule for every reader.

The day timeline (``live/days/<day>.json``) holds each change of a school's status that day. What
the school did is its last status. A last change that shows none (dark) has two meanings: the
status was taken back, or the map stopped showing it after the day had been called (the next
day's line took its place, the list was read again without it, the reader lost the source).

**The rule** (Dec 22, 2026, :data:`READING` 2). A school whose last change is dark keeps the last
status it showed that day only if a status was showing at the morning read's end: its last change
before ``labels.read_until`` (09:30, local) shows one. Otherwise its status was taken back. So a
line gone by 09:29 is taken back and one that goes at 09:30 or later is kept; a line first lit
after 09:30 that goes dark again is taken back (a line for the next day, shown on the wrong day
for five minutes, is one).

Before (reading 1) every dark last change was a status taken back: on the 28 finished school days
of Nov 11 to Dec 21, 2026, 651 of the 3,189 school-days showing closed or remote at 09:30 were
lost that way, against 58 of 1,877 delays, so the record of closings was too low.

The two readers of what happened both read through :func:`last_statuses`: the labels
(:func:`snowlight.predict.live_labels.lit_of`) and the boards' truth
(:func:`snowlight.competitor.truth.last_shown`). The timeline is not changed (the map did go dark),
nor is anything that says what the map showed: the season counts, the school's history, the
morning record's 09:30 view and the serving pass's day-after flag, which reads 09:30 already.
"""

from collections.abc import Iterator
from typing import Final

from snowlight.predict.config import LabelSettings
from snowlight.schemas.live import DayTimeline

FIRST_READING: Final = 1
"""Every dark last change is a status taken back."""
READING: Final = 2
"""The rule's number, kept with the labels it made (:mod:`snowlight.predict.learn`): labels made
by an earlier one are read again."""


def last_statuses(
    timeline: DayTimeline, settings: LabelSettings, reading: int = READING
) -> Iterator[tuple[int, int | None]]:
    """Each school of the timeline with the position of the change that says what it did, or
    ``None`` when its status was taken back. ``reading``: the rule to read by."""
    end = settings.read_until.hour * 60 + settings.read_until.minute
    start = 0
    for school, count in zip(timeline.schools(), timeline.counts, strict=True):
        run = range(start, start + count)
        start += count
        if timeline.statuses[run[-1]] is not None:
            yield school, run[-1]
        elif reading == FIRST_READING or not _showing(timeline, run, end):
            yield school, None
        else:
            yield school, next(p for p in reversed(run) if timeline.statuses[p] is not None)


def _showing(timeline: DayTimeline, run: range, end: int) -> bool:
    """Whether the school showed a status at minute ``end``: its last change before it does."""
    before = [p for p in run if timeline.minutes[p] < end]
    return bool(before) and timeline.statuses[before[-1]] is not None
