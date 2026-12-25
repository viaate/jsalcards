"""The forecast high of a school day right after a winter closing (``model.day_after_high``,
:mod:`snowlight.predict.after_high`).

One small read of its own, made only when some district is right after a closing: the National
Weather Service's grid of each day's high (``maxt``, :attr:`snowlight.predict.ndfd.Element.HIGH`),
one message of about 1 MB a day of forecast. It never holds a pass up and never touches the snow
forecast's read:

* its own time, at most :data:`HIGH_SECONDS` a pass (:class:`HighReader`), and its own listing;
* a file that does not read gives way to the one before it (:data:`TRIES` files at most);
* a district with no high this pass keeps the last one this process read for the same day, then the
  one in the last published file (:mod:`snowlight.predict.serve`), and with neither the chance says
  it was not read. A high not read is never taken as a warm or a cold one.

**When**: the snow forecast's rule (:func:`snowlight.predict.forecast_live.snapshot_at`): the
newest file before 9 PM the evening before on the district's clock, and from then on the one of
9 PM, the hour the rule was fit at. A file counts 10 minutes after its stamp and for 3 hours.

**What**: the high of 7 AM to 7 PM Eastern standard time (12Z to 00Z), whole degrees F. A district's
is the high at least half its deciding schools reach, that high or colder, as its 7 AM feel is
read. A school off the grid (Alaska, Hawaii) or with no value counts as not reaching any, so where
half the schools have none the district has none.
"""

from collections.abc import Callable, Collection, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Final

import numpy as np

from snowlight.predict import forecast_history as history
from snowlight.predict import forecast_live, ndfd
from snowlight.predict.forecast_values import Highs
from snowlight.predict.ndfd import Element, Floats, Listed
from snowlight.predict.outlook_live import Budget

if TYPE_CHECKING:
    from snowlight.predict.serve import ServeModel

HIGH_SECONDS: Final = 15.0
"""The most a pass spends on the highs. A new file takes about 2 seconds (two listings, the head
and one message); a pass with every file read already, the listings alone."""
TRIES: Final = 2
"""The files tried for one zone's day: the newest that counts, then the one before it."""
FILES_KEPT: Final = 16
"""The files' values kept for a day between passes. Two files come an hour, so from the East's 9 PM
file to the one of Hawaii's 9 PM, after which no newer one is read for that day, are 11; the rest
are to spare. With fewer the East's file would be dropped and read again on every pass."""
SANE: Final = (-70.0, 135.0)
"""Degrees F outside these are not a high: such a district has none."""

type ReadHighs = Callable[["ServeModel", Mapping[date, Collection[int]], datetime], Highs]
"""Reads the highs of the districts wanted on each day, at a pass's moment."""


def files_at(listed: Iterable[Listed], at: datetime) -> list[Listed]:
    """The files that count at ``at`` (as a run does, :func:`snowlight.predict.ndfd.newest_run`),
    newest first."""
    usable = [
        item
        for item in listed
        if item.stamp + ndfd.RUN_DELAY <= at
        and at - item.stamp <= ndfd.MAX_AGE
        and (item.last_modified is None or item.last_modified <= at)
    ]
    return sorted(usable, key=lambda item: item.stamp, reverse=True)


def read_file(listed: Listed, day: date, where: ndfd.Cells, opener: history.Opener) -> Floats:
    """``day``'s high at every cell from one file (degrees F; NaN: no value there).

    Raises:
        ndfd.NdfdError: the file does not read, is not the one its name says or has no high of
            the day.
    """
    read = opener(listed)
    head = None
    for found in ndfd.walk(read):
        if not ndfd.reference_ok(found.reference, listed.stamp):
            raise ndfd.NdfdError(
                f"{listed.element.value} reference {found.reference:%Y-%m-%d %H:%M}Z, "
                f"file {listed.stamp:%Y-%m-%d %H:%M}Z"
            )
        head = ndfd.high_head([found], day)
        if head is not None or found.end.date() > day + timedelta(days=1):
            break
    if head is None:
        raise ndfd.NdfdError(f"no high of {day} in the file of {listed.stamp:%Y-%m-%d %H:%M}Z")
    grid = ndfd.decode(ndfd.message(read, head), head)
    return ndfd.fahrenheit(ndfd.sample(grid.values, where))


def district_highs(values: Floats, group: history.ZoneGroup, share: float) -> dict[int, int]:
    """Each district's high (district index of :class:`~snowlight.predict.forecast_history.
    Schools`) from the schools' values: the module's rule. A district without one is left out."""
    mine = values[group.schools]
    half = ndfd.group_half(
        np.where(np.isnan(mine), np.inf, mine), group.groups, share, coldest=True
    )
    low, high = SANE
    return {
        int(k): round(float(value))
        for k, value in zip(group.groups.ids, half, strict=True)
        if low <= float(value) <= high
    }


