"""ZIP codes, the directory, what a predictions file gives us, and the live truth (all made up)."""

import gzip
import json
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import date

import numpy as np
import pytest

from snowlight.competitor import cli, places, served, truth
from snowlight.competitor.truth import Outcome
from snowlight.directory.points import NO_DISTRICT, encode
from snowlight.predict.calendar import likely_break
from snowlight.predict.config import PredictConfig
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.vocab import Reason, Status

LABELS = PredictConfig.load().labels
ZCTA_CSV = "zcta,lat,lon\n10001,40.75,-73.99\n55401,44.98,-93.27\n80202,39.75,-104.99\n"


def _zctas() -> places.Zctas:
    return places.read_zctas(gzip.compress(ZCTA_CSV.encode()))


def _directory() -> places.Directory:
    """Seven schools: district 1 has three eligible schools near New York and one charter,
    district 0 two near Minneapolis; one private school near Denver."""
    lat = [40.70, 40.80, 40.76, 40.71, 44.90, 45.00, 39.70]
    lon = [-74.00, -73.95, -73.98, -74.01, -93.30, -93.20, -105.00]
    district = [1, 1, 1, 1, 0, 0, NO_DISTRICT]
    kind = [0, 0, 0, 0x02, 0, 0, 0x01]
    meta = {
        "schema_version": 1,
        "generated_on": "2026-10-14",
        "count": 7,
        "ids": [f"36000010000{i}" for i in range(6)] + ["A0000001"],
        "names": [f"School {i}" for i in range(7)],
        "districts": {"ids": ["2700001", "3600001"], "names": ["District A", "District B"]},
        "school_years": {"public": "2024-2025", "private": "2023-2024"},
    }
    points = encode([round(x * 1e6) for x in lon], [round(y * 1e6) for y in lat], district, kind, 2)
    return places.read_directory(json.dumps(meta).encode(), points)


def test_the_zip_codes_read_and_a_bad_code_is_refused() -> None:
    found = _zctas()
    assert found.codes == ("10001", "55401", "80202")
    assert len(found) == 3
    with pytest.raises(ValueError, match="not a ZIP code"):
        places.read_zctas(gzip.compress(b"zcta,lat,lon\n1234,1,2\n"))
    assert len(places.load_zctas()) == 33791


def test_a_file_is_read_by_index_only_in_the_directory_s_own_edition() -> None:
    directory = _directory()
    stamp = {"districts": 2, "generated_on": "2026-10-14", "schools": 7}
    assert directory.stamp() == stamp
    assert directory.edition_of(stamp) == ""
    assert directory.edition_of({**stamp, "schools": 8}).startswith("directory 2026-10-14 (8")
    assert directory.edition_of({**stamp, "generated_on": "2026-12-01"}) != ""
    assert directory.edition_of(None) == "no directory stamp"
    digested = replace(directory, content_sha256="a" * 64)
    assert digested.stamp() == {**stamp, "content_sha256": "a" * 64}
    assert digested.edition_of(stamp) == ""  # no digest on the file: the stamp decides
    assert digested.edition_of(stamp, "a" * 64) == ""
    assert digested.edition_of(stamp, "b" * 64) == "directory 2026-10-14 of other content"
    assert digested.edition_of({**stamp, "content_sha256": "b" * 64}) != ""


def test_the_directory_and_its_eligible_schools() -> None:
    directory = _directory()
    assert len(directory) == 7
    assert directory.eligible.tolist() == [True, True, True, False, True, True, False]
    assert directory.private.tolist() == [False] * 6 + [True]
    assert places.state_of_school(directory, 0) == "NY"
    assert places.state_of_school(directory, 6) is None


