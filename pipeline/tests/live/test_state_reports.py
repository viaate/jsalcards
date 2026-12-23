"""South Carolina's state record through the live code: from an answer's bytes to the map.

SYNTHETIC districts and schools (``live.world``) in the shape of the state's answers (every
part of it the adapter asks for; ``tests/stations/test_scdoe.py`` holds the whole shape), read
by the real adapter, the real row reader and the real status reader, beside a SYNTHETIC TV
list for the same schools.
"""

import json
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from itertools import pairwise
from typing import Any

import pytest

from live.world import (
    ALPHA,
    ALPHA_CHARTER,
    ALPHA_DISTRICT,
    ALPHA_SCHOOL,
    CHICAGO,
    EASTERN,
    StubMatcher,
    World,
    accepted,
    at,
    default_matcher,
    directory,
    district_schools,
    lit,
    row,
    station,
)
from snowlight.live.guards import Withheld
from snowlight.live.ledger import Outcome, SeenRow, seen_row
from snowlight.live.merge import Merged
from snowlight.live.provenance import WHOLE_LISTS
from snowlight.live.resolve import f5_reader
from snowlight.predict.labels import SILENT_LISTS, audiences
from snowlight.schemas.live import Closing
from snowlight.sources.stations import scdoe
from snowlight.sources.stations.fetch import stamp_rows
from snowlight.sources.stations.model import ShapeError

STATE = "scdoe-synthetic"
TV = "gray-synthetic"
TV2 = "tegna-synthetic"
F5 = f5_reader()
MONDAY, TUESDAY, WEDNESDAY = "2027-01-11", "2027-01-12", "2027-01-13"
WEATHER = ("Weather_Conditions", "Weather Conditions")
OTHER = ("Facility_Maintenance", "Facility Maintenance")
ALPHA_CHARTER_NAME = "SYNTHETIC Alpha Charter"
ONE, TWO = 0, 1
"""The SYNTHETIC Alpha district's schools (their published indexes)."""
BOTH = {(ONE, TUESDAY): "CLOSED", (TWO, TUESDAY): "CLOSED"}


@pytest.fixture(autouse=True)
def _nces(monkeypatch: pytest.MonkeyPatch) -> None:
    """The state's code 9901 is the SYNTHETIC Alpha district's; it knows no other."""
    agency = scdoe.Agency("2000001", ALPHA_DISTRICT)
    monkeypatch.setattr(scdoe, "DISTRICTS", {"9901": agency})


def _matcher() -> StubMatcher:
    found = default_matcher()
    found.table[f"{ALPHA_SCHOOL} ({ALPHA_DISTRICT})"] = accepted(
        direct=(ALPHA[0],), reason="context", conf=0.95
    )
    found.table[f"{ALPHA_CHARTER_NAME} ({ALPHA_DISTRICT})"] = accepted(
        direct=(ALPHA_CHARTER,), reason="context", conf=0.95
    )
    return found


def answer(today: str, *reports: dict[str, Any], total: int | None = None) -> bytes:
    """A SYNTHETIC answer for ``today`` and the day after."""
    last = (datetime.fromisoformat(today) + timedelta(days=1)).date().isoformat()
    count = len(reports)
    whole = {
        "meta": {"today": today},
        "filters": {"from": today, "to": last, "dateBasis": "closureDate", "when": "all"},
        "pagination": {
            "offset": 0,
            "count": count,
            "total": count if total is None else total,
            "hasMore": False,
        },
        "data": list(reports),
    }
    return json.dumps(whole).encode()


@dataclass
class State:
    """The state's record and a TV list, read into one ledger."""

    world: World = field(
        default_factory=lambda: World(
            reader=F5,
            matcher=_matcher(),
            stations={STATE: station(STATE), TV: station(TV)},
        )
    )

    def reads(self, when: str, *reports: dict[str, Any], today: str = MONDAY) -> Outcome:
        """One read of the state's record at ``when`` (UTC), as the live reader takes it."""
        now = at(when)
        rows = [
            seen_row(raw, variant=scdoe.VARIANT, platform="scdoe", zone=CHICAGO)
            for raw in stamp_rows(STATE, now, scdoe.parse(answer(today, *reports)))
        ]
        outcome = Outcome.OK if rows else Outcome.EMPTY
        return self.world.read(now, rows, source=STATE, outcome=outcome)

    def tv(self, when: str, *rows: SeenRow) -> Outcome:
        return self.world.read(at(when), rows, source=TV)

    def tvs(self, when: str, *words: str) -> None:
        """Each TV list read with one row for the district, in ``words`` (one for each list)."""
        for source, text in zip((TV, TV2), words, strict=False):
            self.world.read(at(when), [row(ALPHA_DISTRICT, text)], source=source)

    def warm(self, when: str = "2027-01-11 23:00", today: str = MONDAY) -> None:
        """An empty read of every list, so the next read's rows are dated from it."""
        for source in self.world.stations:
            for hours in range(72, 0, -12):
                before = at(when) - timedelta(hours=hours)
                self.world.ledger.observe(source, Outcome.EMPTY, before)
            if source != STATE:
                self.world.read(at(when), [], source=source)
        self.reads(when, today=today)

    def shows(self, when: str) -> Merged:
        return self.world.publish(at(when))


