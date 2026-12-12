"""C, the trial: the committed model, its pins, its inputs and its in-season fits (stage 1)."""

import hashlib
import json
import re
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.predict import trial
from snowlight.predict.config import PredictConfig

FIXTURES = Path(__file__).resolve().parent / "fixtures"
PIPELINE = Path(__file__).resolve().parents[2]
WORKFLOW = PIPELINE.parent / ".github" / "workflows" / "competitor.yml"


def _settings() -> trial.Settings:
    return trial.load_settings()


def _model() -> trial.Model:
    return trial.load_model(_settings().model.sha256)


def _parity() -> dict[str, Any]:
    found: dict[str, Any] = json.loads((FIXTURES / "trial_parity.json").read_text("utf-8"))
    return found


def _refit_fixture() -> dict[str, Any]:
    found: dict[str, Any] = json.loads((FIXTURES / "trial_refit.json").read_text("utf-8"))
    return found


# --- the pins ---------------------------------------------------------------------------------


def test_the_committed_model_is_the_pinned_one() -> None:
    settings = _settings()
    found = hashlib.sha256(trial.MODEL_PATH.read_bytes()).hexdigest()
    assert found == settings.model.sha256
    assert _parity()["model_sha256"] == found
    with pytest.raises(trial.TrialError, match="not the pinned"):
        trial.load_model("0" * 64)


def test_the_rule_is_pinned_and_only_the_rule_is_hashed() -> None:
    settings = _settings()
    assert trial.rule_sha256(settings) == trial.TRIAL_RULE_SHA256
    # The kill switch is outside the rule's hash and the model's: turning C off moves no pin.
    off = settings.model_copy(update={"serve": "off"})
    assert trial.rule_sha256(off) == trial.TRIAL_RULE_SHA256
    assert trial.model_sha256(off) == trial.model_sha256(settings)
    moved = settings.model_copy(
        update={"rule": settings.rule.model_copy(update={"revert_storms": 5})}
    )
    assert trial.rule_sha256(moved) != trial.TRIAL_RULE_SHA256
    assert trial.model_sha256(moved) == trial.model_sha256(settings)
    other = settings.model_copy(
        update={"model": settings.model.model_copy(update={"refit_key_bound": 3.0})}
    )
    assert trial.model_sha256(other) != trial.model_sha256(settings)
    assert trial.rule_sha256(other) == trial.TRIAL_RULE_SHA256


def test_the_settings_hold_what_the_decisions_lock() -> None:
    settings = _settings()
    rule = settings.rule
    assert settings.serve == "auto"
    assert rule.start == datetime(2026, 12, 10, 3, tzinfo=UTC)
    assert (rule.min_closing_storms, rule.min_closed_district_days) == (8, 300)
    assert (rule.min_mo_closing_storms, rule.closing_storm_min, rule.mo_storm_min) == (2, 3, 3)
    assert rule.measures == trial.MEASURES
    assert (rule.ship.prec50, rule.ship.prec90, rule.ship.prec99) == (0.90, 0.96, 0.98)
    assert (rule.bootstrap.reps, rule.bootstrap.level, rule.bootstrap.seed) == (1000, 0.9, 20261209)
    assert (rule.revert_storms, rule.reswitch_after_revert, rule.giveup_hours) == (6, False, 72)
    assert settings.model.lead_minutes == 30
    # C is held to the range A is published in.
    predict = PredictConfig.load()
    assert (settings.model.floor, settings.model.ceiling) == (
        predict.model.floor,
        predict.model.ceiling,
    )


def test_a_fit_counts_only_once_its_score_step_could_have_committed_it() -> None:
    steps = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["competitor"]["steps"]
    scored = [s for s in steps if "competitor score" in str(s.get("run", ""))]
    assert len(scored) == 1
    assert _settings().model.fit_commit_minutes >= int(scored[0]["timeout-minutes"])


def test_settings_that_do_not_hold_are_refused() -> None:
    text = trial.CONFIG_PATH.read_text(encoding="utf-8")
    with pytest.raises(trial.TrialError, match="does not read"):
        trial.read_settings("serve: [")
    with pytest.raises(trial.TrialError, match="does not read"):
        trial.read_settings(text.replace("serve: auto", "serve: on"))
    with pytest.raises(trial.TrialError, match="measures"):
        trial.read_settings(text.replace("prec99, log_loss]", "log_loss]"))
    with pytest.raises(trial.TrialError, match="UTC"):
        trial.read_settings(text.replace('"2026-12-10T03:00:00Z"', '"2026-12-10T03:00:00+01:00"'))


