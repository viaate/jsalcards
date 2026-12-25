"""A chance render (``snowlight social render --chance``) against the fixture site of
test_render.py on localhost: up to three stories, each with its own picture and card, or none.
Every school, name and chance is SYNTHETIC. Skipped where no Chromium is installed."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from snowlight.directory.points import encode
from snowlight.social import render as render_module
from snowlight.social.cards import Card, CardError, ChanceNote, chance_card
from snowlight.social.chance import DISTRICT_MIN
from snowlight.social.outlook import check_alt
from snowlight.social.post import fresh_chances
from snowlight.social.relay import receive, send
from snowlight.social.render import StormInputs, render
from social.test_render import (  # the fixture site and its server
    LOCK,
    SHOWN,
    Site,
    _png_size,
    chromium,
    served,
    switches,
)

__all__ = ["chromium", "served"]

NOW = datetime(2027, 1, 6, 22, 14, tzinfo=UTC)
"""5:14 PM Eastern, the evening before a school day."""
OPEN = StormInputs("live", (), ())
ZONE = "America/New_York"
CALM = {"state": "forecast", "p_no_school": 0.02, "p_delay": 0.01, "reasons": []}
STATES = {"39": (-83.0, 40.0), "42": (-77.0, 41.0), "54": (-80.5, 38.5), "51": (-78.5, 37.5)}
"""Where each state's district stands (Ohio, Pennsylvania, West Virginia, Virginia)."""


def snow(percent: int) -> dict[str, Any]:
    base = {"alert": "winter_storm_warning", "kind": "class", "points": 58}
    return {
        "state": "forecast",
        "p_no_school": percent / 100,
        "p_delay": 0.01,
        "reasons": [0],
        "why": {"base": base, "snow": 6.0},
    }


