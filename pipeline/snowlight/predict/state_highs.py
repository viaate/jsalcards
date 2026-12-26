"""The forecast highs the state test needs, read before any closing is (docs/predict.md, "No alert,
right after a storm: the test on other states' files", "Added Dec 25, 2026").

``snowlight predict state-highs --state WV --weather DIR/WV/weather.parquet --out DIR/WV`` reads the
state's alert history (``predict state-history``) and asks the public forecast archive for the high
of every (district, day) that could be a row whatever closed (:func:`candidates`): a winter alert
class on the school day before, no class on the day. It is given no day file, so nothing here knows
who closed.

**How a high is read** is the pass's own (:mod:`snowlight.predict.forecast_high`): the grid file
that counted at 9 PM the evening before on the district's clock, the one before it where that one
does not read, and the high at least half the district's deciding schools reach or are colder than.
The files are listed where the forecast history lists them (:func:`snowlight.predict.
forecast_history.host_for`): the AWS bucket from April 17, 2020 and NCEI's archive before it, which
begins in June 2018. An archive copy counts from its stamp, as there (:func:`snowlight.predict.ndfd.
archive_fills`).

**A high that is not there** is written down with its reason (:class:`Why`), never guessed. A host
that does not answer is no such reason: the command then writes nothing and says how many evenings
to ask again, and ``--accept-gaps`` writes them as not answered.

It keeps to one request at a time and at most one a second. What it has read stays in ``highs-part.
json`` in ``--out``, so a run that was stopped goes on where it was. It writes ``highs.parquet`` and
then ``highs.json``, which holds the first one's SHA-256; ``predict state-test`` checks it.
"""

import argparse
import hashlib
import json
import os
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime
from enum import StrEnum
from pathlib import Path
from typing import TYPE_CHECKING, Final

from snowlight.output import JSONValue, write_bytes_atomic, write_json
from snowlight.predict import day_after, forecast_high, forecast_live, ndfd
from snowlight.predict import forecast_history as history
from snowlight.predict.after_storm import RULE_PATH as REGISTERED_PATH
from snowlight.predict.after_storm import RULE_SHA256 as REGISTERED_SHA256
from snowlight.predict.after_storm import History, StateTestError, read_history, read_rule
from snowlight.predict.after_storm import Limits as RowLimits
from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.config import PredictConfig
from snowlight.predict.ndfd import Element, Listed
from snowlight.predict.state_history import Pace, may_hold
from snowlight.predict.state_test_high import COUNTS, HIGHS, RULE_PATH, RULE_SHA256
from snowlight.predict.state_test_high import read_rule as read_high_rule

if TYPE_CHECKING:
    from snowlight.predict.serve import DeployedDirectory

PART: Final = "highs-part.json"
TIMEOUT: Final = 180.0
"""Seconds one answer may take: NCEI takes a minute to list a day it was not asked for lately."""
ATTEMPTS: Final = 3


class Why(StrEnum):
    """Why a district-day has no high."""

    NO_ARCHIVE = "the archive holds no file of that evening"
    NO_FILE = "no file counted at 9 PM"
    NOT_READ = "the files did not read"
    NO_ANSWER = "the archive did not answer"
    NO_VALUE = "the grid has no value there"
    NO_ZONE = "the model does not know the district"


class HostError(ndfd.NdfdError):
    """The archive did not answer, so nothing is known of what it holds."""


def candidates(alerts: History, limits: RowLimits) -> dict[date, tuple[str, ...]]:
    """The districts of each day that would be a row of ``next_day`` or ``after_off`` if they had
    no school the school day before: no closing is asked."""
    found: dict[date, set[str]] = defaultdict(set)
    for (leaid, day), klass in alerts.classes.items():
        after = day_after.next_school_day(day)
        if (
            klass in day_after.WINTER
            and day_after.closed_day(after) == day
            and limits.first_season <= season_of(after) <= limits.last_season
            and after.month not in day_after.OUT_OF_SEASON
            and not limits.not_from <= after <= limits.not_until
            and alerts.classes.get((leaid, after), 0) == 0
            and (leaid, after) not in alerts.left
        ):
            found[after].add(leaid)
    return {day: tuple(sorted(found[day])) for day in sorted(found)}


