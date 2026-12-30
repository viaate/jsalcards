"""What the records keep of a very cold morning with no cold warning out: its field in the frozen
day on every such morning (``cm``), no chance of the cold's for any fit or score to read, and the
trial and the boards beside it. SYNTHETIC alerts, forecasts and counts only."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any, Final

import pytest

from predict import world
from predict.test_cold_days import KANSAS, TUE, UTAH, WED, day_of, percent
from predict.test_cold_morning_serve import OFF, ON, Evening
from predict.test_cold_spell import KNOWN, felt
from predict.test_frozen import lines as frozen_lines
from snowlight.competitor import served as board
from snowlight.competitor.rows import Ours
from snowlight.predict import cold_days, cold_places, frozen, learn, trial, trial_serve
from snowlight.predict.cold_morning import Morning
from snowlight.predict.publish import State
from snowlight.predict.trial_serve import active_input, alert_day
from snowlight.schemas.predictions import ColdMorningBase, PredictionsFile

SNOW: Final = (("WW.Y", "UTZ105"), ("WS.W", "KSZ104"))


@pytest.fixture(autouse=True)
def counts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cold_places, "load", lambda: KNOWN)


def evening_rows(folder: Path) -> dict[str, frozen.FrozenRow]:
    day = frozen.parse_day(frozen.day_path(folder, WED.isoformat()).read_bytes())
    return {row.leaid: row for row in day.rows if row.freeze == "d1_2007"}


def raw_rows(folder: Path) -> dict[str, dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    freeze = ""
    for line in frozen_lines(folder, WED):
        freeze = str(line.get("freeze", freeze)) if "k" in line else freeze
        if "l" in line and freeze == "d1_2007":
            found[line["l"]] = line
    return found


def test_every_very_cold_morning_keeps_what_it_is_judged_by_whatever_it_is_served_from(
    tmp_path: Path,
) -> None:
    kansas, utah, mild = (world.DISTRICTS[i] for i in (KANSAS, UTAH, 2))
    evening = Evening(folder=tmp_path)
    feels = {KANSAS: -14, 1: 5, 2: 6, 3: 0, UTAH: -14}
    made = evening(("EC.W", "KSZ104"), feels=feels, advisory=("UTZ105",))
    rows = evening_rows(tmp_path)
    # A cold warning day, served by its own rule.
    warned = rows[kansas]
    assert (warned.klass, warned.base) == ("cold", "cold_start")
    assert warned.morning is not None
    assert (warned.morning.feels, warned.morning.n, warned.morning.advisory) == (-14, 1.0, False)
    assert warned.morning.start == pytest.approx(0.58, abs=0.01)
    # One with an advisory out, and one a degree inside the rule, at 1%.
    cold = rows[utah]
    assert cold.morning is not None
    assert (cold.base, cold.p, cold.morning.advisory) == ("cold_morning", 0.56, True)
    assert cold.morning.start == 0.556
    edge = rows[world.DISTRICTS[1]]
    assert edge.morning is not None
    assert (edge.p, edge.morning.feels) == (0.01, 5)
    # At 6 F there is none.
    assert rows[mild].morning is None
    assert percent(made, 2, WED) == 1


def test_the_field_counts_the_mornings_before_and_how_they_are_known(tmp_path: Path) -> None:
    content = learn.content_key(world.directory())
    everyone = {"content": content, "read": cold_days._hex(range(5), 5), "final": True}
    before = replace(felt({TUE: -14}), content=content).as_json()
    state = State(cold_reads={TUE.isoformat(): everyone}, cold_mornings=before)
    evening = Evening(folder=tmp_path, state=state)
    evening()
    row = evening_rows(tmp_path)[world.DISTRICTS[UTAH]]
    assert row.morning is not None
    assert (row.morning.earlier, row.morning.how) == (1, "list")
    assert row.morning.start == pytest.approx(0.34, abs=0.01)  # not halved
    assert row.p == 0.07  # halved, with no advisory out


def test_an_advisory_that_is_over_is_kept_as_neither() -> None:
    over = Morning(p=0.562, start=0.562, feels=-14, n=1.0, out="over")
    kept = frozen._morning_fields(over)
    assert kept == [-14, 1.0, 0.562, 2, 0, None]
    assert frozen._morning_read(kept) == frozen.ColdMorningNote(
        feels=-14, n=1.0, start=0.562, advisory=None, earlier=0, how=None
    )
    assert frozen._morning_read(None) is None
    assert frozen._morning_read([1, 2]) is None


def test_no_fit_or_score_is_given_the_cold_s_chance(tmp_path: Path) -> None:
    evening = Evening(folder=tmp_path)
    evening(*SNOW, advisory=("UTZ105",), snow=1.0)
    rows, raw = evening_rows(tmp_path), raw_rows(tmp_path)
    utah = world.DISTRICTS[UTAH]
    assert (rows[utah].base, rows[utah].klass) == ("cold_morning", "advisory")
    assert (rows[utah].p_raw, rows[utah].q_raw, rows[utah].p_with) == (None, None, None)
    assert not {"pr", "qr", "prb"} & set(raw[utah])
    assert all(value is None for value in rows[utah].variants.values())
    # A day that keeps its own chance is written as with the switch off, the field aside.
    off = Evening(OFF, folder=tmp_path / "off")
    off(*SNOW, advisory=("UTZ105",), snow=1.0)
    without = raw_rows(tmp_path / "off")
    kept = [leaid for leaid, row in rows.items() if row.base != "cold_morning"]
    assert kept
    for leaid in kept:
        row = dict(raw[leaid])
        assert row.pop("cm", None) is not None
        assert row == without[leaid]
    assert all("cm" not in row for row in without.values())


def test_such_a_day_is_no_day_of_the_trial_and_a_snow_alert_s_day_on_the_boards() -> None:
    calm = Evening()(advisory=("UTZ105",))
    alerted = Evening()(*SNOW, advisory=("UTZ105",))
    bare = Evening(OFF)(*SNOW)
    for made in (calm, alerted):
        item = day_of(made, UTAH, WED)
        assert isinstance(item.why.base, ColdMorningBase)
        assert active_input(item) is None
        assert not alert_day(item)
    # With the rule off the trial's C applied to the snow alert's day.
    assert active_input(day_of(bare, UTAH, WED)) == 0.0

    def ours(made: PredictionsFile) -> Ours:
        return board.ours_on(json.loads(made.to_json_bytes()), WED)

    assert ours(calm).alert[UTAH] is False
    assert ours(alerted).alert == ours(bare).alert
    assert ours(alerted).alert[UTAH] is True
    assert ours(alerted).p[UTAH] == 0.56


def test_the_job_of_the_trial_reads_the_same_of_the_file() -> None:
    for base, active in (
        ({"kind": "cold_morning", "points": 56, "weather": "advisory"}, False),
        ({"kind": "cold_morning", "points": 56, "alert": "winter_storm_warning"}, False),
        ({"kind": "cold_morning", "points": 11}, False),
        ({"kind": "class", "points": 40, "weather": "advisory"}, True),
    ):
        entry = {"state": "forecast", "p_no_school": 0.56, "why": {"base": base, "reasons": []}}
        assert (trial.active(entry) is not None) is active
    assert trial_serve.active_input is active_input


def test_the_switch_on_with_no_cold_leaves_the_frozen_day_as_it_was(tmp_path: Path) -> None:
    days = []
    for name, config in (("on", ON), ("off", OFF)):
        folder = tmp_path / name
        Evening(config, folder=folder)(*SNOW, feels=20)
        days.append(raw_rows(folder))
    assert days[0] == days[1]