@dataclass(slots=True)
class _Placed:
    """The deployed schools as the reader uses them, built once per directory."""

    schools: history.Schools
    index_of: dict[str, int]
    where: ndfd.Cells
    groups: list[history.ZoneGroup]


@dataclass(slots=True)
class HighReader:
    """Reads the highs a pass wants (:data:`ReadHighs`). ``get`` fetches a listing and ``opener``
    opens a file, both inside ``budget``, which starts with each pass."""

    get: Callable[[str], bytes]
    opener: history.Opener
    share: float
    budget: Budget
    _placed: dict[object, _Placed] = field(default_factory=dict)
    _values: dict[tuple[date, datetime], Floats] = field(default_factory=dict)
    """Every deciding school's high by day and file, so a file is read once."""
    _last: dict[date, dict[int, int]] = field(default_factory=dict)
    """The last high read for each district and day."""

    def __call__(
        self, model: "ServeModel", wanted: Mapping[date, Collection[int]], now: datetime
    ) -> Highs:
        """The highs of ``wanted``'s districts (directory positions) on each day: what this pass
        read, over what the last ones did. Nothing wanted reads nothing."""
        days = {day: set(rows) for day, rows in sorted(wanted.items()) if rows}
        for old in [day for day in self._last if day not in days]:
            del self._last[old]
        for key in [key for key in self._values if key[0] not in days]:
            del self._values[key]
        if not days:
            return Highs()
        placed = self._place(model)
        self.budget.start()
        listings: dict[date, list[Listed] | ndfd.NdfdError] = {}
        failures: dict[tuple[date, str], list[str]] = {}
        for day, rows in days.items():
            known = self._last.setdefault(day, {})
            for group in placed.groups:
                positions = {
                    int(k): index
                    for k in group.groups.ids
                    if (index := placed.index_of.get(placed.schools.districts[int(k)])) in rows
                }
                at = forecast_live.snapshot_at(day, group.zone, now)
                if not positions or not forecast_live.readable(day, at):
                    continue
                try:
                    values = self._read(self._listed(listings, day), day, at, placed.where)
                except ndfd.NdfdError as error:
                    failures.setdefault((day, str(error)), []).append(group.zone)
                    continue
                found = district_highs(values, group, self.share)
                known.update({positions[k]: high for k, high in found.items() if k in positions})
            self._prune(day)
        return Highs(
            {day: dict(self._last[day]) for day in days},
            tuple(
                f"{day} {', '.join(zones)}: the day's high was not read: {cause}"
                for (day, cause), zones in failures.items()
            ),
        )

    def _place(self, model: "ServeModel") -> _Placed:
        stamp = model.directory.stamp
        if stamp not in self._placed:
            # Another directory's positions are other districts.
            self._placed.clear()
            self._values.clear()
            self._last.clear()
            schools = history.deciding_schools(model.directory, model.artifact)
            self._placed[stamp] = _Placed(
                schools,
                {leaid: i for i, leaid in enumerate(model.directory.district_ids)},
                ndfd.cells(schools.lat, schools.lon),
                history.zone_groups(schools),
            )
        return self._placed[stamp]

    def _listed(
        self, listings: dict[date, list[Listed] | ndfd.NdfdError], day: date
    ) -> list[Listed]:
        """The files of UTC days ``day - 1`` and ``day``, each listed once a pass."""
        found: list[Listed] = []
        for listed_day in (day - timedelta(days=1), day):
            known = listings.get(listed_day)
            if known is None:
                try:
                    known = history.list_element(self.get, Element.HIGH, listed_day)
                except ndfd.NdfdError as error:
                    known = error
                listings[listed_day] = known
            if isinstance(known, ndfd.NdfdError):
                raise known
            found.extend(known)
        return found

    def _read(self, listed: list[Listed], day: date, at: datetime, where: ndfd.Cells) -> Floats:
        """The values of the newest file that counts at ``at`` and reads.

        Raises:
            ndfd.NdfdError: none does (the first one's cause).
        """
        cause: ndfd.NdfdError | None = None
        for item in files_at(listed, at)[:TRIES]:
            key = (day, item.stamp)
            if key not in self._values:
                try:
                    values = read_file(item, day, where, self.opener)
                except ndfd.NdfdError as error:
                    cause = cause or error
                    continue
                self._values[key] = values.astype(np.float32)
            return np.asarray(self._values[key], dtype=np.float64)
        raise cause or ndfd.NdfdError("no file counts")

    def _prune(self, day: date) -> None:
        kept = sorted((key for key in self._values if key[0] == day), reverse=True)
        for key in kept[FILES_KEPT:]:
            del self._values[key]
