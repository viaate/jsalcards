"""The drill of a storm over days off (``drill --day``, :mod:`snowlight.predict.drill_days_off`):
the real loop and pass on the committed model and made-up alerts, with Missouri's record of the days
off (``model.days_off``) switched off and on."""

from dataclasses import replace
from datetime import date
from pathlib import Path

import pytest

from snowlight.cli import main
from snowlight.predict import artifact, drill, drill_days_off, exposure
from snowlight.predict.config import PredictConfig
from snowlight.predict.drill_days_off import DaysOffStory, storm_days, switched

ONE = ((1,) * 4,) * 3
"""1% at the group's four districts at each of the three reads."""


@pytest.fixture(scope="module")
def monday(tmp_path_factory: pytest.TempPathFactory) -> DaysOffStory:
    return story(tmp_path_factory.mktemp("labels"), date(2027, 1, 11))


def story(labels: Path, day: date) -> DaysOffStory:
    return drill_days_off.run(PredictConfig.load(), artifact.load(), exposure.load(), labels, day)


def test_a_weekend_storm_reads_1_switched_off_and_missouri_s_share_switched_on(
    monday: DaysOffStory,
) -> None:
    """SYNTHETIC: a storm on Saturday and Sunday, over by Sunday evening, and none after. Kansas,
    under the same warning, reads 1% either way."""
    assert monday.storm == (date(2027, 1, 9), date(2027, 1, 10))
    assert monday.dark == 0
    assert monday.chances == {
        ("off_advisory", False): ONE,
        ("off_warning", False): ONE,
        ("off_outside", False): ONE,
        ("off_advisory", True): ((21,) * 4,) * 3,
        ("off_warning", True): ((42,) * 4,) * 3,
        ("off_outside", True): ONE,
    }
    assert monday.lines() == [
        "predict drill: a storm over Sat Jan 9 to Sun Jan 10, 2027, and none after: the chance for"
        " Mon Jan 11 at 8 PM the evening before, 5 AM and 6:30 AM",
        "  Missouri, an advisory  switched off: 1%, 1%, 1%; switched on: 21%, 21%, 21%",
        "  Missouri, a warning    switched off: 1%, 1%, 1%; switched on: 42%, 42%, 42%",
        "  Kansas, a warning      switched off: 1%, 1%, 1%; switched on: 1%, 1%, 1%",
        f"  {monday.passes} passes, 0 dark",
    ]


def test_the_first_day_back_after_jan_1_reads_1_switched_on_too(tmp_path: Path) -> None:
    """SYNTHETIC: a storm on the last three days of the winter break. The record counts no first
    day back from a break of more than four days, so the switch moves nothing."""
    found = story(tmp_path, date(2027, 1, 4))
    assert found.storm == (date(2027, 1, 1), date(2027, 1, 2), date(2027, 1, 3))
    assert found.dark == 0
    assert set(found.chances.values()) == {ONE}


def test_the_storm_is_on_the_days_off_just_before_the_school_day() -> None:
    weekend = (date(2027, 1, 16), date(2027, 1, 17))
    king = date(2027, 1, 18)
    assert storm_days(king) == weekend
    assert storm_days(date(2027, 1, 19)) == (*weekend, king)
    with pytest.raises(ValueError, match="2027-01-16 is not a school day"):
        storm_days(weekend[0])
    with pytest.raises(ValueError, match="no day off is just before 2027-01-20"):
        storm_days(date(2027, 1, 20))


def test_the_switch_is_turned_in_a_copy_of_the_config() -> None:
    config = PredictConfig.load()
    for on, said in ((True, "on"), (False, "off")):
        turned = switched(config, on=on)
        assert {record.serve for record in turned.model.days_off.values()} == {said}
        assert turned.model.day_after == config.model.day_after
    assert config == PredictConfig.load()


def test_missouri_s_districts_are_in_one_story_each() -> None:
    found = drill_days_off.picks(artifact.load(), exposure.load())
    every = [leaid for group in found.values() for leaid in group]
    assert len(every) == len(set(every)) == 12
    assert {leaid[:2] for leaid in every} == {"29", "20"}


def test_the_command_runs_it_alone_and_says_its_errors(
    monkeypatch: pytest.MonkeyPatch, monday: DaysOffStory, capsys: pytest.CaptureFixture[str]
) -> None:
    command = ["predict", "drill", "--day", "2027-01-11"]
    with monkeypatch.context() as patched:
        patched.setattr(drill_days_off, "run", lambda *_a: monday)
        assert main(command) == 0
        assert capsys.readouterr().out.splitlines() == monday.lines()
        assert main([*command, "--verbose"]) == 0
        assert capsys.readouterr().out.splitlines() == [*monday.out, *monday.lines()]
        patched.setattr(drill_days_off, "run", lambda *_a: replace(monday, dark=1))
        assert main(command) == drill.SIZE_EXIT
        capsys.readouterr()
    assert main([*command, "--size"]) == 1
    assert capsys.readouterr().out == "predict drill: --day runs alone\n"
    assert main(["predict", "drill", "--day", "2027-01-16"]) == 1
    assert capsys.readouterr().out == (
        "predict drill: error: ValueError: 2027-01-16 is not a school day\n"
    )
