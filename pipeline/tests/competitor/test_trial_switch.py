"""The switch rule on made-up seasons: the second stage-1 review's 39 judged scenarios and its two
forks as DECISIONS Addendum 2 settles them (every value made up)."""

from dataclasses import replace
from datetime import UTC, date, datetime, timedelta

import numpy as np
import pytest

from competitor import trial_scenarios as sc
from snowlight.competitor import trial_score, trial_switch

END = sc.wd(13, 4)
RUNS = sc.schedule(END)


@pytest.fixture(scope="module")
def good() -> tuple[list[sc.Raw], list[date]]:
    return sc.season()


@pytest.fixture(scope="module")
def good_run(
    good: tuple[list[sc.Raw], list[date]],
) -> tuple[trial_switch.State, list[sc.Logged]]:
    return sc.run(good[0], RUNS)


def test_s01_no_rows_no_switch() -> None:
    state, _ = sc.run([], sc.schedule(sc.wd(2, 4)))
    assert state.served == "A"


def test_s02_a_good_season_holds_then_switches_on_a_new_storm(
    good: tuple[list[sc.Raw], list[date]], good_run: tuple[trial_switch.State, list[sc.Logged]]
) -> None:
    state, log = good_run
    assert sc.acts(log) == [("2027-02-03", "pending"), ("2027-02-08", "switch")]
    assert state.served == "C"
    # S02b: a closing storm first dated after the pending day's through came between.
    pending, switched = sc.acts(log)[0][0], sc.acts(log)[1][0]
    assert any(pending < f.isoformat() <= switched for f in good[1])
    assert [h["action"] for h in state.history] == ["switch"]
    assert state.history[0]["numbers"]["closing_storms"] >= 8


@pytest.mark.parametrize(
    ("kw", "what"),
    [({"n": 7}, "closing"), ({"nd": 8}, "cdd"), ({"mo_at": (1,)}, "mo")],
    ids=["s03_seven_closing_storms", "s04_under_300_closed_district_days", "s05_one_mo_storm"],
)
def test_the_counts_block(kw: dict[str, object], what: str) -> None:
    state, log = sc.run(sc.season(**kw)[0], RUNS)  # type: ignore[arg-type]
    assert state.served == "A"
    most = max(getattr(e, what) for e in log)
    assert most == {"closing": 7, "cdd": 169, "mo": 1}[what]


def test_s06_to_s09_region_storms() -> None:
    one = sc.storm(("RI", "MA", "NY"), [sc.wd(0, 0), sc.wd(0, 1)], 12, seed=6)
    assert len(sc.judged(one)["closing"]) == 1  # S06: one system over three states
    two = sc.storm(("RI",), [sc.wd(0, 0)], 15, seed=7)
    two += sc.storm(("TX",), [sc.wd(0, 0)], 15, seed=8)
    assert len(sc.judged(two)["closing"]) == 2  # S07: the same date in two regions
    weekend = sc.storm(("RI",), [sc.wd(0, 4)], 15, seed=9) + sc.storm(
        ("MA",), [sc.wd(1, 0)], 15, seed=10
    )
    assert len(sc.judged(weekend)["closing"]) == 2  # S08: Friday then Monday
    tue = sc.storm(("RI",), [sc.wd(0, 0), sc.wd(0, 1)], 15, seed=11)
    wed = sc.storm(("RI",), [sc.wd(0, 0), sc.wd(0, 2)], 15, seed=11)
    assert (len(sc.judged(tue)["closing"]), len(sc.judged(wed)["closing"])) == (1, 2)  # S09


def test_s10_ties_block() -> None:
    assert sc.run(sc.season(same=True)[0], RUNS)[0].served == "A"


def test_s11_s12_undefined_measures() -> None:
    # Precision at 99% undefined for both: neutral; for C alone: blocks.
    assert sc.run(sc.season(cap_a=0.98, cap_c=0.98)[0], RUNS)[0].served == "C"
    assert sc.run(sc.season(cap_c=0.98)[0], RUNS)[0].served == "A"