def alpha(  # noqa: PLR0913 - the fields a test sets
    reported: str,
    *,
    day: str = TUESDAY,
    kind: str = "closed",
    reason: tuple[str, str] = WEATHER,
    schools: Sequence[str] = (),
    review: str = "submitted",
    name: str = ALPHA_DISTRICT,
    code: str = "",
) -> dict[str, Any]:
    """A SYNTHETIC report of the Alpha district (or of ``name``, under a code no table knows)
    made at ``reported`` (UTC): for its four schools, or for the ``schools`` named."""
    made = at(reported).isoformat()
    return {
        "district": {
            "districtCode": code or ("9901" if name == ALPHA_DISTRICT else "9902"),
            "districtName": name,
        },
        "closureDate": day,
        "type": {"code": kind, "label": kind},
        "reason": {"code": reason[0], "label": reason[1]},
        "scope": {
            "allSchools": not schools,
            "schoolCount": len(schools) or 4,
            "totalSchools": 4,
            "schools": [
                {"eeid": f"990100{number}", "schoolName": one_of, "reportedAt": made}
                for number, one_of in enumerate(schools)
            ],
        },
        "status": {"code": review, "label": review},
        "reportedAt": made,
    }


def one(merged: Merged, index: int = ONE) -> Closing:
    (found,) = [closing for closing in merged.closings if closing.school == index]
    return found


def reasons(state: State) -> set[str | None]:
    """Why each present row of the state's record is withheld (``None``: it is not)."""
    return {
        None if result.derived.withheld is None else result.derived.withheld.value
        for resolved in state.world.resolve()
        if resolved.source_id == STATE
        for result in resolved.rows
        if result.present
    }


# --- what a report lights ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "status"),
    [
        ("closed", "CLOSED"),
        ("closed_elearning", "REMOTE"),
        ("delayed_opening", "DELAYED"),
        ("early_dismissal", "EARLY_DISMISSAL"),
    ],
)
@pytest.mark.parametrize("reason", ["Weather_Conditions", "Road_Conditions"])
def test_a_report_lights_its_districts_schools_on_its_day(
    kind: str, status: str, reason: str
) -> None:
    state = State()
    state.warm()
    words = reason.replace("_", " ")
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06", kind=kind, reason=(reason, words)))
    merged = state.shows("2027-01-11 23:11")
    # The district's charter and its online school are not its report's to close.
    assert lit(merged) == {(ONE, TUESDAY): status, (TWO, TUESDAY): status}
    shown = one(merged)
    assert shown.announced_at == at("2027-01-11 23:06")
    assert (shown.shift_minutes, shown.clock_minute) == (None, None)


def test_a_report_made_days_before_lights_when_its_day_comes_into_view() -> None:
    # Reported on Sunday morning for Tuesday: first on the list (today and tomorrow) at
    # Monday's midnight in the East, more than 36 hours later. Its own day dates it.
    state = State()
    state.warm("2027-01-11 04:50", today="2027-01-10")
    assert reasons(state) == set()
    state.reads("2027-01-11 05:10", alpha("2027-01-09 15:00"))
    assert reasons(state) == {None}
    merged = state.shows("2027-01-11 05:11")
    assert lit(merged) == {(ONE, TUESDAY): "CLOSED", (TWO, TUESDAY): "CLOSED"}
    assert one(merged).announced_at == at("2027-01-09 15:00")


def test_a_report_of_today_made_late_still_lights_today() -> None:
    state = State()
    state.warm("2027-01-12 18:00", today=TUESDAY)
    state.reads("2027-01-12 18:10", alpha("2027-01-12 18:02"), today=TUESDAY)
    assert lit(state.shows("2027-01-12 18:11")) == {
        (ONE, TUESDAY): "CLOSED",
        (TWO, TUESDAY): "CLOSED",
    }


def test_a_second_closing_days_after_the_first_is_not_taken_for_its_rewording() -> None:
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"))
    later = "2027-01-13"
    for when, today in (("2027-01-13 18:00", later), ("2027-01-13 18:30", later)):
        state.reads(when, today=today)  # Tuesday's report has left the list
    thursday = "2027-01-14"
    state.reads("2027-01-13 23:10", alpha("2027-01-13 23:06", day=thursday), today=later)
    assert lit(state.shows("2027-01-13 23:11")) == {
        (ONE, thursday): "CLOSED",
        (TWO, thursday): "CLOSED",
    }