# --- the archive ----------------------------------------------------------------------------------


def asked[**P, T](call: Callable[P, T]) -> Callable[P, T]:
    """``call``, its failure told apart from an answer that does not read.

    Raises (from the call):
        ndfd.NotFoundError: the host has no such file.
        HostError: it did not answer.
    """

    def ask(*args: P.args, **kwargs: P.kwargs) -> T:
        try:
            return call(*args, **kwargs)
        except ndfd.NotFoundError:
            raise
        except ndfd.NdfdError as error:
            raise HostError(str(error)) from error

    return ask


def list_highs(get: Callable[[str], bytes], day: date) -> list[Listed]:
    """Every file of the day's high of one UTC day, from its history host; none where the host has
    no folder for the day.

    Raises:
        ndfd.NdfdError: the listing does not read, or the host did not answer (:class:`HostError`).
    """
    if history.host_for(day) is ndfd.Host.AWS:
        return history.list_element(get, Element.HIGH, day)
    try:
        return ndfd.parse_ncei_catalog(get(ndfd.ncei_catalog_url(day)), {Element.HIGH})
    except ndfd.NotFoundError:
        return []


@dataclass(frozen=True, slots=True)
class Evening:
    """One time zone's 9 PM read of one day's high."""

    host: str
    stamp: str | None = None
    """The file's own time, as its name has it."""
    why: Why | None = None
    highs: Mapping[str, int | None] = field(default_factory=dict)
    """By LEAID, of the districts asked for."""

    def as_json(self) -> dict[str, JSONValue]:
        """As the part file keeps it."""
        return {"host": self.host, "stamp": self.stamp, "why": self.why, "highs": {**self.highs}}


@dataclass(slots=True)
class Reader:
    """Reads the 9 PM highs of days gone by. ``get`` and ``opener`` ask the archive."""

    get: Callable[[str], bytes]
    opener: history.Opener
    schools: history.Schools
    share: float
    listings: dict[date, list[Listed]] = field(default_factory=dict)
    fills: Mapping[date, int] = field(default_factory=dict)
    _where: ndfd.Cells = field(init=False)
    _groups: list[history.ZoneGroup] = field(init=False)

    def __post_init__(self) -> None:
        self._where = ndfd.cells(self.schools.lat, self.schools.lon)
        self._groups = history.zone_groups(self.schools)

    def to_list(self, day: date, zone: str) -> date | None:
        """The UTC day still to be listed before the high of ``day`` can be read: the one 9 PM the
        evening before falls in, and the one before it only where that gave too few files."""
        at = forecast_live.counted_from(day, zone)
        last, first = at.date(), (at - ndfd.MAX_AGE).date()
        if last not in self.listings:
            return last
        few = len(self.files(day, zone)) < forecast_high.TRIES
        return first if few and first not in self.listings else None

    def files(self, day: date, zone: str) -> list[Listed]:
        """The files that counted at 9 PM the evening before ``day``, newest first."""
        at = forecast_live.counted_from(day, zone)
        return forecast_high.files_at(self._listed(at), at)

    def _listed(self, at: datetime) -> list[Listed]:
        return [
            replace(item, last_modified=item.published_at(self.fills))
            for utc_day in sorted({(at - ndfd.MAX_AGE).date(), at.date()})
            for item in self.listings.get(utc_day, ())
        ]

    def zones(self, leaids: Iterable[str]) -> dict[str, tuple[str, ...]]:
        """The districts by time zone; under ``""`` those the model does not place."""
        zone_of = dict(zip(self.schools.districts, self.schools.zone_of_district, strict=True))
        found: dict[str, list[str]] = defaultdict(list)
        for leaid in leaids:
            found[zone_of.get(leaid, "")].append(leaid)
        return {zone: tuple(found[zone]) for zone in sorted(found)}

    def evening(self, day: date, zone: str, leaids: Iterable[str]) -> Evening:
        """The high of ``day`` in each of ``leaids``, all in ``zone``, once nothing is to be listed
        for it (:meth:`to_list`).

        Raises:
            HostError: the archive did not answer.
        """
        at = forecast_live.counted_from(day, zone)
        host = history.host_for(at.date()).value
        if not self._listed(at):
            return Evening(host, why=Why.NO_ARCHIVE)
        files = self.files(day, zone)
        if not files:
            return Evening(host, why=Why.NO_FILE)
        for item in files[: forecast_high.TRIES]:
            try:
                values = forecast_high.read_file(item, day, self._where, self.opener)
            except HostError:
                raise
            except ndfd.NdfdError:
                continue
            (group,) = (group for group in self._groups if group.zone == zone)
            found = {
                self.schools.districts[k]: high
                for k, high in forecast_high.district_highs(values, group, self.share).items()
            }
            return Evening(
                item.host.value,
                f"{item.stamp:%Y-%m-%dT%H:%MZ}",
                highs={leaid: found.get(leaid) for leaid in leaids},
            )
        return Evening(host, why=Why.NOT_READ)


