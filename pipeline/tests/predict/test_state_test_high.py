"""The rule by the forecast high, asked in the same score as Missouri's four numbers
(snowlight.predict.state_test_high; docs/predict.md, "Added Dec 25, 2026: the rule by the forecast
high is asked too").

SYNTHETIC: every district, day, call, alert and high here is made up, whatever state its file is
said to be of.
"""

import hashlib
import json
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import polars as pl
import pytest

from predict.test_after_storm import (
    ALL,
    DOCS,
    MONDAYS,
    REGISTERED,
    RULE,
    Bench,
    State,
    random_state,
    storms,
)
from snowlight.predict import after_high, after_storm, forecast_high, forecast_live, ndfd
from snowlight.predict import state_test_high as by_high
from snowlight.predict.after_storm import LIMITS, Before, StateFiles, rows_of
from snowlight.predict.config import PIPELINE_ROOT, PredictConfig
from snowlight.predict.state_highs import candidates
from snowlight.predict.state_test_high import HighRule, HighTally, OneDate, StateHighs, judge

type High = Callable[[str, date], int | None]

FROZEN = by_high.read_rule(by_high.RULE_PATH, by_high.RULE_SHA256)


# --- the frozen file ------------------------------------------------------------------------------


def test_the_frozen_file_says_the_rule_that_is_served() -> None:
    """The table is the served function's, at the frozen constants, and the high is read as a pass
    reads it. The registered file is the one it always was."""
    config = PredictConfig.load()
    settings = config.model.day_after_high
    assert settings is not None
    asked = settings.model_copy(update=FROZEN.constants.model_dump())
    for question, table in FROZEN.percent.items():
        full = question == "high_full"
        for high in range(-20, 80):
            served = round(100 * after_high.level(asked, high, full=full))
            assert FROZEN.said(question, high) == served, (question, high)
        assert list(table) == list(range(32, 46))
    assert (FROZEN.said("high_full", 32), FROZEN.said("high_full", 45)) == (49, 8)
    assert (FROZEN.said("high_lower", 32), FROZEN.said("high_lower", 45)) == (14, 1)

    reading = FROZEN.reading
    assert (reading.element, reading.heading) == (ndfd.Element.HIGH, ndfd.Element.HIGH.heading)
    at = forecast_live.counted_from(date(2026, 1, 7), "America/New_York")
    assert at == ndfd.stamp_of(f"20260107{(reading.evening_hour + 5) % 24:02d}00")
    assert timedelta(minutes=reading.counts_after_minutes) == ndfd.RUN_DELAY
    assert timedelta(hours=reading.counts_for_hours) == ndfd.MAX_AGE
    assert reading.files_tried == forecast_high.TRIES
    assert reading.school_share == config.weather.covered_share

    assert FROZEN.registered_sha256 == after_storm.RULE_SHA256
    assert hashlib.sha256(after_storm.RULE_PATH.read_bytes()).hexdigest() == (
        "9c45120981cc0f50830b9b86616f615ae6aedbc3b026605312a36d0d85016c40"
    )
    assert by_high.rule_bytes(FROZEN) == by_high.RULE_PATH.read_bytes()
    # The registered limits, with a seed of its own.
    same = ("base_percent", "floor_days", "floor_dates", "most_points_over", "draws", "range_rank")
    assert all(getattr(FROZEN.limits, name) == getattr(LIMITS, name) for name in same)
    assert FROZEN.limits.seed != LIMITS.seed


def test_a_table_with_a_degree_missing_is_not_the_rule() -> None:
    kept = json.loads(by_high.RULE_PATH.read_bytes())
    del kept["percent"]["high_full"]["40"]
    with pytest.raises(ValueError, match="whole degrees for each question"):
        HighRule.model_validate(kept)


