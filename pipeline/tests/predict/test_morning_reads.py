"""The districts read each morning (``predictions/morning-reads.json``): who is in, what the file
says and does not say, and how ``predict learn`` keeps it.

Every list, read and district-day here is made up for the tests (SYNTHETIC)."""

import json
from collections.abc import Mapping
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest

from predict import world
from predict.test_day_status import CLOSED, NOW, timeline
from predict.test_learn import (
    CFG,
    DARK,
    DAY,
    EMPTY,
    KC_CARRIED,
    MONDAY,
    SHORT,
    WHOLE,
    Host,
    Source,
    built,
    classes_all,
    learn_run,
    listing,
    morning_of,
    snapshots_for,
    state_source,
    stats,
)
from snowlight.live.history import DURABLE, ChangeLog
from snowlight.live.history import Change as LogChange
from snowlight.live.morning import MorningLog
from snowlight.live.publishers import PublishError
from snowlight.predict import cli, learn, live_read, morning_reads
from snowlight.predict.labels import SILENT_LISTS
from snowlight.predict.live_labels import Morning, NoLiveSource, label_live_day, whole_reads
from snowlight.predict.morning_reads import MorningReads
from snowlight.predict.publish import State
from snowlight.predict.situations import WeatherClass

STORE = f"v1/{learn.LEARN_PATH}"
READINGS = f"v1/{learn.READING_PATH}"
READS = f"v1/{morning_reads.READS_PATH}"
PAST = {"radio": frozenset({"2900003"})}
"""SYNTHETIC: a list of past seasons, which has lit no school of 2900003 this winter."""
SILENT = sorted(SILENT_LISTS)
QUIET = {**snapshots_for(DAY, WeatherClass.NONE), **snapshots_for(MONDAY, WeatherClass.NONE)}


@pytest.fixture(autouse=True)
def from_monday(monkeypatch: pytest.MonkeyPatch) -> None:
    """The file kept from the synthetic world's Monday on, beside the synthetic past lists."""
    monkeypatch.setattr(morning_reads, "FIRST_DAY", MONDAY)
    monkeypatch.setattr(live_read, "load_audiences", lambda: PAST)
    monkeypatch.setattr(live_read, "load_audience_season", lambda: 2025)


# --- the file -------------------------------------------------------------------------------------


def test_the_file_says_who_was_read_and_a_missing_entry_is_never_a_read() -> None:
    first = MorningReads.empty().with_day(DAY, {"2900002", "2900001"})
    both = first.with_day(MONDAY, {"0100005", "2900002"})
    assert MorningReads.from_bytes(both.to_bytes()) == both
    # The table only grows, so an earlier day's bits still say what they said.
    assert both.districts == ("2900001", "2900002", "0100005")
    assert both.on(DAY) == frozenset({"2900001", "2900002"})
    assert both.on(MONDAY) == frozenset({"0100005", "2900002"})
    assert [d.day for d in both.days] == [MONDAY, DAY]
    # No entry is no answer, and a district the file has never named is in no day's read.
    assert both.on(date(2026, 1, 7)) is None
    assert MorningReads.from_bytes(None).on(DAY) is None
    assert first.with_day(DAY, ()).on(DAY) == frozenset()
    many = frozenset(f"29{k:05d}" for k in range(20))
    assert MorningReads.empty().with_day(DAY, many).on(DAY) == many


def test_a_file_that_is_not_one_is_refused_and_a_later_field_is_left_alone() -> None:
    body = json.loads(MorningReads.empty().with_day(DAY, {"2900001"}).to_bytes())
    assert body == {
        "schema_version": 1,
        "districts": ["2900001"],
        "days": [{"day": "2026-01-06", "read": "80"}],
    }
    later = {**body, "added_later": 1, "days": [{**body["days"][0], "too": 1}]}
    assert MorningReads.from_bytes(json.dumps(later).encode()).on(DAY) == frozenset({"2900001"})
    day = body["days"][0]
    bad: Any
    for bad in (
        {**body, "schema_version": 2},
        {**body, "districts": ["2900001", "2900001"]},
        {**body, "days": [day, day]},
        {**body, "days": [{**day, "read": "40"}]},  # the second district of a table of one
        {**body, "days": [{**day, "read": "8"}]},
        [],
    ):
        with pytest.raises(ValueError, match="validation error"):
            MorningReads.from_bytes(json.dumps(bad).encode())