def test_a_closing_of_many_days_reported_at_once_lights_each_as_it_comes_into_view(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A hurricane's week in six districts, reported on Monday morning for Tuesday to Friday. The
    # list shows today and tomorrow, so Friday's reports are first seen on Thursday at midnight
    # in the East, days after they were made and as Wednesday's leave the list: no rewording of
    # those, and no list of another day served anew (half of it changes each midnight).
    districts = [f"600000{number}" for number in range(1, 7)]
    extra = [
        school
        for number, district in enumerate(districts)
        for school in district_schools(district, 1, 20 + number)
    ]
    codes = {
        f"991{number}": scdoe.Agency(district, f"SYNTHETIC District {number}")
        for number, district in enumerate(districts)
    }
    monkeypatch.setattr(scdoe, "DISTRICTS", codes)
    state = State()
    state.world.dir = directory(extra)
    for number, found in enumerate(extra):
        state.world.matcher.table[f"SYNTHETIC District {number}"] = accepted(via=(found.record.id,))
    state.warm("2027-01-11 14:50")
    made = "2027-01-11 15:00"
    days = [TUESDAY, WEDNESDAY, "2027-01-14", "2027-01-15"]
    week = {
        day: [alpha(made, day=day, name=known.name, code=code) for code, known in codes.items()]
        for day in days
    }
    state.reads("2027-01-11 15:10", *week[TUESDAY])
    before: list[dict[str, Any]] = []
    merged = state.shows("2027-01-11 15:12")
    for today, tomorrow in pairwise(days):
        yesterday = (datetime.fromisoformat(today) - timedelta(days=1)).date().isoformat()
        state.reads(f"{today} 04:50", *before, *week[today], today=yesterday)
        state.shows(f"{today} 04:51")
        for when in ("05:00", "05:30"):  # half the list gone at once is taken at the second read
            state.reads(f"{today} {when}", *week[today], *week[tomorrow], today=today)
        merged = state.shows(f"{today} 06:30")
        assert lit(merged) == {
            (20 + n, day): "CLOSED" for n in range(6) for day in (today, tomorrow)
        }
        before = week[today]
    assert {closing.announced_at for closing in merged.closings} == {at(made)}


def test_a_closing_of_two_weeks_reported_at_once_lights_every_school_day_of_it() -> None:
    # Reported on Monday, a hurricane's two weeks: a day 7 or more after the report is lit as
    # one the day after is, since each row's own date says which day it is for.
    state = State()
    state.warm("2027-01-11 14:50")
    made = "2027-01-11 15:00"
    first = datetime.fromisoformat(TUESDAY)
    days = [(first + timedelta(days=number)).date() for number in range(15)]
    dark = []
    for today, tomorrow in pairwise(days):
        pair = [alpha(made, day=day.isoformat()) for day in (today, tomorrow)]
        for when in ("05:10", "05:40"):  # half the list new at midnight: asked twice
            state.reads(f"{today} {when}", *pair, today=today.isoformat())
            state.shows(f"{today} {when}")
        if (ONE, today.isoformat()) not in lit(state.shows(f"{today} 11:00")):
            dark.append(f"{today:%a}")
    assert dark == ["Sat", "Sun"] * 2


def test_two_days_reported_together_light_each_its_own() -> None:
    state = State()
    state.warm("2027-01-12 09:00", today=TUESDAY)
    state.reads(
        "2027-01-12 09:10",
        alpha("2027-01-12 09:06"),
        alpha("2027-01-12 09:06", day=WEDNESDAY, kind="delayed_opening"),
        today=TUESDAY,
    )
    assert lit(state.shows("2027-01-12 09:11")) == {
        (ONE, TUESDAY): "CLOSED",
        (TWO, TUESDAY): "CLOSED",
        (ONE, WEDNESDAY): "DELAYED",
        (TWO, WEDNESDAY): "DELAYED",
    }


def test_a_report_for_some_schools_lights_those_alone() -> None:
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06", schools=[ALPHA_SCHOOL]))
    assert lit(state.shows("2027-01-11 23:11")) == {(ONE, TUESDAY): "CLOSED"}
    # A charter lights when the report names it.
    state.reads(
        "2027-01-11 23:20",
        alpha("2027-01-11 23:06", schools=[ALPHA_SCHOOL]),
        alpha("2027-01-11 23:18", schools=[ALPHA_CHARTER_NAME], kind="closed_elearning"),
    )
    assert lit(state.shows("2027-01-11 23:21")) == {
        (ONE, TUESDAY): "CLOSED",
        (2, TUESDAY): "REMOTE",
    }


# --- what lights nothing -------------------------------------------------------------------------


def test_a_report_not_for_weather_lights_nothing_and_darkens_nothing() -> None:
    # Its reason is what a district picked from seven: no proof that the closing a TV list
    # shows is not for the storm, so that closing stays, whichever came last.
    state = State()
    state.warm()
    state.tv("2027-01-11 23:05", row(ALPHA_DISTRICT, "Closed Tuesday"))
    state.reads(
        "2027-01-11 23:30",
        alpha("2027-01-11 23:25", reason=OTHER),
        alpha("2027-01-11 23:25", reason=OTHER, schools=[ALPHA_SCHOOL], kind="early_dismissal"),
    )
    assert reasons(state) == {Withheld.NOT_STATUS.value}
    assert lit(state.shows("2027-01-11 23:31")) == {
        (ONE, TUESDAY): "CLOSED",
        (TWO, TUESDAY): "CLOSED",
    }


NEW_REASONS = ("weather_conditions", "Weather", "Health and Safety Concerns", "Emergency")
"""Codes the list does not have: known ones spelled otherwise, and one it may add."""


@pytest.mark.parametrize("reason", [*sorted(scdoe.OTHER_REASONS), *NEW_REASONS])
@pytest.mark.parametrize("kind", sorted(scdoe.TYPES))
def test_no_reason_but_the_weather_ones_lights(reason: str, kind: str) -> None:
    state = State()
    state.warm()
    words = reason.replace("_", " ")
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06", kind=kind, reason=(reason, words)))
    assert reasons(state) == {Withheld.NOT_STATUS.value}
    assert state.shows("2027-01-11 23:11").closings == ()


def test_a_row_lights_no_school_outside_the_district_of_its_code() -> None:
    # Whatever its name matches: a namesake elsewhere, the district itself for one of its
    # schools, another district for the whole one. Each waits in the private queue.
    state = State()
    table = state.world.matcher.table
    namesake, town = "SYNTHETIC Eastern School", "SYNTHETIC Alpha"
    table[f"{namesake} ({ALPHA_DISTRICT})"] = accepted(direct=(EASTERN,), reason="context")
    table[f"{town} ({ALPHA_DISTRICT})"] = accepted(via=ALPHA, reason="context")
    state.warm()
    for when, name in (("23:10", namesake), ("23:20", town)):
        state.reads(f"2027-01-11 {when}", alpha(f"2027-01-11 {when}", schools=[name]))
        assert reasons(state) == {Withheld.REJECTED_MATCH.value}
        (resolved,) = [found for found in state.world.resolve() if found.source_id == STATE]
        assert [query.name for query in resolved.unmatched] == [f"{name} ({ALPHA_DISTRICT})"]
        assert state.shows(f"2027-01-11 {when}").closings == ()
    # The same report with the school's own name, and one for the whole district, both light.
    state.reads("2027-01-11 23:30", alpha("2027-01-11 23:30", schools=[ALPHA_SCHOOL]))
    assert lit(state.shows("2027-01-11 23:31")) == {(ONE, TUESDAY): "CLOSED"}
    state.reads("2027-01-11 23:40", alpha("2027-01-11 23:40"))
    assert lit(state.shows("2027-01-11 23:41")) == BOTH
    # The district's name matched to schools of two districts lights its own alone.
    table[ALPHA_DISTRICT] = accepted(via=(EASTERN, ALPHA[0]))
    other = State()
    other.world.matcher.table = table
    other.warm()
    other.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"))
    assert lit(other.shows("2027-01-11 23:11")) == {(ONE, TUESDAY): "CLOSED"}


@pytest.mark.parametrize("schools", [(), (ALPHA_SCHOOL,)])
def test_a_report_of_a_district_code_not_known_lights_nothing(schools: tuple[str, ...]) -> None:
    # The state's name for the district matches, but nothing holds the row to that one.
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06", schools=schools, code="9903"))
    assert reasons(state) == {Withheld.REJECTED_MATCH.value}
    assert state.shows("2027-01-11 23:11").closings == ()


def test_a_report_under_an_unknown_review_lights_nothing_and_darkens_nothing() -> None:
    state = State()
    state.warm()
    state.tv("2027-01-11 23:05", row(ALPHA_DISTRICT, "Closed Tuesday"))
    state.reads("2027-01-11 23:30", alpha("2027-01-11 23:25", review="withdrawn"))
    assert reasons(state) == {Withheld.NOT_STATUS.value}
    assert set(lit(state.shows("2027-01-11 23:31"))) == {(ONE, TUESDAY), (TWO, TUESDAY)}


# --- when the list fails, or takes a report back -------------------------------------------------


def test_a_failed_read_changes_nothing_and_an_empty_list_opens_no_one() -> None:
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"))
    both = {(ONE, TUESDAY): "CLOSED", (TWO, TUESDAY): "CLOSED"}
    state.world.ledger.observe(STATE, Outcome.ERROR, at("2027-01-11 23:20"))
    assert lit(state.shows("2027-01-11 23:21")) == both
    # Held no longer (G13): its statuses go dark, and none of them reads as open.
    merged = state.world.publish(at("2027-01-12 01:30"), held={STATE: False, TV: True})
    assert (merged.closings, merged.opens) == ((), ())
    # A first empty answer may be a slip: nothing moves. A second in a row is the list's word.
    assert state.reads("2027-01-12 01:40") is Outcome.PARTIAL
    assert lit(state.shows("2027-01-12 01:41")) == both
    assert state.reads("2027-01-12 01:50") is Outcome.EMPTY
    merged = state.shows("2027-01-12 01:51")
    assert (merged.closings, merged.opens) == ((), ())  # taken down before its day began


@pytest.mark.parametrize("tomorrow_stays", [True, False])
def test_a_report_gone_from_the_list_in_its_day_was_taken_back(tomorrow_stays: bool) -> None:
    # The list holds every report for today and tomorrow, and none ages off it in its day: one
    # gone from it was taken back, and lights nothing from the read that shows it.
    state = State()
    state.warm()
    today = alpha("2027-01-11 23:06")
    tomorrow = alpha("2027-01-12 14:56", day=WEDNESDAY)
    state.reads("2027-01-11 23:10", today)
    state.shows("2027-01-11 23:11")
    state.reads("2027-01-12 14:30", today, today=TUESDAY)
    state.reads("2027-01-12 15:00", today, tomorrow, today=TUESDAY)
    days = {day for _school, day in lit(state.shows("2027-01-12 15:01"))}
    assert days == {TUESDAY, WEDNESDAY}
    left = [tomorrow] if tomorrow_stays else []
    assert state.reads("2027-01-12 16:00", *left, today=TUESDAY) is Outcome.PARTIAL
    days = {day for _school, day in lit(state.shows("2027-01-12 16:01"))}
    assert days == {TUESDAY, WEDNESDAY}  # half a list gone may be a slip: it is asked twice
    state.reads("2027-01-12 16:30", *left, today=TUESDAY)
    merged = state.shows("2027-01-12 16:31")
    assert {day for _school, day in lit(merged)} == ({WEDNESDAY} if tomorrow_stays else set())
    assert merged.opens == ()  # taken back is not open


OTHERS = [f"SYNTHETIC Other District {number}" for number in range(9)]
"""Nine districts more on the list (none of them in the directory)."""


def _others() -> list[dict[str, Any]]:
    return [alpha("2027-01-11 23:06", name=name) for name in OTHERS]


@pytest.mark.parametrize("gone_at", ["2027-01-12 01:00", "2027-01-12 10:00"])
def test_one_report_of_many_taken_back_goes_dark_at_the_next_read(gone_at: str) -> None:
    # The evening before, and in the morning of its day.
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"), *_others())
    assert lit(state.shows("2027-01-11 23:11")) == BOTH
    for hours in (0, 4, 9):
        when = at(gone_at) + timedelta(hours=hours)
        today = TUESDAY if when >= at("2027-01-12 05:00") else MONDAY
        state.reads(f"{when:%Y-%m-%d %H:%M}", *_others(), today=today)
        merged = state.shows(f"{when + timedelta(minutes=1):%Y-%m-%d %H:%M}")
        assert (merged.closings, merged.opens) == ((), ())


def test_a_report_back_on_the_list_lights_again() -> None:
    state = State()
    state.warm()
    report = alpha("2027-01-11 23:06")
    state.reads("2027-01-11 23:10", report, *_others())
    state.reads("2027-01-12 10:00", *_others(), today=TUESDAY)
    assert lit(state.shows("2027-01-12 10:01")) == {}
    state.reads("2027-01-12 10:30", report, *_others(), today=TUESDAY)
    assert lit(state.shows("2027-01-12 10:31")) == BOTH


def test_a_report_cut_to_some_schools_in_its_day_leaves_the_others_dark() -> None:
    # The report changes from the district's row to a row for each school it still names: "4 of 4
    # schools", then one of them.
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"), *_others())
    assert lit(state.shows("2027-01-11 23:11")) == BOTH
    cut = alpha("2027-01-12 09:55", schools=[ALPHA_SCHOOL])
    for when in ("2027-01-12 10:00", "2027-01-12 20:00"):
        state.reads(when, cut, *_others(), today=TUESDAY)
        assert lit(state.shows(when[:-1] + "1")) == {(ONE, TUESDAY): "CLOSED"}
    # And widened again to the whole district.
    state.reads("2027-01-12 20:30", alpha("2027-01-12 20:25"), *_others(), today=TUESDAY)
    assert lit(state.shows("2027-01-12 20:31")) == BOTH


def test_only_a_states_whole_list_takes_a_gone_row_as_taken_back() -> None:
    # A TV list drops its rows as the day goes on: its closing is kept through its day, also
    # when the state's report for the same district is taken back.
    assert {"alsde", "gohsep", "scdoe"} == WHOLE_LISTS
    state = State()
    state.warm()
    state.tv("2027-01-11 23:05", row(ALPHA_DISTRICT, "Closed Tuesday"), row("SYNTHETIC Other"))
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"), *_others())
    state.reads("2027-01-12 14:00", *_others(), today=TUESDAY)
    assert lit(state.shows("2027-01-12 14:01")) == BOTH
    for when in ("2027-01-12 15:00", "2027-01-12 15:30"):
        state.tv(when, row("SYNTHETIC Other"))
    assert lit(state.shows("2027-01-12 15:31")) == BOTH


def test_a_list_cut_short_is_no_read() -> None:
    cut = answer(MONDAY, alpha("2027-01-11 23:06"), total=201)
    with pytest.raises(ShapeError, match="holds 1 of 201"):
        scdoe.parse(cut)


def test_the_lists_silence_never_carries_a_district() -> None:
    silent = "scdoe-statewide"
    assert silent in SILENT_LISTS
    days = [at(f"2027-01-{day} 12:00").date() for day in (11, 12, 13)]
    listings = [(source, "4500001", day) for source in (silent, TV) for day in days]
    assert audiences(listings, 3) == {TV: {"4500001": days[0]}}


# --- beside a TV list ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("seen", "reported"),
    [
        ("2027-01-12 11:30", "2027-01-12 11:25"),  # the state's report is clearly later
        ("2027-01-12 10:10", "2027-01-12 10:03"),  # and here perhaps posted at the same time
    ],
)
def test_the_state_never_takes_the_hour_from_a_tv_lists_delay(seen: str, reported: str) -> None:
    state = State()
    state.warm("2027-01-12 10:00", today=TUESDAY)
    state.tv("2027-01-12 10:05", row(ALPHA_DISTRICT, "2 Hour Delay"))
    state.reads(seen, alpha(reported, kind="delayed_opening"), today=TUESDAY)
    merged = state.shows("2027-01-12 11:31")
    shown = one(merged)
    assert (shown.status.name, shown.shift_minutes) == ("DELAYED", 120)
    assert shown.announced_at == at("2027-01-12 10:05")
    assert merged.withheld.get("conflict", 0) == 0


