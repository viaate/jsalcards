"""Whether a cold weather advisory is out for a district's day (snowlight.predict.cold_advisories):
over half its schools in the hours that count, kept past its own end, and gone where it was taken
back, seen or not. SYNTHETIC advisories, districts and schools (:mod:`predict.world`)."""

from collections.abc import Sequence
from dataclasses import replace
from datetime import datetime, time, timedelta
from typing import Any, Final

import pytest

from predict import world
from predict.test_alert_from import DAYS, HIT, SHARE, WINDOW, alert, by_school, feed_of, index
from snowlight.predict.alerts_live import UgcIndex, heads_ups_out, live_events, running_out
from snowlight.predict.cold_advisories import CODES, Advisories, AdvisoryOut, advisories_on
from snowlight.predict.publish import State
from snowlight.predict.serve import ServeModel, build_model
from snowlight.predict.situations import HEADS_UP_BY_CODE

GAP: Final = timedelta(minutes=90)
FIVE: Final = time(5)
NOON: Final = world.utc("2026-01-07T18:00")  # noon on Wednesday in Chicago
EVENING: Final = world.utc("2026-01-08T02:00")  # 8 PM
SEVEN: Final = world.utc("2026-01-08T13:00")  # 7 AM on Thursday
THURSDAY: Final = {(i, 1) for i in HIT}

type Poll = tuple[datetime, Sequence[dict[str, Any]]]


@pytest.fixture(scope="module")
def model() -> ServeModel:
    return build_model(
        world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: "America/Chicago"
    )


def cold(code: str = "CW.Y", etn: int = 7, **kwargs: Any) -> dict[str, Any]:
    """One message of the Kansas City office, by default a new cold weather advisory from 1 to
    10 AM on Thursday."""
    return alert(
        code,
        etn,
        **{
            "sent": "2026-01-07T17:00",
            "onset": "2026-01-08T07:00",
            "ends": "2026-01-08T16:00",
            **kwargs,
        },
    )


def play(*polls: Poll, start: Advisories | None = None) -> Advisories:
    """The memory after the feed was read at each time, through the private state in between."""
    memory = start or Advisories(30, {})
    for now, features in polls:
        feed = feed_of(features, now)
        memory.take(heads_ups_out(feed), running_out(feed.alerts, CODES), now, GAP)
        memory = Advisories.from_json(30, memory.as_json())
    return memory


def on(
    model: ServeModel, memory: Advisories, now: datetime, ugcs: UgcIndex | None = None
) -> dict[tuple[int, int], AdvisoryOut]:
    return advisories_on(model, memory, ugcs or index(), DAYS, now, WINDOW, SHARE, FIVE)


@pytest.mark.parametrize("code", sorted(HEADS_UP_BY_CODE))
def test_the_advisory_counts_under_both_its_names_and_no_watch_does(
    model: ServeModel, code: str
) -> None:
    found = on(model, play((NOON, [cold(code)])), NOON)
    wanted = THURSDAY if code in {"CW.Y", "WC.Y"} else set()
    assert set(found) == wanted
    assert all(out == AdvisoryOut(over=False, seen=NOON) for out in found.values())


def test_it_counts_for_the_day_whose_hours_it_is_out_in(model: ServeModel) -> None:
    afternoon = cold(onset="2026-01-08T15:00", ends="2026-01-08T23:00")  # from 9 AM on Thursday
    assert on(model, play((NOON, [afternoon])), NOON) == {}
    both = cold(onset="2026-01-07T14:00")  # from 8 AM on Wednesday
    assert set(on(model, play((NOON, [both])), NOON)) == {(i, d) for i in HIT for d in (0, 1)}


def test_it_must_reach_half_the_district_s_schools(model: ServeModel) -> None:
    ugcs = by_school()
    one = on(model, play((NOON, [cold(ugcs=("MOZ000",))])), NOON, ugcs)
    assert set(one) == {(1, 1)}  # one of its two schools
    share = advisories_on(
        model, play((NOON, [cold(ugcs=("MOZ000",))])), ugcs, DAYS, NOON, WINDOW, 0.6, FIVE
    )
    assert share == {}


