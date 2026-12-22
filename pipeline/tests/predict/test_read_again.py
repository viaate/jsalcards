"""The labeled live days read again by a new rule of what a school did (``learn.read_again``).

Every timeline, read and label here is made up for the tests (SYNTHETIC)."""

import json
from collections.abc import Mapping
from dataclasses import replace
from datetime import UTC, date, datetime
from typing import Any

import pytest

from predict import night, world
from predict.test_day_status import CLOSED, GONE, NOW, Changes, timeline
from predict.test_learn import (
    CARRIED,
    CFG,
    DAY,
    KC_CARRIED,
    MONDAY,
    SHORT,
    WHOLE,
    Host,
    Source,
    built,
    learn_run,
    morning_of,
    snapshots_for,
)
from predict.test_outlook_learn import outlook_run, shadow_state
from snowlight.predict import cli, learn
from snowlight.predict.day_status import FIRST_READING, READING
from snowlight.predict.learn import LearnStore, Readings
from snowlight.predict.live_labels import NoLiveSource, lit_of
from snowlight.predict.outlook_learn import RATES_READING_PATH, RATES_STORE_PATH
from snowlight.predict.serve import build_model
from snowlight.predict.situations import WeatherClass


def old_labels(
    source: Source, snapshots: Mapping[str, object], monkeypatch: pytest.MonkeyPatch
) -> LearnStore:
    """SYNTHETIC: the store the first rule made of these days."""
    with monkeypatch.context() as patch:
        patch.setattr(learn, "lit_of", lambda day, settings: lit_of(day, settings, FIRST_READING))
        done = learn.label_new_days(
            LearnStore.empty(), source, learn.directory_of(built()), snapshots, SHORT, NOW
        )
    assert done.added == [MONDAY, DAY]
    return done.store


def did(store: LearnStore, day: date) -> dict[str, tuple[str, str]]:
    """Each labeled district's situation and what it did on ``day``."""
    return {
        store.districts[p]: (key, what)
        for item in store.days
        if item.day == day
        for key, by_did in item.labels.items()
        for what, positions in by_did.items()
        for p in positions
    }


ADVISORY = {
    **snapshots_for(DAY, WeatherClass.ADVISORY),
    **snapshots_for(MONDAY, WeatherClass.ADVISORY),
}


def lost_monday(**changes: Any) -> Source:
    """SYNTHETIC: 2900001's closing on the 5th lost at 10:55; it closed on the 6th too."""
    kept: dict[int, Changes] = {0: [("05:00", CLOSED)], 1: [("05:00", CLOSED)]}
    return Source({MONDAY: timeline({0: GONE, 1: GONE}, MONDAY), DAY: timeline(kept)}, **changes)


def read_again(store: LearnStore, source: Source, **changes: Any) -> learn.ReadAgain:
    given: dict[str, Any] = {
        "read": frozenset(), "directory": learn.directory_of(built()), "snapshots": ADVISORY,
        "config": SHORT, "now": NOW, **changes,
    }  # fmt: skip
    return learn.read_again(store, source=source, **given)


def test_labeled_days_are_read_again_once_by_the_new_rule(monkeypatch: pytest.MonkeyPatch) -> None:
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    # The first rule: the closed district unknown, and its dark market read as open.
    assert did(old, MONDAY) == dict.fromkeys(("2000004", "2900002"), ("advisory", "open"))
    assert did(old, DAY) == {"2900001": ("advisory", "closed")}
    done = read_again(old, source)
    assert done.days == [MONDAY, DAY]
    assert (done.changed, done.after, done.other, done.skipped) == (3, 1, 0, {})
    # The closing is back, the dark districts of its storm market are unknown, and the 6th
    # follows a closing.
    assert did(done.store, MONDAY) == {"2900001": ("advisory", "closed")}
    assert did(done.store, DAY) == {"2900001": ("advisory_after", "closed")}
    assert [d.unknown for d in old.days] == [1, 2]
    assert [d.unknown for d in done.store.days] == [2, 2]
    # It is what labeling the days afresh gives.
    fresh = learn.label_new_days(
        LearnStore.empty(), source, learn.directory_of(built()), ADVISORY, SHORT, NOW
    )
    for day in (MONDAY, DAY):
        assert did(fresh.store, day) == did(done.store, day)
    # Read again once: the days are listed, and a second run reads none.
    again = read_again(done.store, source, read=frozenset(done.days))
    assert again.store == done.store
    assert again.days == []