def test_an_early_dismissal_keeps_the_tv_lists_time() -> None:
    state = State()
    state.warm("2027-01-12 15:00", today=TUESDAY)
    state.tv("2027-01-12 15:05", row(ALPHA_DISTRICT, "Dismissing at 12:30 PM today"))
    state.reads(
        "2027-01-12 15:30", alpha("2027-01-12 15:20", kind="early_dismissal"), today=TUESDAY
    )
    shown = one(state.shows("2027-01-12 15:31"))
    assert (shown.status.name, shown.clock_minute) == ("EARLY_DISMISSAL", 12 * 60 + 30)


def test_the_states_own_word_stands_where_no_present_row_gives_an_hour() -> None:
    state = State()
    state.warm("2027-01-12 10:00", today=TUESDAY)
    state.tv(
        "2027-01-12 10:05", row(ALPHA_DISTRICT, "2 Hour Delay"), row("SYNTHETIC Pacific School")
    )
    state.reads(
        "2027-01-12 11:00", alpha("2027-01-12 10:55", kind="delayed_opening"), today=TUESDAY
    )
    assert one(state.shows("2027-01-12 11:01")).shift_minutes == 120
    state.tv("2027-01-12 11:10", row("SYNTHETIC Pacific School"), row("SYNTHETIC Eastern School"))
    shown = one(state.shows("2027-01-12 11:11"))
    assert (shown.status.name, shown.shift_minutes) == ("DELAYED", None)