def test_a_school_under_a_cold_warning_counts_as_every_class_counts_a_stronger_one(
    model: ServeModel,
) -> None:
    """One school of the second district (MOZ000's) under the advisory, the other (MOZ001's) under
    a warning, and two in two needed: neither reaches the district alone."""
    ugcs, both = by_school(), model.eligible[1].tolist()
    one, other = (f"MOZ{school:03d}" for school in both)
    memory = play((NOON, [cold(ugcs=(one,))]))

    def found(
        *warnings: dict[str, Any], of: Advisories = memory, now: datetime = NOON, share: float = 1.0
    ) -> dict[tuple[int, int], AdvisoryOut]:
        events = live_events(feed_of(warnings, now))
        return advisories_on(model, of, ugcs, DAYS, now, WINDOW, share, FIVE, warnings=events)

    warning = cold("EC.W", ugcs=(other,))
    assert found() == {}
    assert found(warning) == {(1, 1): AdvisoryOut(over=False, seen=NOON)}
    assert found(cold("WC.W", ugcs=(other,))) == found(warning)
    # No warning of anything else, none for another day, and none beside no advisory at all.
    assert found(cold("WS.W", ugcs=(other,))) == {}
    assert (
        found(cold("EC.W", ugcs=(other,), onset="2026-01-08T16:00", ends="2026-01-09T02:00")) == {}
    )
    assert found(warning, of=Advisories(30, {})) == {}
    assert found(warning, of=play((NOON, [cold(ugcs=("AKZ101",))]))) == {}
    # A warning that reaches the district by itself makes the day its own: no advisory day.
    assert found(cold("EC.W", ugcs=(one, other))) == {}
    # Where the advisory reaches it alone nothing changes, and it is over once both are.
    assert found(warning, share=0.5) == {(1, 1): AdvisoryOut(over=False, seen=NOON)}
    early = [cold(ugcs=(one,), ends="2026-01-08T13:30")]  # to 7:30 AM
    before, after = world.utc("2026-01-08T13:07"), world.utc("2026-01-08T13:37")
    ended = play((NOON, early), (before, early), (after, []))
    assert found(warning, of=ended, now=after)[1, 1].over


def test_it_stays_the_morning_s_after_it_reached_its_own_end(model: ServeModel) -> None:
    early = cold(ends="2026-01-08T13:30")  # to 7:30 AM
    before = (world.utc("2026-01-08T13:07"), [early])
    after = world.utc("2026-01-08T13:37")
    found = on(model, play((NOON, [early]), before, (after, [])), after)
    assert found == {key: AdvisoryOut(over=True, seen=NOON) for key in THURSDAY}
    # The office's own word that it is about to run out takes its place in the feed before then.
    said = cold(action="EXP", ends="2026-01-08T13:30", sent="2026-01-08T13:10")
    now = world.utc("2026-01-08T13:15")
    assert on(model, play((NOON, [early]), before, (now, [said])), now) == {
        key: AdvisoryOut(over=False, seen=NOON) for key in THURSDAY
    }
    ended = play((NOON, [early]), before, (now, [said]), (after, []))
    assert on(model, ended, after) == found


def test_one_taken_back_the_evening_before_counts_no_more_though_no_message_says_so(
    model: ServeModel,
) -> None:
    """The feed never holds a cancel: the advisory is there at 8 PM and gone at 8:30."""
    later = EVENING + timedelta(minutes=30)
    first: tuple[Poll, ...] = ((NOON, [cold()]), (EVENING, [cold()]), (later, []))
    for polls in (first, (*first, (SEVEN, []))):
        assert on(model, play(*polls), polls[-1][0]) == {}
    # The same where the office's word is there to read.
    said = cold(action="CAN", sent="2026-01-08T02:10")
    assert on(model, play((NOON, [cold()]), (later, [said])), later) == {}


def test_a_zone_that_an_update_leaves_out_has_none_any_more(model: ServeModel) -> None:
    both = cold(ugcs=("MOZ028", "KSZ104"))
    left = cold(action="CON", sent="2026-01-08T01:50")
    found = on(model, play((NOON, [both])), NOON)
    assert set(found) == THURSDAY | {(0, 1)}
    assert set(on(model, play((NOON, [both]), (EVENING, [left])), EVENING)) == THURSDAY