def test_the_docs_add_it_below_the_registered_words() -> None:
    text = DOCS.read_text("utf-8")
    start = text.index("### No alert, right after a storm: the test on other states' files")
    last = "it is no part of this test."
    end = text.index(last, start) + len(last)
    assert hashlib.sha256(text[start:end].encode()).hexdigest() == REGISTERED
    added = text.index("**Added Dec 25, 2026: the rule by the forecast high is asked too.**", end)
    after = text[added : text.index("\n### ", added)]
    assert by_high.RULE_SHA256 in after
    for question in by_high.QUESTIONS:
        said = " | ".join(f"{percent}%" for percent in FROZEN.percent[question].values())
        assert f"| `{question}` | {said} |" in after


# --- the score by hand ----------------------------------------------------------------------------


def test_the_change_is_the_mean_of_each_row_s_own() -> None:
    state = random_state("WV", 5)
    rows = rows_of(state.calls, state.history(), ALL, LIMITS)
    files = StateFiles("WV", state.calls, state.history(), {})
    highs = {
        (leaid, day): (int(leaid) * 7 + day.toordinal()) % 40 + 15
        for day, leaids in candidates(state.history(), LIMITS).items()
        for leaid in leaids
    }
    found = by_high.score(
        {"WV": (files, rows)}, [], {"WV": StateHighs("WV", highs, {}, "")}, FROZEN, Before()
    )
    mine = [r for r in rows.rows if r.question in ("next_day", "after_off")]
    assert len(mine) > 200
    for one in found.judged:
        each = []
        for row in mine:
            high = min(max(highs[row.leaid, row.day], 32), 45)
            p = FROZEN.percent[one.question][high] / 100
            each.append((p - row.closed) ** 2 - (0.01 - row.closed) ** 2)
        own = one.tallies["WV"]
        assert (own.days, own.closed) == (len(mine), sum(r.closed for r in mine))
        assert own.change == pytest.approx(sum(each) / len(each), abs=1e-12)
        assert one.mean == pytest.approx(own.change)
        assert one.low is not None
        assert one.high is not None
        assert one.low < own.change < one.high


def even(percent: int, days: int, closed: int, dates: int = 6) -> HighTally:
    each = closed * ((percent - 100) ** 2 - 99**2) + (days - closed) * (percent**2 - 1)
    return HighTally((OneDate(days, closed, percent * days, each),) * dates)


def test_each_limit_alone_can_stop_a_pass() -> None:
    limits = FROZEN.limits
    good = even(49, 20, 12)
    found = judge("high_full", {"WV": good, "NM": even(49, 40, 20)}, limits)
    assert (found.verdict, found.failed, found.weighed) == ("yes", (), ("NM", "WV"))
    # 0.49^2 - 0.01^2 - 2 x 0.48 x the share closed: -0.336 and -0.24, the same weight each.
    assert (found.mean, found.low, found.high) == pytest.approx((-0.288, -0.288, -0.288))
    assert (found.said, found.share) == pytest.approx((49.0, 0.55))
    # A state with too few rows adds no weight, and still stops it.
    found = judge("high_full", {"WV": good, "NM": even(49, 3, 0, 2)}, limits)
    assert (found.verdict, found.failed) == ("no", ("NM alone is above 0",))
    assert found.weighed == ("WV",)
    assert found.mean == pytest.approx(-0.336)
    # On frozen days alone 39% must have closed at the full level, and 7.5% at the lower one.
    assert judge("high_full", {"WV": even(49, 100, 39)}, limits).verdict == "yes"
    assert judge("high_full", {"WV": even(49, 100, 38)}, limits).failed == (
        "more than 10 points over the share that closed",
    )
    assert judge("high_lower", {"WV": even(14, 1000, 76)}, limits).verdict == "yes"
    assert judge("high_lower", {"WV": even(14, 1000, 75)}, limits).failed == (
        "the 90% range is not wholly below 0",
    )
    # One storm carries it: the range reaches 0.
    carried = HighTally((*even(49, 100, 80, 1).dates, *even(49, 20, 0, 9).dates))
    found = judge("high_full", {"WV": carried}, limits)
    assert "the 90% range is not wholly below 0" in found.failed
    # On warm days alone the lower level says 1% too: never better.
    assert judge("high_lower", {"WV": even(1, 40, 20)}, limits).verdict == "no"
    for few in (even(49, 19, 19, 5), even(49, 200, 200, 4), HighTally()):
        found = judge("high_full", {"WV": few}, limits)
        assert (found.verdict, found.mean) == ("not judged", None)


