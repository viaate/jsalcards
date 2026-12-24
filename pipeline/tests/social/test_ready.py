"""The facts of a "get ready" video (snowlight.social.ready) on SYNTHETIC worlds (tests/social/
storm_world.py): made-up schools, districts and chances, none of them a fact about a real place."""

import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from snowlight.directory.points import encode
from snowlight.social import ready as module
from snowlight.social.chance import PREDICTIONS_MAX_AGE, find_chance
from snowlight.social.ready import (
    MADE_UP_NOW,
    NO_STORY,
    Ready,
    main,
    night_start,
    place_of,
    ready,
    same,
)
from social.storm_world import Storm, closings, storm_world
from social.test_chance import CALM, DAY, NOW, TODAY, entry, metro, stamp

ROOT = Path(__file__).resolve().parents[3]
METRO = range(10)

type Entry = dict[str, Any]


def timing(first: str, last: str) -> Entry:
    return {"kind": "timing", "points": 3, "start": f"{DAY}T{first}Z", "end": f"{DAY}T{last}Z"}


def files(s: Storm, entries: dict[int, Entry | int], *, night: bool = False) -> tuple[Entry, Entry]:
    given = {k: [CALM, entry(v) if isinstance(v, int) else v] for k, v in entries.items()}
    predictions = s.world.predictions((TODAY, DAY), stamp(NOW - timedelta(minutes=7)), given)
    if night:
        predictions["night_at"] = stamp(NOW - timedelta(minutes=74))
    return predictions, closings(s.world, {DAY: {}}, stamp(NOW - timedelta(minutes=2)))


def place(entries: dict[int, Entry | int], *, night: bool = False) -> module.Place:
    s = storm_world()
    predictions, closed = files(s, entries, night=night)
    directory = s.world.directory()
    [told] = find_chance(
        predictions=predictions,
        closings=closed,
        directory=directory,
        areas=s.world.areas(),
        now=NOW,
    )
    return place_of(told, predictions, directory)


def everywhere(day: Entry) -> dict[int, Entry | int]:
    return {**metro(), **dict.fromkeys(METRO, day)}


def test_a_place_is_the_chance_posts_own_story() -> None:
    got = place(metro())
    assert (got.place, got.chance, got.outcome) == ("Testville area, Indiana", 60, "a snow day")
    assert (got.coming, got.alert, got.cold, got.heavy) == (
        "snow",
        "winter storm warning",
        False,
        None,
    )
    assert len(got.schools) == 200
    assert {chance for _, _, chance in got.schools} == {60}


def test_ice_is_named_only_where_most_schools_have_it() -> None:
    icy = entry(60, snow=0.2, ice=0.25, alert="ice_storm_warning")
    got = place(everywhere(icy))
    assert (got.coming, got.outcome, got.alert) == ("ice", "no school", "ice storm warning")
    # Three districts of ten with ice, the others with little snow under a storm warning: a mix.
    mixed = {**everywhere(entry(60, snow=0.2, codes=(0,))), 0: icy, 1: icy, 2: icy}
    assert place(mixed).coming == "winter weather"


def test_snow_with_no_amount_read_is_not_called_snow() -> None:
    assert place(everywhere(entry(60, snow=None))).coming == "winter weather"


@pytest.mark.parametrize("quiet", [2, 3])
def test_the_alert_is_named_only_when_most_schools_are_under_that_one(quiet: int) -> None:
    other = entry(60, alert="blizzard_warning")
    got = place({**metro(), **dict.fromkeys(range(quiet), other)})
    assert got.alert == ("winter storm warning" if quiet == 2 else None)


def test_an_alert_that_is_borrowed_over_or_an_advisory_is_not_named() -> None:
    borrowed = entry(60)
    borrowed["why"]["base"]["borrowed"] = True
    assert place(everywhere(borrowed)).alert is None
    assert place(everywhere(entry(60, alert="winter_weather_advisory"))).alert is None
    over = {**metro(), 0: entry(60, over=True), 1: entry(60, over=True)}
    assert place(over).alert == "winter storm warning"
    s = dict.fromkeys(range(3), entry(60, alert=None, weather="winter"))
    assert place({**metro(), **s}).alert is None


