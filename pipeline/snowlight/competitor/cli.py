"""``snowlight competitor``: our competitor's formula beside our chances, at every ZIP code.

* ``competitor run``: one issue's pair (or every missing issue since ``--backfill-from``): the
  formula at every ZIP code from the blend, beside the chances our published file gave then,
  written to ``v1/competitor/days/<day>-<issue>.json`` and listed in ``v1/competitor/index.json``.
* ``competitor score``: every pair whose day is over, scored against what the districts did
  (the live host's day timelines), with the archive backtest beside it, into
  ``v1/competitor/scoreboard.json``, which the admin view's Competitor tab reads, with the fair
  board (:mod:`fair`), the weekly check of the levels of Dec 22 (:mod:`levels_check`), the
  leaderboard (:mod:`leaderboard`) and how early each chance rose (:mod:`leadtime`).
* ``competitor backtest`` (internal): the archive's labeled days, our walk-forward chances
  against the formula on the blend's archived forecasts; writes only aggregate scores.
* ``competitor calibrate``: each model's calibration (tables, ECE, MCE, intercept and slope,
  cumulative calls, precision targets, intervals over dates) on a scored frame (``--frame``).

The formula and the boards change no chance we publish. ``competitor score`` also writes the
trial's switch state (:mod:`trial_switch`) and its fits (``fits.json``), which the predict pass
reads every pass: it serves C by the newest fit only where the state says C and every check on
the pass holds (docs/predict.md, "The trial on the passes"), so those two files can change a
published chance. Exit codes: 0 done, 1 an error.
"""

import argparse
import json
import os
import sys
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Final, Protocol

import httpx
import numpy as np
import polars as pl

from snowlight.competitor import (
    blend,
    fair,
    leaderboard,
    leadtime,
    levels_check,
    mapping,
    pairs,
    places,
    score,
    served,
    trial_board,
    trial_issue,
    trial_switch,
    truth,
)
from snowlight.competitor.pairs import Issue, PairFile
from snowlight.competitor.places import Directory, Zctas, ZipPlaces
from snowlight.competitor.rows import rows_of
from snowlight.predict import anchor, morning_reads, nbm
from snowlight.predict import trial as trial_model
from snowlight.predict.config import PredictConfig
from snowlight.schemas.live import DayTimeline

LIVE_ROOT: Final = "https://viaate.github.io/snowlight-live/"
LIVE_REPOSITORY: Final = "viaate/snowlight-live"
PREDICTIONS_KEY: Final = "v1/predictions/latest.json"
READS_KEY: Final = f"v1/{morning_reads.READS_PATH}"
"""The districts read each morning, which ``predict learn`` publishes with its labels."""
LAUNCH: Final = date(2026, 10, 27)
"""The first school day the live host holds a predictions file for."""
PIPELINE_ROOT: Final = Path(__file__).resolve().parents[2]
BACKTEST_PATH: Final = PIPELINE_ROOT / "data" / "competitor" / "backtest.json"
DEFAULT_OUT: Final = PIPELINE_ROOT / "out" / "competitor"
MAX_ISSUES: Final = 24
FINAL_AFTER: Final = timedelta(hours=35)
"""A day with no timeline is over everywhere once the day index is this long past its start
(UTC midnight): past midnight in Hawaii."""
GIVE_UP_AFTER: Final = timedelta(days=2)
"""An issue the blend's bucket holds no file for (every cycle tried), or whose predictions file
did not read, is asked for again each run until its moment is this far past; then it is
recorded as skipped. A network failure is always asked for again."""


