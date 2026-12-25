"""The facts of a "get ready" video (docs/video.md): the areas a chance post would tell this
evening, from the same bytes, by the same rules (:func:`snowlight.social.chance.find_chance`),
with what is coming and when.

``web/video/make.ts --kind ready`` fetches the site's public files into a folder and runs::

    python -m snowlight.social.ready --files DIR --root REPO --out ready.json

It writes one JSON object (:class:`Ready`) and exits 0, or writes nothing, says why in one line
and exits :data:`NO_STORY` when there is nothing to tell: a calm evening, a day off, a file that
is old or missing, or no area at the chance a post needs. ``--same ready.json`` reads the files
again, later, and exits :data:`NO_STORY` unless every area of an earlier run still stands word
for word: the video tool asks it once the film is made, and whoever posts asks it again
(``npm run video -- --kind ready --check NOTE.json``).

``--made-up`` tells an evening that never was, over the real directory: a made-up storm around
three cities, for a sample to look at. Its file says so, and nothing marked so is ever posted.
"""

import argparse
import json
import math
import sys
from collections import Counter
from collections.abc import Collection, Mapping, Sequence
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Final, Literal
from zoneinfo import ZoneInfo

import numpy as np
from pydantic import BaseModel, ConfigDict, Field

from snowlight.social.chance import (
    ICE_COUNTS,
    PREDICTIONS_MAX_AGE,
    SNOW_COUNTS,
    WINDOW,
    District,
    Told,
    find_chance,
)
from snowlight.social.content import site_of
from snowlight.social.picture import Directory
from snowlight.social.render import directory_of
from snowlight.social.rules import FactsError, chances_shown, closings_shown, parse_facts
from snowlight.social.storm import anchors, areas, cities_of, state_shapes

NO_STORY: Final = 3
"""The exit code of an evening with no video."""
SHARE: Final = 80
"""What is said of an area's weather holds for at least 80% of its schools counted."""
HEAVY_HOURS: Final = 8
"""The longest span the heaviest snow is told in: a wider one says nothing."""
COLD_COUNTS: Final = 0
"""How cold it must feel at 7 AM, in degrees F, for the cold to be named."""

type Alert = Literal["winter storm warning", "ice storm warning", "blizzard warning"]
type Coming = Literal["snow", "ice", "winter weather"]
type _Json = Mapping[str, object]

_ALERTS: Final[Mapping[str, Alert]] = {
    "winter_storm_warning": "winter storm warning",
    "ice_storm_warning": "ice storm warning",
    "blizzard_warning": "blizzard warning",
}
"""The alerts a video names, each one kind of the National Weather Service's own. An advisory's
class can hold several kinds, so it is not named."""


class Place(BaseModel):
    """One area of the video: a chance story (:class:`~.chance.ChanceStory`) and its weather."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    slot: str
    kind: Literal["s", "m", "d"]
    place: str
    """As the chance post leads with it: "Fort Wayne area, Indiana"."""
    city: str | None
    state: str
    chance: int = Field(ge=50, le=99)
    low: int
    high: int
    outcome: Literal["a snow day", "no school"]
    coming: Coming
    """What is in the forecast, true of at least :data:`SHARE` percent of its schools; "winter
    weather" when neither snow nor ice alone is."""
    cold: bool
    """Whether it feels like :data:`COLD_COUNTS` or colder at 7 AM at as many of them."""
    heavy: tuple[int, int] | None
    """The hours the heaviest snow falls between, on the area's clock (22, 4: 10 PM to 4 AM)."""
    alert: Alert | None
    zone: str
    named: tuple[District, ...]
    schools: tuple[tuple[float, float, int], ...]
    """Each school counted: its longitude, its latitude and its chance."""


class Ready(BaseModel):
    """``ready.json``: all a "get ready" video may say."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    made_up: bool
    day: date
    """The school day: tomorrow in every place."""
    predictions_at: datetime
    closings_at: datetime
    until: datetime
    """The last moment it may be posted: before any place's clock reads 7 PM and while its
    chances are no older than a chance post's may be."""
    places: tuple[Place, ...] = Field(min_length=1, max_length=3)


def _dict(value: object) -> _Json:
    return value if isinstance(value, dict) else {}


def _instant(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value).astimezone(UTC)
    except ValueError:
        return None