def test_the_heaviest_hours_hold_every_district_that_names_them() -> None:
    early = entry(60, lines=(timing("06:20:00", "09:00:00"),))
    late = entry(60, lines=(timing("08:00:00", "11:30:00"),))
    got = place({**everywhere(early), 3: late})
    # 1:20 AM to 6:30 AM Eastern, in whole hours that hold both.
    assert got.heavy == (1, 7)
    # Too wide a span says nothing, and so do hours known for too few schools.
    wide = entry(60, lines=(timing("03:00:00", "06:00:00"),))
    assert place({**everywhere(late), 3: wide}).heavy is None
    assert place({**metro(), **dict.fromkeys(range(7), early)}).heavy is None


def test_the_heaviest_hours_come_from_the_night_chart_first() -> None:
    charted = entry(60, lines=(timing("06:00:00", "09:00:00"),))
    charted["night"] = {"least": [0.1] * 13, "low": 5, "high": 7, "heavy": [4, 8]}
    # The chart starts at 6 PM Eastern, the first whole hour after 5:07 PM.
    assert place(everywhere(charted), night=True).heavy == (22, 2)
    assert place(everywhere(charted)).heavy == (1, 4)


def test_a_night_chart_starts_on_the_first_whole_hour_never_before_six() -> None:
    zone = "America/New_York"
    assert night_start(datetime(2027, 1, 13, 20, 5, tzinfo=UTC), DAY, zone).hour == 23
    assert night_start(datetime(2027, 1, 13, 23, 0, tzinfo=UTC), DAY, zone) == datetime(
        2027, 1, 14, 0, tzinfo=UTC
    )


def test_cold_is_named_when_it_feels_like_zero_or_less_at_most_schools() -> None:
    cold = entry(60)
    cold["why"]["feels"] = 0
    mild = entry(60)
    mild["why"]["feels"] = 1
    assert place(everywhere(cold)).cold
    assert not place(everywhere(mild)).cold
    assert not place({**everywhere(cold), 0: mild, 1: mild, 2: mild}).cold