# --- the run --------------------------------------------------------------------------------------


@dataclass(slots=True)
class Part:
    """What a run has read so far, kept in :data:`PART` after every answer. A part of another run
    (another history or directory) is left behind."""

    path: Path
    key: str
    listings: dict[str, JSONValue] = field(default_factory=dict)
    evenings: dict[str, JSONValue] = field(default_factory=dict)

    @classmethod
    def open(cls, path: Path, key: str) -> "Part":
        """The part at ``path``, or an empty one."""
        try:
            kept = json.loads(path.read_text(encoding="utf-8"))
            if kept["key"] == key:
                return cls(path, key, kept["listings"], kept["evenings"])
        except (OSError, ValueError, KeyError, TypeError):
            pass
        return cls(path, key)

    def save(self) -> None:
        """Write it whole."""
        write_json(
            self.path,
            {"key": self.key, "listings": self.listings, "evenings": self.evenings},
        )


def _listed_json(items: Iterable[Listed]) -> JSONValue:
    return [
        [
            f"{item.stamp:%Y%m%d%H%M}",
            item.url,
            item.host.value,
            None if item.last_modified is None else item.last_modified.isoformat(),
        ]
        for item in items
    ]


def _listed(kept: Iterable[tuple[str, str, str, str | None]]) -> list[Listed]:
    return [
        Listed(
            Element.HIGH,
            ndfd.stamp_of(stamp),
            url,
            ndfd.Host(host),
            None if written is None else datetime.fromisoformat(written),
        )
        for stamp, url, host, written in kept
    ]


def _evening(kept: Mapping[str, JSONValue]) -> Evening:
    highs = kept["highs"]
    assert isinstance(highs, dict)  # noqa: S101 - the part file is this module's own
    why, stamp = kept["why"], kept["stamp"]
    return Evening(
        str(kept["host"]),
        None if stamp is None else str(stamp),
        None if why is None else Why(str(why)),
        {leaid: None if high is None else int(str(high)) for leaid, high in highs.items()},
    )


@dataclass(frozen=True, slots=True)
class Read:
    """Everything a run read."""

    evenings: Mapping[tuple[date, str], Evening]
    wanted: Mapping[tuple[date, str], tuple[str, ...]]
    unanswered: tuple[str, ...]
    """What the archive did not answer for, and how it failed."""

    def rows(self) -> list[tuple[str, date, int | None, str | None]]:
        """``district``, ``day``, ``high`` and ``why`` there is none, of every one asked for."""
        found: list[tuple[str, date, int | None, str | None]] = []
        for (day, zone), leaids in self.wanted.items():
            evening = self.evenings.get((day, zone))
            for leaid in leaids:
                high = None if evening is None else evening.highs.get(leaid)
                why: Why | None = None
                if high is None:
                    why = Why.NO_ANSWER if evening is None else evening.why or Why.NO_VALUE
                found.append((leaid, day, high, why))
        return sorted(found, key=lambda row: (row[1], row[0]))