def test_the_model_file_holds_aggregates_only() -> None:
    body = json.loads(trial.MODEL_PATH.read_text(encoding="utf-8"))
    assert set(body) == {
        "schema_version", "made", "about", "spec", "hyp", "centering", "global", "precision",
        "offset_clip", "chance_clip", "rho", "frame", "fit", "code_sha256", "hyp_sha256",
    }  # fmt: skip
    assert body["hyp"] == {"tau_hi": 0.0, "tau_sw": 0.3, "sig_hi": 0.0, "om_hi": 0.0}
    assert body["frame"]["no_row_from"] == "2026-07-01"
    assert body["frame"]["winters"][-1] == "2025-26"
    text = json.dumps(body)
    assert "district" not in text

    def strings(value: Any) -> list[str]:
        if isinstance(value, dict):
            return [*value, *(s for v in value.values() for s in strings(v))]
        if isinstance(value, list):
            return [s for v in value for s in strings(v)]
        return [value] if isinstance(value, str) else []

    # No district or school id, and no day but the file's own and the frame's cut-off.
    assert not [s for s in strings(body) if re.fullmatch(r"[0-9A-Z]{7,12}", s)]
    dated = re.findall(r"\b20[0-9]{2}-[0-9]{2}-[0-9]{2}\b", text)
    assert sorted(set(dated)) == ["2026-07-01", "2026-12-09"]
    model = _model()
    assert model.precision.shape == (6, 6)
    assert np.min(np.linalg.eigvalsh(model.precision)) > 0


def test_a_model_file_that_does_not_hold_is_refused() -> None:
    data = trial.MODEL_PATH.read_bytes()
    body = json.loads(data)

    def sealed(changed: dict[str, Any]) -> tuple[bytes, str]:
        raw = json.dumps(changed).encode()
        return raw, hashlib.sha256(raw).hexdigest()

    for changed, why in (
        ({**body, "schema_version": 2}, "schema_version"),
        ({**body, "precision": [[1.0]]}, "6 x 6"),
        ({**body, "precision": (-np.eye(6)).tolist()}, "positive definite"),
        ({**body, "hyp": {**body["hyp"], "tau_sw": 0.0}}, "do not hold"),
        ({k: v for k, v in body.items() if k != "global"}, "does not read"),
    ):
        raw, sha = sealed(changed)
        with pytest.raises(trial.TrialError, match=why):
            trial.read_model(raw, sha)


TRIAL_IN_THE_PASS = frozenset(
    {
        "snowlight/predict/trial_read.py",
        "snowlight/predict/trial_serve.py",
    }
)
"""Stage 2: the only predict modules that import the trial (the pass's reader, its serving step
and the places that wire them); every other importer is the competitor job's."""


def test_only_the_pass_s_trial_modules_import_the_trial() -> None:
    # Stage 1 held the shared model module to the competitor job; stage 2 lets the pass's own
    # trial modules (and only them) import it, so nothing else of the pass can reach C.
    importers = sorted(
        str(path.relative_to(PIPELINE))
        for path in (PIPELINE / "snowlight").rglob("*.py")
        if path.name != "trial.py"
        and re.search(r"snowlight\.predict(\.trial\b| import [^\n]*\btrial\b)", path.read_text())
    )
    outside = [p for p in importers if not p.startswith("snowlight/competitor/")]
    assert set(outside) <= TRIAL_IN_THE_PASS, outside


def test_the_kill_switch_written_unquoted_is_off_never_unreadable() -> None:
    # YAML reads a bare off as false: that is the kill switch, never a file that does not read
    # (a branch-head copy that does not read keeps the run's own value).
    text = trial.CONFIG_PATH.read_text(encoding="utf-8")
    assert trial.read_settings(text.replace("serve: auto", "serve: off")).serve == "off"
    assert trial.read_settings(text.replace("serve: auto", 'serve: "off"')).serve == "off"