def test_the_file_s_days_wait_as_long_as_the_trial_s_and_start_after_the_break() -> None:
    from snowlight.predict import trial  # noqa: PLC0415

    assert timedelta(hours=trial.load_settings().rule.giveup_hours) == morning_reads.WAIT
    # Every weekday from the last scored one to the first covered one is a planned break day.
    from snowlight.predict.calendar import likely_break  # noqa: PLC0415

    first = date(2027, 1, 4)
    assert not likely_break(first)
    day = date(2026, 12, 18)
    while day < first:
        assert likely_break(day)
        day += timedelta(days=1)


def test_only_a_school_day_the_boards_score_is_asked_for(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.undo()
    assert date(2027, 1, 4) == morning_reads.FIRST_DAY
    assert morning_reads.covers(date(2027, 1, 4))
    assert not morning_reads.covers(date(2026, 12, 17))
    assert not morning_reads.covers(date(2027, 1, 18))  # Martin Luther King Jr. Day
    assert not morning_reads.covers(date(2027, 1, 9))  # a Saturday


# --- who was read ---------------------------------------------------------------------------------


def lit(day: date = DAY) -> dict[str, dict[str, date]]:
    """SYNTHETIC: each list with the districts it has lit a school of so far."""
    return {"tv": dict.fromkeys(KC_CARRIED, day - timedelta(days=5))}


def reads_of(
    morning: Morning,
    past: Mapping[str, frozenset[str]] = PAST,
    carried: morning_reads.Carried | None = None,
) -> frozenset[str]:
    return whole_reads(
        morning,
        morning_reads.carriers_of(morning, past, carried or {}),
        directory=learn.directory_of(built()),
        settings=CFG.labels,
    )


def labels_unread(morning: Morning, weather: WeatherClass) -> dict[str, str | None]:
    """Why each district of the TV list has no label on a dark map that morning."""
    rows = label_live_day(
        DAY,
        lit=DARK,
        morning=morning,
        classes=classes_all(weather),
        directory=learn.directory_of(built()),
        settings=CFG.labels,
    )
    return {str(r["district"]): None if r["unknown_why"] is None else str(r["unknown_why"])
            for r in rows}  # fmt: skip


FAILED = {"not_read", "dropped_read", "voided_empty"}
"""Why a label's read failed; the other whys say how much the list named, or that day's weather."""


def test_a_read_is_a_label_s_read_without_the_gates_that_ask_how_much_was_named() -> None:
    mornings = {
        "whole": morning_of({"tv": [WHOLE]}),
        "empty": morning_of({"tv": [EMPTY]}),
        "both empty": morning_of({"tv": [EMPTY], "radio": [EMPTY]}),
        "empty beside a full list": morning_of({"tv": [EMPTY], "radio": [(6, 6, 0)]}),
        "few rows": morning_of({"tv": [(3, 3, 0)]}),
        "half unread": morning_of({"tv": [(10, 10, 5)]}),
        "hardly placed": morning_of({"tv": [(10, 2, 0)]}),
        "thin list": morning_of({"tv": [WHOLE]}, station_stats=stats(tv=2)),
        "no read": morning_of({}),
        "another list": morning_of({"radio": [WHOLE]}),
        "in shadow only": morning_of({"tv": [WHOLE]}, shown=("v1-shadow",)),
        "state withheld": morning_of({"tv": [WHOLE]}, unknown=("MO", "KS")),
    }
    read = {name: reads_of(replace(m, lit=lit()), past={}) for name, m in mornings.items()}
    whole = frozenset(KC_CARRIED)
    assert {name for name, found in read.items() if found} == {
        "whole", "empty", "both empty", "few rows", "thin list",
    }  # fmt: skip
    assert all(found in (whole, frozenset()) for found in read.values())
    # On a quiet day and on a storm day alike: a label that is unread because its read failed is
    # not in, and one unread only by what the list named is.
    more = set()
    for weather in (WeatherClass.NONE, WeatherClass.SNOW_WARNING):
        for name, morning in mornings.items():
            for leaid, why in labels_unread(morning, weather).items():
                assert (leaid in read[name]) == (why not in FAILED), (name, weather, why)
                more.add(why)
    assert {"small_capture", "empty_uncorroborated", "thin_station"} <= more  # each was met


def test_the_same_reads_pick_the_same_districts_however_much_the_lists_named() -> None:
    # The boards pick their days by this file, so it must not know how a day ended: an alert
    # morning on which the list names two districts, thirty, or nobody at all.
    found = {
        reads_of(replace(morning_of({"tv": [(rows, rows, 0)]}), lit=lit()), past={})
        for rows in (0, 2, 30)
    }
    assert found == {frozenset(KC_CARRIED)}


def test_a_record_that_stops_or_a_map_held_dark_reads_nobody() -> None:
    whole = replace(morning_of({"tv": [WHOLE]}), lit=lit())
    assert reads_of(whole) == set(KC_CARRIED)
    until = world.utc("2026-01-06T13:00:00")
    stopped = replace(whole, slots={at: slot for at, slot in whole.slots.items() if at <= until})
    assert reads_of(stopped) == set()
    assert reads_of(replace(whole, held=True)) == set()


def test_a_list_carries_from_its_first_lit_day_or_from_a_past_season() -> None:
    # The boards count a district as carried from the first of its two days, so a day between
    # the two must be able to read as open: one lit day is enough here, where a label asks two.
    once = {"tv": {"2900001": MONDAY, "2900002": DAY, "2000004": DAY + timedelta(days=1)}}
    morning = replace(morning_of({"tv": [WHOLE]}, audience={}), lit=once)
    assert reads_of(morning) == {"2900001"}  # not one lit for the day itself or a later one only
    both = replace(morning, slots=morning_of({"tv": [WHOLE], "radio": [WHOLE]}).slots)
    assert reads_of(both) == {"2900001", "2900003"}
    assert reads_of(both, past={}) == {"2900001"}


def state_of(folder: Path, *lines: LogChange) -> Morning:
    """SYNTHETIC: Tuesday as the live state holds it, the TV list read whole all morning and the
    list of past seasons not read at all, with the change log's ``lines``."""
    log = MorningLog(folder / "morning")
    for at in ("2026-01-06T13:00:00", "2026-01-06T15:05:00", "2026-01-06T17:00:00"):
        log.record(world.utc(at), shown="v1", reads={"tv": WHOLE}, unknown=(), named={})
    ChangeLog(folder / "changes").commit(list(lines))
    found = state_source(folder).morning(DAY)
    assert isinstance(found, Morning)
    return found


def test_the_state_folder_gives_the_lists_that_lit_a_district_before_the_day(
    tmp_path: Path,
) -> None:
    found = state_of(
        tmp_path,
        listing(MONDAY, "290000100001", "tv"),
        listing(MONDAY, "290000200003", "tv"),
        listing(DAY, "290000100001", "tv"),
        listing(DAY, "290000300001", "tv"),
    )
    assert found.lit == {"tv": {"2900001": MONDAY, "2900002": MONDAY}}  # not 2900003
    assert found.audience == {"tv": {"2900001": MONDAY}}  # a label asks two days, as before


@pytest.mark.parametrize(
    ("source", "read"), [("radio", {"2900002", "2900003"}), *((s, {"2900002"}) for s in SILENT)]
)
def test_a_list_whose_silence_says_nothing_never_makes_a_district_read(
    tmp_path: Path, source: str, read: set[str]
) -> None:
    # The list showed 2900003 closed on Monday and is read whole on Tuesday, when it is quiet of
    # it. A state's own list says nothing by that: the boards must not take the district as open.
    found = state_of(
        tmp_path,
        listing(MONDAY, "290000200003", "tv"),
        listing(MONDAY, "290000300001", source),
    )
    morning = replace(found, slots=morning_of({"tv": [WHOLE], source: [WHOLE]}).slots)
    assert reads_of(morning, past={}) == read
    assert (source in morning_reads.remember({}, morning)) is ("2900003" in read)


@pytest.mark.parametrize("before", [False, True])
def test_an_entry_does_not_know_how_its_day_ended(tmp_path: Path, *, before: bool) -> None:
    # Past seasons' list carries 2900003 and is not read this morning; the TV list is. The same
    # reads and the same days before: whether the TV list shows 2900003 closed today or shows
    # nothing of it, the entry is the same one. With today's showing counted it would hold the
    # district only on the day it closed, and the boards would take closings and leave quiet days.
    history = [listing(MONDAY, "290000200003", "tv")]
    history += [listing(MONDAY, "290000300001", "tv")] if before else []
    quiet = state_of(tmp_path / "quiet", *history)
    closed = state_of(tmp_path / "closed", *history, listing(DAY, "290000300001", "tv"))
    # Said the evening before, it is still what the day did.
    eve = replace(listing(DAY, "290000300001", "tv"), at=world.utc("2026-01-05T23:00:00"))
    said_early = state_of(tmp_path / "early", *history, eve)
    entries = [reads_of(morning) for morning in (quiet, closed, said_early)]
    assert entries == [frozenset({"2900002", "2900003"} if before else {"2900002"})] * 3
    kept = [morning_reads.remember({}, m) for m in (quiet, closed, said_early)]
    assert kept[0] == kept[1] == kept[2]


# --- who carries whom, kept past the change log ---------------------------------------------------


def test_a_list_still_carries_a_district_the_change_log_has_forgotten(tmp_path: Path) -> None:
    # The TV list showed 2900003 once, 47 days ago, and is read whole today, a quiet day.
    old = DAY - timedelta(days=47)
    morning = state_of(
        tmp_path, listing(old, "290000300001", "tv"), listing(MONDAY, "290000200003", "tv")
    )
    whole = frozenset({"2900002", "2900003"})
    assert reads_of(morning, past={}) == whole
    kept = morning_reads.remember({}, morning)
    (tmp_path / "changes" / DURABLE).write_text(json.dumps({"through": old.isoformat()}))
    assert ChangeLog(tmp_path / "changes").prune(DAY) == [old]
    later = state_source(tmp_path).morning(DAY)
    assert isinstance(later, Morning)
    assert reads_of(later, past={}) == {"2900002"}  # by the log alone it is gone for good
    assert reads_of(later, past={}, carried=kept) == whole
    assert morning_reads.remember(kept, later) == kept  # and it stays, from its first day


def test_the_record_keeps_the_first_day_of_each_pair_and_ends_with_the_school_year() -> None:
    may, september = date(2025, 5, 20), date(2025, 9, 3)
    known = {"tv": {"2900001": may, "2900002": september}, "radio": {"2900003": may}}
    morning = replace(
        morning_of({"tv": [WHOLE]}), lit={"tv": {"2900001": MONDAY, "2900002": MONDAY}}
    )
    kept = morning_reads.remember(known, morning)
    assert kept == {"tv": {"2900001": MONDAY, "2900002": september}}
    # Nor does last school year's showing carry anyone on the day itself.
    assert morning_reads.carriers_of(morning, {}, known) == {
        "2900001": ("tv",), "2900002": ("tv",)
    }  # fmt: skip
    # A pair first shown on the day or after it says nothing of the day (a day listed late).
    after = {"tv": {"2900003": DAY, "2000004": DAY + timedelta(days=1)}}
    assert set(morning_reads.carriers_of(morning, {}, after)) == {"2900001", "2900002"}
    # In the private state and back; what does not read is left out.
    text = json.loads(json.dumps(morning_reads.carried_json(kept)))
    assert text == {"tv": {"2900001": "2026-01-05", "2900002": "2025-09-03"}}
    assert morning_reads.carried_from(text) == kept
    odd = {"tv": {"2900001": "2026-01-05", "2900002": "x", "2900003": None}, "radio": [1]}
    assert morning_reads.carried_from(odd) == {"tv": {"2900001": MONDAY}}
    assert morning_reads.carried_from(None) == morning_reads.carried_from([1]) == {}


def test_the_passes_carry_the_record_along_in_their_private_state(tmp_path: Path) -> None:
    path = tmp_path / "state.json"
    record = {"tv": {"2900001": "2026-01-05"}}
    assert not cli.note_carried(path, record)  # no state yet: nothing is made up
    assert not path.exists()
    cli.save_state(path, State(digest="d"))
    before = json.loads(path.read_text())
    assert "carried" not in before  # a state with none is as it was
    assert cli.note_carried(path, record)
    assert json.loads(path.read_text()) == {**before, "carried": record}
    state = cli.load_state(path)
    assert state.carried == record
    cli.save_state(path, state)  # a pass
    assert json.loads(path.read_text())["carried"] == record


# --- in predict learn -----------------------------------------------------------------------------


def source_of(*read: str) -> Source:
    """SYNTHETIC: two quiet school days read whole by the TV list and those of ``read``."""
    kept: dict[int, Any] = {0: [("05:00", CLOSED)], 1: [("05:00", CLOSED)]}
    found = Source({MONDAY: timeline(kept, MONDAY), DAY: timeline(kept)})

    def morning(day: date) -> Morning | str:
        return replace(morning_of({n: [WHOLE] for n in ("tv", *read)}, day=day), lit=lit(day))

    found.morning = morning  # type: ignore[method-assign]
    return found


def run_of(host: Host, source: Any) -> cli.LearnRun:
    return replace(learn_run(host, source, NOW, SHORT), snapshots=QUIET)


def held(host: Host) -> dict[date, frozenset[str] | None]:
    reads = MorningReads.from_bytes(host.files.get(READS))
    return {day: reads.on(day) for day in sorted(reads.held())}


def test_the_step_lists_the_districts_read_with_the_labels_in_one_write(capsys: Any) -> None:
    host = Host()
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert host.writes == 1  # one commit: the public copy never holds the labels without it
    assert set(host.files) == {STORE, READINGS, READS}
    assert held(host) == dict.fromkeys((MONDAY, DAY), frozenset(KC_CARRIED))
    assert (
        "predict learn: listed the districts read on 2026-01-05, 2026-01-06\n"
        in capsys.readouterr().out
    )
    # What is published names no list, counts none and gives no reason.
    body = json.loads(host.files[READS])
    assert set(body) == {"schema_version", "districts", "days"}
    assert {name for item in body["days"] for name in item} == {"day", "read"}
    assert "tv" not in host.files[READS].decode()
    # A rerun writes nothing.
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert host.writes == 1


def test_a_day_an_earlier_commit_labeled_is_listed_by_the_next_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    host = Host()
    with monkeypatch.context() as patch:
        patch.setattr(cli, "_morning_reads", lambda _run, _store: {})  # the earlier commit
        assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(host.files) == {STORE, READINGS}
    labels = host.files[STORE]
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY, DAY}
    assert host.files[STORE] == labels
    # And that commit reads and writes its own files as before beside the new one.
    with monkeypatch.context() as patch:
        patch.setattr(cli, "_morning_reads", lambda _run, _store: {})
        writes = host.writes
        assert cli.learn_once(run_of(host, source_of())) == 0
        assert host.writes == writes