def test_s13_undefined_for_a_alone_passes_only_at_the_ship_bar() -> None:
    base = sc.season(cap_a=0.98)[0]
    hi = [replace(x, c=0.95) if (x.c >= 0.99 and x.y == 0) else x for x in base]
    state, log = sc.run(hi, RUNS)
    assert state.served == "C"
    assert [e.verdicts for e in log if e.verdicts][-1]["prec99"] == "pass"
    calls = [i for i, x in enumerate(hi) if x.c >= 0.99]
    need = int(0.06 * len(calls)) + 1
    opens = [i for i, x in enumerate(hi) if x.y == 0 and 0.5 <= x.c < 0.9][:need]
    lo = list(hi)
    for i in opens:
        lo[i] = replace(lo[i], c=0.99)
    state, log = sc.run(lo, RUNS)
    assert state.served == "A"
    assert [e.verdicts for e in log if e.verdicts][-1]["prec99"] == "block"


def test_s14_the_storm_resample_must_leave_out_zero() -> None:
    rows: list[sc.Raw] = []
    for i in range(10):
        dow = 0 if i % 2 == 0 else 2
        dates = [sc.wd(i, dow), sc.wd(i, dow + 1)]
        reg = "MW" if i in (1, 6) else ("NE" if i % 2 == 0 else "S")
        q, nd = (0.9, 22) if i in (1, 6) else ((0.95, 260) if i == 7 else (-0.5, 22))
        rows += sc.storm(sc.PAIRS[reg], dates, nd, q=q, seed=1400 + i)
    state, log = sc.run(rows, RUNS)
    assert state.served == "A"
    assert log[-1].conds["boot_storm"] is False


def test_s15_missouri_worse_blocks() -> None:
    rows: list[sc.Raw] = []
    for i in range(10):
        dow = 0 if i % 2 == 0 else 2
        dates = [sc.wd(i, dow), sc.wd(i, dow + 1)]
        if i in (1, 6):
            rows += sc.storm(("MO",), dates, 22, q=-0.4, seed=1500 + i)
            rows += sc.storm(("KS",), dates, 22, q=0.95, seed=1550 + i)
        else:
            rows += sc.storm(sc.PAIRS["NE" if i % 2 == 0 else "S"], dates, 22, q=0.8, seed=1500 + i)
    state, log = sc.run(rows, RUNS)
    assert state.served == "A"
    assert not any(e.conds.get("missouri") for e in log)


def test_s16_the_switch_waits_for_the_next_storm() -> None:
    rows, firsts = sc.season(n=9)
    _, log = sc.run(rows, sc.schedule(sc.wd(10, 4)))
    assert sc.kinds(log) == ["pending", "switch"]
    assert sc.acts(log)[-1][0] == firsts[8].isoformat() == "2027-02-08"


def test_s17_a_failing_evaluation_clears_the_hold() -> None:
    rows, _ = sc.season(n=8)
    rows += sc.storm(sc.PAIRS["S"], [sc.wd(8, 0)], 120, q=-1.0, seed=1701)
    rows += sc.storm(sc.PAIRS["NE"], [sc.wd(10, 0), sc.wd(10, 1)], 300, q=0.95, seed=1702)
    rows += sc.storm(sc.PAIRS["S"], [sc.wd(12, 0)], 22, q=0.8, seed=1703)
    _, log = sc.run(rows, sc.schedule(sc.wd(13, 4)))
    assert sc.acts(log) == [
        ("2027-02-03", "pending"),
        ("2027-02-22", "pending"),
        ("2027-03-08", "switch"),
    ]
    first, second = sc.acts(log)[0][0], sc.acts(log)[1][0]
    assert [e.through for e in log if not e.ok and first < e.through < second][:1] == ["2027-02-08"]


