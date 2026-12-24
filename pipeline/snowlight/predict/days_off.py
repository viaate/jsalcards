"""The winter alerts over the days off (docs/predict.md, "A storm over the days off").

Every pass gives a chance to school days only, and the snapshot record the labels read
(:func:`snowlight.predict.live_labels.record_snapshots`) holds school days only, while the pass
remembers an alert for a day or so. A storm that came and went over a weekend is so forgotten by
the first morning back. The pass keeps each district's weather class for the days off of the last
:data:`KEEP_DAYS` days in a part of its state of its own (``State.days_off``), taken by the rule a
school day's is: the strongest class of the alerts that reach the district's window, as at 9 PM
the evening before on its own clock. The labels, the learning step and the evidence store never
read it.

**A day off** is a Saturday, a Sunday or a day most Missouri districts have off, by the calendar
of the record of the day after (:func:`snowlight.predict.day_after.day_off`), so Martin Luther
King Jr. Day is one here though the site gives it a chance. June to September hold none: no winter
closing is counted then.

**The days off before a school day** are those between it and the school day before it, at most
:data:`snowlight.predict.day_after.MAX_GAP_DAYS` days apart (:func:`before`). A longer break has
none: no record counts the first day back from one.

A class that is not known stays not known: a state that was lost, one kept for another directory,
or one last taken too long before its 9 PM never reads as "no alert".
"""

from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Final

import numpy as np
import numpy.typing as npt

from snowlight.predict import day_after
from snowlight.predict.live_labels import snapshot_classes, take_classes
from snowlight.predict.situations import WeatherClass, Window

KEEP_DAYS: Final = 10
"""How many days back a day off is kept."""
_ONE_DAY: Final = timedelta(days=1)


def is_day_off(day: date) -> bool:
    """Whether ``day`` is a day off (see the module)."""
    if day.month in day_after.OUT_OF_SEASON:
        return False
    return day.weekday() >= 5 or day_after.day_off(day)  # noqa: PLR2004 - Saturday


def before(day: date) -> tuple[date, ...]:
    """The days off between the school day before ``day`` and ``day``; none where the two are
    next to each other, or where the record counts no day before it
    (:func:`snowlight.predict.day_after.closed_day`)."""
    school = day_after.closed_day(day)
    if school is None:
        return ()
    return tuple(school + _ONE_DAY * n for n in range(1, (day - school).days))


def record_days_off(  # noqa: PLR0913 - the part kept, the pass's classes and when
    kept: Mapping[str, object],
    *,
    content: str,
    zones: Sequence[str],
    classes: npt.NDArray[np.int64],
    days: Sequence[date],
    now: datetime,
    window: Window,
) -> dict[str, object]:
    """The part with this pass's classes taken in for each day off of ``days``
    (:func:`snowlight.predict.live_labels.take_classes`), without the days more than
    :data:`KEEP_DAYS` before ``now`` and whatever is not a day off's entry."""
    oldest = now.astimezone(UTC).date() - timedelta(days=KEEP_DAYS)
    found: dict[str, object] = {}
    for key, value in kept.items():
        try:
            day = date.fromisoformat(key)
        except ValueError:
            continue
        if isinstance(value, dict) and day >= oldest and is_day_off(day):
            found[key] = value
    off = [(d, day) for d, day in enumerate(days) if is_day_off(day)]
    take_classes(found, off, content=content, zones=zones, classes=classes, now=now, window=window)
    return dict(sorted(found.items()))


def classes_on(  # noqa: PLR0913 - the part, the day, the districts and the rule
    kept: Mapping[str, object],
    day: date,
    *,
    content: str,
    zones: Sequence[str],
    window: Window,
    slack: timedelta,
) -> list[WeatherClass | None]:
    """Each deployed district's class on the day off ``day`` as at its snapshot, or ``None``: not
    known (:func:`snowlight.predict.live_labels.snapshot_classes`; an entry that does not read
    is not known for any)."""
    try:
        return snapshot_classes(kept, day, content=content, zones=zones, window=window, slack=slack)
    except (ValueError, TypeError):
        return [None] * len(zones)


def strongest_before(  # noqa: PLR0913 - the part, the day, the districts and the rule
    kept: Mapping[str, object],
    day: date,
    *,
    content: str,
    zones: Sequence[str],
    window: Window,
    slack: timedelta,
) -> list[WeatherClass | None]:
    """Each deployed district's strongest class over the days off just before the school day
    ``day`` (:func:`before`), or ``None``: no such days, or one of them not known."""
    off = before(day)
    if not off:
        return [None] * len(zones)
    by_day = [
        classes_on(kept, one, content=content, zones=zones, window=window, slack=slack)
        for one in off
    ]
    found: list[WeatherClass | None] = []
    for each in zip(*by_day, strict=True):
        known = [weather for weather in each if weather is not None]
        found.append(max(known) if len(known) == len(each) else None)
    return found


def line(
    kept: Mapping[str, object],
    *,
    content: str,
    zones: Sequence[str],
    window: Window,
    slack: timedelta,
) -> str | None:
    """The pass's line on the days off it holds: for each, the districts under a winter alert and
    those whose class is known. ``None``: it holds none."""
    parts: list[str] = []
    for key in sorted(kept):
        found = classes_on(
            kept, date.fromisoformat(key), content=content, zones=zones, window=window, slack=slack
        )
        known = [weather for weather in found if weather is not None]
        alerts = sum(1 for weather in known if int(weather) in day_after.WINTER)
        parts.append(f"{key}: {alerts:,} under a winter alert of {len(known):,} known")
    if not parts:
        return None
    return f"predict: days off: {'; '.join(parts)} (of {len(zones):,} districts)"