def test_the_serving_block_moves_neither_sha() -> None:
    text = trial.CONFIG_PATH.read_text(encoding="utf-8")
    base = trial.read_settings(text)
    changed = trial.read_settings(
        text.replace("dry_run: true", "dry_run: false")
        .replace("hold_seconds: 15", "hold_seconds: 9")
        .replace("parity_min: 4", "parity_min: 7")
        .replace("min_state_days: 3", "min_state_days: 5")
        .replace("min_state_neff: 20", "min_state_neff: 40")
        .replace("max_state_key: 1.0", "max_state_key: 0.5")
    )
    assert changed.serving != base.serving
    # Stage 3's settings of where C serves are in the serving block too (test 19).
    assert (
        changed.serving.min_state_days,
        changed.serving.min_state_neff,
        changed.serving.max_state_key,
    ) == (5, 40.0, 0.5)
    assert trial.rule_sha256(changed) == trial.rule_sha256(base) == trial.TRIAL_RULE_SHA256
    assert trial.model_sha256(changed) == trial.model_sha256(base)


# --- the chance ---------------------------------------------------------------------------------


def _inputs(rows: list[dict[str, Any]], name: str) -> np.ndarray:
    return np.array([float(r[name]) for r in rows])


def test_chance_reproduces_the_fitted_model() -> None:
    fixture = _parity()
    model = _model()
    rows = fixture["rows"]
    assert len(rows) == 400
    a, snow, ice = _inputs(rows, "c_before"), _inputs(rows, "snow"), _inputs(rows, "ice")
    warning, morning = _inputs(rows, "x_warning"), _inputs(rows, "morning")
    active = np.array([bool(r["active"]) for r in rows])
    keys = np.array([fixture["keys"][f"{r['state']}|{r['winter']}"] for r in rows])
    # Inactive rows keep the chance without C (model2's C_before); active rows take C.
    plain = np.where(active, trial.chance(model, a, snow, ice, warning, morning), a)
    np.testing.assert_allclose(plain, _inputs(rows, "p_globals"), rtol=0, atol=1e-12)
    keyed = np.where(active, trial.chance(model, a, snow, ice, warning, morning, keys), a)
    np.testing.assert_allclose(keyed, _inputs(rows, "p_keys"), rtol=0, atol=1e-12)
    eta = trial.design(model, a, snow, ice, warning, morning) @ model.beta + keys
    lin = np.where(active, eta, trial.logit(a, model.offset_clip))
    np.testing.assert_allclose(lin, _inputs(rows, "eta_keys"), rtol=0, atol=1e-12)
    assert active.sum() > 300
    assert (~active).sum() > 20
    assert len({r["state"] for r in rows}) > 5


def test_c_is_published_as_a_is_in_whole_percent_within_the_range() -> None:
    model = _model()
    settings = _settings()
    hot = trial.chance(model, np.array([0.99]), np.array([30.0]), np.array([1.0]),
                       np.array([1.0]), np.array([1.0]))  # fmt: skip
    assert hot[0] == pytest.approx(1 - 1e-4)
    shown = trial.whole_percent(
        np.array([1e-4, 0.004, 0.555, 0.994, hot[0]]), settings.model.floor, settings.model.ceiling
    )
    assert shown.tolist() == [1, 1, 56, 99, 99]


# --- where and when -----------------------------------------------------------------------------


def _entry(
    base: dict[str, Any], *reasons: dict[str, Any], state: str = "forecast"
) -> dict[str, Any]:
    return {"p_no_school": 0.37, "state": state, "why": {"base": base, "reasons": list(reasons)}}


def test_c_applies_on_a_district_s_storm_class_days_only() -> None:
    warning = {"kind": "class", "points": 40, "alert": "winter_storm_warning"}
    found = trial.active(_entry(warning))
    assert found == trial.Active(a=0.37, warning=1.0)
    for alert in ("blizzard_warning", "ice_storm_warning"):
        assert trial.active(_entry({**warning, "alert": alert})) == trial.Active(0.37, 1.0)
    for weather, warn in (("lake_snow", 1.0), ("advisory", 0.0), ("cold", 0.0)):
        base = {"kind": "class", "points": 20, "weather": weather}
        assert trial.active(_entry(base)) == trial.Active(0.37, warn)
    assert trial.active(_entry({"kind": "class", "weather": "tropical"})) is None
    assert trial.active(_entry({"kind": "pooled", "points": 3})) is None
    assert trial.active(_entry({"kind": "alert", "alert": "winter_storm_warning"})) is None
    assert trial.active(_entry({**warning, "of": "private_schools"})) is None
    assert trial.active(_entry(warning, state="no_threat")) is None
    assert trial.active(_entry(warning, {"kind": "said_open", "points": -36})) is None
    assert trial.active(_entry(warning, {"kind": "outlook", "points": 5})) is None
    # A's own: the file's chance less a trial line's points (stage 2's line; none in stage 1).
    snow = {"kind": "snow_total", "points": 9}
    assert trial.active(_entry(warning, snow)) == trial.Active(0.37, 1.0)
    lined = trial.active(_entry(warning, snow, {"kind": "trial", "points": 12}))
    assert lined == trial.Active(0.25, 1.0)
    assert trial.trial_points({"p_no_school": 0.1}) == 0