def _heavy(entry: _Json, night_from: datetime | None) -> tuple[datetime, datetime] | None:
    """When a district's heaviest snow falls: its night chart's heaviest hours, else the
    chance's own timing line."""
    span = _dict(entry.get("night")).get("heavy")
    if night_from is not None and isinstance(span, list) and len(span) == 2:  # noqa: PLR2004
        first, last = span
        if isinstance(first, int) and isinstance(last, int) and first < last:
            return night_from + timedelta(hours=first), night_from + timedelta(hours=last)
    reasons = _dict(entry.get("why")).get("reasons")
    for line in reasons if isinstance(reasons, list) else []:
        if _dict(line).get("kind") == "timing":
            start, end = _instant(line.get("start")), _instant(line.get("end"))
            if start is not None and end is not None and start < end:
                return start, end
    return None


def night_start(generated_at: datetime, day: date, zone: str) -> datetime:
    """The hour a district's night chart starts at (:class:`~snowlight.schemas.NightSnow`): the
    first whole hour after the file's time, never before 6 PM the evening before."""
    whole = generated_at.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    six = datetime.combine(day - timedelta(days=1), time(18), ZoneInfo(zone)).astimezone(UTC)
    return max(whole, six)


def _number(value: object) -> float | None:
    ok = isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)
    return float(value) if ok else None  # type: ignore[arg-type]


def _icy(why: _Json) -> bool:
    ice = _number(why.get("ice"))
    return _dict(why.get("base")).get("alert") == "ice_storm_warning" or (
        ice is not None and ice >= ICE_COUNTS
    )


def _alert(why: _Json) -> Alert | None:
    """The alert the day's own weather is counted under, out for the district now."""
    base = _dict(why.get("base"))
    if base.get("borrowed") is True or why.get("alert_over") or why.get("alert_out"):
        return None
    alert = base.get("alert")
    return _ALERTS.get(alert) if isinstance(alert, str) else None


def _most(weights: Mapping[int, int], owners: Collection[int]) -> bool:
    """Whether the districts ``owners`` hold at least :data:`SHARE` percent of the schools."""
    return 100 * sum(weights[owner] for owner in owners) >= SHARE * sum(weights.values())


def _hours(spans: Sequence[tuple[datetime, datetime]], zone: str) -> tuple[int, int] | None:
    """The whole hours that hold every span, on ``zone``'s clock; none when they are too far
    apart to say anything."""
    if not spans:
        return None
    first, last = min(a for a, _ in spans), max(b for _, b in spans)
    first = first.replace(minute=0, second=0, microsecond=0)
    if last != last.replace(minute=0, second=0, microsecond=0):
        last = last.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    if last - first > timedelta(hours=HEAVY_HOURS):
        return None
    clock = ZoneInfo(zone)
    return first.astimezone(clock).hour, last.astimezone(clock).hour


def place_of(told: Told, predictions: _Json, directory: Directory) -> Place:
    """A chance story as the video tells it."""
    story = told.story
    points = directory.points
    owners = [int(owner) for owner in points.district[told.schools]]
    weights = Counter(owners)
    days = predictions.get("days")
    column = days.index(story.day.isoformat()) if isinstance(days, list) else 0
    rows = predictions.get("districts")
    entries: dict[int, _Json] = {}
    zones: dict[int, str] = {}
    for row in rows if isinstance(rows, list) else []:
        if row["district"] in weights:
            entries[row["district"]] = row["days"][column]
            zones[row["district"]] = row["time_zone"]
    whys = {owner: _dict(entry.get("why")) for owner, entry in entries.items()}

    snowy = {
        owner
        for owner, why in whys.items()
        if (_number(why.get("snow")) or 0) >= SNOW_COUNTS and not _icy(why)
    }
    icy = {owner for owner, why in whys.items() if _icy(why)}
    coming: Coming = "winter weather"
    if story.weather == "snow" and _most(weights, snowy):
        coming = "snow"
    elif story.weather == "mix" and _most(weights, icy):
        coming = "ice"
    cold = {
        owner
        for owner, why in whys.items()
        if (feels := _number(why.get("feels"))) is not None and feels <= COLD_COUNTS
    }
    charts = predictions.get("night_at") is not None
    heavy = {
        owner: span
        for owner, entry in entries.items()
        if (
            span := _heavy(
                entry,
                night_start(story.predictions_at, story.day, zones[owner]) if charts else None,
            )
        )
        is not None
    }
    alerts = Counter[Alert]()
    for owner, why in whys.items():
        if (alert := _alert(why)) is not None:
            alerts[alert] += weights[owner]
    named = [alert for alert, held in alerts.items() if 100 * held >= SHARE * len(owners)]
    return Place(
        slot=story.slot,
        kind=story.kind,
        place=story.place,
        city=story.city,
        state=story.state,
        chance=story.chance,
        low=story.low,
        high=story.high,
        outcome="a snow day" if story.outcome == "a snow day" else "no school",
        coming=coming,
        cold=_most(weights, cold),
        # Every one of the districts that name hours is inside the hours told.
        heavy=_hours([*heavy.values()], story.zone)
        if coming == "snow" and _most(weights, heavy)
        else None,
        alert=named[0] if named else None,
        zone=story.zone,
        named=story.named,
        schools=tuple(
            (points.lon_e6[school] / 1e6, points.lat_e6[school] / 1e6, int(chance))
            for school, chance in zip(told.schools.tolist(), told.chances.tolist(), strict=True)
        ),
    )