def _out(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


class Store(Protocol):
    """Where pair files and the scoreboard are read and written (the live publisher)."""

    def read(self, key: str) -> bytes | None: ...

    def write(self, files: Mapping[str, bytes]) -> None: ...


# --- one issue --------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class World:
    """What a pass reads, as callables (tests replace them)."""

    directory: Directory
    zctas: Zctas
    reader: blend.Reader
    predictions_at: Callable[[datetime], bytes]
    """Our published file as it stood at a moment."""


def pair_for(
    world: World, zips: ZipPlaces, day: date, issue: Issue, issued: datetime | None = None
) -> PairFile:
    """One issue's pair: the formula at every ZIP code and our chances, as both stood then
    (``issued``: an earlier moment than the issue's own, for a day still ahead).

    Raises:
        served.ServedError: our file then did not hold the day, or was of another directory
            edition than ``world``'s (its district indexes point elsewhere).
        blend.BlendError: the blend's files did not read.
    """
    return issue_parts(world, zips, day, issue, issued)[0]


def issue_parts(
    world: World, zips: ZipPlaces, day: date, issue: Issue, issued: datetime | None = None
) -> tuple[PairFile, dict[str, Any], mapping.Inputs]:
    """:func:`pair_for`'s pair, with the predictions file it paired and the blend's inputs at
    every ZIP code (the issue's C file is made from the same three: :mod:`trial_issue`)."""
    issued = pairs.issued_at(day, issue) if issued is None else issued
    found = served.parse(world.predictions_at(issued))
    other = world.directory.edition_of(found.get("directory"))
    if other:
        raise served.ServedError(f"our file then was of another edition: {other}")
    ours = served.ours_on(found, day, len(world.directory.district_ids))
    hourly, plan_of = blend.forecast_or_older(world.reader, day, zips.zone, issued)
    inputs = mapping.inputs_of(hourly)
    value = mapping.values(inputs, day.isoweekday(), 0.0)
    value[~np.isfinite(value)] = np.nan
    pair = pairs.build(
        day,
        issue,
        issued,
        plan_of.newest,
        world.zctas,
        inputs,
        value,
        ours,
        served.generated_at(found),
        world.directory.stamp(),
    )
    return pair, found, inputs


def missing_issues(
    have: Iterable[tuple[str, str]], start: date, now: datetime, limit: int
) -> list[tuple[date, Issue]]:
    """The weekday issues from ``start`` up to ``now`` with no pair yet, oldest first, at most
    ``limit``."""
    held = set(have)
    found: list[tuple[date, Issue]] = []
    day = start
    while day <= now.date():
        if day.isoweekday() <= 5:  # noqa: PLR2004 - Monday to Friday
            for issue in Issue:
                if (
                    pairs.issued_at(day, issue) <= now
                    and (day.isoformat(), issue.value) not in held
                ):
                    found.append((day, issue))
        day += timedelta(days=1)
    return found[:limit]


def run_issues(  # noqa: PLR0913, PLR0917 - the world, the store, the issues and the clock
    world: World,
    store: Store,
    zips: ZipPlaces,
    issues: Sequence[tuple[date, Issue]],
    now: Callable[[], datetime],
    write_local: Callable[[str, bytes], None] | None = None,
    issued: datetime | None = None,
    *,
    trial: trial_issue.Maker | None = None,
) -> int:
    """Make each issue's pair, then write them all with the index in one publish (one commit
    on the live host). Returns how many were made.

    An issue our file cannot pair, ever (it did not hold the day, or was of another directory
    edition: :class:`served.ServedError`), is recorded in the index as skipped, so it is not
    asked for again; one the blend or the network failed is asked for again next run, except
    that a blend file the bucket does not hold or a predictions file that did not read is given
    up on (recorded as skipped) once the issue is :data:`GIVE_UP_AFTER` old. An early issue
    (``issued``: a day still ahead, taken before its moment) is a preview: it goes to
    ``write_local`` only, never to the store, so the issue itself is still made at its moment.
    With ``trial``, each pair's C file (:mod:`trial_issue`) goes in the same publish; nothing in
    it can stop a pair."""
    held = store.read(pairs.INDEX_KEY)
    entries = pairs.index_entries(held)
    skipped = pairs.index_skipped(held)
    files: dict[str, bytes] = {}
    newly_skipped = made = 0
    for day, issue in issues:
        try:
            pair, found, inputs = issue_parts(world, zips, day, issue, issued)
            key = pairs.key_of(day, issue)
            data = pairs.to_bytes(pair, len(world.directory.district_ids))
        except (served.UnreadableError, blend.MissingFileError) as error:
            if issued is None and now() - pairs.issued_at(day, issue) > GIVE_UP_AFTER:
                _out(f"competitor: {day} {issue.value}: given up ({error})")
                why = f"given up after {GIVE_UP_AFTER.days} days: {error}"
                skipped.append({"day": day.isoformat(), "issue": issue.value, "why": why})
                newly_skipped += 1
            else:
                _out(f"competitor: {day} {issue.value}: not made ({type(error).__name__}: {error})")
            continue
        except served.ServedError as error:
            _out(f"competitor: {day} {issue.value}: skipped for good ({error})")
            if issued is None:
                skipped.append({"day": day.isoformat(), "issue": issue.value, "why": str(error)})
                newly_skipped += 1
            continue
        except (blend.BlendError, httpx.HTTPError, pairs.PairError) as error:
            _out(f"competitor: {day} {issue.value}: not made ({type(error).__name__}: {error})")
            continue
        made += 1
        if issued is None:
            entries.append({"day": day.isoformat(), "issue": issue.value, "key": key})
            files[key] = data
            if trial is not None:
                trial.add(pair, found, world.directory, zips, inputs)
        if write_local is not None:
            write_local(key, data)
        storm = int(pair.theirs.storm.sum())
        shown = np.nan_to_num(pair.theirs.value, nan=-1.0)
        _out(
            f"competitor: {day} {issue.value}: cycle {pair.cycle:%Y-%m-%d %H}Z, ours from "
            f"{pair.predictions_at}, {storm} ZIP codes with a storm hour, "
            f"{int((shown >= 55).sum())} at 55 or more"  # noqa: PLR2004 - the delay band
        )
    if files or newly_skipped:
        c_files = {} if trial is None else trial.files(now())
        store.write(
            {**files, **c_files, pairs.INDEX_KEY: pairs.index_bytes(entries, now(), skipped)}
        )
    return made


# --- scoring ----------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class LiveDays:
    """The live host's day timelines and which days are over."""

    timelines: Mapping[date, DayTimeline]
    final: frozenset[date]
    """The days that are over everywhere (a final timeline, or none once the day is past) and
    can be scored from what the host says of them now."""
    other_edition: frozenset[date] = frozenset()
    """Days whose timeline is of another directory edition: never scored, never open."""
    other_final: frozenset[date] = frozenset()
    """The days over but not in :attr:`final`, which are scored only from the rows kept in their
    own edition: those of :attr:`other_edition` whose timeline is final, and :attr:`gone`."""
    gone: frozenset[date] = frozenset()
    """The days over that the host no longer says anything about: before the first day its index
    lists (it lists the newest 30 with a status and empties the older files), listed with a file
    that is emptied or not there, or told of less now than when its kept rows were made
    (:func:`_told_less`). Nothing shown on such a day is no news, so no board, fit or rule reads it
    as a day with every district open: it keeps the rows it was last scored with."""
    waiting: frozenset[date] = frozenset()
    """The days over that wait for the list of districts read that morning (:meth:`read_on`)."""
    read: Mapping[date, frozenset[int]] = field(default_factory=dict)
    """Each day's districts read whole that morning, by index (a day whose list never came is not
    in it)."""
    shown_then: Mapping[date, frozenset[int]] = field(default_factory=dict)
    """The districts the kept rows say closed or were delayed on each day of :attr:`gone`."""
    carried: Mapping[int, date] = field(default_factory=dict)
    """Each district a kept row reads open, with the first such day: some list was known to carry
    it from then on (:func:`with_kept`)."""

    def read_on(self, day: date) -> frozenset[int] | None:
        """The districts that can be open on ``day``: those read whole that morning, none where
        the day's list never came. ``None`` for a day before
        :data:`~snowlight.predict.morning_reads.FIRST_DAY`, when any carried district can."""
        return None if day < morning_reads.FIRST_DAY else self.read.get(day, frozenset())


def live_days(
    index: Any,
    read_timeline: Callable[[date], DayTimeline | None],
    directory: Directory,
    reads: morning_reads.MorningReads | None = None,
    now: datetime | None = None,
) -> LiveDays:
    """Every timeline the day index lists that is of ``directory``'s edition (its school
    indexes point into it), and the days that are over. A day whose timeline is of another
    edition is left out, and is not over: it is neither scored nor read as a day with no
    status shown. A day the host has let go of (:attr:`LiveDays.gone`) is over, and only its kept
    rows are scored.

    ``reads``: the districts read each morning (``None``: no file yet). A day it should hold and
    does not (:func:`~snowlight.predict.morning_reads.covers`) is not over until
    :data:`~snowlight.predict.morning_reads.WAIT` after it ended (at ``now``, by default when the
    index was written); then it is over with no district known to be read."""
    timelines: dict[date, DayTimeline] = {}
    final: set[date] = set()
    other: set[date] = set()
    other_final: set[date] = set()
    empty: set[date] = set()
    for entry in index.days:
        found = read_timeline(entry.day)
        if found is None:
            empty.add(entry.day)
            continue
        why = directory.edition_of(found.directory.model_dump(mode="json"), found.content_sha256)
        if why:
            _out(f"competitor: the timeline of {entry.day} is left out: {why}")
            other.add(entry.day)
            if entry.final and found.final:
                other_final.add(entry.day)
            continue
        timelines[entry.day] = found
        if found.content_sha256 is None and not found.counts:  # emptied
            empty.add(entry.day)
        if entry.final and found.final:
            final.add(entry.day)
    generated: datetime = index.generated_at
    day = LAUNCH
    while day <= generated.date():
        start = datetime(day.year, day.month, day.day, tzinfo=UTC)
        if day not in timelines and day not in other and generated >= start + FINAL_AFTER:
            final.add(day)
        day += timedelta(days=1)
    first = min((entry.day for entry in index.days), default=date.max)
    gone = {day for day in final if day < first or day in empty}
    final -= gone
    read, waiting = _read_each(
        final, directory, reads or morning_reads.MorningReads.empty(), now or generated
    )
    return LiveDays(
        timelines=timelines,
        final=frozenset(final - waiting),
        other_edition=frozenset(other),
        other_final=frozenset(other_final | gone),
        gone=frozenset(gone),
        waiting=frozenset(waiting),
        read=read,
    )


def _read_each(
    final: Iterable[date], directory: Directory, reads: morning_reads.MorningReads, now: datetime
) -> tuple[dict[date, frozenset[int]], set[date]]:
    """Each finished day's districts read whole that morning, by ``directory``'s index, and the
    days that still wait for them. A day whose time is up has none."""
    at = {leaid: k for k, leaid in enumerate(directory.district_ids)}
    read: dict[date, frozenset[int]] = {}
    waiting: set[date] = set()
    for day in sorted(final):
        if not morning_reads.covers(day):
            continue
        leaids = reads.on(day)
        if leaids is not None:
            read[day] = frozenset(at[leaid] for leaid in leaids if leaid in at)
        elif now < trial_switch.day_over(day) + morning_reads.WAIT:
            _out(f"competitor: {day} waits for the list of districts read that morning")
            waiting.add(day)
        else:
            _out(f"competitor: the districts read on {day} never came: none counts as open")
    return read, waiting


def _shut(row: Sequence[Any]) -> bool:
    """Whether a kept row says its district closed or was delayed (else it was open)."""
    return bool(row[pairs.KEPT_COLUMNS.index("y")] or row[pairs.KEPT_COLUMNS.index("delayed")])


def _told_less(days: LiveDays, k: pairs.KeptIssue) -> bool:
    """Whether the host now tells less of the issue's finished day than when its rows were kept:
    it lists no such day where a kept row holds a closing or a delay (its index is made from the
    live change log, so a log brought back without a day has one missing between two it lists), or
    its list of districts read that morning is not there where a kept row holds an open district
    (from :data:`~snowlight.predict.morning_reads.FIRST_DAY` on none is kept open without it)."""
    if k.day not in days.final | days.waiting:
        return False
    if k.day not in days.timelines and any(_shut(row) for row in k.rows):
        return True
    unlisted = morning_reads.covers(k.day) and k.day not in days.read
    return unlisted and not all(_shut(row) for row in k.rows)


def with_kept(days: LiveDays, held: Mapping[str, bytes | None], directory: Directory) -> LiveDays:
    """``days`` with what the kept rows (``held``: each month's file) still know of them.

    A day the host tells less of than they do (:func:`_told_less`) is let go of too
    (:attr:`LiveDays.gone`): what it says now would write open rows over kept closings, or take the
    open ones away.

    And who is carried, from the rows of ``directory``'s edition. The host lets go of its days one
    by one, and with each goes what it said of who was shown: read from the days left alone, a
    district shown on one of them and on one let go of would no longer be carried, and its open
    days would leave every board while its closings stayed (docs/competitor.md, "A day the host
    lets go of keeps its rows")."""
    kept: list[pairs.KeptIssue] = []
    for data in held.values():
        try:
            found = [] if data is None else pairs.kept_from(data)
        except pairs.PairError:
            continue
        kept.extend(k for k in found if truth.scored(k.day))
    less = {k.day for k in kept if _told_less(days, k)}
    if less:
        named = ", ".join(day.isoformat() for day in sorted(less))
        _out(f"competitor: the host tells less of {named} than the rows kept: those stand")
    gone = days.gone | less
    shown: dict[date, set[int]] = {}
    carried: dict[int, date] = {}
    at_k = pairs.KEPT_COLUMNS.index("district")
    for k in kept:
        if directory.edition_of(k.directory):
            continue
        for row in k.rows:
            district = int(row[at_k])
            if not _shut(row):
                carried[district] = min(k.day, carried.get(district, k.day))
            elif k.day in gone:
                shown.setdefault(k.day, set()).add(district)
    return replace(
        days,
        final=days.final - less,
        waiting=days.waiting - less,
        other_final=days.other_final | less,
        gone=gone,
        shown_then={d: frozenset(s) for d, s in sorted(shown.items())},
        carried=carried,
    )


def audience_of(
    days: LiveDays, directory: Directory, told: Mapping[date, truth.Told]
) -> dict[int, date]:
    """The districts some list is known to carry, each from its first day (:func:`truth.carried`,
    over the days that are over only, so a day still in progress never changes an earlier day's
    rows), with what the kept rows know of the days let go of (:func:`with_kept`)."""
    lit = {day: truth.districts_shown(t.shown, directory) for day, t in told.items()}
    found = truth.carried({**lit, **{day: set(ks) for day, ks in days.shown_then.items()}})
    for district, first in days.carried.items():
        found[district] = min(first, found.get(district, first))
    return found


def _told_by_day(days: LiveDays) -> dict[date, truth.Told]:
    """What each school did on every day that is over, by the labels' own rule and settings
    (:func:`truth.told`)."""
    settings = PredictConfig.load().labels
    return {day: truth.told(t, settings) for day, t in days.timelines.items() if day in days.final}


def _outcomes_of(
    days: LiveDays, directory: Directory
) -> Callable[[date], Mapping[int, truth.Outcome]]:
    """What every district did on a day that is over (:func:`truth.outcomes`), as every board and
    the trial read it."""
    schools = truth.district_schools(directory)
    told = _told_by_day(days)
    audience = audience_of(days, directory, told)
    found: dict[date, Mapping[int, truth.Outcome]] = {}

    def on(day: date) -> Mapping[int, truth.Outcome]:
        if day not in found:
            day_told = told.get(day, truth.Told())
            found[day] = truth.outcomes(
                day_told.shown,
                schools,
                day,
                audience,
                taken_back=day_told.taken_back,
                read=days.read_on(day),
            )
        return found[day]

    return on


def scored_rows(
    found: Sequence[PairFile],
    days: LiveDays,
    directory: Directory,
    zips: ZipPlaces,
    zctas: Zctas,
) -> pl.DataFrame:
    """Every pair of a day that is over, scored against what the districts did
    (:func:`_outcomes_of`); a pair of another directory edition than ``directory`` is left out."""
    did = _outcomes_of(days, directory)
    rows: list[dict[str, Any]] = []
    for pair in found:
        if pair.day not in days.final:
            continue
        why = directory.edition_of(pair.directory)
        if why:
            _out(f"competitor: the pair of {pair.day} {pair.issue.value} is left out: {why}")
            continue
        rows.extend(
            rows_of(
                pair.day,
                pair.issue.value,
                did(pair.day),
                pair.ours,
                pair.theirs,
                directory,
                zips,
                zctas,
            )
        )
    return score.frame_of(rows)


type Key = tuple[date, str]
"""An issue: its school day and ``evening`` or ``morning``."""


def fresh_issues(found: Sequence[PairFile], days: LiveDays, directory: Directory) -> set[Key]:
    """The issues :func:`scored_rows` scores: a pair of ``directory``'s edition on a day that
    is over."""
    return {
        (pair.day, pair.issue.value)
        for pair in found
        if pair.day in days.final and not directory.edition_of(pair.directory)
    }


def kept_months(start: date, through: date) -> list[str]:
    """Every month (``YYYY-MM``) from ``start``'s to ``through``'s."""
    months: list[str] = []
    year, month = start.year, start.month
    while (year, month) <= (through.year, through.month):
        months.append(f"{year:04d}-{month:02d}")
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)  # noqa: PLR2004
    return months


