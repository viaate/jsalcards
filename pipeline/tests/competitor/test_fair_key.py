"""The trial's second key: the fair board holds a switch from A to C back, or undoes one, and does
nothing else (docs/competitor.md, "The fair key"; every value made up)."""

import json
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from competitor import trial_scenarios as sc
from competitor.test_live_truth import NOW, SEASON, listing, run, with_c_files
from snowlight.competitor import fair, trial_board, trial_issue, trial_switch
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial

WIDTH = len(fair.COUNTS) + 3 * len(fair.SUMS)
JAN = date(2027, 1, 4)
FAR = date(2027, 6, 30)


def made(  # one made-up day: a region's closed district-days and the error of A and C there
    day: date, region: str = "south", closed: int = 3, a: float = 0.3, c: float = 0.2
) -> fair.Day:
    values = [0.0] * WIDTH
    schools = 10.0
    values[: len(fair.COUNTS)] = [10, schools, closed, 10, closed, 0]
    for at, error in ((0, a), (2, c)):
        values[len(fair.COUNTS) + at * len(fair.SUMS)] = error * schools
    return {
        "day": day.isoformat(),
        "reading": fair.READING,
        "issues": 2,
        "c_issues": 2,
        "alert": [region],
        "listed": True,
        "rows": {"trial": {"fair": {region: values}}},
        "order": {"trial": {"fair": [0, 0, 0, 0]}},
        "left_out": {},
    }


def storms(count: int, start: date = JAN, **values: Any) -> list[fair.Day]:
    """``count`` one-day storms, one a week."""
    return [made(start + timedelta(days=7 * k), **values) for k in range(count)]


# --- what the fair board says -------------------------------------------------------------------


def test_the_key_agrees_on_five_closing_storms_that_all_show_c_better() -> None:
    key = fair.fair_key(storms(5), FAR)
    assert key == {
        "storms": 5,
        "need_storms": 5,
        "gain": 0.1,
        "low": 0.1,
        "agrees": True,
        "last": {"storms": 5, "A": 0.3, "C": 0.2},
        "behind": False,
    }
    assert not fair.fair_key(storms(4), FAR)["agrees"]
    # A storm with fewer than three closed district-days is no closing storm.
    few = [*storms(4), made(JAN + timedelta(days=28), closed=2)]
    assert (fair.fair_key(few, FAR)["storms"], fair.fair_key(few, FAR)["agrees"]) == (4, False)
    # A range that holds 0 does not agree, however large the gain; nor does one that ends on it.
    mixed = [*storms(4, c=0.0), *storms(4, JAN + timedelta(days=28), a=0.1, c=0.3)]
    found = fair.fair_key(mixed, FAR)
    assert found["gain"] > 0
    assert found["low"] < 0
    assert not found["agrees"]
    even = fair.fair_key(storms(6, a=0.2, c=0.2), FAR)
    assert (even["low"], even["agrees"], even["behind"]) == (0.0, False, False)


def test_the_key_reads_the_days_since_a_changed_through_the_checked_day_of_one_winter() -> None:
    # Five storms from before A changed show an A no longer served.
    old = storms(5, date(2026, 11, 16))
    changed = fair.a_changed()  # later than A_CHANGED while the districts' own history is served
    assert changed >= fair.A_CHANGED
    assert all(d["day"] <= changed.isoformat() for d in old)
    assert fair.fair_key([*old, *storms(4)], FAR)["storms"] == 4
    assert fair.fair_key([made(changed)], FAR)["storms"] == 0
    assert fair.fair_key([made(changed + timedelta(days=1))], FAR)["storms"] == 1
    # The fifth storm counts once the rule has checked its day.
    five = storms(5)
    fifth = date.fromisoformat(five[4]["day"])
    assert not fair.fair_key(five, fifth - timedelta(days=1))["agrees"]
    assert fair.fair_key(five, fifth)["agrees"]
    # A new winter starts with none.
    assert fair.fair_key(five, date(2027, 12, 1))["storms"] == 0