def told(s: Storm, entries: dict[int, Entry | int], monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setattr(module, "areas", lambda *_: s.world.areas())
    monkeypatch.setattr(module, "anchors", lambda *_: ())
    predictions, closed = files(s, entries)
    return ready(
        predictions=predictions,
        closings=closed,
        directory=s.world.directory(),
        root=ROOT,
        now=NOW,
    )


def test_a_video_may_go_out_until_its_chances_are_old_or_the_clock_reads_seven(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    got = told(storm_world(), metro(), monkeypatch)
    assert got.day == DAY
    assert not got.made_up
    assert got.until == got.predictions_at + PREDICTIONS_MAX_AGE
    assert got.until < datetime(2027, 1, 14, 0, tzinfo=UTC)


def test_no_video_under_the_chance_a_post_needs(monkeypatch: pytest.MonkeyPatch) -> None:
    assert told(storm_world(), metro(base=49), monkeypatch) is None


def test_a_video_no_longer_stands_once_a_number_or_a_word_of_it_moved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    s = storm_world()
    before = told(s, metro(), monkeypatch)
    assert same(before, told(s, metro(), monkeypatch)) is None
    # A few schools glow a little less; nothing said changed.
    assert same(before, told(s, metro({9: 59}), monkeypatch)) is None
    assert same(before, told(s, metro(base=61), monkeypatch)) == (
        "Testville area, Indiana has changed"
    )
    warned = dict.fromkeys(METRO, entry(60, alert="blizzard_warning"))
    assert same(before, told(s, {**metro(), **warned}, monkeypatch)) is not None
    assert same(before, None) == "no area is told any more"
    # The range is said when one area is told alone, and only then.
    wider = before.model_copy(update={"places": (before.places[0].model_copy(update={"low": 35}),)})
    assert same(before, wider) == "Testville area, Indiana has changed"
    other = before.places[0].model_copy(update={"slot": "another"})
    two = before.model_copy(update={"places": (*before.places, other)})
    assert same(two, two.model_copy(update={"places": (*wider.places, other)})) is None
    later = before.model_copy(update={"day": date(2027, 1, 15)})
    assert same(later, before) == "it is for another day"


# -- the command ------------------------------------------------------------------------------


def folder(tmp_path: Path, s: Storm, entries: dict[int, Entry | int]) -> Path:
    directory = s.world.directory()
    points = directory.points
    (tmp_path / "meta.json").write_text(
        json.dumps(
            {
                "ids": directory.school_ids,
                "districts": {"ids": directory.district_ids, "names": directory.district_names},
                "generated_on": directory.generated_on,
            }
        )
    )
    (tmp_path / "points.bin").write_bytes(
        encode(points.lon_e6, points.lat_e6, points.district, points.kind, points.district_count)
    )
    predictions, closed = files(s, entries)
    (tmp_path / "predictions.json").write_text(json.dumps(predictions))
    (tmp_path / "closings.json").write_text(json.dumps(closed))
    return tmp_path


def run(at: Path, *more: str, clock: datetime = NOW) -> int:
    return main(["--files", str(at), "--root", str(ROOT), *more], clock=clock)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Storm:
    s = storm_world()
    monkeypatch.setattr(module, "areas", lambda *_: s.world.areas())
    monkeypatch.setattr(module, "anchors", lambda *_: ())
    monkeypatch.setattr(module, "_open", lambda _: None)
    return s


def test_the_command_writes_the_facts_and_later_says_whether_they_stand(
    tmp_path: Path, world: Storm, capsys: pytest.CaptureFixture[str]
) -> None:
    at = folder(tmp_path, world, metro())
    out = tmp_path / "ready.json"
    assert run(at, "--out", str(out)) == 0
    made = Ready.model_validate_json(out.read_bytes())
    assert [one.chance for one in made.places] == [60]
    assert run(at, "--same", str(out)) == 0
    folder(tmp_path, world, metro(base=70))
    assert run(at, "--same", str(out)) == NO_STORY
    assert "has changed" in capsys.readouterr().err


def test_an_old_file_a_calm_evening_and_a_broken_file_make_no_video(
    tmp_path: Path, world: Storm, capsys: pytest.CaptureFixture[str]
) -> None:
    at = folder(tmp_path, world, metro())
    out = tmp_path / "ready.json"
    old = NOW + timedelta(minutes=54)
    assert run(at, "--out", str(out), clock=old) == NO_STORY
    assert not out.exists()
    folder(tmp_path, world, metro(base=49))
    assert run(at, "--out", str(out)) == NO_STORY
    (at / "predictions.json").write_text("{")
    assert run(at, "--out", str(out)) == NO_STORY
    assert not out.exists()
    assert capsys.readouterr().err.count("no video: ") == 3


def test_a_video_is_not_posted_after_its_last_moment(
    tmp_path: Path, world: Storm, capsys: pytest.CaptureFixture[str]
) -> None:
    at = folder(tmp_path, world, metro())
    out = tmp_path / "ready.json"
    assert run(at, "--out", str(out)) == 0
    past = json.loads(out.read_text())
    past["until"] = stamp(NOW - timedelta(minutes=1))
    out.write_text(json.dumps(past))
    assert run(at, "--same", str(out)) == NO_STORY
    assert "too late" in capsys.readouterr().err


def test_no_video_while_the_site_or_its_facts_do_not_show_chances(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "social").mkdir()
    monkeypatch.setattr(module, "site_of", lambda _: "locked")
    assert module._open(tmp_path) == "the site is not open"
    monkeypatch.setattr(module, "site_of", lambda _: "live")
    assert module._open(tmp_path) == "social/facts.md could not be read"
    (tmp_path / "social" / "facts.md").write_bytes((ROOT / "social" / "facts.md").read_bytes())
    monkeypatch.setattr(module, "chances_shown", lambda _: False)
    assert "not LIVE" in (module._open(tmp_path) or "")
    monkeypatch.setattr(module, "chances_shown", lambda _: True)
    monkeypatch.setattr(module, "closings_shown", lambda _: True)
    assert module._open(tmp_path) is None


def test_a_made_up_evening_says_so_and_only_says_it_of_itself(tmp_path: Path, world: Storm) -> None:
    at = folder(tmp_path, world, metro(base=49))
    out = tmp_path / "ready.json"
    # The true evening of these files is too calm to tell; the invented one is not read from them.
    assert run(at, "--out", str(out)) == NO_STORY
    assert run(at, "--made-up", "--out", str(out)) == 0
    made = Ready.model_validate_json(out.read_bytes())
    assert made.made_up
    assert MADE_UP_NOW.date() not in (TODAY, DAY)
    assert made.day == MADE_UP_NOW.astimezone(ZoneInfo("America/New_York")).date() + timedelta(1)
    assert {one.place.rsplit(", ", 1)[1] for one in made.places} <= {
        "Indiana",
        "Michigan",
        "New York",
    }