def test_a_day_before_the_first_or_out_of_reach_is_not_listed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(morning_reads, "FIRST_DAY", DAY)
    host = Host()
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {DAY}
    monkeypatch.setattr(morning_reads, "FIRST_DAY", MONDAY)
    store = learn.LearnStore.from_bytes(host.files[STORE])
    short = SHORT.model_copy(
        update={"learn": SHORT.learn.model_copy(update={"morning_reads_days": 2})}
    )
    done = morning_reads.add_days(
        MorningReads.empty(), store.labeled(), source_of(), learn.directory_of(built()), short, NOW,
        {},
    )  # fmt: skip
    assert done.added == [DAY]


def test_the_step_keeps_who_carries_whom_in_the_private_state_alone(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    kept: list[Mapping[str, object]] = []

    def keep(record: Mapping[str, object]) -> bool:
        kept.append(record)
        return True

    # Before the file's first day no entry is made, but the record starts at once: what the change
    # log drops until then is not lost.
    monkeypatch.setattr(morning_reads, "FIRST_DAY", DAY + timedelta(days=30))
    host = Host()
    run = replace(run_of(host, source_of()), keep_carried=keep)
    assert cli.learn_once(run) == 0
    assert set(host.files) == {STORE, READINGS}
    first = {"tv": dict.fromkeys(sorted(KC_CARRIED), "2026-01-01")}
    assert kept == [first]
    out = capsys.readouterr().out
    assert f"predict learn: {len(KC_CARRIED)} pairs of a list and a district it showed are" in out
    # Held and nothing new: no morning is read for it (one takes seconds) and nothing is written.
    asked: list[date] = []
    source = source_of()

    def morning(day: date) -> Morning | str:
        asked.append(day)
        return source_of().morning(day)

    source.morning = morning  # type: ignore[method-assign]
    held_run = replace(run_of(host, source), keep_carried=keep)
    assert cli.learn_once(replace(held_run, carried=first)) == 0
    assert (asked, len(kept)) == ([], 1)
    # Lost, it is started again on the next run, from the newest labeled day.
    assert cli.learn_once(held_run) == 0
    assert (asked, kept.pop()) == ([DAY], first)
    # From the first day on each entry asks it, and adds what the log says by then.
    monkeypatch.setattr(morning_reads, "FIRST_DAY", MONDAY)
    known = {"tv": {"2900003": "2025-11-10"}}
    assert cli.learn_once(replace(run, carried=known)) == 0
    assert held(host) == dict.fromkeys((MONDAY, DAY), frozenset({*KC_CARRIED, "2900003"}))
    assert kept[1:] == [
        {"tv": {**dict.fromkeys(sorted(KC_CARRIED), "2025-12-31"), "2900003": "2025-11-10"}}
    ]
    assert "2025-11-10" not in host.files[READS].decode()
    # With no pass state to keep it in the entries are made all the same.
    del host.files[READS]
    assert cli.learn_once(replace(run, keep_carried=lambda _record: False)) == 0
    assert set(held(host)) == {MONDAY, DAY}
    assert "no pass state to keep which list showed which district in" in capsys.readouterr().out


def test_a_day_whose_record_does_not_read_is_left_out_and_tried_again(capsys: Any) -> None:
    host = Host()
    assert cli.learn_once(run_of(host, source_of())) == 0
    del host.files[READS]
    assert cli.learn_once(run_of(host, NoLiveSource())) == 0
    assert READS not in host.files  # no entry is not an empty one
    assert (
        "predict learn: 2 labeled days have no list of the districts read: no live ingest state "
        "reached this run\n"
    ) in capsys.readouterr().out
    broken = source_of()

    def morning(day: date) -> Morning | str:
        if day == MONDAY:
            raise OSError("gone")
        return source_of().morning(day)

    broken.morning = morning  # type: ignore[method-assign]
    assert cli.learn_once(run_of(host, broken)) == 0
    assert set(held(host)) == {DAY}
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY, DAY}