# --- the command ----------------------------------------------------------------------------------


def frozen_day(_leaid: str, _day: date) -> int:
    return 25


class HighBench(Bench):
    """The command with each state's highs, all made up."""

    def with_highs(self, *states: State, high: High = frozen_day) -> tuple[int, str, str]:
        self.more = ()
        args = [
            arg for state in states for arg in (*state.write(self.root), *self.highs(state, high))
        ]
        return self.run(args)

    def highs(self, state: State, high: High = frozen_day) -> list[str]:
        """The two files as ``state-highs`` leaves them."""
        folder = self.root / state.code
        rows = [
            (leaid, day, high(leaid, day))
            for day, leaids in candidates(state.history(), LIMITS).items()
            for leaid in leaids
        ]
        schema = {"district": pl.String, "day": pl.Date, "high": pl.Int16}
        pl.DataFrame(rows, schema=schema, orient="row").write_parquet(folder / "highs.parquet")
        kept = {
            "state": state.code,
            "rule_sha256": by_high.RULE_SHA256,
            "history": json.loads((folder / "history.json").read_text("utf-8"))["sha256"],
            "sha256": hashlib.sha256((folder / "highs.parquet").read_bytes()).hexdigest(),
        }
        # The scorer does not read the charters' file.
        del kept["history"]["weather-charter.parquet"]
        (folder / "highs.json").write_text(json.dumps(kept), "utf-8")
        return ["--highs", str(folder / "highs.parquet")]