def test_the_later_word_wins_when_the_two_say_different_things() -> None:
    state = State()
    state.warm("2027-01-12 10:00", today=TUESDAY)
    state.tv("2027-01-12 10:05", row(ALPHA_DISTRICT, "2 Hour Delay"))
    state.reads("2027-01-12 11:00", alpha("2027-01-12 10:55"), today=TUESDAY)
    assert one(state.shows("2027-01-12 11:01")).status.name == "CLOSED"
    other = State()
    other.warm("2027-01-12 10:00", today=TUESDAY)
    other.reads(
        "2027-01-12 10:10", alpha("2027-01-12 10:03", kind="delayed_opening"), today=TUESDAY
    )
    assert one(other.shows("2027-01-12 10:11")).status.name == "DELAYED"
    other.tv("2027-01-12 11:00")
    other.tv("2027-01-12 11:05", row(ALPHA_DISTRICT, "Closed"))
    assert one(other.shows("2027-01-12 11:06")).status.name == "CLOSED"


NEW_WORDS = [
    ("2 Hour Delay", "delayed_opening", "Closed", "CLOSED"),
    ("2 Hour Delay on Tuesday", "delayed_opening", "Closed Tuesday", "CLOSED"),
    ("2 Hour Delay on Tuesday", "delayed_opening", "eLearning Day Tuesday", "REMOTE"),
    ("Closed Tuesday", "closed", "2 Hour Delay Tuesday", "DELAYED"),
    ("Closed Tuesday", "closed", "eLearning Day Tuesday", "REMOTE"),
    ("Closed Monday", "delayed_opening", "Closed Tuesday", "CLOSED"),  # its day is new
]
"""A TV list's words, the state's report since, and what the list then says instead."""


