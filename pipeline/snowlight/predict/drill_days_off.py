"""``snowlight predict drill --day``: a storm over days off through the real pass (serves nothing).

The drill's nine stories (:mod:`snowlight.predict.drill`) keep to three school days in a row. This
one asks the other question: a storm comes and goes over the days off just before a school day
(:data:`MOST_DAYS` of them at most), and no alert is out that evening or the next morning. Real
districts of the committed model on made-up points take a winter weather advisory (half of
Missouri's) or a winter storm warning (the rest, and another state's), from 6 AM on the first day
off to 5 PM on the last. The real loop and pass run on a faked clock from the day before the storm
to the first morning back, publishing to a host in memory, twice: with the record of the days off
(``model.days_off``) switched off and on, whichever the config has. No snow is forecast, so what
moves the chance is the storm that is over, or nothing.
"""

import contextlib
import dataclasses
import io
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from datetime import time as dtime
from pathlib import Path
from typing import Final

import numpy as np

from snowlight.predict import anchor_labels, drill, forecast_history, ndfd
from snowlight.predict.artifact import ModelArtifact
from snowlight.predict.calendar import is_school_day
from snowlight.predict.config import PredictConfig
from snowlight.predict.days_off import is_day_off
from snowlight.predict.exposure import Exposure
from snowlight.predict.publish import Mode, State
from snowlight.schemas.predictions import Forecast, PredictionsFile

MOST_DAYS: Final = 3
"""The most days off in a row the storm is out over: a weekend and one holiday, the most the
record counts before a school day (:func:`snowlight.predict.day_after.days_off_before`). Before a
longer break's first day back it is out over the break's last days."""
STORIES: Final = (
    drill.Story("off_advisory", "", "MO", 4),
    drill.Story("off_warning", "", "MO", 4),
    drill.Story("off_outside", "", "KS", 4),
)
"""Missouri under an advisory, Missouri under a warning, and Kansas, which has no record of its
own, under a warning."""
PRODUCT: Final[Mapping[str, tuple[str, str]]] = {
    "off_advisory": ("WW.Y", "Winter Weather Advisory"),
    "off_warning": ("WS.W", "Winter Storm Warning"),
    "off_outside": ("WS.W", "Winter Storm Warning"),
}
NAMES: Final[Mapping[str, str]] = {
    "off_advisory": "Missouri, an advisory",
    "off_warning": "Missouri, a warning",
    "off_outside": "Kansas, a warning",
}
FROM: Final = dtime(6)
UNTIL: Final = dtime(17)
"""The storm's hours: from 6 AM on the first day off to 5 PM on the last, over an hour before the
first morning back begins to count (6 PM the evening before)."""
READS: Final = ((-1, dtime(20)), (0, dtime(5)), (0, dtime(6, 30)))
"""When the chance is read: 8 PM the evening before, 5 AM and 6:30 AM, on the district's clock."""


def storm_days(day: date) -> tuple[date, ...]:
    """The days off just before ``day`` the storm is out over (:data:`MOST_DAYS` at most).

    Raises:
        ValueError: ``day`` is not a school day, or no day off is just before it.
    """
    if not is_school_day(day):
        raise ValueError(f"{day} is not a school day")
    found: list[date] = []
    before = day - timedelta(days=1)
    while is_day_off(before) and len(found) < MOST_DAYS:
        found.append(before)
        before -= timedelta(days=1)
    if not found:
        raise ValueError(f"no day off is just before {day}")
    return tuple(reversed(found))


def switched(config: PredictConfig, *, on: bool) -> PredictConfig:
    """``config`` with every state's record of the days off switched on or off."""
    records = {
        state: record.model_copy(update={"serve": "on" if on else "off"})
        for state, record in config.model.days_off.items()
    }
    return config.model_copy(
        update={"model": config.model.model_copy(update={"days_off": records})}
    )


def picks(committed: ModelArtifact, exposure: Exposure) -> dict[str, tuple[str, ...]]:
    """Each story's districts, by the drill's rule (:func:`snowlight.predict.drill.pick`):
    Missouri's take turns between its two stories, so no district is in both."""
    missouri = drill.pick(committed, exposure, dataclasses.replace(STORIES[0], count=8))
    return {
        "off_advisory": missouri[::2],
        "off_warning": missouri[1::2],
        "off_outside": drill.pick(committed, exposure, STORIES[2]),
    }


@dataclass(frozen=True)
class DaysOffStory:
    """The two runs' chances: of each story's districts at each of :data:`READS`, in whole
    percent, with the switch off and on (``None``: no chance in the file held then)."""

    day: date
    storm: tuple[date, ...]
    chances: Mapping[tuple[str, bool], tuple[tuple[int | None, ...], ...]]
    passes: int
    dark: int
    out: tuple[str, ...]

    def lines(self) -> list[str]:
        """The story in words: a line for each group, its chances switched off and on."""
        first, last = self.storm[0], self.storm[-1]
        over = f"{first:%a %b} {first.day}"
        if last != first:
            over += f" to {last:%a %b} {last.day}"
        found = [
            f"predict drill: a storm over {over}, {last.year}, and none after: the chance for"
            f" {self.day:%a %b} {self.day.day} at 8 PM the evening before, 5 AM and 6:30 AM"
        ]
        for story in STORIES:
            off, on = (
                ", ".join(span(at) for at in self.chances[(story.key, serve)])
                for serve in (False, True)
            )
            found.append(f"  {NAMES[story.key]:<22} switched off: {off}; switched on: {on}")
        found.append(f"  {self.passes} passes, {self.dark} dark")
        return found