def test_the_way_back_reads_the_newest_six_closing_storms() -> None:
    ahead = storms(6)
    behind = storms(6, JAN + timedelta(days=42), a=0.2, c=0.25)
    key = fair.fair_key([*ahead, *behind], FAR)
    assert key["last"] == {"storms": 6, "A": 0.2, "C": 0.25}
    assert key["behind"]
    # With one of the six newer ones not checked yet, the sixth is an older storm where C led.
    key = fair.fair_key([*ahead, *behind], JAN + timedelta(days=77))
    assert key["behind"]
    key = fair.fair_key([*ahead, *behind], JAN + timedelta(days=42))
    assert key["last"] == {"storms": 6, "A": pytest.approx(0.28333, abs=1e-5),
                           "C": pytest.approx(0.20833, abs=1e-5)}  # fmt: skip
    assert not key["behind"]
    # Fewer than six: those there are. None at all is not behind.
    assert fair.fair_key(behind[:2], FAR)["behind"]
    nothing = fair.fair_key([], FAR)
    assert (nothing["agrees"], nothing["behind"], nothing["low"]) == (False, False, None)
    assert nothing["last"] == {"storms": 0, "A": None, "C": None}
    # A quiet storm among them is not counted.
    quiet = made(JAN + timedelta(days=100), closed=0, a=0.0, c=0.9)
    assert fair.fair_key([*ahead, quiet], FAR)["behind"] is False


# --- what the switch does with it ---------------------------------------------------------------


DISAGREES = {**sc.AGREES, "storms": 4, "low": -0.01, "agrees": False}
BEHIND = {**DISAGREES, "behind": True}


def from_day(day: str, then: Mapping[str, Any] | None = None) -> sc.KeyAt:
    """A fair board that agrees (or says ``then``) from ``day`` on, and disagrees before."""
    return lambda through: (then or sc.AGREES) if through.isoformat() >= day else DISAGREES


@pytest.fixture(scope="module")
def good() -> list[sc.Raw]:
    return sc.season()[0]


END = sc.wd(11, 4)


def test_a_switch_the_rule_decides_waits_for_the_fair_board(good: Sequence[sc.Raw]) -> None:
    runs = sc.schedule(END)
    _, locked = sc.run(good, runs)
    assert sc.acts(locked) == [("2027-02-03", "pending"), ("2027-02-08", "switch")]
    state, log = sc.run(good, runs, fair_at=from_day("2027-02-15"))
    assert sc.acts(log)[:2] == [("2027-02-03", "pending"), ("2027-02-08", "held")]
    assert [a for t, a in sc.acts(log) if t > "2027-02-08"] == ["held"] * 4 + ["switch"]
    assert sc.acts(log)[-1] == ("2027-02-15", "switch")
    assert (state.served, state.held_back, state.pending) == ("C", None, None)
    entry = state.history[-1]
    assert (entry["action"], entry["through"]) == ("switch", "2027-02-15")
    assert entry["fair"] == sc.AGREES
    # The rule's own numbers, conditions and days are what they are without the key.
    assert [(e.through, e.ok, e.conds) for e in log] == [(e.through, e.ok, e.conds) for e in locked]
    # Never agreeing, it never switches; and the state says since when it was held back.
    state, _ = sc.run(good, runs, fair_at=lambda _through: DISAGREES)
    assert (state.served, state.held_back, state.history) == ("A", date(2027, 2, 8), ())


@pytest.mark.parametrize("key", [None, {**DISAGREES, "agrees": None}, {**DISAGREES, "agrees": 1}])
def test_a_fair_board_that_is_missing_or_says_nothing_clear_does_not_agree(
    good: Sequence[sc.Raw], key: Mapping[str, Any] | None
) -> None:
    state, _ = sc.run(good, sc.schedule(END), fair_at=lambda _through: key)
    assert (state.served, state.held_back) == ("A", date(2027, 2, 8))


def test_a_decision_held_back_is_carried_out_only_while_the_rule_still_holds() -> None:
    # The rule holds on Feb 3 and decides on Feb 8; from Feb 15 a storm C calls badly makes it
    # fail, and the fair board agrees on that day alone: nothing switches.
    rows, _ = sc.season(n=9)
    rows += sc.storm(sc.PAIRS["S"], [sc.wd(9, 0)], 120, q=-1.0, seed=1701)
    runs = sc.schedule(sc.wd(9, 4))
    _, locked = sc.run(rows, runs)
    assert sc.kinds(locked) == ["pending", "switch"]
    bad = [e.through for e in locked if e.through > "2027-02-08" and not e.ok]
    assert bad[0] == "2027-02-15"
    state, log = sc.run(rows, runs, fair_at=from_day("2027-02-15"))
    assert "switch" not in sc.kinds(log)
    assert (state.served, state.held_back) == ("A", date(2027, 2, 8))


def falls_behind() -> list[sc.Raw]:
    from competitor.test_trial_switch import _falls_behind  # noqa: PLC0415

    return _falls_behind()