def world(  # noqa: PLR0913 - the fixture's parts
    site: Site,
    chances: dict[str, int],
    *,
    schools: int = 24,
    beside: int = 4,
    announced: dict[int, int] | None = None,
    announced_for: str = "2027-01-07",
) -> None:
    """One district of ``schools`` public schools in each state of ``chances``, at that chance
    for tomorrow, and ``beside`` schools of a calm district next to the first."""
    ids: list[str] = []
    lon: list[int] = []
    lat: list[int] = []
    owner: list[int] = []
    districts = [f"{fips}00001" for fips in chances] + [f"{next(iter(chances))}00002"]
    for number, fips in enumerate([*chances, None]):
        code = districts[number]
        x, y = STATES[fips or code[:2]]
        for n in range(schools if fips else beside):
            ids.append(f"{code}{n:05d}")
            lon.append(round((x + 0.012 * (n % 6) + (0 if fips else 0.005)) * 1e6))
            lat.append(round((y + 0.01 * (n // 6) + (0 if fips else 0.005)) * 1e6))
            owner.append(number)
    names = [f"<District {n}> Schools" for n in range(len(districts))]
    site.now = NOW
    site.meta = json.dumps(
        {
            "generated_on": "2026-10-14",
            "ids": ids,
            "districts": {"ids": districts, "names": names},
        }
    ).encode()
    site.points = encode(lon, lat, owner, [0] * len(ids), len(districts))
    site.stamp = {"generated_on": "2026-10-14", "schools": len(ids), "districts": len(districts)}
    site.district = owner
    site.predictions = {
        "schema_version": 1,
        "generated_at": "2027-01-06T22:10:00Z",
        "directory": site.stamp,
        "days": ["2027-01-06", "2027-01-07"],
        "districts": [
            {"district": n, "time_zone": ZONE, "days": [CALM, snow(p) if p else CALM]}
            for n, p in enumerate([*chances.values(), 0])
        ],
    }
    gaps, previous = [], -1
    for school in sorted(announced or {}):
        gaps.append(school - previous - 1)
        previous = school
    site.closings = {
        "schema_version": 1,
        "generated_at": "2027-01-06T22:09:00Z",
        "directory": site.stamp,
        "days": [
            {
                "day": announced_for,
                "gaps": gaps,
                "statuses": [status for _, status in sorted((announced or {}).items())],
            }
        ],
    }


@pytest.fixture
def site(served: tuple[Site, str]) -> tuple[Site, str]:
    world(served[0], {"39": 61})
    return served


def take(
    base: str, out: Path, *, inputs: StormInputs = OPEN, facts: Any = SHOWN, attempts: int = 1
) -> tuple[Any, list[str], bool]:
    """One chance render: what it gave, what it said, and whether it told there is no story."""
    said: list[str] = []
    quiet: list[bool] = []
    taken = render(
        out,
        facts=facts,
        site=base,
        now=lambda: NOW,
        say=said.append,
        attempts=attempts,
        chance=inputs,
        no_story=lambda: quiet.append(True),
    )
    assert not any(LOCK in line for line in said)
    return taken, said, bool(quiet)


def left(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def test_a_story_gets_its_own_picture_card_and_note(site: tuple[Site, str], tmp_path: Path) -> None:
    assert DISTRICT_MIN <= 24
    taken, said, quiet = take(site[1], tmp_path)
    assert taken is not None, said
    assert not quiet
    note = ChanceNote.model_validate_json((tmp_path / "chance-1.json").read_text())
    story, picture = note.story, note.picture
    assert (story.kind, story.chance, story.schools) == ("d", 61, 24)
    assert story.slot == picture.slot == taken.slot == "chance-2027-01-07-d0-39"
    assert (picture.kind, picture.current, picture.lit) == ("chance", True, 0)
    assert "24 schools glow by the chance of a snow day on Thursday, January 7." in picture.shows
    # The note is small: no place of any school travels to the post job.
    assert (picture.seen.spots, picture.seen.marks) == ((), ())
    card = Card.model_validate_json((tmp_path / "snow-chance-1.json").read_text())
    assert (card.post, card.style, card.file) == ("snow-chance", "c", "snow-chance-1.png")
    assert check_alt(card.alt, story) == []
    assert _png_size(tmp_path / "snow-chance-1.png") == (1600, 900)
    assert left(tmp_path) == [
        "chance-1.json",
        "picture.png",
        "snow-chance-1.json",
        "snow-chance-1.png",
    ]


def test_the_cards_reach_the_post_job_whole(site: tuple[Site, str], tmp_path: Path) -> None:
    """From the render's folder over the relay to what the post job reads."""
    world(site[0], {"39": 61, "42": 55, "54": 58, "51": 52}, beside=0)
    folder, out = tmp_path / "render", tmp_path / "taken"
    taken, said, _ = take(site[1], folder)
    assert taken is not None, said
    lines: list[str] = []
    digest = send(folder, lines.append, None)
    receive("\n".join(lines), digest, out)
    found = fresh_chances(out, NOW + timedelta(minutes=6), print)
    # Four states stand at 50% or more; a render makes three, the highest chance first.
    assert [story.chance for story, _ in found] == [61, 58, 55]
    assert [image.slot for _, image in found] == [story.slot for story, _ in found]
    assert len({image.path.read_bytes() for _, image in found}) == 3


def test_schools_that_announced_are_lit_by_the_map_and_named_in_the_alt_text(
    site: tuple[Site, str], tmp_path: Path
) -> None:
    """The site lights them itself; the card draws them over the soft lights."""
    world(site[0], {"39": 61}, announced={25: 0})
    taken, said, _ = take(site[1], tmp_path)
    assert taken is not None, said
    assert taken.lit == 1
    card = Card.model_validate_json((tmp_path / "snow-chance-1.json").read_text())
    assert "already announced" in card.alt


def test_a_closing_of_today_still_on_the_map_leaves_no_story(
    site: tuple[Site, str], tmp_path: Path
) -> None:
    world(site[0], {"39": 61}, announced={25: 0}, announced_for="2027-01-06")
    assert site[0].predictions is not None
    # The calm district beside it is on the Pacific clock: 2:14 PM, its map day is today.
    site[0].predictions["districts"][1]["time_zone"] = "America/Los_Angeles"
    taken, said, quiet = take(site[1], tmp_path, attempts=2)
    assert (taken, quiet) == (None, True), said
    assert any("still lights a school for another day" in line for line in said)
    assert "social: no chance story has a true picture now" in "\n".join(said)
    assert left(tmp_path) == []


@pytest.mark.parametrize(
    ("inputs", "facts", "why"),
    [
        (StormInputs("locked", (), ()), SHOWN, "the site is not open"),
        (StormInputs(None, (), ()), SHOWN, "the site is not open"),
        (OPEN, switches("TESTING", "LIVE"), "not LIVE"),
        (OPEN, switches("LIVE", "COMING"), "not LIVE"),
    ],
)
def test_no_story_while_locked_or_not_live(
    site: tuple[Site, str], tmp_path: Path, inputs: StormInputs, facts: Any, why: str
) -> None:
    for stale in ("chance-1.json", "snow-chance-1.png", "snow-chance-3.json", "story-1.json"):
        (tmp_path / stale).write_text("{}")  # from an earlier render
    taken, said, quiet = take(site[1], tmp_path, inputs=inputs, facts=facts)
    assert (taken, quiet) == (None, True)
    assert why in "\n".join(said)
    assert left(tmp_path) == []
    assert site[0].requests == [] or "/data/schools/points.0a1b2c.bin" not in site[0].requests


def test_a_calm_evening_tells_no_story(site: tuple[Site, str], tmp_path: Path) -> None:
    world(site[0], {"39": 49})
    taken, said, quiet = take(site[1], tmp_path)
    assert (taken, quiet) == (None, True)
    assert "no area stands at a high chance of a snow day now" in "\n".join(said)
    assert left(tmp_path) == []


def test_one_storys_failed_card_never_stops_the_next(
    site: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world(site[0], {"39": 61, "42": 55}, beside=0)

    def fails_first(
        browser: Any, taken: Any, told: Any, number: int, *rest: Any, **more: Any
    ) -> Card:
        card = chance_card(browser, taken, told, number, *rest, **more)
        if number == 1:
            raise CardError("SYNTHETIC")
        return card

    monkeypatch.setattr(render_module, "chance_card", fails_first)
    taken, said, quiet = take(site[1], tmp_path)
    assert taken is not None
    assert not quiet
    assert taken.slot == "chance-2027-01-07-d1-42"
    assert "::warning::social: chance-2027-01-07-d0-39 failed" in "\n".join(said)
    assert left(tmp_path) == [
        "chance-2.json",
        "picture.png",
        "snow-chance-2.json",
        "snow-chance-2.png",
    ]


def test_a_map_that_opened_elsewhere_makes_no_card_and_is_no_quiet_map(
    site: tuple[Site, str], tmp_path: Path
) -> None:
    """The card draws each light by the view asked, so a view the site moved is no picture; the
    second try comes since the first made no card."""
    site[0].lng_offset = 0.5
    taken, said, quiet = take(site[1], tmp_path, attempts=2)
    assert (taken, quiet) == (None, False)
    assert sum("did not open at the center asked" in line for line in said) == 2
    assert "::warning::social: chance try 2 made no card" in said
    assert left(tmp_path) in ([], ["picture.png"])


def test_the_maps_town_names_come_to_the_card_as_the_map_writes_them(
    site: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    layout = {
        "text-size": 14, "text-font": ["Geist Map Medium"], "text-offset": [0, -1],
        "text-letter-spacing": 0.02, "text-line-height": 1.15, "text-max-width": 7,
    }  # fmt: skip

    def named(layer: str, text: str, at: tuple[int, int], **more: Any) -> dict[str, Any]:
        return {
            "layer": {
                "id": layer,
                "layout": {**layout, "text-field": text, **more},
                "paint": {"text-color": "rgba(163,163,163,1)"},
            },
            "geometry": {"type": "Point", "coordinates": at},
        }

    site[0].layers = [
        {"id": "cities", "type": "symbol", "source": "us-cities", "layout": {}},
        {"id": "towns", "type": "symbol", "source": "base", "source-layer": "place", "layout": {}},
        {"id": "states", "type": "symbol", "source": "base", "source-layer": "place",
         "layout": {"text-transform": "uppercase"}},
        {"id": "roads", "type": "symbol", "source": "base", "source-layer": "road", "layout": {}},
        {"id": "school-marks", "type": "circle", "source": "schools"},
        {"id": "water", "type": "fill", "source": "base"},
    ]  # fmt: skip
    site[0].names = [
        named("cities", "<Town>", (900, 300)),
        named("cities", "<Town>", (900, 300)),  # the same name of the next tile
        named("towns", "<Old Bridge> Township", (1000, 500)),
        named("towns", "<Upper>-<Lower>", (1200, 500)),
        named("states", "OHIO", (700, 100)),
        named("roads", "<Main Street>", (800, 100)),
    ]
    seen: list[Any] = []

    def keeps(browser: Any, taken: Any, told: Any, *rest: Any, **more: Any) -> Card:
        seen.append(told)
        return chance_card(browser, taken, told, *rest, **more)

    monkeypatch.setattr(render_module, "chance_card", keeps)
    evaluated: list[str] = []
    settle = render_module.Attempt.settle

    def settles(self: Any, page: Any) -> None:
        settle(self, page)
        evaluated.extend(page.evaluate("() => window.snowlightMap.hidden"))

    monkeypatch.setattr(render_module.Attempt, "settle", settles)
    taken, said, _ = take(site[1], tmp_path)
    assert taken is not None, said
    (told,) = seen
    assert [(name.lines, name.x, name.y) for name in told.names] == [
        (("<Town>",), 900, 286),
        (("<Old Bridge>", "Township"), 1000, 486),
        (("<Upper>-", "<Lower>"), 1200, 486),
    ]
    assert {(name.size, name.spacing, name.leading) for name in told.names} == {(14, 0.02, 1.15)}
    assert {name.color for name in told.names} == {"rgba(163,163,163,1)"}
    # Close up the site's own white school marks are off, and only those.
    assert set(evaluated) == {"school-marks visibility none"}
    assert len(told.drawn.others) == 4