def test_one_run_lists_five_days_at_most(monkeypatch: pytest.MonkeyPatch, capsys: Any) -> None:
    monkeypatch.setattr(morning_reads, "DAYS_PER_RUN", 1)
    host = Host()
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY}
    assert "left for the next run" in capsys.readouterr().out
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY, DAY}


def test_nothing_in_it_stops_the_labels(monkeypatch: pytest.MonkeyPatch, capsys: Any) -> None:
    # The past lists absent, or the host failing to answer for this one file: the labels are
    # written, no entry is, and the next run lists the days.
    host = Host()
    with monkeypatch.context() as patch:
        patch.setattr(live_read, "load_audiences", dict)
        assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(host.files) == {STORE, READINGS}
    assert "the districts read each morning: ValueError: no entry" in capsys.readouterr().err

    class Failing(Host):
        def read(self, key: str) -> bytes | None:
            if key == READS:
                raise PublishError("no answer")
            return super().read(key)

    failing = Failing()
    assert cli.learn_once(run_of(failing, source_of())) == 0
    assert set(failing.files) == {STORE, READINGS}
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY, DAY}
    # A file that does not read starts again from the days in reach.
    host.files[READS] = b"{"
    assert cli.learn_once(run_of(host, source_of())) == 0
    assert set(held(host)) == {MONDAY, DAY}
    assert "does not read: it starts again" in capsys.readouterr().err


def test_past_lists_of_an_earlier_season_carry_nobody(monkeypatch: pytest.MonkeyPatch) -> None:
    host = Host()
    source = source_of("radio")
    assert cli.learn_once(run_of(host, source)) == 0
    assert held(host)[DAY] == frozenset({*KC_CARRIED, "2900003"})
    monkeypatch.setattr(live_read, "load_audience_season", lambda: 2024)
    del host.files[READS]
    assert cli.learn_once(run_of(host, source)) == 0
    assert held(host)[DAY] == frozenset(KC_CARRIED)


def test_its_name_is_not_one_the_hosting_steps_once_kept_off_the_site() -> None:
    # docs/predict.md, "What the owner sets up once": a step that kept learn*.json and outlook/
    # off the site was planned. The competitor job reads this file from the site.
    name = morning_reads.READS_PATH.rsplit("/", 1)[1]
    assert not name.startswith("learn")
    assert "outlook" not in morning_reads.READS_PATH