def test_a_switch_held_back_ends_where_the_locked_rule_would_have_gone_back() -> None:
    # The locked rule alone switches on Feb 8 and reverts on Mar 15, for the winter. Held back all
    # that time, C must not get the second chance that rule does not give.
    runs = sc.schedule(sc.wd(22, 4))
    rows = falls_behind()
    _, locked = sc.run(rows, runs)
    assert sc.acts(locked)[1:] == [("2027-02-08", "switch"), ("2027-03-15", "revert")]
    state, log = sc.run(rows, runs, fair_at=from_day("2027-03-16"))
    assert "switch" not in sc.kinds(log)
    assert sc.acts(log)[-1] == ("2027-03-15", "dropped")
    assert (state.served, state.reverted, state.held_back) == ("A", True, None)
    assert [h["action"] for h in state.history] == ["dropped"]
    assert any(e.ok for e in log if e.through > "2027-03-15")  # the rule held again, too late


def test_the_fair_board_sends_c_back_where_the_locked_rule_would_not(
    good: Sequence[sc.Raw],
) -> None:
    runs = sc.schedule(END)

    def at(through: date) -> Mapping[str, Any]:
        return BEHIND if through >= date(2027, 2, 17) else sc.AGREES

    state, log = sc.run(good, runs, fair_at=at)
    assert sc.acts(log)[-2:] == [("2027-02-08", "switch"), ("2027-02-17", "revert")]
    assert (state.served, state.reverted) == ("A", True)
    assert state.history[-1]["fair"] == BEHIND
    # A key that no longer agrees, or that is gone, never sends C back; nor does one behind
    # before any switch do more than not agree.
    for then in (DISAGREES, None):
        keys = {True: sc.AGREES, False: then}
        kept, _ = sc.run(good, runs, fair_at=lambda t, k=keys: k[t < date(2027, 2, 17)])  # type: ignore[misc]
        assert kept.served == "C"
    never, _ = sc.run(good, runs, fair_at=lambda _through: BEHIND)
    assert (never.served, never.reverted, never.held_back) == ("A", False, date(2027, 2, 8))


def test_c_is_served_only_where_the_locked_rule_alone_would_serve_it() -> None:
    # Over whole made-up seasons and a fair board that says anything on any day.
    rng = np.random.default_rng(5)
    seasons = [falls_behind(), sc.season(n=14)[0], sc.season(n=12, seed=3)[0]]
    served_c = 0
    for rows in seasons:
        last = max(r.day for r in rows) + timedelta(days=4)
        used, plain = sc.rule(), [r.row() for r in rows]
        looks = [
            (at, trial_switch.evaluate(plain, status, (), sc.START, at, used))
            for at, status in sc.schedule(last)
        ]
        for _ in range(40):
            locked = keyed = trial_switch.State(rule=sc.RULE_SHA, model=sc.MODEL)
            likely = rng.random()
            for at, look in looks:
                key = (sc.AGREES, DISAGREES, BEHIND, None)[
                    0 if rng.random() < likely else int(rng.integers(1, 4))
                ]
                pins = (used, sc.RULE_SHA, sc.MODEL, at)
                locked, _act = trial_switch.advance(locked, look, *pins, sc.AGREES)
                keyed, _act = trial_switch.advance(keyed, look, *pins, key)
                assert keyed.served == "A" or locked.served == "C"
                assert keyed.through == locked.through
                served_c += keyed.served == "C"
    assert served_c > 100  # C was served, so the check above was not idle


# --- the file and the run -----------------------------------------------------------------------


def test_switch_json_reads_as_before_for_code_that_does_not_know_the_key(
    good: Sequence[sc.Raw],
) -> None:
    held, _ = sc.run(good, sc.schedule(END), fair_at=lambda _through: DISAGREES)
    body = json.loads(held.to_bytes())
    assert body["held_back"] == "2027-02-08"
    assert trial.switch_of(held.to_bytes(), "x", "y") == held
    # The keys and values the older reader asks for, and nothing it asks for is gone.
    older = {k: v for k, v in body.items() if k != "held_back"}
    assert set(older) == {
        "schema_version", "rule_sha256", "model_sha256", "winter", "served", "checked_through",
        "pending", "reverted", "history",
    }  # fmt: skip
    assert older["served"] == "A"
    assert trial.switch_of(json.dumps(older).encode(), "x", "y") == replace(held, held_back=None)
    # With nothing held back the file is byte for byte what it was.
    fresh = trial_switch.State(rule="r", model="m", winter="2026-27", through=date(2026, 12, 21))
    assert b"held_back" not in fresh.to_bytes()


def decided(found: Mapping[str, Any]) -> trial_switch.Evaluation:
    """An evaluation at which the locked rule holds, its second storm just in."""
    first = date(2026, 12, 15)
    told = {**found, "ok": True, "revert": False, "closing_firsts": [first]}
    return trial_switch.Evaluation(first, frozenset(), hold=False, found=told)


