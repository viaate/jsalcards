"""A SYNTHETIC storm world for the storm report tests: made-up schools, districts, cities and
a state outline, with closings and predictions files in the published shapes. Nothing here
is a fact about any real place, school or district (district names are placeholders)."""

import math
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import numpy as np
from shapely.geometry import box

from snowlight.directory.points import NO_DISTRICT, Points
from snowlight.social.picture import Directory
from snowlight.social.storm import Area, City, areas

STATE = "18"
STATE_NAME = "Indiana"
TOWN = City(5, "Testville", 41.0, -85.0)
"""The metro's city point (made up)."""
FAR = (38.6, -86.6)
"""Where the state's schools outside the metro sit (over 100 miles from the city)."""
OHIO = "39"
SHAPES = ((STATE_NAME, box(-88.1, 37.8, -84.8, 41.8)), ("Ohio", box(-84.8, 38.4, -80.5, 41.9)))
"""The outlines a city's state is read from (rough boxes that meet at one line)."""
ZONE = "America/New_York"


def ring(
    lat: float, lon: float, count: int, radius_miles: float, turn: int = 0
) -> list[tuple[float, float]]:
    """``count`` points on a circle (inside the 25-mile metro circle when the radius is under
    it)."""
    out = []
    for i in range(count):
        angle = 2 * math.pi * (i + turn / 7) / max(count, 1)
        out.append(
            (
                lat + radius_miles / 69.0 * math.sin(angle),
                lon + radius_miles / (69.0 * math.cos(math.radians(lat))) * math.cos(angle),
            )
        )
    return out


@dataclass
class World:
    """Schools with their ids, places, districts and kind flags, built in order."""

    ids: list[str] = field(default_factory=list)
    places: list[tuple[float, float]] = field(default_factory=list)
    owners: list[int] = field(default_factory=list)
    kinds: list[int] = field(default_factory=list)
    district_ids: list[str] = field(default_factory=list)
    district_names: list[str] = field(default_factory=list)
    zones: dict[int, str] = field(default_factory=dict)
    generated_on: str = "2026-11-29"

    def district(self, name: str, state: str = STATE, zone: str = ZONE) -> int:
        index = len(self.district_ids)
        self.district_ids.append(f"{state}{index:05d}")
        self.district_names.append(name)
        self.zones[index] = zone
        return index

    def schools(
        self,
        places: list[tuple[float, float]],
        district: int | None,
        state: str = STATE,
        kind: int = 0,
    ) -> list[int]:
        made = []
        for lat, lon in places:
            index = len(self.ids)
            if district is None:
                self.ids.append(f"A{index:07d}")
                self.owners.append(NO_DISTRICT)
                self.kinds.append(kind | 1)
            else:
                self.ids.append(f"{state}{district:05d}{index:05d}")
                self.owners.append(district)
                self.kinds.append(kind)
            self.places.append((lat, lon))
            made.append(index)
        return made

    def directory(self) -> Directory:
        points = Points(
            lon_e6=np.asarray([round(lon * 1e6) for _, lon in self.places], dtype=np.int32),
            lat_e6=np.asarray([round(lat * 1e6) for lat, _ in self.places], dtype=np.int32),
            district=np.asarray(self.owners, dtype=np.uint32),
            kind=np.asarray(self.kinds, dtype=np.uint8),
            district_count=len(self.district_ids),
        )
        return Directory(
            self.generated_on,
            tuple(self.ids),
            tuple(self.district_ids),
            points,
            tuple(self.district_names),
        )

    def stamp(self) -> dict[str, object]:
        return {
            "generated_on": self.generated_on,
            "schools": len(self.ids),
            "districts": len(self.district_ids),
        }

    def areas(self, cities: tuple[City, ...] = (TOWN,)) -> tuple[Area, ...]:
        return areas(self.directory(), cities, SHAPES)

    def predictions(
        self,
        days: tuple[date, date],
        generated_at: str,
        entries: dict[int, list[dict[str, Any]]] | None = None,
    ) -> dict[str, Any]:
        """The predictions file the page is served: every district's clock (and its entries,
        no threat unless given), every private school in Eastern time."""
        private = [i for i, owner in enumerate(self.owners) if owner == NO_DISTRICT]
        return {
            "schema_version": 1,
            "generated_at": generated_at,
            "directory": self.stamp(),
            "days": [day.isoformat() for day in days],
            "districts": [
                {
                    "district": index,
                    "time_zone": zone,
                    "days": (entries or {}).get(index, [{"state": "no_threat"}] * 2),
                }
                for index, zone in self.zones.items()
            ],
            "zones": [ZONE],
            "outlooks": [{"state": "no_threat"}],
            "schools": [{"school": school, "zone": 0, "days": [0, 0]} for school in private],
        }


def forecast(
    alert: str | None = None, weather: str | None = None, kind: str = "class"
) -> dict[str, Any]:
    """A district's forecast entry the page reads, whose base names ``alert`` and ``weather``."""
    base: dict[str, Any] = {"kind": kind, "points": 10, "alert": alert}
    if weather is not None:
        base["weather"] = weather
    return {
        "state": "forecast",
        "p_no_school": 0.2,
        "p_delay": 0.1,
        "reasons": [],
        "why": {"base": base},
    }


def closings(
    world: World,
    days: dict[date, dict[int, int]],
    generated_at: str,
    *,
    reasons: dict[int, int] | None = None,
    manual: set[int] | None = None,
) -> dict[str, Any]:
    """A closings file in the published shape: per day, each school's status (0 closed, 1
    delayed, 2 remote, 3 early dismissal), its reason code if any and the hand-set rows."""
    out = []
    for day, rows in sorted(days.items()):
        gaps, statuses, why, hand = [], [], [], []
        previous = -1
        for position, school in enumerate(sorted(rows)):
            gaps.append(school - previous - 1)
            previous = school
            statuses.append(rows[school])
            why.append((reasons or {}).get(school))
            if school in (manual or set()):
                hand.append(position)
        out.append(
            {
                "day": day.isoformat(),
                "gaps": gaps,
                "statuses": statuses,
                "reasons": why,
                "manual": hand,
                "announced": [None] * len(gaps),
                "shifts": [None] * len(gaps),
                "clocks": [None] * len(gaps),
                "details": [],
            }
        )
    return {"generated_at": generated_at, "directory": world.stamp(), "days": out}


@dataclass
class Storm:
    """The cadence world: one state of 400 public schools with a metro of 200 (and 20 private
    schools in the metro), in districts of made-up names."""

    world: World
    metro: list[int]
    rest: list[int]
    private: list[int]
    big: int
    """A metro district of 20 schools."""


def storm_world() -> Storm:
    world = World()
    metro: list[int] = []
    big = world.district("<District A> Community Schools")
    metro += world.schools(ring(TOWN.lat, TOWN.lon, 20, 4.0), big)
    for n in range(9):
        index = world.district(f"<District M{n}> Schools")
        metro += world.schools(ring(TOWN.lat, TOWN.lon, 20, 6.0 + n, turn=n), index)
    rest: list[int] = []
    for n in range(10):
        index = world.district(f"<District R{n}> Schools")
        rest += world.schools(ring(FAR[0], FAR[1], 20, 3.0 + n, turn=n), index)
    private = world.schools(ring(TOWN.lat, TOWN.lon, 20, 8.5), None)
    return Storm(world, metro, rest, private, big)
