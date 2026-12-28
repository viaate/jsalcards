"""Every source, Kansas City's first. A source with `on = False` is asked only with --also."""

from __future__ import annotations

from collections.abc import Iterable

from road_reports.sources.base import Source
from road_reports.sources.east import Maryland, Pennsylvania
from road_reports.sources.iowa import Iowa
from road_reports.sources.kansas_city import LeesSummit, Olathe, OldSnowCalls, SnowCalls
from road_reports.sources.midwest import Midwest, MidwestHeld
from road_reports.sources.modot import ModotFresh, ModotTable
from road_reports.sources.stations import KansasPavement, NewEngland
from road_reports.sources.west import NewMexico, Oklahoma, Oregon

ALL: tuple[Source, ...] = (
    Midwest(),
    LeesSummit(),
    KansasPavement(),
    SnowCalls(),
    OldSnowCalls(),
    Iowa(),
    NewMexico(),
    Oregon(),
    NewEngland(),
    ModotFresh(),
    ModotTable(),
    Olathe(),
    MidwestHeld(),
    Oklahoma(),
    Maryland(),
    Pennsylvania(),
)
BY_NAME = {source.name: source for source in ALL}


def chosen(only: Iterable[str] = (), also: Iterable[str] = ()) -> list[Source]:
    """The sources to ask: those switched on (or `only` some), and `also` some that are off."""
    only, also = list(only), list(also)
    unknown = [name for name in [*only, *also] if name not in BY_NAME]
    if unknown:
        raise ValueError(
            f"no source is called {', '.join(unknown)}. There are: {', '.join(BY_NAME)}"
        )
    return [
        source
        for source in ALL
        if source.name in also or (source.name in only if only else source.on)
    ]
