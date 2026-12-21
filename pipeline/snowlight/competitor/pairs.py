"""One issue's pair file: our competitor's value at every ZIP code beside our chance for every
district, as both stood at the issue (``v1/competitor/days/<day>-<issue>.json``).

Values are stored compactly: our competitor's value in tenths (``null`` off its grid), our
chances in whole percent as published, the formula's storm inputs only where the forecast had a
storm hour, and the 7 AM temperature in whole degrees everywhere.
"""

import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum
from typing import Any, Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor.mapping import Inputs
from snowlight.competitor.places import Zctas
from snowlight.competitor.rows import WINTRY_ICE, WINTRY_SNOW, Ours, Theirs, wintry_of

type Floats = npt.NDArray[np.float64]

SCHEMA_VERSION: Final = 1
ROOT: Final = "v1/competitor"
INDEX_KEY: Final = f"{ROOT}/index.json"
SCOREBOARD_KEY: Final = f"{ROOT}/scoreboard.json"
LEADERBOARD_KEY: Final = f"{ROOT}/leaderboard.json"
"""Who's winning (live): each finished live issue's sufficient statistics
(:mod:`snowlight.competitor.leaderboard`), kept for good."""
LEADTIME_KEY: Final = f"{ROOT}/leadtime.json"
"""How early (live): each finished live day's counts of each chance before 7 AM
(:mod:`snowlight.competitor.leadtime`), kept for good."""
KEPT_COLUMNS: Final = (
    "district",
    "zip",
    "state",
    "region",
    "alert",
    "storm",
    "winter",
    "y",
    "delayed",
    "ours",
    "ours_any",
    "theirs",
    "value",
    "weight",
)
"""A kept row's values, in order (with its issue's day and issue, every scored column)."""


class Issue(StrEnum):
    """When a pair is taken: the evening before (03:00 UTC on the day: 10 PM Eastern, 7 PM
    Pacific) or the morning of (11:00 UTC: 6 AM Eastern, 3 AM Pacific)."""

    EVENING = "evening"
    MORNING = "morning"


ISSUE_UTC: Final[Mapping[Issue, time]] = {Issue.EVENING: time(3, 0), Issue.MORNING: time(11, 0)}


def issued_at(day: date, issue: Issue) -> datetime:
    """The issue's moment (UTC) for school day ``day``."""
    return datetime.combine(day, ISSUE_UTC[issue], tzinfo=UTC)


def latest_issue(now: datetime) -> tuple[date, Issue]:
    """The newest issue at or before ``now`` (UTC): today's morning from 11:00, else today's
    evening from 03:00, else yesterday's morning."""
    at = now.astimezone(UTC)
    today = at.date()
    if at.time() >= ISSUE_UTC[Issue.MORNING]:
        return today, Issue.MORNING
    if at.time() >= ISSUE_UTC[Issue.EVENING]:
        return today, Issue.EVENING
    return today - timedelta(days=1), Issue.MORNING


def key_of(day: date, issue: Issue) -> str:
    """The pair file's key on the live host."""
    return f"{ROOT}/days/{day.isoformat()}-{issue.value}.json"


def zcta_digest(zctas: Zctas) -> str:
    """The SHA-256 of the ZIP code list the arrays are in the order of."""
    return hashlib.sha256(",".join(zctas.codes).encode()).hexdigest()


def _tenths(values: Floats) -> list[int | None]:
    return [None if np.isnan(v) else round(float(v) * 10) for v in values.tolist()]


def _whole(values: Floats) -> list[int | None]:
    return [None if np.isnan(v) else round(float(v)) for v in values.tolist()]


@dataclass(frozen=True, slots=True)
class PairFile:
    """One issue's pair, as stored."""

    day: date
    issue: Issue
    issued_at: datetime
    cycle: datetime
    predictions_at: str
    directory: Mapping[str, Any]
    zcta_sha256: str
    theirs: Theirs
    ours: Ours
    temp7: Floats
    storm_inputs: Mapping[str, Mapping[str, float]]
    """Per storm ZIP code index (as text): s, f, st, c, snow, ice."""