def test_s18_a_storm_under_way_at_the_hold_is_not_new() -> None:
    rows, firsts = sc.season(n=8)
    rows += sc.storm(("RI",), [firsts[7]], 2, seed=1801, level=0.5, overcall=False)
    rows += sc.storm(("RI", "MA"), [firsts[7] + timedelta(days=1)], 22, seed=1802)
    rows += sc.storm(sc.PAIRS["S"], [sc.wd(9, 0)], 22, seed=1803)
    _, log = sc.run(rows, sc.schedule(sc.wd(9, 4)))
    assert sc.acts(log) == [("2027-02-03", "pending"), ("2027-02-15", "switch")]


def _falls_behind() -> list[sc.Raw]:
    rows, _ = sc.season(n=9)
    for i in range(9, 15):
        reg = "NE" if i % 2 == 0 else "S"
        rows += sc.storm(sc.PAIRS[reg], [sc.wd(i, 0), sc.wd(i, 1)], 22, q=-0.4, seed=1900 + i)
    for i in range(15, 22):
        reg = "NE" if i % 2 == 0 else "S"
        rows += sc.storm(sc.PAIRS[reg], [sc.wd(i, 0), sc.wd(i, 1)], 44, q=0.9, seed=1900 + i)
    return rows


def test_s19_s20_a_revert_and_no_reswitch_that_winter() -> None:
    state, log = sc.run(_falls_behind(), sc.schedule(sc.wd(22, 4)))
    assert sc.acts(log) == [
        ("2027-02-03", "pending"),
        ("2027-02-08", "switch"),
        ("2027-03-15", "revert"),
    ]
    assert state.served == "A"
    assert state.reverted
    # The rule holds again after the revert, and still no switch (S20).
    assert any(e.ok for e in log if e.through > "2027-03-15")
    assert [h["action"] for h in state.history] == ["switch", "revert"]


def test_s21_the_last_six_count_storms_from_before_the_switch() -> None:
    rows, _ = sc.season(n=9)
    for i in range(9, 12):
        reg = "NE" if i % 2 == 0 else "S"
        rows += sc.storm(sc.PAIRS[reg], [sc.wd(i, 0), sc.wd(i, 1)], 60, q=-0.7, seed=2100 + i)
    _, log = sc.run(rows, sc.schedule(sc.wd(12, 4)))
    assert sc.acts(log) == [
        ("2027-02-03", "pending"),
        ("2027-02-08", "switch"),
        ("2027-03-01", "revert"),
    ]


def test_s22_a_tie_over_the_last_six_does_not_revert() -> None:
    rows, _ = sc.season(n=9)
    for i in range(9, 15):
        reg = "NE" if i % 2 == 0 else "S"
        rows += sc.storm(sc.PAIRS[reg], [sc.wd(i, 0), sc.wd(i, 1)], 22, same=True, seed=2200 + i)
    assert sc.run(rows, sc.schedule(sc.wd(15, 4)))[0].served == "C"


def test_s23_a_late_day_holds_the_evaluation_then_catches_up(
    good: tuple[list[sc.Raw], list[date]],
) -> None:
    late = good[1][5]
    _, log = sc.run(good[0], sc.schedule(END, final_at={late: late + timedelta(days=3)}))
    held_until = (late + timedelta(days=3)).isoformat()
    assert all(e.through < late.isoformat() for e in log if e.run < held_until)
    assert sc.kinds(log) == ["pending", "switch"]


def test_s24_a_never_final_weekday_is_given_up_after_72_hours(
    good: tuple[list[sc.Raw], list[date]],
) -> None:
    never = sc.wd(3, 4)
    state, log = sc.run(good[0], sc.schedule(END, never={never}))
    assert state.served == "C"
    assert log[-1].gave_up == [never.isoformat()]
    given = [e for e in log if e.gave_up]
    assert given[0].run == (never + timedelta(days=4)).isoformat()  # S24b: at 72 h, not before


def test_s25_a_never_final_weekday_after_a_switch_still_lets_it_revert() -> None:
    _, log = sc.run(_falls_behind(), sc.schedule(sc.wd(22, 4), never={sc.wd(10, 4)}))
    assert sc.kinds(log) == ["pending", "switch", "revert"]