def waiting(store: DirPublisher, monkeypatch: pytest.MonkeyPatch) -> None:
    """A trial whose first look held on Dec 11, and whose rule decides at the next evaluation."""
    settings = trial.load_settings()
    pins = (trial.rule_sha256(settings), trial.model_sha256(settings))
    state = trial_switch.State(*pins, winter="2026-27", through=date(2026, 12, 14),
                               pending=date(2026, 12, 11))  # fmt: skip
    with_c_files(store)
    store.write({trial_issue.SWITCH_KEY: state.to_bytes()})
    real = trial_switch.evaluate
    monkeypatch.setattr(
        trial_switch,
        "evaluate",
        lambda *given: decided(dict(real(*given).found or {})),
    )


def test_the_run_asks_the_fair_board_it_publishes_and_says_why_nothing_switches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path)
    waiting(store, monkeypatch)
    calls = []
    real = fair.fair_key

    def asked(days: Sequence[fair.Day], through: date) -> dict[str, Any]:
        calls.append((list(days), through))
        return real(days, through)

    monkeypatch.setattr(fair, "fair_key", asked)
    done = run(store, listing(SEASON, SEASON), NOW)
    # The same days as the scoreboard's own fair key, through the day the rule checked.
    assert calls == [(done.board["fair"]["days"], date(2026, 12, 15))]
    said = capsys.readouterr().out
    assert said.count("competitor: fair board:") == 1  # worked out once
    assert (
        "competitor: trial: the rule is met, the fair board does not agree yet (0 of 5 closing "
        "storms; the low end of A's Brier less C's none yet, above 0 needed); nothing switches\n"
    ) in said
    key = done.board["trial"]
    assert (key["served"], key["held_back"], key["pending"]) == ("A", "2026-12-15", "2026-12-11")
    assert key["fair_key"]["agrees"] is False
    state = trial.switch_of(store.read(trial_issue.SWITCH_KEY), "x", "y")
    assert (state.served, state.held_back) == ("A", date(2026, 12, 15))
    # The next run, on the same day, says it again and changes nothing.
    again = run(store, listing(SEASON, SEASON), NOW)
    assert trial_issue.SWITCH_KEY not in again.files
    assert "the rule is met, the fair board does not agree yet" in capsys.readouterr().out


def test_the_run_switches_when_both_agree(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path)
    waiting(store, monkeypatch)
    monkeypatch.setattr(fair, "fair_key", lambda _days, _through: dict(sc.AGREES))
    done = run(store, listing(SEASON, SEASON), NOW)
    assert done.board["trial"]["served"] == "C"
    assert done.board["trial"]["held_back"] is None
    assert "::warning::competitor: trial: switch through 2026-12-15" in capsys.readouterr().out


def test_a_fair_board_that_fails_holds_the_switch_and_nothing_else(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path)
    waiting(store, monkeypatch)

    def broken(*_given: object, **_named: object) -> Any:
        raise ValueError("the past lists do not read")

    monkeypatch.setattr(fair, "days_from", broken)
    done = run(store, listing(SEASON, SEASON), NOW)
    said = capsys.readouterr().out
    assert "::warning::competitor: trial: the fair board did not score" in said
    assert "(it could not be scored this run); nothing switches" in said
    assert (done.board["trial"]["served"], done.board["trial"]["fair_key"]) == ("A", None)
    assert done.board["trial"]["rows"] == 10  # the trial and its rule are scored as ever
    assert "fair" not in done.board


def test_the_run_says_when_a_held_switch_is_off_for_the_winter(
    capsys: pytest.CaptureFixture[str],
) -> None:
    look = trial_switch.Evaluation(JAN, frozenset(), hold=False, found={"ok": False})
    state = trial_switch.State("r", "m", held_back=date(2026, 12, 30))
    trial_board._say_switch(state, "none", look, DISAGREES)
    assert trial_board.NOT_NOW in capsys.readouterr().out
    trial_board._say_switch(replace(state, held_back=None, reverted=True), "dropped", look, None)
    said = capsys.readouterr().out
    assert said.startswith("::warning::competitor: trial: the switch held back is off")
    assert "nothing switches" not in said


def test_the_locked_rule_is_as_it_was() -> None:
    settings = trial.load_settings()
    assert trial.rule_sha256(settings) == trial.TRIAL_RULE_SHA256
    locked = "ca08b4648ade19cb8177b307736a0399ca0fadf8db001d050807a33ccc86150e"
    assert locked == trial.TRIAL_RULE_SHA256
