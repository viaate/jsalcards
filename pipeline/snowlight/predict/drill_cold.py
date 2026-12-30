"""``snowlight predict drill --cold``: a very cold morning with no cold warning out, through the
real pass (serves nothing).

The drill's nine stories (:mod:`snowlight.predict.drill`) are of a storm. This one is of cold
alone: Tuesday (:data:`snowlight.predict.drill.DAY`) is forecast to feel like :data:`FELT` at 7 AM
at real districts of the committed model on made-up points, from the first run on. No warning ever
comes. At 9 PM on Monday a cold weather advisory comes out for each group but one. The real loop
and pass run on a faked clock from Monday morning to Tuesday morning, publishing to a host in
memory, twice: with ``cold_morning`` switched off and on, whichever the config has. No snow is
forecast, so what moves the chance is the cold, or nothing.
"""

import contextlib
import io
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from datetime import time as dtime
from pathlib import Path
from typing import Final

import numpy as np

from snowlight.predict import anchor_labels, drill, forecast_history, ndfd
from snowlight.predict.artifact import ModelArtifact
from snowlight.predict.config import PredictConfig
from snowlight.predict.drill_days_off import read_at, span
from snowlight.predict.exposure import Exposure
from snowlight.predict.publish import Mode, State

FELT: Final = -14.0
"""How cold Tuesday feels at 7 AM, degrees F (every other day is as mild as the nine stories')."""
STORIES: Final = (
    drill.Story("cold_rare", "", "PA", 4),
    drill.Story("cold_none", "", "VA", 4),
    drill.Story("cold_ohio", "", "OH", 4),
    drill.Story("cold_often", "", "ND", 4),
)
NAMES: Final[Mapping[str, str]] = {
    "cold_rare": "Pennsylvania, an advisory",
    "cold_none": "Virginia, no advisory",
    "cold_ohio": "Ohio, an advisory",
    "cold_often": "North Dakota, an advisory",
}
NO_ADVISORY: Final = "cold_none"
SENT: Final = dtime(21)
"""When the advisories come out on Monday, on each group's clock, for 3 AM to 10 AM on Tuesday."""
READS: Final = ((-1, dtime(20)), (-1, dtime(21, 30)), (0, dtime(6, 30)))
"""When the chance is read: 8 PM and 9:30 PM the evening before, and 6:30 AM."""


def switched(config: PredictConfig, *, on: bool) -> PredictConfig:
    """``config`` with ``cold_morning`` switched on or off.

    Raises:
        ValueError: the config has no such block.
    """
    if config.cold_morning is None:
        raise ValueError("the config has no cold_morning")
    turned = config.cold_morning.model_copy(update={"serve": "on" if on else "off"})
    return config.model_copy(update={"cold_morning": turned})


@dataclass(frozen=True)
class ColdStory:
    """The two runs' chances of Tuesday: of each story's districts at each of :data:`READS`, in
    whole percent, with the switch off and on (``None``: no chance in the file held then)."""

    chances: Mapping[tuple[str, bool], tuple[tuple[int | None, ...], ...]]
    passes: int
    dark: int
    out: tuple[str, ...]

    def lines(self) -> list[str]:
        """The story in words: a line for each group, its chances switched off and on."""
        found = [
            f"predict drill: {drill.DAY:%a %b} {drill.DAY.day}, {drill.DAY.year} feels like"
            f" {FELT:.0f} F at 7 AM with no cold warning, an advisory out from 9 PM: the chance at"
            " 8 PM, 9:30 PM and 6:30 AM"
        ]
        for story in STORIES:
            off, on = (
                ", ".join(span(at) for at in self.chances[(story.key, serve)])
                for serve in (False, True)
            )
            found.append(f"  {NAMES[story.key]:<26} switched off: {off}; switched on: {on}")
        found.append(f"  {self.passes} passes, {self.dark} dark")
        return found


def _products(zone_of: Mapping[str, str], tz_of: Mapping[str, str]) -> tuple[drill.Product, ...]:
    """One cold weather advisory for each group that gets one, in the order they were sent."""
    found: list[drill.Product] = []
    for number, story in enumerate(STORIES, start=1):
        if story.key == NO_ADVISORY:
            continue
        zone = tz_of[story.key]
        on, end = (drill.local(zone, drill.DAY, dtime(hour)) for hour in (3, 10))
        found.append(
            drill.Product(
                drill.local(zone, drill.DAY - timedelta(days=1), SENT),
                (drill.vtec("NEW", "CW.Y", number, on, end),),
                story.key, zone_of[story.key], "Cold Weather Advisory", on, end,
            )
        )  # fmt: skip
    return tuple(sorted(found, key=lambda product: product.sent))


def _cold(schools: forecast_history.Schools, _index: Mapping[str, int]) -> drill.ReadRun:
    """A run reader with no snow and no ice anywhere, :data:`FELT` on Tuesday at 7 AM."""
    nothing = np.zeros(len(schools.district), dtype=np.float64)
    zones = sorted(set(schools.zone_of_district))

    def reader(run: ndfd.Run, day: date) -> forecast_history.RunValues:
        amounts = dict.fromkeys(ndfd.window_ends(day), nothing)
        felt = np.full_like(nothing, FELT if day == drill.DAY else drill.FEELS)
        feels = {ndfd.bus_time(day, zone): felt for zone in zones}
        return forecast_history.RunValues(run, amounts, amounts, feels)

    return reader


def run(
    config: PredictConfig, committed: ModelArtifact, exposure: Exposure, labels: Path
) -> ColdStory:
    """The story (see the module), with the switch off, then on. ``labels``: the live label record's
    folder, as the nine stories read it."""
    from snowlight.predict import cli  # noqa: PLC0415 - cli imports the drill at its top

    chosen = {story.key: drill.pick(committed, exposure, story) for story in STORIES}
    world = drill.build_world(committed, exposure, STORIES, chosen, _products)
    chances: dict[tuple[str, bool], tuple[tuple[int | None, ...], ...]] = {}
    lines: list[str] = []
    dark = 0
    for serve in (False, True):
        used = switched(config, on=serve)
        anchor = anchor_labels.serving_anchor(used, committed, folder=labels)
        clock = drill.FakeClock(drill.START)
        until = datetime.combine(drill.DAY, dtime(14), tzinfo=UTC)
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
            forecast=drill.adjust_reader(used, _cold),
        )
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            dark += cli.loop(found, until, cli.Loop(clock.now, clock.sleep), lambda _state: None)
        lines += out.getvalue().splitlines()
        for story in STORIES:
            zone, group = world.tz_of[story.key], world.of(story.key)
            chances[(story.key, serve)] = tuple(
                read_at(
                    host, drill.local(zone, drill.DAY + timedelta(days=ahead), at), drill.DAY, group
                )
                for ahead, at in READS
            )
    passes = sum(1 for line in lines if line.startswith("predict: pass "))
    return ColdStory(chances, passes, dark, tuple(lines))