def _month(day: date) -> str:
    return day.isoformat()[:7]


def _months_unread(held: Mapping[str, bytes | None]) -> set[str]:
    """The months whose kept rows are there and do not read."""
    found: set[str] = set()
    for month, data in held.items():
        try:
            _ = None if data is None else pairs.kept_from(data)
        except pairs.PairError:
            found.add(month)
    return found


def _read_kept(
    held: Mapping[str, bytes | None],
) -> tuple[dict[str, dict[Key, pairs.KeptIssue]], set[str]]:
    """Each month's kept issues, and the months whose file does not read."""
    by_month: dict[str, dict[Key, pairs.KeptIssue]] = {}
    unread: set[str] = set()
    for month, data in held.items():
        try:
            kept = [] if data is None else pairs.kept_from(data)
        except pairs.PairError as error:
            _out(f"competitor: the kept rows of {month} are left as they are: {error}")
            unread.add(month)
            continue
        by_month[month] = {(k.day, k.issue): k for k in kept}
    return by_month, unread


def kept_rows(
    frame: pl.DataFrame,
    fresh: set[Key],
    directory: Directory,
    held: Mapping[str, bytes | None],
) -> tuple[pl.DataFrame, dict[str, bytes]]:
    """The board's rows and the month files of kept rows that changed.

    Every issue scored now (``fresh``: its pair and its day's timeline of ``directory``'s
    edition) is kept as it was scored, with that edition's stamp; an issue kept before and not
    scored now (its pair or timeline of an earlier edition, whose indexes no longer read, or its
    pair gone) is scored from its kept rows, so a directory deploy never empties the live board;
    never one on a day the truth does not score (a planned break day, :func:`truth.scored`).
    ``held``: each month's file as the host holds it, by month; a month whose file does not read
    is neither used nor written (it is logged and left as it is)."""
    by_month, unread = _read_kept(held)
    columns = list(pairs.KEPT_COLUMNS)
    for key in sorted(fresh):
        month = _month(key[0])
        if month in unread:
            continue
        part = frame.filter((pl.col("day") == key[0]) & (pl.col("issue") == key[1]))
        rows = tuple(tuple(row) for row in part.select(columns).iter_rows())
        kept = pairs.KeptIssue(key[0], key[1], directory.stamp(), rows)
        by_month.setdefault(month, {})[key] = kept
    old = [
        {"day": k.day, "issue": k.issue, **dict(zip(columns, row, strict=True))}
        for issues in by_month.values()
        for key, k in issues.items()
        if key not in fresh and truth.scored(k.day)
        for row in k.rows
    ]
    files = {
        pairs.kept_key(month): data
        for month, issues in sorted(by_month.items())
        if issues and (data := pairs.kept_bytes(list(issues.values()))) != held.get(month)
    }
    if not old:
        return frame, files
    _out(f"competitor: {len(old)} kept rows of issues no longer read by index are scored")
    merged = pl.concat([frame, score.frame_of(old)]).sort("day", "issue", maintain_order=True)
    return merged, files


