"""The one scale every source is put on, and when a stored report still says something.

0 no report, 1 clear, 2 partly covered, 3 completely covered, 4 travel not advised, 5 closed.
A value the source's own words do not give is never filled in: such a report has no value (None)
and its kind says why.
"""

from __future__ import annotations

NO_REPORT = 0
CLEAR = 1
PARTLY = 2
COVERED = 3
NOT_ADVISED = 4
CLOSED = 5

NAMES = {
    NO_REPORT: "no report",
    CLEAR: "clear",
    PARTLY: "partly covered",
    COVERED: "covered",
    NOT_ADVISED: "travel not advised",
    CLOSED: "closed",
}

# What a stored line is.
REPORT = 1  # the source says how the road is: value 1 to 5
NONE = 2  # the source has the road on its list and says nothing about it: value 0
UNKNOWN = 3  # the source says something these programs do not know yet: no value, words kept
GONE = 4  # the road is no longer on the source's list. Never "clear"
PLOW = 5  # a plow or salt truck was there. Not a road condition: no value
STILL = 6  # the feed goes on answering, but nobody has filled it for hours: no value

KIND_NAMES = {
    REPORT: "report",
    NONE: "no report",
    UNKNOWN: "words not known",
    GONE: "no longer listed",
    PLOW: "plow report",
    STILL: "the feed stands still",
}

HOUR = 3600
DAY = 24 * HOUR
MAX_AGE = 36 * HOUR


def shown(  # noqa: PLR0913 - one plain question, asked with everything it depends on
    value: int | None,
    kind: int,
    time: int | None,
    *,
    at: int,
    last_read: int | None,
    max_gap: int,
    max_age: int = MAX_AGE,
    dated: bool = False,
) -> tuple[int, str]:
    """What may be shown for a stored line at the moment `at`: a value of the scale, and why.

    "No report" unless the source was read in the last `max_gap` seconds, gave a condition, and
    the time it gave with it is at most `max_age` seconds old. `dated`: the source gives a time
    with every report, so one without a time can't be believed.
    """
    if last_read is None or at - last_read > max_gap:
        return NO_REPORT, "we did not read the source then"
    if kind != REPORT or value is None:
        return NO_REPORT, KIND_NAMES[kind]
    if time is None and dated:
        return NO_REPORT, "report without its time"
    if time is not None and at - time > max_age:
        return NO_REPORT, "report too old"
    if time is not None and time - at > HOUR:
        return NO_REPORT, "its time lies ahead"  # it would never get too old
    return value, "report"