@pytest.fixture
def bench(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> HighBench:
    found = HighBench(tmp_path, monkeypatch, capsys)
    monkeypatch.setattr(after_storm, "RECEIPTS", tmp_path / "receipts")
    found.rule(RULE)
    found.at(date(2027, 1, 19))
    return found


def two_states(closed: int, *, of: int = 40, off: int = 20) -> tuple[State, State]:
    """Two states with ``closed`` of ``of`` closed on each next day and ``off`` rows after a
    weekend, as many of them closed in proportion."""
    states = State("WV"), State("NM")
    for state in states:
        storms(state, "next_day", closed, of=of)
        storms(state, "after_off", closed * off // of, of=off, first=101)
    return states


def verdicts(kept: Any) -> dict[str, str]:
    return {name: one["verdict"] for name, one in kept["after_high"]["questions"].items()}


def test_it_passes_at_the_full_level(bench: HighBench) -> None:
    code, out, err = bench.with_highs(*two_states(24))
    assert (code, err) == (0, "")
    said = out.splitlines()
    assert (
        "  high_full, WV: 360 district-days on 12 dates, 216 closed, 49.0% said on average" in said
    )
    assert (
        "predict state-test: high_full: YES: 49.0% on average against 1%, on NM and WV: change"
        " -0.3360 (90% range -0.3360 to -0.3360); 60.0% closed"
    ) in said
    assert "predict state-test: high_lower: YES" in out
    assert (
        "predict state-test: NM and WV take the level of Missouri's record; the level of the other"
        " states needs a new ruling"
    ) in said
    # Never a district or a date.
    assert not [leaid for state in two_states(24) for leaid in state.calls if leaid in out]
    assert not [monday for monday in MONDAYS if f"{monday}" in out]
    (kept,) = bench.receipts()
    assert verdicts(kept) == {"high_full": "yes", "high_lower": "yes"}
    high = kept["after_high"]
    assert high["rule_sha256"] == by_high.RULE_SHA256
    code_of = hashlib.sha256(Path(by_high.__file__).read_bytes()).hexdigest()
    assert high["code_sha256"] == code_of
    assert high["highs"]["WV"]["no_high"] == {}
    assert high["questions"]["high_full"]["states"]["NM"] == {
        "days": 360, "dates": 12, "closed": 216, "said": 49.0, "change": -0.336,
    }  # fmt: skip


def test_it_passes_at_the_lower_level_alone(bench: HighBench) -> None:
    code, out, _ = bench.with_highs(*two_states(4))
    assert code == 0
    assert "high_full: NO: 49.0%" in out
    # 0.14^2 - 0.01^2 - 2 x 0.13 x 0.1.
    assert "high_lower: YES: 14.0% on average against 1%, on NM and WV: change -0.0065" in out
    assert "the lower level stays in every state that has it" in out


def test_neither_level_passes(bench: HighBench) -> None:
    code, out, _ = bench.with_highs(*two_states(0))
    assert code == 0
    assert "high_full: NO" in out
    assert "high_lower: NO" in out
    assert "1% may be served there only by a new ruling" in out


def test_with_too_few_rows_it_allows_nothing(bench: HighBench) -> None:
    code, out, _ = bench.with_highs(*two_states(9, of=9, off=7))
    assert code == 0
    assert "  high_full, WV: 96 district-days on 12 dates\n" in out
    assert "high_full: NOT JUDGED\n" in out
    assert " closed" not in out
    assert "not judged, so what is served stays" in out
    (kept,) = bench.receipts()
    assert kept["after_high"]["questions"]["high_lower"] == {
        "verdict": "not judged", "weighed": [], "failed": [],
        "states": {"NM": {"days": 96, "dates": 12}, "WV": {"days": 96, "dates": 12}},
    }  # fmt: skip


def test_a_row_with_no_high_is_left_out_and_counted(bench: HighBench) -> None:
    def later(leaid: str, day: date) -> int | None:
        return None if day.year < 2019 or leaid.endswith("001") else 25

    code, out, _ = bench.with_highs(*two_states(24), high=later)
    assert code == 0
    # 60 rows on each of the two Mondays before 2019, and one district on each date after.
    assert (
        "predict state-test: WV: 124 rows left out of the questions by the forecast high, with no"
        " high read (2016-17 60, 2017-18 60, 2018-19 1, 2021-22 1, 2022-23 1, 2023-24 1)"
    ) in out
    assert "  high_full, WV: 236 district-days on 8 dates, 140 closed" in out
    assert "next_day, WV: 240 district-days on 6 dates, 144 closed" in out  # as registered
    assert bench.receipts()[0]["after_high"]["highs"]["NM"]["no_high"]["2016-17"] == 60
    for path in after_storm.RECEIPTS.glob("*.json"):
        path.unlink()
    out = bench.with_highs(*two_states(24), high=lambda _leaid, _day: None)[1]
    assert "360 rows left out" in out
    assert "high_full: NOT JUDGED" in out
    assert "next_day: YES" in out


def test_numbers_that_would_tell_a_hidden_closing_are_not_said_or_kept(bench: HighBench) -> None:
    """``after_off`` has 54 rows a state, too few: how many closed is hidden, so the two questions
    that hold them say their answer alone."""
    code, out, _ = bench.with_highs(*two_states(18, of=40, off=9))
    assert code == 0
    assert "after_off: NOT JUDGED" in out
    assert "next_day, WV: 240 district-days on 6 dates, 108 closed" in out
    added = out[out.index("rows left out of the questions by the forecast high") :]
    assert "  high_full, WV: 294 district-days on 12 dates\n" in added
    assert "predict state-test: high_full: YES\n" in added
    assert "predict state-test: high_lower: YES\n" in added
    assert " on average against" not in added
    assert "% closed" not in added
    assert (
        "the numbers behind these two are not shown or kept: after_off not judged, and they would"
        " tell how many closed there"
    ) in added
    kept = bench.receipts()[0]["after_high"]
    assert kept["hidden"] == ["after_off"]
    assert kept["questions"]["high_full"] == {
        "verdict": "yes", "weighed": ["NM", "WV"], "failed": [],
        "states": {"NM": {"days": 294, "dates": 12}, "WV": {"days": 294, "dates": 12}},
    }  # fmt: skip
    # A miss names its limits and no number.
    for path in after_storm.RECEIPTS.glob("*.json"):
        path.unlink()
    out = bench.with_highs(*two_states(0, of=40, off=9))[1]
    assert (
        "predict state-test: high_lower: NO; missed: the 90% range is not wholly below 0; NM alone"
        " is above 0; WV alone is above 0; more than 10 points over the share that closed\n"
    ) in out


def test_the_registered_questions_come_out_the_same_with_it_and_without(bench: HighBench) -> None:
    states = random_state("WV", 11), random_state("NM", 12)
    code, out, _ = bench.with_highs(*states)
    assert code == 0
    (with_it,) = bench.receipts()
    for path in after_storm.RECEIPTS.glob("*.json"):
        path.unlink()
    bench.more = ("--without-highs",)
    code, alone, _ = bench.run(*states)
    assert code == 0
    (without,) = bench.receipts()
    assert with_it["questions"] == without["questions"]
    assert {"yes", "no"} & {one["verdict"] for one in without["questions"].values()}
    assert (with_it["states"], with_it["rule_sha256"]) == (
        without["states"],
        without["rule_sha256"],
    )

    def registered(text: str) -> list[str]:
        lines = text.splitlines()
        end = [n for n, line in enumerate(lines) if ": off_warning: " in line]
        return lines[: end[0] + 1]

    assert len(registered(out)) > 10
    assert registered(out) == registered(alone)


def test_without_highs_it_is_not_judged_and_the_states_are_used_up(bench: HighBench) -> None:
    west, south = two_states(24)
    bench.more = ()
    code, out, err = bench.run(west, south)
    assert (code, out) == (1, "")
    assert "each --state needs its own --highs (predict state-highs), or --without-highs" in err
    code, out, err = bench.run([*west.write(bench.root), *bench.highs(west)], south)
    assert (code, out) == (1, "")
    assert not bench.receipts()
    bench.more = ("--without-highs",)
    code, out, _ = bench.run(west, south)
    assert code == 0
    assert "next_day: YES" in out
    assert "the rule by the high was not judged, so what is served stays" in out
    assert "high_full" not in out
    (kept,) = bench.receipts()
    assert verdicts(kept) == {"high_full": "not judged", "high_lower": "not judged"}
    assert kept["after_high"]["highs"] is None
    assert "was scored before" in bench.with_highs(west, south)[2]
    bench.more = ("--without-highs",)  # the two at once
    with pytest.raises(SystemExit):
        bench.run(west, [*south.write(bench.root), *bench.highs(south)])


def test_a_state_whose_added_question_alone_was_judged_is_scored(bench: HighBench) -> None:
    west, south = two_states(9, of=15, off=15)  # 90 rows of each registered question, 180 here
    code, out, _ = bench.with_highs(west, south)
    assert code == 0
    assert out.count("NOT JUDGED") == 4
    assert "high_full: YES\n" in out
    assert " closed\n" not in out
    bench.at(date(2027, 2, 1))
    west.calls[west.district(1)][date(2025, 2, 3)] = "C"  # another file of the same state
    code, out, err = bench.with_highs(west)
    assert (code, out) == (1, "")
    assert "WV was scored before" in err
    # Another state's file asks the registered questions alone, and needs no highs.
    storms(other := State("VT"), "next_day", 20)
    bench.more = ()
    code, out, _ = bench.run(other)
    assert code == 0
    assert "next_day: YES" in out
    assert "the rule by the high was judged before, and is not asked again" in out
    assert "high_full" not in out


def test_it_is_still_asked_once_every_registered_question_was(bench: HighBench) -> None:
    west, south = State("WV"), State("NM")
    for state in (west, south):
        for n, question in enumerate(after_storm.QUESTIONS):
            storms(state, question, 20, first=1 + 100 * n)
    assert bench.run(west, south)[0] == 0
    storms(other := State("VT"), "next_day", 20)
    bench.at(date(2027, 2, 1))
    assert "every question was judged before" in bench.run(other)[2]
    code, out, _ = bench.with_highs(other)
    assert code == 0
    assert "next_day: JUDGED BEFORE" in out
    assert "high_full: YES\n" in out  # its rows' closings are in no registered answer
    storms(last := State("WY"), "next_day", 20)
    assert "every question was judged before" in bench.with_highs(last)[2]


def _json(**more: Any) -> Callable[[Path], None]:
    def edit(folder: Path) -> None:
        path = folder / "highs.json"
        path.write_text(json.dumps(json.loads(path.read_text("utf-8")) | more), "utf-8")

    return edit


def _fewer(folder: Path) -> None:
    pl.read_parquet(folder / "highs.parquet").head(-1).write_parquet(folder / "highs.parquet")


def _fewer_asked(folder: Path) -> None:
    _fewer(folder)
    _json(sha256=hashlib.sha256((folder / "highs.parquet").read_bytes()).hexdigest())(folder)


@pytest.mark.parametrize(
    ("edit", "match"),
    [
        (_fewer, "the file of highs was changed since"),
        (_fewer_asked, "the highs were not asked for every day scored"),
        (_json(state="VA"), "the highs are not this state's highs.parquet"),
        (_json(rule_sha256="0" * 64), "read for another rule file"),
        (_json(history={"weather.parquet": "0" * 64}), "read for another alert history"),
        (lambda folder: (folder / "highs.json").unlink(), "the highs do not read"),
        (lambda folder: (folder / "highs.parquet").unlink(), "the highs do not read"),
    ],
)
def test_highs_that_are_not_what_was_read_are_refused(
    bench: HighBench, edit: Callable[[Path], None], match: str
) -> None:
    states = two_states(24)
    bench.more = ()
    args = [arg for state in states for arg in (*state.write(bench.root), *bench.highs(state))]
    edit(bench.root / "WV")
    code, out, err = bench.run(args)
    assert (code, out) == (1, "")
    assert match in err
    assert not bench.receipts()
    assert bench.with_highs(*states)[0] == 0  # put right, it is scored


def test_a_changed_rule_file_of_the_high_is_refused(
    bench: HighBench, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = bench.root / "state-test-high.json"
    path.write_bytes(by_high.RULE_PATH.read_bytes().replace(b'"32": 14', b'"32": 13'))
    monkeypatch.setattr(by_high, "RULE_PATH", path)
    states = two_states(24)
    for again in (False, True):
        bench.more = ("--without-highs",)
        code, out, err = bench.run(*states) if again else bench.with_highs(*states)
        assert (code, out) == (1, "")
        assert "the rule file of the forecast high was changed after it was frozen" in err
    path.unlink()
    assert "the rule file of the forecast high does not read" in bench.run(*states)[2]
    assert not bench.receipts()


def test_no_pass_reads_the_added_questions() -> None:
    for name, readers in (
        ("state_test_high", ["after_storm.py", "state_highs.py"]),
        ("state_highs", ["cli.py", "state_test_high.py"]),
    ):
        assert readers == [
            path.name
            for path in sorted((PIPELINE_ROOT / "snowlight").rglob("*.py"))
            if name in path.read_text("utf-8") and path.stem != name
        ]


def test_the_highs_asked_are_every_row_s_whatever_closed() -> None:
    """The days are told by the alerts alone: a state that closed on every one of them has no row
    outside, and none is asked in vain."""
    state = random_state("WV", 7)
    asked = {
        (leaid, day)
        for day, leaids in candidates(state.history(), LIMITS).items()
        for leaid in leaids
    }

    def rows() -> set[tuple[str, date]]:
        found = rows_of(state.calls, state.history(), ALL, LIMITS).rows
        return {(r.leaid, r.day) for r in found if r.question in FROZEN.rows_of}

    assert len(rows()) > 200
    assert rows() < asked
    for (leaid, day), _ in state.classes.items():
        state.calls[leaid][day] = "C"
    for leaid in state.calls:
        state.calls[leaid] |= {date(year, 9, 15): "M" for year in range(2015, 2026)}
    assert rows() == asked