def build(  # noqa: PLR0913, PLR0917 - the issue, its forecast and our file
    day: date,
    issue: Issue,
    issued: datetime,
    cycle: datetime,
    zctas: Zctas,
    found: Inputs,
    value: Floats,
    ours: Ours,
    predictions_at: str,
    directory: Mapping[str, Any],
) -> PairFile:
    """The pair of one issue."""
    storm = (found.storm_hours > 0) & ~np.isnan(value)
    inputs = {
        str(int(i)): {
            "s": float(found.s[i]),
            "f": float(found.f[i]),
            "st": float(found.st[i]),
            "c": round(float(found.c[i]), 1),
            "snow": round(float(found.snow[i]), 2),
            "ice": round(float(found.ice[i]), 3),
        }
        for i in np.flatnonzero(storm).tolist()
    }
    return PairFile(
        day=day,
        issue=issue,
        issued_at=issued,
        cycle=cycle,
        predictions_at=predictions_at,
        directory=dict(directory),
        zcta_sha256=zcta_digest(zctas),
        theirs=Theirs(
            value=np.asarray(value, dtype=np.float64),
            storm=storm,
            wintry=wintry_of(storm, found.snow, found.ice),
        ),
        ours=ours,
        temp7=np.asarray(found.t, dtype=np.float64),
        storm_inputs=inputs,
    )


def to_bytes(pair: PairFile, districts: int) -> bytes:
    """The pair file's JSON (``districts``: the directory's district count).

    Raises:
        PairError: our side names a district index the directory does not have.
    """
    ours: list[int | None] = [None] * districts
    delay: list[int | None] = [None] * districts
    outside = [k for k in pair.ours.p if not 0 <= k < districts]
    if outside:
        raise PairError(f"our side names district {max(outside)} of a directory of {districts}")
    for k, p in pair.ours.p.items():
        ours[k] = round(p * 100)
        delay[k] = round(pair.ours.delay.get(k, 0.0) * 100)
    body = {
        "schema_version": SCHEMA_VERSION,
        "day": pair.day.isoformat(),
        "issue": pair.issue.value,
        "issued_at": pair.issued_at.isoformat().replace("+00:00", "Z"),
        "cycle": pair.cycle.isoformat().replace("+00:00", "Z"),
        "predictions_at": pair.predictions_at,
        "directory": pair.directory,
        "zcta_sha256": pair.zcta_sha256,
        "theirs": _tenths(pair.theirs.value),
        "storm_inputs": pair.storm_inputs,
        "temp7": _whole(pair.temp7),
        "ours": ours,
        "ours_delay": delay,
        "alert": sorted(k for k, a in pair.ours.alert.items() if a),
    }
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


class PairError(ValueError):
    """A pair file that does not read."""


def from_bytes(data: bytes, zctas: Zctas) -> PairFile:
    """A stored pair.

    Raises:
        PairError: it does not read, or its ZIP code list is not ``zctas``.
    """
    try:
        body = json.loads(data)
        if not isinstance(body, dict):
            raise PairError("the pair file does not read: not an object")
        if body.get("schema_version") != SCHEMA_VERSION:
            raise PairError(f"schema_version {body.get('schema_version')!r}")
        if body["zcta_sha256"] != zcta_digest(zctas):
            raise PairError("the pair is in the order of another ZIP code list")
        theirs = np.array(
            [np.nan if v is None else v / 10 for v in body["theirs"]], dtype=np.float64
        )
        storm_inputs = {str(k): dict(v) for k, v in body["storm_inputs"].items()}
        storm = np.zeros(len(theirs), dtype=bool)
        storm[[int(k) for k in storm_inputs]] = True
        wintry = np.zeros(len(theirs), dtype=bool)
        wintry[
            [
                int(k)
                for k, v in storm_inputs.items()
                if v["snow"] >= WINTRY_SNOW or v["ice"] >= WINTRY_ICE
            ]
        ] = True
        alert = set(body["alert"])
        ours_p = {k: v / 100 for k, v in enumerate(body["ours"]) if v is not None}
        delays = body.get("ours_delay") or []
        ours_q = {k: v / 100 for k, v in enumerate(delays) if v is not None}
        return PairFile(
            day=date.fromisoformat(body["day"]),
            issue=Issue(body["issue"]),
            issued_at=datetime.fromisoformat(body["issued_at"]),
            cycle=datetime.fromisoformat(body["cycle"]),
            predictions_at=str(body["predictions_at"]),
            directory=body["directory"],
            zcta_sha256=body["zcta_sha256"],
            theirs=Theirs(value=theirs, storm=storm, wintry=wintry),
            ours=Ours(p=ours_p, alert={k: k in alert for k in ours_p}, delay=ours_q),
            temp7=np.array(
                [np.nan if v is None else float(v) for v in body["temp7"]], dtype=np.float64
            ),
            storm_inputs=storm_inputs,
        )
    except (KeyError, TypeError, ValueError, IndexError) as error:
        if isinstance(error, PairError):
            raise
        raise PairError(f"the pair file does not read: {type(error).__name__}") from error


def _newest_first(entries: Sequence[Mapping[str, str]]) -> list[dict[str, str]]:
    return sorted(
        {(e["day"], e["issue"]): dict(e) for e in entries}.values(),
        key=lambda e: (e["day"], e["issue"]),
        reverse=True,
    )