def read_all(
    reader: Reader,
    days: Mapping[date, tuple[str, ...]],
    part: Part,
    say: Callable[[str], None] = lambda _line: None,
) -> Read:
    """Every evening of ``days``: first all the listings, which say what is an archive copy, then
    the files. What ``part`` holds is not asked again."""
    wanted = {
        (day, zone): mine
        for day, leaids in days.items()
        for zone, mine in reader.zones(leaids).items()
    }
    unanswered: list[str] = []
    silent: set[date] = set()
    # The days of the evenings, then the day before those that gave too few files. Every listing
    # together tells what is an archive copy, so it is told again after each round.
    while needed := sorted(
        {d for day, zone in wanted if zone and (d := reader.to_list(day, zone))} - silent
    ):
        for n, utc_day in enumerate(needed, start=1):
            if f"{utc_day}" not in part.listings:
                try:
                    part.listings[f"{utc_day}"] = _listed_json(list_highs(reader.get, utc_day))
                except ndfd.NdfdError as error:
                    unanswered.append(f"the files of {utc_day}: {error}")
                    silent.add(utc_day)
                    continue
                part.save()
            reader.listings[utc_day] = _listed(part.listings[f"{utc_day}"])  # type: ignore[arg-type]
            if n % 25 == 0 or n == len(needed):
                say(f"{n} of {len(needed)} days listed")
        reader.fills = ndfd.archive_fills(i for one in reader.listings.values() for i in one)
    evenings: dict[tuple[date, str], Evening] = {}
    for n, ((day, zone), leaids) in enumerate(wanted.items(), start=1):
        name = f"{day} {zone}"
        if not zone:
            evenings[day, zone] = Evening("", why=Why.NO_ZONE)
            continue
        if reader.to_list(day, zone) is not None:
            continue
        if name not in part.evenings:
            try:
                part.evenings[name] = reader.evening(day, zone, leaids).as_json()
            except HostError as error:
                unanswered.append(f"the evening before {day}: {error}")
                continue
            part.save()
        evenings[day, zone] = _evening(part.evenings[name])  # type: ignore[arg-type]
        if n % 25 == 0 or n == len(wanted):
            say(f"{n} of {len(wanted)} evenings read")
    return Read(evenings, wanted, tuple(unanswered))


def by_year(rows: Iterable[tuple[str, date, int | None, str | None]]) -> dict[str, JSONValue]:
    """The district-days of each school year: those with a high, and those without by reason."""
    found: dict[int, Counter[str]] = defaultdict(Counter)
    for _, day, _, why in rows:
        found[season_of(day)][why or "read"] += 1
    return {
        season_label(season): {**dict(sorted(found[season].items()))} for season in sorted(found)
    }


def write(out: Path, read: Read, more: Mapping[str, JSONValue]) -> tuple[str, dict[str, JSONValue]]:
    """Write ``highs.parquet`` and then ``highs.json``; returns the first one's SHA-256 and the
    counts."""
    import io  # noqa: PLC0415

    import polars as pl  # noqa: PLC0415

    rows = read.rows()
    schema = {"district": pl.String, "day": pl.Date, "high": pl.Int16, "why": pl.String}
    data = io.BytesIO()
    pl.DataFrame(rows, schema=schema, orient="row").write_parquet(data)
    out.mkdir(parents=True, exist_ok=True)
    write_bytes_atomic(out / HIGHS, data.getvalue())
    digest = hashlib.sha256(data.getvalue()).hexdigest()
    years = by_year(rows)
    evenings: list[JSONValue] = [
        {
            "day": f"{day}",
            "zone": zone,
            "districts": len(leaids),
            "host": None if (one := read.evenings.get((day, zone))) is None else one.host,
            "file": None if one is None else one.stamp,
            "why": Why.NO_ANSWER if one is None else one.why,
        }
        for (day, zone), leaids in read.wanted.items()
    ]
    write_json(
        out / COUNTS,
        {**more, "sha256": digest, "district_days": years, "evenings": evenings},
    )
    return digest, years