def scoreboard(  # noqa: PLR0913, PLR0917 - each of its keys
    frame: pl.DataFrame,
    backtest: Mapping[str, Any] | None,
    generated: datetime,
    trial: Mapping[str, Any] | None = None,
    fair_key: Mapping[str, Any] | None = None,
    levels: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """The published scoreboard: the live board on every closing, the live board on winter
    weather only (:func:`score.winter_only`), the archive backtest's and, with ``trial``, A, B
    and C on the trial's rows (:mod:`trial_board`), with ``fair_key``, the fair board
    (:mod:`fair`), and with ``levels``, the check of the levels of Dec 22
    (:mod:`levels_check`)."""
    live = score.board(frame)
    winter = score.board(score.winter_only(frame))
    for board in (live, winter):
        if not frame.is_empty():
            board["since"] = str(frame["day"].min())
            board["through"] = str(frame["day"].max())
    found = {
        "schema_version": pairs.SCHEMA_VERSION,
        "generated_at": generated.isoformat().replace("+00:00", "Z"),
        "live": live,
        "live_winter": winter,
        "backtest": dict(backtest) if backtest is not None else None,
    }
    if trial is not None:
        found["trial"] = dict(trial)
    if fair_key is not None:
        found["fair"] = dict(fair_key)
    if levels is not None:
        found["levels"] = dict(levels)
    return found


def trial_outcomes(
    days: LiveDays, directory: Directory, kept: Mapping[Key, trial_board.Kept]
) -> Callable[[trial_issue.CFile], dict[int, int]]:
    """Each C file's districts' outcomes by the board's own truth rule (1 no school, 0 open or
    delayed; an unknown one left out), by its index in the file: on a day that is over and of
    the directory edition in use, from the day's timeline, each district found by its LEAID (so a
    C file of an earlier edition still reads); on a day over in an earlier edition, or one the
    host has let go of (:attr:`LiveDays.other_final`), from the board's kept rows of that issue,
    where the C file is of their edition too."""
    did = _outcomes_of(days, directory)
    at = {leaid: k for k, leaid in enumerate(directory.district_ids)}

    def of(cf: trial_issue.CFile) -> dict[int, int]:
        if cf.day in days.final:
            found = did(cf.day)
            ys: dict[int, int] = {}
            for row in cf.rows:
                k = at.get(row.leaid)
                outcome = None if k is None else found.get(k)
                if outcome is not None and outcome is not truth.Outcome.UNKNOWN:
                    ys[row.k] = int(outcome is truth.Outcome.NO_SCHOOL)
            return ys
        held = kept.get((cf.day, cf.issue.value))
        if (
            cf.day in days.other_final
            and held is not None
            and trial_board.same_edition(held.directory, cf.directory)
        ):
            return dict(held.y)
        return {}

    return of


def board_issues(  # noqa: PLR0913 - the board's rows, where they are kept, and which to take
    fresh_frame: pl.DataFrame,
    fresh: set[Key],
    directory: Directory,
    held: Mapping[str, bytes | None],
    start: datetime,
    *,
    keep: Callable[[pl.DataFrame], pl.DataFrame] = score.winter_only,
) -> list[trial_board.BoardIssue]:
    """The board's rows of each issue from ``start`` on (``keep``: the winter board's by
    default), with the edition their indexes are of: an issue scored now in the edition in use,
    and an issue kept before in its own, unless its day is one the truth does not score."""
    winter = keep(fresh_frame)
    found: list[trial_board.BoardIssue] = []
    for day, issue in sorted(fresh):
        if pairs.issued_at(day, Issue(issue)) < start:
            continue
        part = winter.filter((pl.col("day") == day) & (pl.col("issue") == issue))
        found.append(trial_board.BoardIssue(day, issue, directory.stamp(), part))
    columns = list(pairs.KEPT_COLUMNS)
    for data in held.values():
        try:
            kept = [] if data is None else pairs.kept_from(data)
        except pairs.PairError:
            continue
        for k in kept:
            if (
                (k.day, k.issue) in fresh
                or not truth.scored(k.day)
                or pairs.issued_at(k.day, Issue(k.issue)) < start
            ):
                continue
            rows = [
                {"day": k.day, "issue": k.issue, **dict(zip(columns, r, strict=True))}
                for r in k.rows
            ]
            part = keep(score.frame_of(rows))
            found.append(trial_board.BoardIssue(k.day, k.issue, k.directory, part))
    return found


def _every_row(frame: pl.DataFrame) -> pl.DataFrame:
    return frame


def leaderboard_files(  # noqa: PLR0913, PLR0917 - the store, the board's rows and the trial's
    store: Store,
    frame: pl.DataFrame,
    fresh_frame: pl.DataFrame,
    fresh: set[Key],
    directory: Directory,
    held: Mapping[str, bytes | None],
    trialed: trial_board.Result,
    now: datetime,
) -> dict[str, bytes]:
    """The leaderboard to write (:mod:`leaderboard`): A and B on the live board's rows
    (``frame``), A and C on the trial's (``trialed``), and all three on the live board's rows of
    the districts a C file holds, merged into the held file; nothing when it says nothing new, or
    when anything fails (logged: nothing in it may stop the board). The trial's settings or the
    board's rows by issue failing leaves out all three this run (kept as held), never A and B."""
    try:
        start = trial_model.load_settings().rule.start
        issues = board_issues(fresh_frame, fresh, directory, held, start, keep=_every_row)
    except Exception as error:  # all three are kept as held: A and B are still scored
        _out(f"competitor: leaderboard: all three not scored this run ({error!r})")
        issues = []
    try:
        data = store.read(leaderboard.KEY)
        new = leaderboard.computed(frame, trialed.rows, issues, trialed.c_files)
        found = leaderboard.update(data, new, now)
    except Exception as error:  # nothing in the leaderboard may stop the board
        _out(f"competitor: leaderboard: not written ({error!r})")
        return {}
    if found is None:
        _out("competitor: leaderboard: unchanged; not written")
        return {}
    _out(f"competitor: leaderboard: {len(new)} issues scored this run")
    return {leaderboard.KEY: found}


def leadtime_files(  # noqa: PLR0913, PLR0917 - the store, the versions, the board's rows and C
    store: Store,
    passes: leadtime.Passes,
    fresh_frame: pl.DataFrame,
    fresh: set[Key],
    directory: Directory,
    held: Mapping[str, bytes | None],
    trialed: trial_board.Result,
    now: datetime,
    clock: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> dict[str, bytes]:
    """How early (:mod:`leadtime`): each finished live day of the board's rows (every issue in
    its own edition, from launch), A from every version of our file, B from the board's rows and
    C from the trial's C files, merged into the held file; nothing when there was nothing to
    count, or when anything fails (logged: nothing in it may stop the board). A run that had days
    to count and counted none writes the held file with one more stalled run, and warns from
    :data:`leadtime.STALLED` in a row. A run whose trial part failed counts nothing, as its C
    files were not read and a day would be counted again without them."""
    if "error" in trialed.key:
        _out("competitor: how early: not counted this run (the trial's part did not read)")
        return {}
    try:
        start = datetime(LAUNCH.year, LAUNCH.month, LAUNCH.day, tzinfo=UTC)
        issues = board_issues(fresh_frame, fresh, directory, held, start, keep=_every_row)
        days = leadtime.days_from(issues, trialed.c_files)
        data = store.read(leadtime.KEY)
        found = leadtime.update(
            data, days, passes, now, clock=clock, say=lambda text: _out(f"competitor: {text}")
        )
    except Exception as error:  # nothing in the lead-time file may stop the board
        _out(f"competitor: how early: not written ({error!r})")
        return {}
    if found is None:
        _out("competitor: how early: nothing to count; not written")
        return {}
    written = leadtime.held_of(found)
    _out(f"competitor: how early: {len(written.days)} days held")
    if written.stalled_runs >= leadtime.STALLED:
        _out(
            f"::warning::competitor: how early: no day counted for {written.stalled_runs} runs "
            "in a row; the lines above say why (the budget, a version not read, the listing)"
        )
    return {leadtime.KEY: found}


def over_for_the_trial(days: LiveDays, kept: Mapping[Key, trial_board.Kept]) -> frozenset[date]:
    """The days that are over for the trial's rule: every finished one, but a day the host has let
    go of that was never scored (no issue of it kept), whose outcomes nobody knows any more. The
    rule waits for such a day and gives it up, as it does one that never ends."""
    scored = {day for day, _issue in kept}
    never = {day for day in days.gone if day not in scored and truth.scored(day)}
    return (days.final | days.other_final) - never


def score_trial(  # noqa: PLR0913, PLR0917 - the store, the places, the days and the board's rows
    store: Store,
    directory: Directory,
    days: LiveDays,
    fresh_frame: pl.DataFrame,
    fresh: set[Key],
    held: Mapping[str, bytes | None],
    now: datetime,
    fair_days: trial_board.FairDays | None = None,
) -> trial_board.Result:
    """The trial's part of the score run (:func:`trial_board.score_trial`); any failure is
    logged and leaves the board as it is, with the failure in the scoreboard's ``trial`` key. A
    month of kept rows that does not read, with a day of the trial's the host has let go of in it,
    is such a failure: without those rows the rule would count fewer storms than there were."""
    began = time.monotonic()
    try:
        start = trial_model.load_settings().rule.start
        kept = trial_board.kept_by_issue(held)
        lost = sorted(_months_unread(held) & {_month(d) for d in days.gone if d >= start.date()})
        if lost:
            raise pairs.PairError(f"the kept rows of {', '.join(lost)} do not read")
        found = trial_board.score_trial(
            store,
            directory,
            over_for_the_trial(days, kept),
            trial_outcomes(days, directory, kept),
            board_issues(fresh_frame, fresh, directory, held, start),
            now,
            fair_days=fair_days,
        )
    except Exception as error:  # nothing in the trial may stop the board
        _out(f"competitor: trial: not scored ({error!r})")
        return trial_board.Result(key={"error": repr(error)})
    _out(f"competitor: trial: scored in {time.monotonic() - began:.1f} s")
    return found


def fair_scored(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
    held: bytes | None,
    found: Sequence[PairFile],
    days: LiveDays,
    directory: Directory,
    zips: ZipPlaces,
    c_files: trial_board.CFiles,
    lists: Callable[[], fair.Lists] = fair.Lists.load,
) -> dict[str, Any]:
    """The scoreboard's ``fair`` key (:mod:`fair`) from the same pairs, day timelines and C
    files as the boards, over the days ``held`` (the published scoreboard) keeps. A day the host
    has let go of (:attr:`LiveDays.gone`) is not scored: it keeps the sums held, and with none
    held it is left out. It may raise."""
    told = _told_by_day(days)
    new = fair.days_from(
        found,
        days.timelines,
        told,
        audience_of(days, directory, told),
        days.final,
        directory,
        zips,
        c_files,
        lists(),
        days.read,
    )
    key = fair.board(fair.merged(fair.held_days(held), new))
    _out(f"competitor: fair board: {len(key['days'])} days; {fair.summary_line(key)}")
    return key


def fair_board(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
    held: bytes | None,
    found: Sequence[PairFile],
    days: LiveDays,
    directory: Directory,
    zips: ZipPlaces,
    trialed: trial_board.Result,
    lists: Callable[[], fair.Lists] = fair.Lists.load,
) -> dict[str, Any] | None:
    """:func:`fair_scored`, or the key as it was held when it fails (logged): nothing in it may
    stop the board."""
    try:
        return fair_scored(held, found, days, directory, zips, trialed.c_files, lists)
    except Exception as error:  # nothing in the fair board may stop the board
        _out(f"::warning::competitor: fair board: not scored, left as it was held ({error!r})")
        return _held_key(held, "fair")


def levels_scored(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
    held: Mapping[str, Any] | None,
    days: LiveDays,
    directory: Directory,
    trialed: trial_board.Result,
    now: datetime,
    lists: Callable[[], fair.Lists] = fair.Lists.load,
) -> Mapping[str, Any] | None:
    """The scoreboard's ``levels`` key (:mod:`levels_check`): a new block when another whole week
    is over, else ``held``, the block as published (``None``: there is none yet). Nothing is
    scored once the levels before Dec 22 are the served ones again, nor in a run whose trial part
    did not read everything. It may raise."""
    if anchor.earlier_priors(PredictConfig.load()) is None:
        _out("competitor: levels: the levels before Dec 22 are served again; no longer checked")
        return held
    if "error" in trialed.key or trialed.key.get("hold") is not None:
        _out("competitor: levels: not scored this run (the trial's part did not read)")
        return held
    checked = trialed.key.get("checked_through")
    through = levels_check.week_end(
        None if checked is None else date.fromisoformat(checked), now.date()
    )
    if through is None or levels_check.stands(held, through):
        return held
    told = _told_by_day(days)
    choices = fair.Choices.of(
        days.timelines,
        told,
        audience_of(days, directory, told),
        days.final,
        directory,
        lists(),
        days.read,
    )
    return levels_check.made(held, trialed.c_files, trialed.rows, choices, through)


def levels_key(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
    published: bytes | None,
    days: LiveDays,
    directory: Directory,
    trialed: trial_board.Result,
    now: datetime,
    lists: Callable[[], fair.Lists] = fair.Lists.load,
) -> Mapping[str, Any] | None:
    """:func:`levels_scored`, or the key as it was held when it fails (logged): nothing in it may
    stop the board. It says whether the levels stay on every run, in one line, a warning where the
    rule sends them back, and warns in a second where the two choices of districts differ."""
    held = _held_key(published, "levels")
    try:
        found = levels_scored(held, days, directory, trialed, now, lists)
        if found is None:
            _out("competitor: levels: no week checked yet; the first one ends Jan 10, 2027")
            return None
        warning = "::warning::" if levels_check.warns(found) else ""
        lines = [warning + "competitor: levels: " + levels_check.first_line(found)]
        if (parted := levels_check.parted(found)) is not None:
            lines.append("::warning::competitor: levels: " + parted)
        lines += ["competitor: levels: " + line for line in levels_check.more_lines(found)]
    except Exception as error:  # nothing in the check may stop the board
        _out(f"::warning::competitor: levels: not scored, left as they were held ({error!r})")
        return held
    for line in lines:
        _out(line)
    return found


def _held_key(held: bytes | None, name: str) -> dict[str, Any] | None:
    """One key of the published scoreboard as it stands (``None``: there is none)."""
    try:
        body = json.loads(held or b"{}")
    except ValueError:
        return None
    found = body.get(name) if isinstance(body, dict) else None
    return found if isinstance(found, dict) else None


def scoreboard_changed(held: bytes | None, board: Mapping[str, Any]) -> bool:
    """Whether ``board`` says anything the published scoreboard ``held`` does not (its time
    aside): a run with nothing new writes nothing, so it makes no commit and no deploy."""
    if held is None:
        return True
    try:
        before = json.loads(held)
    except ValueError:
        return True
    if not isinstance(before, dict):
        return True
    after = json.loads(json.dumps(board, sort_keys=True, default=str))
    before.pop("generated_at", None)
    after.pop("generated_at", None)
    return bool(before != after)


@dataclass(frozen=True, slots=True)
class Scored:
    """What a score run made: the board's rows, the scoreboard, and the files to write."""

    frame: pl.DataFrame
    board: Mapping[str, Any]
    scoreboard: bytes
    files: Mapping[str, bytes]


def score_days(  # noqa: PLR0913, PLR0917 - the run's inputs, read
    store: Store,
    found: Sequence[PairFile],
    days: LiveDays,
    directory: Directory,
    zips: ZipPlaces,
    zctas: Zctas,
    held: Mapping[str, bytes | None],
    backtest: Mapping[str, Any] | None,
    passes: leadtime.Passes,
    now: datetime,
) -> Scored:
    """Every board, the trial and its switch from what the run read (``held``: each month's kept
    rows). The fair board is worked out once: the trial's switch asks for it with the C files it
    read, and the scoreboard then says what the switch saw. The check of the levels of Dec 22 comes
    last, from what the trial read (:func:`levels_key`)."""
    fresh_frame = scored_rows(found, days, directory, zips, zctas)
    fresh = fresh_issues(found, days, directory)
    frame, files = kept_rows(fresh_frame, fresh, directory, held)
    published = store.read(pairs.SCOREBOARD_KEY)
    fair_now: list[dict[str, Any]] = []

    def fair_days(c_files: trial_board.CFiles) -> Sequence[fair.Day]:
        fair_now.append(fair_scored(published, found, days, directory, zips, c_files))
        return [*fair_now[-1]["days"]]

    trialed = score_trial(store, directory, days, fresh_frame, fresh, held, now, fair_days)
    fair_key = (
        fair_now[-1] if fair_now else fair_board(published, found, days, directory, zips, trialed)
    )
    files |= trialed.files | leaderboard_files(
        store, frame, fresh_frame, fresh, directory, held, trialed, now
    )
    files.update(leadtime_files(store, passes, fresh_frame, fresh, directory, held, trialed, now))
    levels = levels_key(published, days, directory, trialed, now)
    board = scoreboard(frame, backtest, now, trialed.key, fair_key, levels)
    data = json.dumps(board, separators=(",", ":"), sort_keys=True, default=str).encode()
    if scoreboard_changed(published, board):
        files[pairs.SCOREBOARD_KEY] = data
    else:
        _out("competitor: the scoreboard is unchanged; not written")
    return Scored(frame, board, data, files)


# --- the world --------------------------------------------------------------------------------


@dataclass(slots=True)
class Http:  # pragma: no cover - the network
    """GETs with two tries, through one client."""

    client: httpx.Client

    def get(self, url: str) -> bytes:
        return self._get(url, None)

    def get_range(self, url: str, offset: int, length: int | None) -> bytes:
        end = "" if length is None else str(offset + length - 1)
        return self._get(url, f"bytes={offset}-{end}")

    def _get(self, url: str, span: str | None) -> bytes:
        error: Exception | None = None
        for _ in range(2):
            try:
                answer = self.client.get(url, headers={"Range": span} if span else None)
                answer.raise_for_status()
                if span is not None and answer.status_code != httpx.codes.PARTIAL_CONTENT:
                    raise blend.BlendError(f"{url}: a range read answered {answer.status_code}")
                return answer.content
            except httpx.HTTPStatusError as caught:
                if caught.response.status_code == httpx.codes.NOT_FOUND:
                    raise blend.MissingFileError(f"{url}: not in the bucket") from caught
                error = caught
            except httpx.HTTPError as caught:
                error = caught
        assert error is not None  # noqa: S101 - two tries, each raised or returned
        raise error


TRIAL_RECORD_KEY: Final = "v1/predictions/trial-pass.json"
"""The predict pass's beside record (stage 2), in the same commit as the file it describes."""
API_RESERVE: Final = 200
"""The GitHub API calls of the hour that reading our file's versions leaves unused (the job's
token allows 5,000 an hour, shared by every workflow of the repository): the pairs' own listings,
this run's and the next runs', and the other jobs keep theirs."""
RAW_MEDIA: Final = "application/vnd.github.raw+json"
"""The API's media type for a file's own bytes (up to 100 MB; our file is under 10)."""


class ApiReserveError(RuntimeError):
    """Reading on would spend the API calls kept for the pairs (:data:`API_RESERVE`)."""


@dataclass(slots=True)
class History:  # pragma: no cover - GitHub's API
    """Our published file as it stood at a moment (the live host's last commit of it at or
    before then), and the predict pass's beside record at that same commit. With ``token`` (the
    job's own), every API call is authenticated and the versions are read through the API."""

    http: Http
    token: str | None
    shas: dict[datetime, str] = field(default_factory=dict)
    remaining: int | None = None
    """The API calls left this hour, as the last answer said."""

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        return headers

    def _note(self, answer: httpx.Response) -> None:
        left = answer.headers.get("x-ratelimit-remaining", "")
        if left.isdigit():
            self.remaining = int(left)

    def sha(self, moment: datetime) -> str:
        if moment not in self.shas:
            until = moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
            answer = self.http.client.get(
                f"https://api.github.com/repos/{LIVE_REPOSITORY}/commits",
                params={"path": PREDICTIONS_KEY, "until": until, "per_page": 1},
                headers=self._headers(),
            )
            self._note(answer)
            answer.raise_for_status()
            commits = answer.json()
            if not commits:
                raise served.ServedError(f"no predictions file before {until}")
            self.shas[moment] = str(commits[0]["sha"])
        return self.shas[moment]

    def __call__(self, moment: datetime) -> bytes:
        raw = f"https://raw.githubusercontent.com/{LIVE_REPOSITORY}/{self.sha(moment)}/"
        return self.http.get(raw + PREDICTIONS_KEY)

    def commits(self, since: datetime, until: datetime) -> list[tuple[datetime, str]]:
        """Every commit of our file after ``since`` and at or before ``until``, with the newest
        at or before ``since`` first, oldest first (:class:`leadtime.Passes`)."""
        url = f"https://api.github.com/repos/{LIVE_REPOSITORY}/commits"
        first, last = (m.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ") for m in (since, until))
        found: dict[str, datetime] = {}
        page = 1
        while True:
            params: dict[str, str | int] = {
                "path": PREDICTIONS_KEY,
                "since": first,
                "until": last,
                "per_page": 100,
                "page": page,
            }
            answer = self.http.client.get(url, params=params, headers=self._headers())
            self._note(answer)
            answer.raise_for_status()
            commits = answer.json()
            for c in commits:
                moment = datetime.fromisoformat(c["commit"]["committer"]["date"])
                if since < moment <= until:
                    found[str(c["sha"])] = moment
            if len(commits) < 100:  # noqa: PLR2004 - GitHub's largest page
                break
            page += 1
        before = self.http.client.get(
            url,
            params={"path": PREDICTIONS_KEY, "until": first, "per_page": 1},
            headers=self._headers(),
        )
        self._note(before)
        before.raise_for_status()
        for c in before.json():
            found[str(c["sha"])] = datetime.fromisoformat(c["commit"]["committer"]["date"])
        return sorted((moment, sha) for sha, moment in found.items())

    def read(self, version: str) -> bytes:
        """One version of our file (:class:`leadtime.Passes`): with a token, its contents at that
        commit through the API (two tries; a refusal is not tried again), and none once the
        hour's calls left are down to :data:`API_RESERVE`; without one, from
        raw.githubusercontent.com, as the pairs' A is.

        Raises:
            ApiReserveError: the calls left are kept for the pairs (the run stops reading).
        """
        if not self.token:
            raw = f"https://raw.githubusercontent.com/{LIVE_REPOSITORY}/{version}/"
            return self.http.get(raw + PREDICTIONS_KEY)
        if self.remaining is not None and self.remaining <= API_RESERVE:
            raise ApiReserveError(f"{self.remaining} API calls left this hour, kept for the pairs")
        url = f"https://api.github.com/repos/{LIVE_REPOSITORY}/contents/{PREDICTIONS_KEY}"
        headers = {**self._headers(), "Accept": RAW_MEDIA}
        error: Exception | None = None
        for _ in range(2):
            try:
                answer = self.http.client.get(url, params={"ref": version}, headers=headers)
                self._note(answer)
                answer.raise_for_status()
            except httpx.HTTPStatusError as caught:
                if caught.response.status_code < httpx.codes.INTERNAL_SERVER_ERROR:
                    raise
                error = caught
            except httpx.HTTPError as caught:
                error = caught
            else:
                return answer.content
        assert error is not None  # noqa: S101 - two tries, each raised or returned
        raise error

    def record(self, moment: datetime) -> bytes | None:
        """The beside record at the paired file's commit: ``None`` only for a 404 (no record);
        any other failure raises, so the C file is made next run (DECISIONS2 1)."""
        raw = f"https://raw.githubusercontent.com/{LIVE_REPOSITORY}/{self.sha(moment)}/"
        try:
            return self.http.get(raw + TRIAL_RECORD_KEY)
        except blend.MissingFileError:
            return None


def predictions_history(http: Http, token: str | None) -> History:  # pragma: no cover - GitHub
    """Our published file as it stood at a moment, with the beside record at its commit."""
    return History(http, token)


@dataclass(frozen=True, slots=True)
class PagesStore:
    """Reads the live host's public files; writes go to ``writer`` (or nowhere). The pair index
    and the month files of kept rows are read through the writer when there is one: the public
    copy can lag a deploy behind (Pages caches a file up to about 10 minutes), an index read
    stale would drop the pairs of the run before, and a month file read stale would drop the
    rows kept the run before and be written back without them. So are the trial's changing files,
    the leaderboard (a stale copy would lose the issues the run before added), the lead-time
    file (one would lose the days the run before counted) and the scoreboard (one would lose the
    fair board's days of the run before)."""

    http: Http
    root: str
    writer: Store | None

    def read(self, key: str) -> bytes | None:
        if self.writer is not None and (
            key in {pairs.INDEX_KEY, pairs.SCOREBOARD_KEY, leaderboard.KEY, leadtime.KEY}
            or key.startswith(pairs.KEPT_PREFIX)
            or key in trial_issue.THROUGH_WRITER
        ):
            return self.writer.read(key)
        try:
            return self.http.get(self.root + key)
        except blend.MissingFileError:
            return None

    def write(self, files: Mapping[str, bytes]) -> None:
        if self.writer is not None:
            self.writer.write(files)


def _store(args: argparse.Namespace, http: Http) -> Store:  # pragma: no cover - the hosts
    from snowlight.live.publishers import DirPublisher, GitHubPublisher  # noqa: PLC0415
    from snowlight.predict import inputs  # noqa: PLC0415

    if args.host == "dir":
        if args.host_dir is None:
            raise SystemExit("--host dir needs --host-dir")
        return DirPublisher(args.host_dir)
    writer: Store | None = None
    if args.host == "github":
        token = os.environ.get("LIVE_HOST_TOKEN", "")
        if not token:
            raise SystemExit("--host github needs LIVE_HOST_TOKEN in the environment")
        writer = GitHubPublisher(
            repository=LIVE_REPOSITORY,
            token=token,
            client=inputs.client(),
            branch="main",
            message="Publish the competitor comparison",
            default_message="Publish the competitor comparison",
        )
    return PagesStore(http, args.live_root, writer)


def _directory(args: argparse.Namespace) -> Directory:  # pragma: no cover - the live site
    """The directory in use, with its content digest: the deployed edition's, or that of the
    ``--site-data`` files given."""
    from snowlight.predict import inputs  # noqa: PLC0415
    from snowlight.schemas.directory import written_edition  # noqa: PLC0415

    if args.site_data is not None:
        meta = (args.site_data / "meta.json").read_bytes()
        points = (args.site_data / "points.bin").read_bytes()
        digest = written_edition(meta, points).content_sha256
        return replace(places.read_directory(meta, points), content_sha256=digest)
    deployed, found = inputs.read_deployed_meta(
        args.site, args.repository, os.environ.get("GITHUB_TOKEN")
    )
    return replace(
        places.directory_of(found, deployed.points), content_sha256=deployed.content_sha256
    )


def _http() -> Http:  # pragma: no cover - the network
    from snowlight.predict import inputs  # noqa: PLC0415

    return Http(inputs.client())


def zips_of(directory: Directory, zctas: Zctas, latest: bytes) -> ZipPlaces:
    """Each school's ZIP code, and each ZIP code's time zone from our file ``latest`` (its
    districts' zones, by index).

    Raises:
        served.ServedError: ``latest`` does not read, or is of another directory edition
            (as for a few minutes after a directory deploy): no run reads it then.
    """
    found = served.parse(latest)
    other = directory.edition_of(found.get("directory"))
    if other:
        raise served.ServedError(f"our file is of another edition: {other}")
    return places.zip_places(zctas, directory, served.school_zones(found, directory))


def _zips(directory: Directory, zctas: Zctas, latest: bytes) -> ZipPlaces:  # pragma: no cover
    try:
        return zips_of(directory, zctas, latest)
    except served.ServedError as error:
        raise SystemExit(f"competitor: {error}; nothing done this run") from error


def run_run(args: argparse.Namespace) -> int:  # pragma: no cover - the network
    """Run ``competitor run``."""
    http = _http()
    store = _store(args, http)
    directory = _directory(args)
    zctas = places.load_zctas()
    found_history = predictions_history(http, os.environ.get("GITHUB_TOKEN"))
    history: Callable[[datetime], bytes] = found_history
    record: Callable[[datetime], bytes | None] | None = found_history.record
    if args.predictions is not None:
        fixed = args.predictions.read_bytes()
        history = lambda _moment: fixed  # noqa: E731 - one file for every issue
        record = None
    reader = blend.Reader(http.get, http.get_range, nbm.cells(zctas.lat, zctas.lon), workers=8)
    world = World(directory, zctas, reader, history)
    now = datetime.now(UTC) if args.now is None else datetime.fromisoformat(args.now)
    zips = _zips(directory, zctas, history(now))
    if args.backfill_from is not None:
        held = store.read(pairs.INDEX_KEY)
        have = [
            (e["day"], e["issue"]) for e in [*pairs.index_entries(held), *pairs.index_skipped(held)]
        ]
        issues = missing_issues(have, date.fromisoformat(args.backfill_from), now, args.max_issues)
    elif args.day is not None:
        issues = [(date.fromisoformat(args.day), Issue(args.issue))]
    else:
        issues = [pairs.latest_issue(now)]
    out: Path = args.out

    def keep(key: str, data: bytes) -> None:
        path = out / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    early = None if args.issued_at is None else datetime.fromisoformat(args.issued_at)
    clock = lambda: datetime.now(UTC)  # noqa: E731 - the wall clock
    c_read = trial_issue.blend_read(reader)
    maker = None if early is not None else trial_issue.maker_of(store, c_read, record)
    written = run_issues(world, store, zips, issues, clock, keep, early, trial=maker)
    _out(f"competitor: {written} of {len(issues)} issues written")
    if maker is not None:
        try:
            filled = trial_issue.backfill(
                trial_issue.Backfill(history, c_read, directory, record),
                store,
                zips,
                maker,
                args.max_issues - written,
                clock,
                lambda data: pairs.from_bytes(data, zctas),
            )
        except Exception as error:  # the pairs are written: nothing in C stops a run
            _out(f"competitor: trial: the backfill stopped ({error!r}); it asks again next run")
        else:
            _out(f"competitor: trial: {filled} C files backfilled")
    return 0


def run_score(args: argparse.Namespace) -> int:  # pragma: no cover - the network
    """Run ``competitor score``."""
    from snowlight.predict import dark_reads, host_files  # noqa: PLC0415

    http = _http()
    store = _store(args, http)
    directory = _directory(args)
    zctas = places.load_zctas()
    reading = PagesStore(http, args.live_root, None)
    latest = reading.read(PREDICTIONS_KEY)
    if latest is None:
        raise SystemExit("the live host holds no predictions file")
    zips = _zips(directory, zctas, latest)
    found: list[PairFile] = []
    for entry in pairs.index_entries(store.read(pairs.INDEX_KEY)):
        data = store.read(entry["key"])
        if data is None:
            continue
        try:
            found.append(pairs.from_bytes(data, zctas))
        except pairs.PairError as error:
            _out(f"competitor: {entry['key']}: {error}")
    index_data = reading.read("v1/live/days/index.json")
    if index_data is None:
        raise SystemExit("the live host holds no day index")
    index = host_files.index(index_data, where="live/days/index.json")
    try:
        reads = morning_reads.MorningReads.from_bytes(reading.read(READS_KEY))
    except ValueError as error:  # an open day read without it could be a false one
        raise SystemExit(
            f"competitor: {READS_KEY} does not read ({type(error).__name__}); nothing done this run"
        ) from error

    def timeline(day: date) -> DayTimeline | None:
        data = reading.read(f"v1/live/days/{day.isoformat()}.json")
        return None if data is None else dark_reads.timeline(data, where=f"live/days/{day}.json")

    now = datetime.now(UTC)
    held = {m: store.read(pairs.kept_key(m)) for m in kept_months(LAUNCH, now.date())}
    days = with_kept(live_days(index, timeline, directory, reads, now), held, directory)
    backtest = (
        json.loads(args.backtest.read_text(encoding="utf-8")) if args.backtest.is_file() else None
    )
    passes = predictions_history(http, os.environ.get("GITHUB_TOKEN"))
    done = score_days(store, found, days, directory, zips, zctas, held, backtest, passes, now)
    if args.frame is not None:
        done.frame.write_parquet(args.frame)
    if done.files:
        store.write(done.files)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "scoreboard.json").write_bytes(done.scoreboard)
    _out("competitor: live " + score.summary_line(done.board["live"]))
    return 0


def _host_options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--host",
        choices=("none", "dir", "github"),
        default="none",
        help="where pair files and the scoreboard are written (none: read the live host only)",
    )
    parser.add_argument("--host-dir", type=Path, default=None)
    parser.add_argument("--live-root", default=LIVE_ROOT, help="the live host's public root")
    parser.add_argument("--site", default="https://snowlightmap.com")
    parser.add_argument("--repository", default="viaate/jsalcards")
    parser.add_argument(
        "--site-data", type=Path, default=None, help="read meta.json and points.bin here instead"
    )
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)