def span(values: Sequence[int | None]) -> str:
    known = sorted({value for value in values if value is not None})
    if not known:
        return "no chance"
    return f"{known[0]}%" if len(known) == 1 else f"{known[0]}% to {known[-1]}%"


def _products(
    storm: Sequence[date], zone_of: Mapping[str, str], tz_of: Mapping[str, str]
) -> tuple[drill.Product, ...]:
    """One product a story, sent at 3 PM the day before the storm."""
    found: list[drill.Product] = []
    for number, story in enumerate(STORIES, start=1):
        code, event = PRODUCT[story.key]
        zone = tz_of[story.key]
        on, end = drill.local(zone, storm[0], FROM), drill.local(zone, storm[-1], UNTIL)
        sent = drill.local(zone, storm[0] - timedelta(days=1), dtime(15))
        strings = (drill.vtec("NEW", code, number, on, end),)
        found.append(drill.Product(sent, strings, story.key, zone_of[story.key], event, on, end))
    return tuple(found)


def _no_snow(schools: forecast_history.Schools, _index: Mapping[str, int]) -> drill.ReadRun:
    """A run reader with no snow and no ice anywhere, at 25 F."""
    nothing = np.zeros(len(schools.district), dtype=np.float64)
    zones = sorted(set(schools.zone_of_district))

    def reader(run: ndfd.Run, day: date) -> forecast_history.RunValues:
        amounts = dict.fromkeys(ndfd.window_ends(day), nothing)
        feels = {ndfd.bus_time(day, zone): np.full_like(nothing, drill.FEELS) for zone in zones}
        return forecast_history.RunValues(run, amounts, amounts, feels)

    return reader


def run(
    config: PredictConfig,
    committed: ModelArtifact,
    exposure: Exposure,
    labels: Path,
    day: date,
) -> DaysOffStory:
    """The story of ``day`` (see the module), with the switch off, then on. ``labels``: the live
    label record's folder, as the nine stories read it.

    Raises:
        ValueError: ``day`` is not a school day, or no day off is just before it.
    """
    from snowlight.predict import cli  # noqa: PLC0415 - cli imports the drill at its top

    storm = storm_days(day)
    world = drill.build_world(
        committed,
        exposure,
        STORIES,
        picks(committed, exposure),
        lambda zone_of, tz_of: _products(storm, zone_of, tz_of),
    )
    chances: dict[tuple[str, bool], tuple[tuple[int | None, ...], ...]] = {}
    lines: list[str] = []
    dark = 0
    for serve in (False, True):
        used = switched(config, on=serve)
        anchor = anchor_labels.serving_anchor(used, committed, folder=labels)
        clock = drill.FakeClock(
            datetime.combine(storm[0] - timedelta(days=1), dtime(21), tzinfo=UTC)
        )
        until = datetime.combine(day, dtime(13), tzinfo=UTC)
        host = drill.DrillHost(clock.now)
        alerts, history = drill.feeds(world.products, clock.now)
        found = cli.Pass(
            config=used,
            mode=Mode.ON,
            host=host,
            directory=lambda: world.directory,
            alerts=alerts,
            ugcs=drill._ugcs(world.areas),
            zone_fallback=lambda _lon, _lat: None,
            model=lambda: committed,
            state=State(),
            anchor=drill.story_anchor(anchor) if anchor is not None else None,
            now=clock.now,
            history=history,
            forecast=drill.adjust_reader(used, _no_snow),
        )
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            dark += cli.loop(found, until, cli.Loop(clock.now, clock.sleep), lambda _state: None)
        lines += out.getvalue().splitlines()
        for story in STORIES:
            zone, group = world.tz_of[story.key], world.of(story.key)
            chances[(story.key, serve)] = tuple(
                read_at(host, drill.local(zone, day + timedelta(days=ahead), at), day, group)
                for ahead, at in READS
            )
    passes = sum(1 for line in lines if line.startswith("predict: pass "))
    return DaysOffStory(day, storm, chances, passes, dark, tuple(lines))


def read_at(
    host: drill.DrillHost, at: datetime, day: date, group: Sequence[int]
) -> tuple[int | None, ...]:
    """The group's chances for ``day`` in the file the host held at ``at``, in whole percent."""
    data = host.held_at(drill.LATEST, at)
    if data is None:
        return (None,) * len(group)
    file = PredictionsFile.from_json_bytes(data)
    if day not in file.days:
        return (None,) * len(group)
    d = file.days.index(day)
    found = [file.districts[i].days[d] for i in group]
    return tuple(
        drill.percent(item.p_no_school) if isinstance(item, Forecast) else None for item in found
    )