def test_schools_take_the_nearest_zip_code_and_zip_codes_the_nearest_zone() -> None:
    directory = _directory()
    zones = ["America/New_York"] * 4 + ["America/Chicago"] * 2 + ["America/Denver"]
    found = places.zip_places(_zctas(), directory, zones)
    assert found.school_zip.tolist() == [0, 0, 0, 0, 1, 1, 2]
    assert found.zone == ("America/New_York", "America/Chicago", "America/Denver")
    # The private school near Denver names no state: the nearest public school does.
    assert found.state == ("NY", "MN", "MN")
    assert found.region == ("northeast", "upper_midwest", "upper_midwest")
    with pytest.raises(ValueError, match="no school"):
        places.zip_places(_zctas(), directory, [None] * 7)
    with pytest.raises(ValueError, match="no points"):
        places.nearest(np.array([1.0]), np.array([1.0]), np.array([]), np.array([]))


def test_points_and_meta_that_disagree_are_refused() -> None:
    meta = json.dumps(
        {
            "schema_version": 1,
            "generated_on": "2026-10-14",
            "count": 1,
            "ids": ["360000100000"],
            "names": ["School"],
            "districts": {"ids": ["3600001"], "names": ["District"]},
            "school_years": {"public": "2024-2025", "private": "2023-2024"},
        }
    ).encode()
    with pytest.raises(ValueError, match="other schools"):
        places.read_directory(meta, encode([1, 2], [1, 2], [0, 0], [0, 0], 1))


def _predictions() -> dict[str, object]:
    def day(p: float, kind: str = "pooled", state: str = "forecast") -> dict[str, object]:
        return {"p_no_school": p, "p_delay": 0.0, "state": state, "why": {"base": {"kind": kind}}}

    return {
        "days": ["2026-12-07", "2026-12-08"],
        "generated_at": "2026-12-07T10:37:00Z",
        "directory": {"districts": 2, "generated_on": "2026-10-14", "schools": 7},
        "zones": ["America/New_York", "America/Denver"],
        "districts": [
            {
                "district": 1,
                "time_zone": "America/New_York",
                "days": [day(0.62, "class"), day(0.01)],
            },
            {
                "district": 0,
                "time_zone": "America/Chicago",
                "days": [day(0.0, state="no_threat"), day(0.05)],
            },
        ],
        "schools": [{"school": 6, "zone": 1, "days": [0, 0]}],
    }


def test_our_side_reads_the_day_asked() -> None:
    found = served.parse(json.dumps(_predictions()).encode())
    ours = served.ours_on(found, date(2026, 12, 7))
    assert ours.p == {1: 0.62}
    assert ours.alert == {1: True}
    assert ours.delay == {1: 0.0}
    assert served.ours_on(found, date(2026, 12, 8)).p == {1: 0.01, 0: 0.05}
    assert served.generated_at(found) == "2026-12-07T10:37:00Z"
    zones = served.school_zones(found, _directory())
    assert zones == ["America/New_York"] * 4 + ["America/Chicago"] * 2 + ["America/Denver"]
    with pytest.raises(served.ServedError, match="not 2026-12-09"):
        served.ours_on(found, date(2026, 12, 9))
    # A file of a directory with more districts than ours names an index past it.
    with pytest.raises(served.ServedError, match="district 1 of 1"):
        served.ours_on(found, date(2026, 12, 7), 1)
    with pytest.raises(served.ServedError, match="does not read"):
        served.parse(b"{")
    with pytest.raises(served.ServedError, match="no days"):
        served.parse(b"[]")


def _timeline(
    day: str, entries: list[tuple[int, list[tuple[Status | None, int | None]]]]
) -> DayTimeline:
    schools = [school for school, _ in entries]
    gaps = [b - a - 1 for a, b in zip([-1, *schools], schools, strict=False)]
    flat = [change for _, changes in entries for change in changes]
    shifted = [s for s, _ in flat if s in (Status.DELAYED, Status.EARLY_DISMISSAL)]
    body = {
        "schema_version": 1,
        "day": day,
        "generated_at": "2026-12-08T12:00:00Z",
        "directory": {"districts": 2, "generated_on": "2026-10-14", "schools": 7},
        "content_sha256": None,
        "final": True,
        "gaps": gaps,
        "counts": [len(changes) for _, changes in entries],
        "minutes": [300 + k for k in range(len(flat))],
        "statuses": [None if s is None else int(s) for s, _ in flat],
        "reasons": [r for _, r in flat],
        "shifts": [120] * len(shifted),
        "clocks": [600] * len(shifted),
        "details": [],
    }
    return DayTimeline.model_validate_json(json.dumps(body))