def ready(  # noqa: PLR0913 - the live files, the place and the time
    *,
    predictions: _Json,
    closings: _Json,
    directory: Directory,
    root: Path,
    now: datetime,
    made_up: bool = False,
) -> Ready | None:
    """What a video made at ``now`` may tell, or ``None``.

    Raises:
        PictureError: a live file is malformed.
    """
    cities, shapes = cities_of(root), state_shapes(root)
    found = find_chance(
        predictions=predictions,
        closings=closings,
        directory=directory,
        areas=areas(directory, cities, shapes),
        now=now,
        cities=anchors(cities, shapes),
    )
    # One day in every place, so "tomorrow" is the same day for all of them.
    told = [one for one in found if one.story.day == found[0].story.day]
    if not told:
        return None
    first = told[0].story
    before = first.day - timedelta(days=1)
    ends = [
        datetime.combine(before, WINDOW[1], ZoneInfo(one.story.zone)).astimezone(UTC)
        for one in told
    ]
    return Ready(
        made_up=made_up,
        day=first.day,
        predictions_at=first.predictions_at,
        closings_at=first.closings_at,
        until=min(*ends, first.predictions_at + PREDICTIONS_MAX_AGE),
        places=tuple(place_of(one, predictions, directory) for one in told),
    )


def same(before: Ready, after: Ready | None) -> str | None:
    """Why a video of ``before`` may no longer be posted, now that the files say ``after``, or
    ``None``: every place of it must still be told, with every number and word said the same. The
    glow of single schools may have moved, and the range, unless it is said: it is when one area
    is told alone (web/video/ready-words.ts)."""
    if after is None:
        return "no area is told any more"
    if after.day != before.day:
        return "it is for another day"
    alone = len(before.places) == 1 and before.places[0].kind != "d"
    quiet = {"schools"} if alone else {"schools", "low", "high"}
    now = {place.slot: place.model_dump(exclude=quiet) for place in after.places}
    for place in before.places:
        if now.get(place.slot) != place.model_dump(exclude=quiet):
            return f"{place.place} has changed"
    return None


# -- a made-up evening ------------------------------------------------------------------------

MADE_UP_NOW: Final = datetime(2027, 1, 20, 22, 10, tzinfo=UTC)
"""A Wednesday, 5:10 PM Eastern, far from any break."""
_STORMS: Final = (
    (41.08, -85.14, 74, 1.1, "winter_storm_warning", 8.0),
    (43.05, -76.15, 66, 1.0, "winter_storm_warning", 10.0),
    (42.96, -85.66, 58, 0.9, "winter_storm_warning", 6.0),
)
"""Where each made-up storm is (Fort Wayne, Syracuse, Grand Rapids), the chance at its middle,
how fast it falls with the miles, the alert and the snow."""