def test_a_row_that_would_change_for_another_reason_is_counted_and_left(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    # Since then the record lost the days that show the list carries 2000004.
    thin = {"tv": {d: CARRIED["tv"][d] for d in KC_CARRIED if d != "2000004"}}
    monkeypatch.setattr(
        source, "morning", lambda day: morning_of({"tv": [WHOLE]}, audience=thin, day=day)
    )
    done = read_again(old, source)
    assert done.other == 1
    assert did(done.store, MONDAY) == {
        "2900001": ("advisory", "closed"),
        "2000004": ("advisory", "open"),  # as it was labeled
    }
    assert done.changed == 2


@pytest.mark.parametrize(
    ("why", "changes"),
    [
        (learn.NO_TIMELINE, {"source": Source({DAY: lost_monday().timelines[DAY]})}),
        (
            learn.NO_TIMELINE,
            {
                "source": Source(
                    {
                        **lost_monday().timelines,
                        MONDAY: lost_monday().timelines[MONDAY].model_copy(update={"final": False}),
                    }
                )
            },
        ),
        ("no record of the live reads", {"source": lost_monday(unread=[MONDAY])}),
        (learn.NO_CLASSES, {"snapshots": snapshots_for(DAY, WeatherClass.ADVISORY)}),
        (
            learn.ANOTHER_DIRECTORY,
            {
                "source": Source(
                    {
                        **lost_monday().timelines,
                        MONDAY: lost_monday().timelines[MONDAY].model_copy(
                            update={"directory": world.STAMP.model_copy(update={"districts": 9})}
                        ),
                    }
                )
            },
        ),
        (learn.LEFT, {"cap": 0}),
        (
            learn.EXCLUDED,
            {
                "config": SHORT.model_copy(
                    update={
                        "learn": SHORT.learn.model_copy(update={"excluded_days": (MONDAY,)})
                    }
                )
            },
        ),
    ],
)  # fmt: skip
def test_a_day_that_cannot_be_read_again_keeps_its_labels_and_is_tried_again(
    why: str, changes: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    changes = dict(changes)
    old = old_labels(lost_monday(), ADVISORY, monkeypatch)
    if "cap" in changes:
        monkeypatch.setattr(learn, "READ_AGAIN_DAYS", changes.pop("cap"))
    source = changes.pop("source", None) or lost_monday()
    done = read_again(old, source, **changes)
    assert done.store == old
    assert done.skipped[why] >= 1
    assert MONDAY not in done.days


def test_a_day_out_of_reach_keeps_its_labels(monkeypatch: pytest.MonkeyPatch) -> None:
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    short = SHORT.model_copy(
        update={"learn": SHORT.learn.model_copy(update={"morning_reads_days": 2})}
    )
    done = read_again(old, source, config=short)
    assert (done.days, done.store, done.skipped) == ([DAY], old, {})


def test_a_slow_run_reads_one_day_again_and_leaves_the_rest_for_the_next(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    timelines = {MONDAY: timeline({0: GONE, 1: GONE}, MONDAY), DAY: timeline({0: GONE, 1: GONE})}
    source = Source(timelines)
    old = old_labels(source, ADVISORY, monkeypatch)
    monkeypatch.setattr(learn, "READ_AGAIN_SECONDS", -1.0)
    done = read_again(old, source)
    assert (done.days, done.skipped) == ([MONDAY], {learn.LEFT: 1})
    # The day left keeps what it did, and follows the closing found again on the day before.
    after = read_again(done.store, source, read=frozenset(done.days))
    assert (after.days, after.skipped) == ([DAY], {})
    assert did(after.store, DAY) == {"2900001": ("advisory_after", "closed")}


def run_of(host: Host, source: Any) -> cli.LearnRun:
    return replace(learn_run(host, source, NOW, SHORT), snapshots=ADVISORY)


STORE, READINGS = f"v1/{learn.LEARN_PATH}", f"v1/{learn.READING_PATH}"


def test_the_step_reads_an_old_store_again_and_an_earlier_commit_still_reads_the_new_one(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    host = Host()
    host.files[STORE] = old.to_bytes()  # no readings beside it: made before the rule
    assert cli.learn_once(run_of(host, source)) == 0
    out = capsys.readouterr().out
    assert (
        "predict learn: read 2 labeled days again by rule 2 of what a school did (2026-01-05, "
        "2026-01-06): 3 district-days changed, 1 more moved only their day-after mark, 0 would "
        "change for another reason and stay as labeled\n"
    ) in out
    assert Readings.from_bytes(host.files[READINGS]) == Readings(
        schema_version=1, reading=READING, days=(MONDAY, DAY)
    )
    assert set(host.files) == {STORE, READINGS}  # no learned file: the served model is as it was
    # The store holds the fields it always did, no more: an earlier commit's reader refuses any
    # other (the predict job's chain runs for hours on the commit it started on).
    body = json.loads(host.files[STORE])
    assert set(body) == {"schema_version", "districts", "days"}
    assert body["schema_version"] == 1
    assert {field for item in body["days"] for field in item} == {"day", "labels", "unknown"}
    assert LearnStore.from_bytes(host.files[STORE]).districts[: len(old.districts)] == old.districts
    # A rerun writes nothing.
    writes = host.writes
    assert cli.learn_once(run_of(host, source)) == 0
    assert host.writes == writes
    assert "again by rule" not in capsys.readouterr().out
    # A run on the earlier commit adds a day under the first rule and lists it nowhere: the
    # next run reads that day again.
    host.files[READINGS] = Readings(
        schema_version=1, reading=READING, days=(DAY,)
    ).to_bytes()  # fmt: skip
    host.files[STORE] = old.to_bytes()
    assert cli.learn_once(run_of(host, source)) == 0
    assert did(LearnStore.from_bytes(host.files[STORE]), MONDAY)["2900001"][1] == "closed"


def test_readings_that_do_not_read_or_are_of_another_rule_are_safe(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    nothing = Readings(schema_version=1, reading=READING, days=())
    first = Readings(schema_version=1, reading=FIRST_READING, days=(MONDAY,))
    for held in (None, b"{", b"[]", first.to_bytes()):
        assert Readings.from_bytes(held) == nothing
    # A later rule's labels are left alone by this code, and so is its list.
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    later = Readings(schema_version=1, reading=READING + 1, days=()).to_bytes()
    host = Host()
    host.files.update({STORE: old.to_bytes(), READINGS: later})
    assert cli.learn_once(run_of(host, source)) == 0
    assert (host.writes, host.files[READINGS]) == (0, later)


def test_a_new_day_is_labeled_by_the_new_rule_and_listed() -> None:
    host = Host()
    assert cli.learn_once(run_of(host, lost_monday())) == 0
    store = LearnStore.from_bytes(host.files[STORE])
    assert did(store, MONDAY) == {"2900001": ("advisory", "closed")}
    assert Readings.from_bytes(host.files[READINGS]).days == (MONDAY, DAY)
    # With no live state reaching the run nothing is read again and nothing is written.
    writes = host.writes
    assert cli.learn_once(run_of(host, NoLiveSource())) == 0
    assert host.writes == writes


def test_the_outlook_s_own_store_is_read_again_too(capsys: Any) -> None:
    day = date(2026, 1, 7)  # the day the synthetic outlook record holds
    source = Source({day: timeline({0: GONE, 1: GONE}, day)})
    host = Host()
    store = LearnStore.empty().with_day(day, {"snow_warning": {"open": ["2900002"]}}, 2)
    host.files[f"v1/{RATES_STORE_PATH}"] = store.to_bytes()
    run = outlook_run(host, datetime(2026, 1, 9, 13, tzinfo=UTC), shadow_state())
    run.source = source
    rates, _table = night.outlook_model()
    run.outlook_build = lambda learned: build_model(
        world.directory(), rates, CFG, lambda _x, _y: None, learned
    )
    assert cli.learn_once(run) == 0
    out = capsys.readouterr().out
    assert "outlook: v3 rates: read 1 labeled days again by rule 2" in out
    made = LearnStore.from_bytes(host.files[f"v1/{RATES_STORE_PATH}"])
    assert did(made, day)["2900001"] == ("snow_warning", "closed")
    assert Readings.from_bytes(host.files[f"v1/{RATES_READING_PATH}"]).days == (day,)


def test_a_slow_run_stops_at_the_minute_on_days_both_rules_read_alike(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    kept: dict[int, Changes] = {0: [("05:00", CLOSED)], 1: [("05:00", CLOSED)]}
    source = Source({MONDAY: timeline(kept, MONDAY), DAY: timeline(kept)})
    old = old_labels(source, ADVISORY, monkeypatch)
    monkeypatch.setattr(learn, "READ_AGAIN_SECONDS", -1.0)
    done = read_again(old, source)
    assert (done.days, done.skipped) == ([MONDAY], {learn.LEFT: 1})


def test_an_old_day_that_does_not_read_never_stops_the_new_days(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = lost_monday()
    old = old_labels(source, ADVISORY, monkeypatch)
    monday = next(item for item in old.days if item.day == MONDAY)
    host = Host()
    host.files[STORE] = LearnStore(
        schema_version=1, districts=old.districts, days=(monday,)
    ).to_bytes()
    read = source.timeline

    def broken(day: date) -> Any:
        if day == MONDAY:
            raise ValueError("SYNTHETIC: the old day's file does not read")
        return read(day)

    monkeypatch.setattr(source, "timeline", broken)
    assert cli.learn_once(run_of(host, source)) == 0
    assert LearnStore.from_bytes(host.files[STORE]).labeled() == {MONDAY, DAY}
    assert Readings.from_bytes(host.files[READINGS]).days == (DAY,)


def test_a_store_already_read_again_whose_list_was_lost_counts_no_other_reason(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = lost_monday()
    once = read_again(old_labels(source, ADVISORY, monkeypatch), source)
    twice = read_again(once.store, source)
    assert (twice.changed, twice.after, twice.other) == (0, 0, 0)
    assert twice.store == once.store