def test_a_school_s_last_status_counts_and_a_status_taken_back_does_not() -> None:
    found = truth.last_shown(
        _timeline(
            "2026-12-07",
            [
                (0, [(Status.DELAYED, 0), (Status.CLOSED, 0)]),
                (1, [(Status.CLOSED, None), (None, None)]),
                (4, [(Status.CLOSED, int(Reason.POWER_OUTAGE))]),
            ],
        ),
        LABELS,
    )
    assert found[0] == truth.Shown(Status.CLOSED, 0)
    assert 1 not in found
    assert not found[4].winter
    assert truth.Shown(Status.CLOSED, None).winter


def test_district_outcomes_follow_the_shares_and_the_audience() -> None:
    directory = _directory()
    schools = truth.district_schools(directory)
    assert [s.tolist() for s in schools] == [[4, 5], [0, 1, 2]]
    day = date(2026, 12, 7)
    closed = {0: truth.Shown(Status.CLOSED, 0), 1: truth.Shown(Status.REMOTE, None)}
    audience = {1: date(2026, 11, 2), 0: date(2026, 12, 8)}
    assert truth.outcomes(closed, schools, day, audience) == {1: Outcome.NO_SCHOOL}
    delayed = {0: truth.Shown(Status.DELAYED, 0), 1: truth.Shown(Status.DELAYED, 1)}
    assert truth.outcomes(delayed, schools, day, audience)[1] is Outcome.DELAYED
    # One of three schools shown: neither open nor closed. District 0 is carried only from
    # a later day, so its silence says nothing yet.
    partly = {0: truth.Shown(Status.CLOSED, 0)}
    assert truth.outcomes(partly, schools, day, audience) == {}
    assert truth.outcomes({}, schools, day, audience) == {1: Outcome.OPEN}
    assert truth.outcomes({}, schools, date(2026, 12, 9), audience) == {
        0: Outcome.OPEN,
        1: Outcome.OPEN,
    }
    # A closing for a power outage is not a snow day.
    outage = {k: truth.Shown(Status.CLOSED, int(Reason.POWER_OUTAGE)) for k in (0, 1, 2)}
    assert truth.outcomes(outage, schools, day, audience) == {}


def test_a_planned_break_day_gives_no_outcome_as_the_labels_read_none() -> None:
    # Tuesday of Thanksgiving week 2026: every eligible school of district 1 shown closed and
    # naming no reason, district 0 shown nothing. The labels read no district that day
    # (``predict.labels``, ``break``): a closing listed then is mostly a planned day off, and a
    # quiet list says nothing about the weather. The board's truth leaves both unknown too.
    directory = _directory()
    schools = truth.district_schools(directory)
    audience = {0: date(2026, 11, 2), 1: date(2026, 11, 2)}
    shown = truth.last_shown(
        _timeline("2026-11-24", [(k, [(Status.CLOSED, None)]) for k in (0, 1, 2)]), LABELS
    )
    assert all(lit.winter for lit in shown.values())
    assert truth.outcomes(shown, schools, date(2026, 11, 24), audience) == {}
    # The same schools a week before, a school day like any other: no school and open.
    assert truth.outcomes(shown, schools, date(2026, 11, 17), audience) == {
        0: Outcome.OPEN,
        1: Outcome.NO_SCHOOL,
    }


def _dark(entries: Mapping[int, Sequence[tuple[int, Status | None]]], day: str) -> DayTimeline:
    """A day of these schools' changes, each with its minute."""
    base = _timeline(
        day, [(s, [(status, None) for _, status in run]) for s, run in entries.items()]
    )
    minutes = tuple(minute for run in entries.values() for minute, _ in run)
    return base.model_copy(update={"minutes": minutes})