def index_bytes(
    entries: Sequence[Mapping[str, str]],
    generated: datetime,
    skipped: Sequence[Mapping[str, str]] = (),
) -> bytes:
    """``v1/competitor/index.json``: every pair file, newest first, and every issue skipped
    for good (``skipped``: day, issue and why; never asked for again)."""
    made = {(e["day"], e["issue"]) for e in entries}
    body = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated.isoformat().replace("+00:00", "Z"),
        "pairs": _newest_first(entries),
        "skipped": [e for e in _newest_first(skipped) if (e["day"], e["issue"]) not in made],
    }
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def index_entries(data: bytes | None) -> list[dict[str, str]]:
    """The entries of an index file (none when there is none or it does not read)."""
    if data is None:
        return []
    try:
        body = json.loads(data)
        return [
            {"day": str(e["day"]), "issue": str(e["issue"]), "key": str(e["key"])}
            for e in body["pairs"]
        ]
    except (KeyError, TypeError, ValueError):
        return []


def index_skipped(data: bytes | None) -> list[dict[str, str]]:
    """The issues an index file records as skipped for good (none when there is none, it does
    not read, or it is from before skips were recorded)."""
    if data is None:
        return []
    try:
        body = json.loads(data)
        return [
            {"day": str(e["day"]), "issue": str(e["issue"]), "why": str(e.get("why", ""))}
            for e in body.get("skipped", [])
        ]
    except (AttributeError, KeyError, TypeError, ValueError):
        return []


# --- kept rows --------------------------------------------------------------------------------


KEPT_PREFIX: Final = f"{ROOT}/rows/"
"""Where the month files of kept rows are on the live host."""
TRIAL_PREFIX: Final = f"{ROOT}/trial/"
"""Where the trial's files are (:mod:`snowlight.competitor.trial_issue`)."""
PRUNABLE: Final = (f"{ROOT}/days/",)
"""What the docs' size note lets a finished school year's pruning take once the publisher can
delete a file: the pair files only, whose rows the kept rows hold."""
KEPT_FOR_GOOD: Final = (KEPT_PREFIX, TRIAL_PREFIX, LEADERBOARD_KEY, LEADTIME_KEY)
"""Never pruned: the kept rows, every file of the trial (the only record of C's inputs and
chances), never rewritten, the leaderboard, whose issues are appended and never dropped (but one
on a planned break day, which the truth does not score), and the lead-time file, whose days are
too. A test holds them out of :data:`PRUNABLE`."""


def kept_key(month: str) -> str:
    """The key of one month's kept rows (``month``: ``YYYY-MM``) on the live host."""
    return f"{KEPT_PREFIX}{month}.json"


@dataclass(frozen=True, slots=True)
class KeptIssue:
    """One issue's scored rows as they were last scored, with the directory edition they were
    scored in (their district indexes point into it only)."""

    day: date
    issue: str
    directory: Mapping[str, Any]
    rows: tuple[tuple[Any, ...], ...]
    """Each row's :data:`KEPT_COLUMNS` values."""


def kept_bytes(kept: Sequence[KeptIssue]) -> bytes:
    """``v1/competitor/rows/<month>.json``: every issue's kept rows, oldest first."""
    body = {
        "schema_version": SCHEMA_VERSION,
        "columns": list(KEPT_COLUMNS),
        "issues": [
            {
                "day": k.day.isoformat(),
                "issue": k.issue,
                "directory": dict(k.directory),
                "rows": [list(row) for row in k.rows],
            }
            for k in sorted(kept, key=lambda k: (k.day, k.issue))
        ],
    }
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def kept_from(data: bytes) -> list[KeptIssue]:
    """A month's kept rows.

    Raises:
        PairError: the file does not read, or its columns are not :data:`KEPT_COLUMNS`.
    """
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise PairError("the kept rows do not read: not an object of this schema")
        if tuple(body["columns"]) != KEPT_COLUMNS:
            raise PairError(f"the kept rows hold columns {body['columns']!r}")
        found: list[KeptIssue] = []
        for item in body["issues"]:
            rows = tuple(tuple(row) for row in item["rows"])
            if any(len(row) != len(KEPT_COLUMNS) for row in rows):
                raise PairError("a kept row does not hold every column")
            found.append(
                KeptIssue(
                    day=date.fromisoformat(item["day"]),
                    issue=Issue(item["issue"]).value,
                    directory=dict(item["directory"]),
                    rows=rows,
                )
            )
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, PairError):
            raise
        raise PairError(f"the kept rows do not read: {type(error).__name__}") from error
    return found