def test_s26_an_edition_change_moves_nothing(
    good: tuple[list[sc.Raw], list[date]], good_run: tuple[trial_switch.State, list[sc.Logged]]
) -> None:
    moved = [
        replace(x, stamp="E2", k=(x.k + 7) % 3000) if x.issue == "M" and x.day >= sc.wd(5, 0) else x
        for x in good[0]
    ]
    assert sc.acts(sc.run(moved, RUNS)[1]) == sc.acts(good_run[1])


def test_s27_a_changed_rule_starts_fresh_and_keeps_the_history(
    good: tuple[list[sc.Raw], list[date]], good_run: tuple[trial_switch.State, list[sc.Logged]]
) -> None:
    after = sc.schedule(sc.wd(15, 4))[-10:]
    state, _ = sc.run(
        good[0], after, the_rule=sc.rule(revert_storms=5), state=good_run[0], sha="rule 2"
    )
    assert state.served == "A"
    assert [h["action"] for h in state.history][:2] == ["switch", "rule changed: served A"]
    # A changed model does the same.
    moved, act = trial_switch.advance(
        good_run[0],
        trial_switch.Evaluation(None, frozenset(), hold=False, found=None),
        sc.rule(),
        sc.RULE_SHA,
        "model 2",
        datetime(2027, 4, 1, tzinfo=UTC),
        sc.AGREES,
    )
    assert (moved.served, act, moved.history[-1]["action"]) == (
        "A",
        "fresh",
        "model changed: served A",
    )


def test_s28_a_new_winter_starts_fresh() -> None:
    held = trial_switch.State(
        rule=sc.RULE_SHA,
        model=sc.MODEL,
        winter="2026-27",
        served="C",
        through=date(2027, 6, 30),
        reverted=True,
    )
    summer = sc.storm(("RI",), [date(2027, 7, 6)], 5, seed=2800)
    runs = sc.schedule(date(2027, 7, 9), start=date(2027, 7, 1))
    state, _ = sc.run(summer, runs, start=date(2027, 7, 1), state=held)
    assert (state.served, state.reverted, state.winter) == ("A", False, "2027-28")
    assert state.history[-1]["action"] == "new winter: served A"


def test_s29_a_rerun_is_idempotent(
    good: tuple[list[sc.Raw], list[date]], good_run: tuple[trial_switch.State, list[sc.Logged]]
) -> None:
    state, log = sc.run(good[0], RUNS[-1:], state=good_run[0])
    assert state == good_run[0]
    assert log == []
    assert state.to_bytes() == good_run[0].to_bytes()


def test_s30_an_unlabeled_middle_day_bridges_the_storm() -> None:
    rows = (
        sc.storm(("RI",), [sc.wd(0, 0)], 15, seed=3001)
        + sc.storm(("RI",), [sc.wd(0, 1)], 15, seed=3002, unknown=True)
        + sc.storm(("RI",), [sc.wd(0, 2)], 15, seed=3003)
    )
    assert len(sc.judged(rows)["closing"]) == 1


def test_s31_a_missouri_closing_storm_needs_three_closed_missouri_district_days() -> None:
    rows: list[sc.Raw] = []
    for i, week in enumerate((10, 11, 12)):
        rows += sc.storm(("KS",), [sc.wd(week, 0)], 22, seed=3100 + i)
        mo = sc.storm(("MO",), [sc.wd(week, 0)], 2, seed=3150 + i, overcall=False)
        rows += [replace(x, y=1) for x in mo]
    assert sc.judged(rows)["mo_closing"] == []


def test_s32_a_closing_storm_needs_three_closed_district_days() -> None:
    def few(closed: int) -> list[sc.Raw]:
        rows = sc.storm(("RI",), [sc.wd(0, 0)], 6, seed=32, overcall=False)
        keys = sorted({x.leaid for x in rows})
        return [replace(x, y=1 if keys.index(x.leaid) < closed else 0) for x in rows]

    assert (len(sc.judged(few(2))["closing"]), len(sc.judged(few(3))["closing"])) == (0, 1)