def test_a_carried_district_whose_lines_all_went_at_10_55_is_no_school_and_not_open() -> None:
    # The board's rows end to end (cli's own reading of the days that are over). District 1 was
    # shown on Nov 9 and closed on Dec 7 until 10:55. Before Dec 22, 2026 its schools were left
    # out of Dec 7, so a district a list carries read as OPEN on the day it was closed.
    directory = _directory()
    schools = truth.district_schools(directory)
    first, second, closed = date(2026, 11, 9), date(2026, 11, 10), date(2026, 12, 7)
    lit = {k: [(300, Status.CLOSED)] for k in (0, 1, 2)}
    gone = {k: [(300, Status.CLOSED), (655, None)] for k in (0, 1, 2)}
    timelines = {
        first: _dark(lit, "2026-11-09"),
        second: _dark(lit, "2026-11-10"),
        closed: _dark(gone, "2026-12-07"),
    }
    days = cli.LiveDays(timelines=timelines, final=frozenset(timelines))
    shown = cli._shown_by_day(days)
    audience = truth.carried({d: truth.districts_shown(s, directory) for d, s in shown.items()})
    assert audience == {1: first}
    assert truth.outcomes(shown[closed], schools, closed, audience) == {1: Outcome.NO_SCHOOL}


def test_a_day_a_line_went_dark_counts_toward_who_is_carried_and_one_taken_back_does_not() -> None:
    directory = _directory()

    def audience(gone_at: int) -> dict[int, date]:
        days = {
            date(2026, 11, 9): _dark({0: [(300, Status.CLOSED)]}, "2026-11-09"),
            date(2026, 11, 10): _dark(
                {0: [(300, Status.CLOSED), (gone_at, None)]}, "2026-11-10"
            ),
        }  # fmt: skip
        shown = {d: truth.last_shown(t, LABELS) for d, t in days.items()}
        return truth.carried({d: truth.districts_shown(s, directory) for d, s in shown.items()})

    assert audience(570) == {1: date(2026, 11, 9)}
    assert audience(569) == {}


def test_an_early_dismissal_whose_line_went_later_is_unknown_and_not_open() -> None:
    schools = truth.district_schools(_directory())
    day = date(2026, 12, 7)
    dismissed = {k: [(500, Status.EARLY_DISMISSAL), (1020, None)] for k in (0, 1, 2)}
    shown = truth.last_shown(_dark(dismissed, "2026-12-07"), LABELS)
    assert truth.outcomes(shown, schools, day, {1: date(2026, 11, 9)}) == {}


def test_the_truth_skips_exactly_the_days_the_labels_skip() -> None:
    # One shared rule (``calendar.likely_break``), not a copy: every day of a whole school year.
    day, skipped = date(2026, 8, 1), []
    while day <= date(2027, 7, 31):
        assert truth.scored(day) is not likely_break(day), day
        if not truth.scored(day):
            skipped.append(day)
        day = date.fromordinal(day.toordinal() + 1)
    # Election Day, Veterans Day, the Monday to Wednesday of Thanksgiving week, the winter
    # break: the days the live board held closings on before this rule.
    for planned in ("2026-11-03", "2026-11-11", "2026-11-23", "2026-11-25", "2026-12-18"):
        assert date.fromisoformat(planned) in skipped
    assert date(2026, 11, 17) not in skipped
    assert date(2027, 1, 4) not in skipped


def test_a_district_is_carried_once_shown_on_two_days_from_its_first() -> None:
    days = {
        date(2026, 11, 2): {0},
        date(2026, 11, 3): {1},
        date(2026, 11, 16): {0, 1},
        date(2026, 11, 17): {2},
    }
    assert truth.carried(days) == {0: date(2026, 11, 2), 1: date(2026, 11, 3)}
    shown = {
        0: truth.Shown(Status.CLOSED, 0),
        4: truth.Shown(Status.CLOSED, 0),
        6: truth.Shown(Status.CLOSED, 0),
        99: truth.Shown(Status.CLOSED, 0),
    }
    assert truth.districts_shown(shown, _directory()) == {0, 1}