def made_up_files(directory: Directory) -> tuple[dict[str, object], dict[str, object]]:
    """A predictions and a closings file of an evening that never was, over ``directory``."""
    lon = directory.points.lon_e6 / 1e6
    lat = directory.points.lat_e6 / 1e6
    owner = directory.points.district.astype(np.int64)
    size = len(directory.district_ids)
    public = owner < size
    count = np.maximum(np.bincount(owner[public], minlength=size), 1)
    mid_lon = np.bincount(owner[public], lon[public], size) / count
    mid_lat = np.bincount(owner[public], lat[public], size) / count
    at = (MADE_UP_NOW - timedelta(minutes=6)).strftime("%Y-%m-%dT%H:%M:%SZ")
    today = MADE_UP_NOW.date()
    calm: dict[str, object] = {"state": "no_threat"}
    rows = []
    for index in range(size):
        entry: dict[str, object] = calm
        for lat0, lon0, top, fall, alert, snow in _STORMS:
            miles = 69 * math.hypot(
                mid_lat[index] - lat0, (mid_lon[index] - lon0) * math.cos(math.radians(lat0))
            )
            chance = round(top - fall * miles + index % 7)
            if chance < 5 or miles > 70:  # noqa: PLR2004 - the storm's edge
                continue
            why: dict[str, object] = {
                "base": {"kind": "class", "points": 40, "alert": alert},
                "reasons": [
                    {
                        "kind": "timing",
                        "points": 4,
                        "start": f"{today + timedelta(days=1)}T07:00:00Z",
                        "end": f"{today + timedelta(days=1)}T11:00:00Z",
                    }
                ],
                "snow": snow,
            }
            entry = {
                "state": "forecast",
                "p_no_school": min(99, chance) / 100,
                "p_delay": 0.1,
                "reasons": [0],
                "why": why,
            }
            break
        zone = "America/New_York" if mid_lon[index] > -86.5 else "America/Chicago"  # noqa: PLR2004
        rows.append({"district": index, "time_zone": zone, "days": [calm, entry]})
    predictions: dict[str, object] = {
        "schema_version": 1,
        "generated_at": at,
        "directory": directory.stamp(),
        "days": [today.isoformat(), (today + timedelta(days=1)).isoformat()],
        "districts": rows,
        "zones": ["America/New_York"],
        "outlooks": [calm],
        "schools": [],
    }
    closings: dict[str, object] = {"generated_at": at, "directory": directory.stamp(), "days": []}
    return predictions, closings


# -- the command ------------------------------------------------------------------------------


def _say(line: str) -> None:
    sys.stderr.write(f"{line}\n")


def _open(root: Path) -> str | None:
    """Why no chance may be shown at all, or ``None``: what the chance posts ask first."""
    if site_of(root) != "live":
        return "the site is not open"
    try:
        facts = parse_facts((root / "social" / "facts.md").read_text(encoding="utf-8"))
    except (OSError, FactsError):
        return "social/facts.md could not be read"
    if not chances_shown(facts) or not closings_shown(facts):
        return "chances or closings are not LIVE in social/facts.md"
    return None


def main(argv: Sequence[str] | None = None, *, clock: datetime | None = None) -> int:
    """The command. ``clock`` is the time, for a test."""
    parser = argparse.ArgumentParser(prog="python -m snowlight.social.ready")
    parser.add_argument("--files", required=True, help="The folder with the site's files.")
    parser.add_argument("--root", required=True, help="The checked-out repository.")
    parser.add_argument("--out", help="Where ready.json goes.")
    parser.add_argument("--same", help="An earlier ready.json that must still stand.")
    parser.add_argument("--made-up", action="store_true", help="An evening that never was.")
    args = parser.parse_args(argv)
    files, root = Path(args.files), Path(args.root).resolve()
    if (shut := _open(root)) is not None:
        _say(f"no video: {shut}")
        return NO_STORY
    now = clock or datetime.now(UTC)
    try:
        directory = directory_of(
            (files / "meta.json").read_bytes(), (files / "points.bin").read_bytes()
        )
        if args.made_up:
            predictions, closings = made_up_files(directory)
            now = MADE_UP_NOW
        else:
            predictions = json.loads((files / "predictions.json").read_bytes())
            closings = json.loads((files / "closings.json").read_bytes())
        made = ready(
            predictions=predictions,
            closings=closings,
            directory=directory,
            root=root,
            now=now,
            made_up=args.made_up,
        )
        before = Ready.model_validate_json(Path(args.same).read_bytes()) if args.same else None
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        # A file that does not read is a reason for no video, never for a guess.
        _say(f"no video: a file does not read ({type(error).__name__})")
        return NO_STORY
    if before is not None:
        why = same(before, made)
        if why is None and not before.made_up and now > before.until:
            why = "it is too late in the evening"
        if why is not None:
            _say(f"no video: {why}")
            return NO_STORY
    if made is None:
        _say("no video: no area stands at a high chance of a snow day now")
        return NO_STORY
    if args.out:
        Path(args.out).write_text(made.model_dump_json(indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