def test_the_phase_follows_the_file_s_own_time() -> None:
    day = date(2026, 12, 10)
    lead = timedelta(minutes=30)

    def at(hour: int, minute: int) -> datetime:
        return datetime(2026, 12, 10, hour, minute, tzinfo=UTC)

    assert trial.phase(at(2, 37), day, lead) == 0  # the 02:37 pass: paired at 03:00
    assert trial.phase(at(2, 30), day, lead) == 0
    assert trial.phase(at(2, 29), day, lead) is None  # before the evening phase: A
    assert trial.phase(datetime(2026, 12, 9, 22, tzinfo=UTC), day, lead) is None
    assert trial.phase(at(10, 29), day, lead) == 0
    assert trial.phase(at(10, 37), day, lead) == 1  # the 10:37 pass: paired at 11:00
    assert trial.phase(at(16, 0), day, lead) == 1


def test_the_winter_turns_on_july_first() -> None:
    assert trial.winter_of(date(2027, 6, 30)) == "2026-27"
    assert trial.winter_of(date(2027, 7, 1)) == "2027-28"
    assert trial.winter_of(date(2026, 12, 10)) == "2026-27"
    assert trial.key_of("NY", date(2027, 1, 4)) == "NY|2026-27"
    assert trial.key_of("NY", date(2027, 7, 6)) == "NY|2027-28"


def test_snow_and_ice_are_school_weighted_over_eligible_schools_on_the_grid() -> None:
    # Six schools: district 0 has two eligible ones (ZIP 0, ZIP 1) and a charter (ZIP 2);
    # district 1 one eligible school off the grid (ZIP 3); district 2 none.
    district = np.array([0, 0, 0, 1, -1, 0])
    eligible = np.array([True, True, False, True, False, True])
    school_zip = np.array([0, 1, 2, 3, 0, 1])
    inside = np.array([True, True, True, False])
    snow_z = np.array([1.0, 4.0, 100.0, 9.0])
    ice_z = np.array([0.0, 0.3, 5.0, np.nan])
    snow, ice, schools = trial.amounts(
        [0, 1, 2], district, eligible, school_zip, inside, snow_z, ice_z
    )
    assert snow[0] == pytest.approx((1.0 + 4.0 + 4.0) / 3)
    assert ice[0] == pytest.approx(0.6 / 3)
    assert np.isnan([snow[1], ice[1], snow[2]]).all()
    assert schools.tolist() == [3, 1, 0]
    empty = trial.amounts([], district, eligible, school_zip, inside, snow_z, ice_z)
    assert [len(x) for x in empty] == [0, 0, 0]


# --- the in-season fit ----------------------------------------------------------------------------


def _syn_rows(fixture: dict[str, Any], winter: str = "2026-27") -> trial.Rows:
    rows = fixture["rows"]
    return trial.Rows(
        key=tuple(f"{s}|{winter}" for s in rows["state"]),
        a=np.array(rows["c_before"]),
        snow=np.array(rows["snow"]),
        ice=np.array(rows["ice"]),
        warning=np.array(rows["x_warning"]),
        morning=np.array(rows["morning"]),
        y=np.array(rows["y"]),
        w=np.array(rows["weight"]),
    )


