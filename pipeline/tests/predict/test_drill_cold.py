"""The drill of a very cold morning with no cold warning out (``drill --cold``,
:mod:`snowlight.predict.drill_cold`): the real loop and pass on the committed model and made-up
alerts, with ``cold_morning`` switched off and on."""

from dataclasses import replace

import pytest

from snowlight.cli import main
from snowlight.predict import artifact, drill, drill_cold, exposure
from snowlight.predict.config import PredictConfig
from snowlight.predict.drill_cold import ColdStory, switched

ONE = ((1,) * 4,) * 3
"""1% at the group's four districts at each of the three reads."""


@pytest.fixture(scope="module")
def evening(tmp_path_factory: pytest.TempPathFactory) -> ColdStory:
    labels = tmp_path_factory.mktemp("labels")
    return drill_cold.run(PredictConfig.load(), artifact.load(), exposure.load(), labels)


def test_a_rare_cold_starts_at_a_tenth_and_jumps_when_an_advisory_comes_out(
    evening: ColdStory,
) -> None:
    """SYNTHETIC: Tuesday feels like -14 F, an advisory comes out at 9 PM on Monday. Switched off
    every district reads 1% throughout. Switched on, a cold that comes once a winter reads 10%, and
    56% from the advisory on; Ohio by its own number; North Dakota 1% whatever is out."""
    assert evening.dark == 0
    assert {found for (_key, on), found in evening.chances.items() if not on} == {ONE}
    on = {key: found for (key, serve), found in evening.chances.items() if serve}
    assert on["cold_rare"] == ((10,) * 4, (56,) * 4, (56,) * 4)
    assert on["cold_none"] == ((10,) * 4,) * 3
    before, after, morning = on["cold_ohio"]
    assert max(value or 0 for value in before) == 11
    assert max(value or 0 for value in after) == 61
    assert after == morning
    assert on["cold_often"] == ONE


def test_the_story_says_each_group_with_the_switch_off_and_on(evening: ColdStory) -> None:
    said = evening.lines()
    assert said[0] == (
        "predict drill: Tue Jan 12, 2027 feels like -14 F at 7 AM with no cold warning, an advisory"
        " out from 9 PM: the chance at 8 PM, 9:30 PM and 6:30 AM"
    )
    assert said[1:3] == [
        "  Pennsylvania, an advisory  switched off: 1%, 1%, 1%; switched on: 10%, 56%, 56%",
        "  Virginia, no advisory      switched off: 1%, 1%, 1%; switched on: 10%, 10%, 10%",
    ]
    assert said[-1] == f"  {evening.passes} passes, 0 dark"
    assert sum(" with an advisory, " in line for line in evening.out) == evening.passes // 2


def test_the_switch_is_turned_in_a_copy_of_the_config() -> None:
    config = PredictConfig.load()
    for on, said in ((True, "on"), (False, "off")):
        turned = switched(config, on=on).cold_morning
        assert turned is not None
        assert turned.serve == said
    assert config == PredictConfig.load()
    with pytest.raises(ValueError, match="no cold_morning"):
        switched(config.model_copy(update={"cold_morning": None}), on=True)


def test_the_command_runs_it_alone_and_says_its_errors(
    monkeypatch: pytest.MonkeyPatch, evening: ColdStory, capsys: pytest.CaptureFixture[str]
) -> None:
    command = ["predict", "drill", "--cold"]
    with monkeypatch.context() as patched:
        patched.setattr(drill_cold, "run", lambda *_a: evening)
        assert main(command) == 0
        assert capsys.readouterr().out.splitlines() == evening.lines()
        assert main([*command, "--verbose"]) == 0
        assert capsys.readouterr().out.splitlines() == [*evening.out, *evening.lines()]
        patched.setattr(drill_cold, "run", lambda *_a: replace(evening, dark=1))
        assert main(command) == drill.SIZE_EXIT
        capsys.readouterr()
    assert main([*command, "--size"]) == 1
    assert capsys.readouterr().out == "predict drill: --cold runs alone\n"
    assert main([*command, "--day", "2027-01-11"]) == 1
    assert capsys.readouterr().out == "predict drill: --day runs alone\n"