# --- the command ----------------------------------------------------------------------------------


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict state-highs``."""
    parser = actions.add_parser(
        "state-highs", help="the forecast highs state-test needs, read before any closing is"
    )
    parser.add_argument("--state", required=True, help="its postal code, as WV")
    parser.add_argument(
        "--weather", type=Path, required=True, help="its weather.parquet (state-history)"
    )
    parser.add_argument(
        "--out", type=Path, required=True, help="outside the repository or under out/internal"
    )
    parser.add_argument(
        "--accept-gaps",
        action="store_true",
        help="write the evenings the archive does not answer for as having no high",
    )
    parser.add_argument("--site", default="https://snowlightmap.com")
    parser.add_argument("--repository", default="viaate/jsalcards")
    parser.add_argument(
        "--site-data", type=Path, default=None, help="read meta.json and points.bin here instead"
    )
    parser.set_defaults(handler=run)


def _directory(args: argparse.Namespace) -> "DeployedDirectory":
    from snowlight.predict import inputs  # noqa: PLC0415

    if args.site_data is not None:
        return inputs.read_local(args.site_data)
    return inputs.read_deployed(  # pragma: no cover - the live site
        args.site, args.repository, os.environ.get("GITHUB_TOKEN")
    )


def fetcher() -> history.Fetcher:
    """The archive's client: one request at a time, at most one a second."""
    from snowlight.predict import inputs  # noqa: PLC0415

    http = inputs.patient_client({"User-Agent": "snowlight-predict"})
    http.timeout = TIMEOUT
    http.event_hooks["request"].append(Pace())
    return history.Fetcher(http, attempts=ATTEMPTS)


def run(args: argparse.Namespace) -> int:
    """Run ``predict state-highs``."""
    from snowlight.predict import artifact  # noqa: PLC0415
    from snowlight.predict.publish import DarkError  # noqa: PLC0415

    def say(line: str) -> None:
        sys.stderr.write(f"predict state-highs: {line}\n")
        sys.stderr.flush()

    if not may_hold(args.out):
        say("--out is inside the repository: write it outside or under out/internal")
        return 1
    state = str(args.state).upper()
    config = PredictConfig.load(args.config)
    try:
        read_high_rule(RULE_PATH, RULE_SHA256)
        alerts, alert_files = read_history(args.weather, state)
        days = candidates(alerts, read_rule(REGISTERED_PATH, REGISTERED_SHA256).limits)
        directory = _directory(args)
        model = artifact.load()
        host = fetcher()
        opener = host.opener()
        reader = Reader(
            asked(host.get),
            lambda listed: asked(opener(listed)),
            history.deciding_schools(directory, model),
            config.weather.covered_share,
        )
        code = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
        key = json.dumps([state, alert_files, directory.content_sha256, RULE_SHA256])
        part = Part.open(args.out / PART, hashlib.sha256(key.encode()).hexdigest())
        args.out.mkdir(parents=True, exist_ok=True)
        read = read_all(reader, days, part, say)
    except (StateTestError, DarkError, OSError, ValueError) as error:
        say(f"{type(error).__name__}: {error}")
        return 1
    for line in read.unanswered:
        say(f"no answer: {line}")
    if read.unanswered and not args.accept_gaps:
        say(
            f"{len(read.unanswered)} reads got no answer, so no file was written: run it again"
            " (what was read is kept), or --accept-gaps"
        )
        return 1
    digest, years = write(
        args.out,
        read,
        {
            "state": state,
            "made_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "rule_sha256": RULE_SHA256,
            "code_sha256": code,
            "history": {**alert_files},
            "directory": {
                "generated_on": directory.stamp.generated_on.isoformat(),
                "content_sha256": directory.content_sha256,
            },
            "requests": host.requests,
            "bytes": host.bytes,
        },
    )
    part.path.unlink(missing_ok=True)
    for line in lines(state, read, digest, years, host):
        sys.stdout.write(line + "\n")
    return 0


def lines(
    state: str, read: Read, digest: str, years: Mapping[str, JSONValue], host: history.Fetcher
) -> list[str]:
    """What the command prints: district-days by school year, with a high and without."""
    said = [
        f"predict state-highs: {state}: {sum(map(len, read.wanted.values()))} district-days on"
        f" {len({day for day, _ in read.wanted})} dates that could be a row; {host.requests}"
        f" requests, {host.bytes / 1e6:.0f} MB in this run"
    ]
    for season, counts in years.items():
        assert isinstance(counts, dict)  # noqa: S101 - as by_year made it
        said.append(f"  {season}: " + ", ".join(f"{why} {n}" for why, n in counts.items()))
    return [*said, f"  {HIGHS} SHA-256 {digest}"]