def test_the_in_season_fit_reproduces_the_fidelity_replay_s_laplace_refit() -> None:
    fixture = _refit_fixture()
    model = _model()
    rows = _syn_rows(fixture)
    # (a) Under the committed Gaussian: the replay's own Laplace refit's optimum.
    found = trial.optimum(model, rows)
    assert found.converged
    np.testing.assert_allclose(found.beta, fixture["committed"]["globals"], rtol=0, atol=1e-7)
    for state, value in fixture["committed"]["keys"].items():
        assert found.keys[f"{state}|2026-27"] == pytest.approx(value, abs=1e-7)
    # (b) Under the replay's own 8 x 8 Gaussian (6 globals and rho_TX, rho_KY): with no censored
    # row, rho is profiled out, so the 6 globals' Gaussian is its Schur complement over rho.
    replay = fixture["replay"]
    big = np.array(replay["precision"])
    centre = np.array(replay["centre"])
    schur = big[:6, :6] - big[:6, 6:] @ np.linalg.solve(big[6:, 6:], big[6:, :6])
    held = trial.Model(
        beta=centre[:6],
        m_s=model.m_s,
        m_i=model.m_i,
        precision=schur,
        tau_sw=fixture["tau_sw"],
        offset_clip=model.offset_clip,
        chance_clip=model.chance_clip,
        sha256="replay",
    )
    again = trial.optimum(held, rows)
    assert again.converged
    np.testing.assert_allclose(again.beta, replay["globals"], rtol=0, atol=1e-7)
    for state, value in replay["keys"].items():
        assert again.keys[f"{state}|2026-27"] == pytest.approx(value, abs=1e-7)
    rho = centre[6:] - np.linalg.solve(big[6:, 6:], big[6:, :6] @ (again.beta - centre[:6]))
    np.testing.assert_allclose(rho, replay["rho"], rtol=0, atol=1e-6)


def test_a_state_with_no_rows_keeps_no_key_and_a_closing_state_rises() -> None:
    fixture = _refit_fixture()
    model = _model()
    made = datetime(2026, 12, 15, 12, tzinfo=UTC)
    fit = trial.refit(
        model,
        _syn_rows(fixture),
        through=date(2026, 12, 14),
        made_at=made,
        model_id="m",
        bound=4.0,
        days=3,
    )
    assert set(fit.keys) == {"AA|2026-27", "BB|2026-27", "CC|2026-27"}  # DD had no row
    assert fit.keys["AA|2026-27"] > 0.5
    assert fit.keys["BB|2026-27"] < 0
    assert (fit.winter, fit.rows, fit.days) == ("2026-27", 600, 3)
    # The globals move off the committed centre only as far as the Gaussian lets them.
    assert np.max(np.abs(np.array(fit.beta) - model.beta)) < 0.2
    assert trial.fit_of(fit.entry()) == fit


def test_a_broken_fit_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    fixture = _refit_fixture()
    model = _model()
    rows = _syn_rows(fixture)
    kw: dict[str, Any] = {
        "through": date(2026, 12, 14),
        "made_at": datetime(2026, 12, 15, tzinfo=UTC),
        "model_id": "m",
        "days": 1,
    }
    with pytest.raises(trial.TrialError, match="outside"):
        trial.refit(model, rows, bound=0.5, **kw)
    with pytest.raises(trial.TrialError, match="another winter"):
        trial.refit(model, _syn_rows(fixture, "2025-26"), bound=4.0, **kw)
    empty = trial.Rows((), *(np.zeros(0) for _ in range(7)))
    with pytest.raises(trial.TrialError, match="no in-season rows"):
        trial.refit(model, empty, bound=4.0, **kw)
    monkeypatch.setattr(trial, "NEWTON_STEPS", 0)
    with pytest.raises(trial.TrialError, match="did not converge"):
        trial.refit(model, rows, bound=4.0, **kw)
    bad = trial.Model(
        beta=model.beta * np.nan,
        m_s=model.m_s,
        m_i=model.m_i,
        precision=model.precision,
        tau_sw=model.tau_sw,
        offset_clip=model.offset_clip,
        chance_clip=model.chance_clip,
        sha256="x",
    )
    with pytest.raises(trial.TrialError, match="not finite"):
        trial.refit(bad, rows, bound=4.0, **kw)


def _fit(through: date, made: datetime, winter: str = "2026-27", model: str = "m") -> trial.Fit:
    return trial.Fit(
        through=through,
        made_at=made,
        winter=winter,
        model=model,
        beta=(0.0,) * 6,
        keys={f"NY|{winter}": 0.1},
        rows=1,
        days=1,
    ).sealed()