@pytest.mark.parametrize("lists", [1, 2])
@pytest.mark.parametrize(("before", "kind", "after", "shown"), NEW_WORDS)
def test_a_tv_lists_new_word_since_the_states_report_wins(
    before: str, kind: str, after: str, shown: str, lists: int
) -> None:
    # No read of the list without a row stands between its two words, so the new one is dated
    # from the old one's first posting. The list was read with the old word after the state's
    # report, though, so the new one came after it.
    state = State()
    if lists == 2:
        state.world.stations[TV2] = station(TV2)
    state.warm("2027-01-12 00:30")
    state.tvs("2027-01-12 00:35", *[before] * lists)
    state.shows("2027-01-12 00:36")
    report = alpha("2027-01-12 01:05", kind=kind)
    state.reads("2027-01-12 01:10", report)
    state.shows("2027-01-12 01:11")
    for when, today in (("2027-01-12 03:00", MONDAY), ("2027-01-12 11:00", TUESDAY)):
        state.tvs(when, *[before] * lists)
        state.reads(when, report, today=today)
        state.shows(when)
    for when in ("2027-01-12 11:30", "2027-01-12 14:00"):
        state.tvs(when, *[after] * lists)
        state.reads(when, report, today=TUESDAY)
        merged = state.shows(when)
        assert lit(merged) == {(ONE, TUESDAY): shown, (TWO, TUESDAY): shown}
        assert merged.withheld.get("conflict", 0) == 0