def test_s33_a_closed_district_day_counts_once_over_its_issues() -> None:
    rows = sc.storm(("RI",), [sc.wd(0, 0), sc.wd(0, 1)], 1, seed=33, overcall=False)
    assert sc.judged([replace(x, y=1) for x in rows])["cdd"] == 2


def _hand(spec: list[tuple[int, float, float]]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    return (
        np.array([y for y, _, _ in spec], dtype=np.float64),
        np.array([a for _, a, _ in spec]),
        np.array([c for _, _, c in spec]),
    )


def test_s34_false_alarms_at_a_s_recall_against_a_s_at_50() -> None:
    y, a, c = _hand([(1, 0.80, 0.60), (0, 0.55, 0.58), (1, 0.30, 0.20), (0, 0.10, 0.05)])
    w = np.ones(4)
    of_a = trial_score.measures(a, y, w, a, of_a=True)["fa_at_a_recall"]
    of_c = trial_score.measures(c, y, w, a, of_a=False)["fa_at_a_recall"]
    assert (of_a, of_c) == (1.0, 0.0)
    assert trial_score.verdict("fa_at_a_recall", of_a, of_c, sc.rule()) == "pass"


def test_s35_false_alarms_with_a_s_recall_0_are_neutral() -> None:
    y, a, c = _hand([(0, 0.70, 0.90), (1, 0.30, 0.45), (0, 0.20, 0.30), (1, 0.40, 0.60)])
    w = np.ones(4)
    of_a = trial_score.measures(a, y, w, a, of_a=True)["fa_at_a_recall"]
    of_c = trial_score.measures(c, y, w, a, of_a=False)["fa_at_a_recall"]
    assert trial_score.verdict("fa_at_a_recall", of_a, of_c, sc.rule()) == "neutral"


def test_s36_a_given_up_weekday_s_rows_still_make_storm_dates() -> None:
    # Addendum 2.3 settles the fork: a given-up weekday's active rows give storm dates (so its
    # storm is not split) and are never scored.
    rows: list[sc.Raw] = []
    for i in range(10):
        dow = 0 if i % 2 == 0 else 2
        dates = [sc.wd(i, dow), sc.wd(i, dow + 1)]
        if i == 4:
            dates = [sc.wd(i, 0), sc.wd(i, 1), sc.wd(i, 2)]
        reg = "MW" if i in (1, 6) else ("NE" if i % 2 == 0 else "S")
        rows += sc.storm(sc.PAIRS[reg], dates, 22, q=0.8, seed=3600 + i)
    _, log = sc.run(rows, sc.schedule(END, never={sc.wd(4, 1)}))
    assert log[-1].closing == 10
    assert log[-1].gave_up == [sc.wd(4, 1).isoformat()]


def test_an_unread_c_file_past_the_first_open_weekday_holds_nothing() -> None:
    # Addendum 2.4 as the reference rule reads it: the walk stops at the first weekday still
    # open, so an unread file after it is past the checked-through day and holds no decision.
    monday = date(2027, 1, 4)
    days = [monday + timedelta(days=k) for k in range(4)]
    status = {
        days[0]: trial_switch.FINAL,
        days[1]: trial_switch.FINAL,
        days[2]: trial_switch.OPEN,
        days[3]: trial_switch.UNREAD,
    }
    run_at = datetime(2027, 1, 8, 13, tzinfo=UTC)
    assert trial_switch.through(status, monday, run_at, 72) == (days[1], set(), False)
    # Before the first open weekday, an unread file holds the run.
    early = {**status, days[1]: trial_switch.UNREAD}
    assert trial_switch.through(early, monday, run_at, 72) == (days[0], set(), True)


def test_s37_a_c_file_that_did_not_read_holds_that_run(
    good: tuple[list[sc.Raw], list[date]], good_run: tuple[trial_switch.State, list[sc.Logged]]
) -> None:
    # Addendum 2.4: no rule decision in that run; the state is kept, and the next run decides.
    unread = {sc.wd(7, 2): {sc.wd(7, 1)}}
    runs = sc.schedule(END, unread=unread)
    state, log = sc.run(good[0], runs)
    assert sc.acts(log) == sc.acts(good_run[1])
    assert not [e for e in log if e.run == sc.wd(7, 2).isoformat()]
    rows = [r.row() for r in good[0]]
    at, status = next(r for r in runs if r[0].date() == sc.wd(7, 2))
    ev = trial_switch.evaluate(rows, status, (), sc.START, at, sc.rule())
    assert ev.hold
    assert ev.found is None
    assert state.served == "C"


# --- the state file and the days ----------------------------------------------------------------


def test_the_state_file_round_trips_and_one_that_does_not_read_is_refused(
    good_run: tuple[trial_switch.State, list[sc.Logged]],
) -> None:
    state = good_run[0]
    assert trial_switch.state_of(state.to_bytes(), "x", "y") == state
    assert trial_switch.state_of(None, "r", "m") == trial_switch.State(rule="r", model="m")
    for bad in (b"{", b"[]", b'{"schema_version": 1}', b'{"schema_version": 2}'):
        with pytest.raises(trial_switch.SwitchError):
            trial_switch.state_of(bad, "r", "m")
    odd = state.to_bytes().replace(b'"served":"C"', b'"served":"B"')
    with pytest.raises(trial_switch.SwitchError, match="serves"):
        trial_switch.state_of(odd, "r", "m")


def test_unknown_weekdays_bridge_a_storm_and_a_weekend_still_splits() -> None:
    rows = [
        r.row()
        for r in sc.storm(("RI",), [sc.wd(0, 0)], 4, seed=1)
        + sc.storm(("RI",), [sc.wd(0, 2)], 4, seed=2)
    ]
    assert len(set(trial_score.storm_ids(rows).values())) == 2
    assert len(set(trial_score.storm_ids(rows, [sc.wd(0, 1)]).values())) == 1
    fri_mon = [
        r.row()
        for r in sc.storm(("RI",), [sc.wd(0, 4)], 4, seed=3)
        + sc.storm(("RI",), [sc.wd(1, 0)], 4, seed=4)
    ]
    assert len(set(trial_score.storm_ids(fri_mon, [sc.wd(0, 4)]).values())) == 2


def test_the_resample_is_reproduced_by_its_seed() -> None:
    rows = [r.row() for r in sc.season()[0] if r.y is not None]
    y = np.array([r.y for r in rows], dtype=np.float64)
    w = np.array([r.w for r in rows])
    a = np.array([r.a for r in rows])
    c = np.array([r.c for r in rows])
    days = [r.day.isoformat() for r in rows]
    boot = sc.rule().bootstrap
    one = trial_score.cluster_range(days, w, a, c, y, boot)
    assert one == trial_score.cluster_range(days, w, a, c, y, boot)
    assert one is not None
    assert one[0] < one[1]
    other = trial_score.cluster_range(days, w, a, c, y, boot.model_copy(update={"seed": 7}))
    assert other != one
    assert trial_score.cluster_range(["d"] * len(rows), w, a, c, y, boot) is None


def test_the_measures_on_hand_rows() -> None:
    # Ties at the 1e-9 edges count on the threshold; an undefined precision is None.
    y = np.array([1.0, 0.0, 1.0, 0.0])
    w = np.array([1.0, 2.0, 1.0, 1.0])
    p = np.array([0.99 - 5e-10, 0.9 - 5e-10, 0.5 - 5e-10, 0.1])
    found = trial_score.measures(p, y, w, p, of_a=False)
    assert found["prec99"] == 1.0
    assert found["prec90"] == pytest.approx(1 / 3)
    assert found["prec50"] == pytest.approx(2 / 4)
    assert found["brier"] == pytest.approx(float(np.sum(w * (p - y) ** 2) / np.sum(w)), abs=1e-15)
    calm = trial_score.measures(np.full(4, 0.2), y, w, np.full(4, 0.2), of_a=False)
    assert calm["prec50"] is None
    assert calm["fa_at_a_recall"] is None  # A's recall 0
    assert trial_score.calls(p, w) == {"calls50": 4.0, "calls90": 3.0, "calls99": 1.0}