def register(commands: Any, name: str, summary: str) -> None:
    """Add ``competitor`` (``name``, with its help line ``summary``) and its subcommands. The
    top-level parser calls this only for a competitor command (``snowlight.cli.build_parser``),
    so no other command imports this package."""
    parser = commands.add_parser(name, help=summary)
    actions = parser.add_subparsers(title="actions", metavar="<action>", required=True)
    run = actions.add_parser("run", help="one issue's pair, or every missing one")
    _host_options(run)
    run.add_argument("--day", default=None, help="the school day (YYYY-MM-DD)")
    run.add_argument("--issue", choices=[i.value for i in Issue], default=Issue.MORNING.value)
    run.add_argument("--now", default=None, help="the clock (ISO time; default now)")
    run.add_argument(
        "--issued-at", default=None, help="take --day's issue this early (a day still ahead)"
    )
    run.add_argument("--backfill-from", default=None, help="make every missing issue since")
    run.add_argument("--max-issues", type=int, default=MAX_ISSUES)
    run.add_argument("--predictions", type=Path, default=None, help="our file, for every issue")
    run.set_defaults(handler=run_run)
    scored = actions.add_parser("score", help="score every pair whose day is over")
    _host_options(scored)
    scored.add_argument("--backtest", type=Path, default=BACKTEST_PATH)
    scored.add_argument("--frame", type=Path, default=None, help="every scored row (parquet)")
    scored.set_defaults(handler=run_score)
    from snowlight.competitor import backtest, calibration  # noqa: PLC0415

    backtest.register(actions)
    calibration.register(actions)