def test_a_tv_lists_word_stays_new_when_it_is_worded_again() -> None:
    state = State()
    state.warm("2027-01-12 00:30")
    report = alpha("2027-01-12 01:05", kind="delayed_opening")
    state.tvs("2027-01-12 00:35", "2 Hour Delay on Tuesday")
    state.reads("2027-01-12 01:10", report)
    words = ("2 Hour Delay on Tuesday", "Closed Tuesday", "Closed Tuesday due to ice")
    for when, text in zip(("11:00", "11:30", "12:00"), words, strict=True):
        state.tvs(f"2027-01-12 {when}", text)
        state.reads(f"2027-01-12 {when}", report, today=TUESDAY)
        state.shows(f"2027-01-12 {when}")
    assert lit(state.shows("2027-01-12 12:01")) == BOTH


@pytest.mark.parametrize(
    ("before", "read_again", "after"),
    [
        ("Closed Tuesday", True, "Closed Tuesday due to ice"),  # the old closing in new words
        ("2 Hour Delay on Tuesday", False, "Closed Tuesday"),  # which came first is not known
        ("Possible closing Tuesday", True, "Closed Tuesday"),  # perhaps the same word before
        ("See website", True, "Closed Tuesday"),  # what it said before is not known
    ],
)
def test_a_tv_word_that_may_be_older_than_the_states_report_stays_a_conflict(
    before: str, read_again: bool, after: str
) -> None:
    state = State()
    state.warm("2027-01-12 00:30")
    state.tvs("2027-01-12 00:35", before)
    state.shows("2027-01-12 00:36")
    report = alpha("2027-01-12 01:05", kind="delayed_opening")
    state.reads("2027-01-12 01:10", report)
    state.shows("2027-01-12 01:11")
    if read_again:
        state.tvs("2027-01-12 03:00", before)
        state.shows("2027-01-12 03:01")
    state.tvs("2027-01-12 11:30", after)
    state.reads("2027-01-12 11:30", report, today=TUESDAY)
    merged = state.shows("2027-01-12 11:31")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2