def test_one_called_off_in_the_morning_itself_stays_that_morning_s(model: ServeModel) -> None:
    """At 7:30 AM it is out, at 8 it is gone, two hours before its end: schools had decided."""
    seen, now = world.utc("2026-01-08T13:30"), world.utc("2026-01-08T14:00")
    found = on(model, play((NOON, [cold()]), (seen, [cold()]), (now, [])), now)
    assert found == {key: AdvisoryOut(over=True, seen=NOON) for key in THURSDAY}
    # Under way for a longer spell, it stays Thursday's alone: at 5 AM, not at 4.
    long = cold(ends="2026-01-10T00:00")
    days = (*DAYS, DAYS[1] + timedelta(days=1))
    for hour, wanted in ((10, set()), (11, THURSDAY)):
        last = world.utc(f"2026-01-08T{hour}:00")
        now = last + timedelta(minutes=30)
        memory = play((NOON, [long]), (last, [long]), (now, []))
        got = advisories_on(model, memory, index(), days, now, WINDOW, SHARE, FIVE)
        assert set(got) == wanted
    # One still to begin when it went was never out.
    late = cold(onset="2026-01-08T14:45", ends="2026-01-08T20:00")
    assert on(model, play((NOON, [late]), (seen, [late]), (now, [])), now) == {}


def test_a_gap_in_our_own_reading_over_its_end_counts_as_none(model: ServeModel) -> None:
    night = cold(onset="2026-01-08T01:00", ends="2026-01-08T09:00")  # 7 PM to 3 AM
    now = world.utc("2026-01-08T12:00")
    near, far = world.utc("2026-01-08T07:30"), world.utc("2026-01-08T07:29")
    assert set(on(model, play((near, [night]), (now, [])), now)) == THURSDAY
    assert on(model, play((far, [night]), (now, [])), now) == {}


def test_an_update_under_way_keeps_the_first_start_and_when_it_was_first_seen(
    model: ServeModel,
) -> None:
    """An update of one under way gives its own time as the start: 9:10 AM, after the hours that
    count for Thursday."""
    update = cold(action="CON", sent="2026-01-08T15:10", onset="2026-01-08T15:10")
    now = world.utc("2026-01-08T15:15")
    assert on(model, play((now, [update])), now) == {}
    found = on(model, play((NOON, [cold()]), (SEVEN, [cold()]), (now, [update])), now)
    assert found == {key: AdvisoryOut(over=False, seen=NOON) for key in THURSDAY}
    # A start still to come may be moved later, out of the day.
    moved = cold(action="CON", sent="2026-01-07T20:00", onset="2026-01-08T16:00")
    assert on(model, play((NOON, [cold()]), (EVENING, [moved])), EVENING) == {}


def test_one_that_comes_back_is_a_new_one(model: ServeModel) -> None:
    later, back = EVENING + timedelta(minutes=30), EVENING + timedelta(minutes=60)
    memory = play((NOON, [cold()]), (EVENING, [cold()]), (later, []), (back, [cold()]))
    assert on(model, memory, back) == {key: AdvisoryOut(over=False, seen=back) for key in THURSDAY}


def test_the_state_forgets_after_30_hours_and_leaves_out_what_does_not_read() -> None:
    memory = play((NOON, [cold()]))
    assert play((NOON + timedelta(hours=30), []), start=memory).kept
    assert not play((NOON + timedelta(hours=31), []), start=memory).kept
    rows = play((NOON, [cold(ugcs=("MOZ028", "KSZ104"))])).as_json()
    assert len(rows) == 1  # one row for all the zones where it is the same
    broken: list[dict[str, object]] = [
        {**rows[0], "seen": "?"},
        {**rows[0], "ugcs": "MOZ028"},
        {"key": "x"},
        rows[0],
    ]
    assert Advisories.from_json(30, broken).as_json() == rows


def test_the_private_state_holds_it_only_where_there_is_any() -> None:
    assert "cold_advisories" not in State().as_json()
    rows = play((NOON, [cold()])).as_json()
    kept = State(cold_advisories=rows).as_json()
    assert kept["cold_advisories"] == rows
    assert State.from_json(kept).cold_advisories == rows
    # A state from before, and one from a version to come with keys nobody here knows.
    assert State.from_json({}).cold_advisories == []
    assert State.from_json({"cold_advisories": "?", "cold_tomorrow": 1}) == State()


def test_no_advisory_at_all_asks_nothing_of_the_model(model: ServeModel) -> None:
    assert on(model, Advisories(30, {}), NOON) == {}
    alone = replace(model, eligible=model.eligible)
    assert on(alone, play((NOON, [cold(ugcs=("AKZ101",))])), NOON) == {}