def test_the_fit_an_issue_uses_is_the_newest_committed_before_its_file() -> None:
    commit = timedelta(minutes=8)
    run = datetime(2026, 12, 15, 12, 41, tzinfo=UTC)
    early = _fit(date(2026, 12, 11), datetime(2026, 12, 14, 12, 41, tzinfo=UTC))
    backlog = [_fit(date(2026, 12, 14), run), _fit(date(2026, 12, 15), run)]
    fits = [early, *backlog, _fit(date(2026, 12, 15), run, model="other")]
    # A file made 5 minutes after the run began: that run's fits were not committed yet.
    assert trial.fit_for(fits, run + timedelta(minutes=5), commit, "2026-27", "m") == early
    # 8 minutes on: the run's newest, the tie on made_at broken by through.
    assert trial.fit_for(fits, run + commit, commit, "2026-27", "m") == backlog[1]
    assert trial.fit_for(fits, run, commit, "2027-28", "m") is None
    assert trial.fit_for([], run, commit, "2026-27", "m") is None


def test_a_fit_entry_that_is_not_its_own_is_refused() -> None:
    fit = _fit(date(2026, 12, 11), datetime(2026, 12, 14, tzinfo=UTC))
    entry = fit.entry()
    assert entry["made_at"] == "2026-12-14T00:00:00Z"
    assert trial.fit_of(entry) == fit
    with pytest.raises(trial.TrialError, match="own sha256"):
        trial.fit_of({**entry, "keys": {"NY|2026-27": 0.2}})
    with pytest.raises(trial.TrialError, match="does not read"):
        trial.fit_of({**entry, "through": "soon"})
    with pytest.raises(trial.TrialError, match="6 globals"):
        trial.fit_of({**entry, "globals": [0.0]})


def test_a_fit_without_state_days_keeps_its_sha256_and_one_with_them_verifies() -> None:
    # Every fit before stage 2 has no state_days: its body, so its sha256, is as it was.
    old = trial.Fit(
        through=date(2026, 12, 8),
        made_at=datetime(2026, 12, 8, 13, tzinfo=UTC),
        winter="2026-27",
        model="m",
        beta=(0.0,) * len(trial.GLOBALS),
        keys={"OH|2026-27": 0.5},
        rows=3,
        days=1,
    ).sealed()
    assert "state_days" not in old.body()
    assert trial.fit_of(old.entry()) == old
    new = replace(old, state_days={"OH": 2}).sealed()
    assert new.sha256 != old.sha256
    assert trial.fit_of(new.entry()).state_days == {"OH": 2}
    tampered = {**new.entry(), "state_days": {"OH": 3}}
    with pytest.raises(trial.TrialError, match="not its own sha256"):
        trial.fit_of(tampered)


def test_a_fit_without_state_neff_keeps_its_sha256_and_one_with_it_verifies() -> None:
    # Every fit before stage 3 has no state_neff: its body, so its sha256, is as it was, and
    # serving holds every state on it (docs/predict.md, "Where C serves").
    old = trial.Fit(
        through=date(2026, 12, 8),
        made_at=datetime(2026, 12, 8, 13, tzinfo=UTC),
        winter="2026-27",
        model="m",
        beta=(0.0,) * len(trial.GLOBALS),
        keys={"OH|2026-27": 0.5},
        rows=3,
        days=1,
        state_days={"OH": 1},
    ).sealed()
    assert "state_neff" not in old.body()
    assert trial.fit_of(old.entry()) == old
    new = replace(old, state_neff={"OH": 2.5}).sealed()
    assert new.sha256 != old.sha256
    assert trial.fit_of(new.entry()).state_neff == {"OH": 2.5}
    tampered = {**new.entry(), "state_neff": {"OH": 25.0}}
    with pytest.raises(trial.TrialError, match="not its own sha256"):
        trial.fit_of(tampered)


def test_the_how_page_names_min_state_days() -> None:
    # Stage 3: the How page says the test step is used only in a state where it learned from
    # this many alert days; the words cannot drift from the setting.
    how = (PIPELINE.parent / "web" / "src" / "copy-how.ts").read_text(encoding="utf-8")
    found = re.findall(r"has learned from (\d+) or more of them", how)
    assert found == [str(trial.load_settings().serving.min_state_days)]
    assert "In the rest of the country, the chance has no test step." in how