def test_a_tv_lists_new_word_that_says_what_the_state_said_stands_beside_it() -> None:
    state = State()
    state.warm("2027-01-12 00:30")
    state.tvs("2027-01-12 00:35", "2 Hour Delay on Tuesday")
    state.shows("2027-01-12 00:36")
    report = alpha("2027-01-12 01:05")
    state.reads("2027-01-12 01:10", report)
    for when, text in (("11:00", "2 Hour Delay on Tuesday"), ("11:30", "Closed Tuesday")):
        state.tvs(f"2027-01-12 {when}", text)
        state.reads(f"2027-01-12 {when}", report, today=TUESDAY)
        assert lit(state.shows(f"2027-01-12 {when}")) == BOTH
    merged = state.shows("2027-01-12 11:31")
    assert {line["sources"] for line in merged.provenance} == {2}


def test_two_tv_lists_are_ordered_as_before() -> None:
    # The rule is for a state board's report alone: a second TV list's bare delay stands where
    # the state's does not.
    state = State()
    state.world.stations[TV2] = station(TV2)
    state.warm("2027-01-12 00:30")
    state.tvs("2027-01-12 00:35", "2 Hour Delay on Tuesday")
    state.shows("2027-01-12 00:36")
    for when in ("2027-01-12 01:10", "2027-01-12 11:00"):
        state.tvs(when, "2 Hour Delay on Tuesday", "Delayed Tuesday")
        state.shows(when)
    state.tvs("2027-01-12 11:30", "Closed Tuesday", "Delayed Tuesday")
    merged = state.shows("2027-01-12 11:31")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2


def test_the_same_report_with_a_newer_time_keeps_its_first() -> None:
    # The list does not say what changed in a report made again: with the same words it is no
    # new word, so a TV list's word posted since stands.
    state = State()
    state.warm()
    state.reads("2027-01-11 23:10", alpha("2027-01-11 23:06"))
    state.tv("2027-01-12 10:00", row("SYNTHETIC Pacific School"))
    state.tv(
        "2027-01-12 10:05", row("SYNTHETIC Pacific School"), row(ALPHA_DISTRICT, "2 Hour Delay")
    )
    state.reads("2027-01-12 11:00", alpha("2027-01-12 10:55"), today=TUESDAY)
    shown = one(state.shows("2027-01-12 11:01"))
    assert (shown.status.name, shown.announced_at) == ("DELAYED", at("2027-01-12 10:05"))
    (kept,) = state.world.ledger.rows(STATE)
    assert kept.row_stamp == at("2027-01-11 23:06")


def test_a_tv_closing_since_its_delay_leaves_the_states_later_delay_as_it_is() -> None:
    # The TV list's hour was for a delay it has since turned into a closing: the state's later
    # report of a delay is the last word, and has no hour of its own.
    state = State()
    state.warm("2027-01-12 10:00", today=TUESDAY)
    state.tv("2027-01-12 10:05", row(ALPHA_SCHOOL, "2 Hour Delay"))
    state.tv(
        "2027-01-12 10:35", row(ALPHA_SCHOOL, "2 Hour Delay"), row(ALPHA_DISTRICT, "Closed today")
    )
    state.reads(
        "2027-01-12 11:30", alpha("2027-01-12 11:20", kind="delayed_opening"), today=TUESDAY
    )
    shown = one(state.shows("2027-01-12 11:31"))
    assert (shown.status.name, shown.shift_minutes) == ("DELAYED", None)


def test_two_words_posted_at_the_same_time_light_neither() -> None:
    # As between any two lists: a closing and an eLearning day the clocks cannot order.
    state = State()
    state.warm("2027-01-12 10:00", today=TUESDAY)
    state.tv("2027-01-12 10:05", row(ALPHA_DISTRICT, "Closed"))
    state.reads(
        "2027-01-12 10:10", alpha("2027-01-12 10:03", kind="closed_elearning"), today=TUESDAY
    )
    merged = state.shows("2027-01-12 10:11")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2


def test_a_delay_with_no_hour_on_two_tv_lists_is_judged_as_before() -> None:
    # The rule is the state boards' alone: a TV list's bare delay beside another's two hours,
    # posted at the same time, is a conflict, as it always was.
    second = "tegna-synthetic"
    state = State()
    state.world.stations[second] = station(second)
    state.warm("2027-01-12 10:00", today=TUESDAY)
    for when in ("2027-01-11 10:00", "2027-01-12 10:00"):
        state.world.read(at(when), [], source=second)
    state.tv("2027-01-12 10:05", row(ALPHA_DISTRICT, "2 Hour Delay"))
    state.world.read(at("2027-01-12 10:05"), [row(ALPHA_DISTRICT, "Delayed")], source=second)
    merged = state.shows("2027-01-12 10:06")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2
