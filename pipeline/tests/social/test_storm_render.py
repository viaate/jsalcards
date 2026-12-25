"""A storm render (``snowlight social render --storm``) against the fixture site of
test_render.py on localhost: up to three stories of different states, each with its own picture
and card. Every school, name and closing is SYNTHETIC. Skipped where no Chromium is
installed."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from snowlight.directory.points import encode
from snowlight.social import render as render_module
from snowlight.social.cards import Card, CardError, StormNote, storm_card
from snowlight.social.picture import FRESH
from snowlight.social.post import fresh_storms
from snowlight.social.relay import receive, send
from snowlight.social.render import MORE_FOR, StormInputs, render
from snowlight.social.report import check_alt
from social.test_render import (  # the fixture site and its server
    LOCK,
    SHOWN,
    Site,
    _png_size,
    chromium,
    served,
)

__all__ = ["chromium", "served"]

NOW = datetime(2026, 12, 10, 12, 10, tzinfo=UTC)
"""7:10 AM Eastern, inside the morning window."""
OPEN = StormInputs("live", (), ())
PLACES = {"39": (-83.0, 40.0), "42": (-77.0, 41.0), "54": (-80.5, 38.5), "51": (-78.5, 37.5)}
"""Where each state's district stands (Ohio, Pennsylvania, West Virginia, Virginia)."""


def world(site: Site, closed: dict[str, int], *, step: float = 0.012, split: int = 1) -> None:
    """So many public schools in each state of ``closed``, every one closed, in ``split`` districts
    of the same size."""
    ids: list[str] = []
    lon: list[int] = []
    lat: list[int] = []
    owner: list[int] = []
    for number, (fips, count) in enumerate(closed.items()):
        x, y = PLACES[fips]
        for n in range(count):
            one = n * split // count
            ids.append(f"{fips}{one + 1:05d}{n:05d}")
            lon.append(round((x + step * (n % 40)) * 1e6))
            lat.append(round((y + step * (n // 40)) * 1e6))
            owner.append(number * split + one)
    districts = [f"{fips}{one + 1:05d}" for fips in closed for one in range(split)]
    site.now = NOW
    site.stamp = {"generated_on": "2026-10-14", "schools": len(ids), "districts": len(districts)}
    names = [f"<District {n}> Schools" for n in range(len(districts))]
    site.meta = json.dumps(
        {"generated_on": "2026-10-14", "ids": ids, "districts": {"ids": districts, "names": names}}
    ).encode()
    site.points = encode(lon, lat, owner, [0] * len(ids), len(districts))
    site.district = owner
    site.predictions = {
        "schema_version": 1,
        "generated_at": "2026-12-10T12:00:00Z",
        "directory": site.stamp,
        "days": ["2026-12-10", "2026-12-11"],
        "districts": [
            {"district": n, "time_zone": "America/New_York", "days": [{"state": "no_threat"}] * 2}
            for n in range(len(districts))
        ],
    }
    site.closings = {
        "generated_at": "2026-12-10T12:05:00Z",
        "directory": site.stamp,
        "days": [{"day": "2026-12-10", "gaps": [0] * len(ids), "statuses": [0] * len(ids)}],
    }


class Clock:
    """The run's clock, moved on by hand."""

    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime:
        return self.now


def take(
    base: str, out: Path, *, attempts: int = 1, now: Any = lambda: NOW
) -> tuple[Any, list[str], bool]:
    """One storm render: what it gave, what it said, and whether it told there is no story."""
    said: list[str] = []
    quiet: list[bool] = []
    taken = render(
        out,
        facts=SHOWN,
        site=base,
        now=now,
        say=said.append,
        attempts=attempts,
        storm=OPEN,
        no_story=lambda: quiet.append(True),
    )
    assert not any(LOCK in line for line in said)
    return taken, said, bool(quiet)


def left(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def files(*numbers: int) -> list[str]:
    """What a render leaves for the stories of ``numbers``, beside the last map picture."""
    made = [name for n in numbers for name in (f"storm-{n}.json", f"storm-{n}.png")]
    return ["picture.png", *made, *(f"story-{n}.json" for n in numbers)]


def carried(folder: Path, out: Path, now: datetime = NOW) -> list[tuple[Any, Any]]:
    """The stories the post job reads from a render's folder, over the relay."""
    lines: list[str] = []
    digest = send(folder, lines.append, None)
    receive("\n".join(lines), digest, out)
    return list(fresh_storms(out, now, print, chances=False))


def test_each_state_gets_its_own_picture_and_card_and_reaches_the_post_job(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """Four states hold a story; a render makes three cards, the most schools first."""
    site, base = served
    world(site, {"39": 24, "42": 12, "54": 18, "51": 11})
    folder = tmp_path / "render"
    taken, said, quiet = take(base, folder)
    assert taken is not None, said
    assert not quiet
    assert left(folder) == files(1, 2, 3)
    found = carried(folder, tmp_path / "taken", NOW + timedelta(minutes=6))
    assert [(story.state, story.closed) for story, _ in found] == [
        ("Ohio", 24),
        ("West Virginia", 18),
        ("Pennsylvania", 12),
    ]
    assert taken.slot == found[0][0].slot == "storm-2026-12-10-m-d0-39"
    assert len({image.path.read_bytes() for _, image in found}) == 3
    for number, (story, image) in enumerate(found, start=1):
        assert image.slot == story.slot
        note = StormNote.model_validate_json((folder / f"story-{number}.json").read_text())
        assert (note.story, note.picture.slot) == (story, story.slot)
        assert (note.picture.seen.spots, note.picture.seen.marks) == ((), ())
        assert f"zoomed to the closed schools of {story.where}" in note.picture.shows
        card = Card.model_validate_json((folder / f"storm-{number}.json").read_text())
        assert (card.post, card.file) == ("storm", f"storm-{number}.png")
        assert check_alt(card.alt, story) == []
        assert _png_size(folder / card.file) == (1600, 900)


def test_a_whole_states_story_reaches_the_post_job(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """Its card lights over a thousand schools; no place of any travels, so the note is small
    enough for the relay. They are of four districts: one that holds them all is told by its own
    name."""
    site, base = served
    world(site, {"39": 1200}, step=0.03, split=4)
    folder = tmp_path / "render"
    taken, said, _ = take(base, folder)
    assert taken is not None, said
    assert len(taken.seen.marks) == 1200
    assert (folder / "story-1.json").stat().st_size < 8 * 1024
    ((story, image),) = carried(folder, tmp_path / "taken")
    assert (story.kind, story.where, story.closed) == ("w", "Ohio", 1200)
    assert image.slot == story.slot


def test_one_storys_failed_card_never_stops_the_next(
    served: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site, base = served
    world(site, {"39": 24, "42": 12})
    tried: list[int] = []

    def fails_first(
        browser: Any, taken: Any, story: Any, number: int, *rest: Any, **more: Any
    ) -> Card:
        tried.append(number)
        card = storm_card(browser, taken, story, number, *rest, **more)
        if number == 1:
            raise CardError("SYNTHETIC")
        return card

    monkeypatch.setattr(render_module, "storm_card", fails_first)
    taken, said, quiet = take(base, tmp_path, attempts=2)
    assert taken is not None
    assert not quiet
    # Its card is tried twice, then the next story's; no second try of the whole render.
    assert tried == [1, 1, 2]
    assert taken.slot == "storm-2026-12-10-m-d1-42"
    assert "::warning::social: storm-2026-12-10-m-d0-39 failed" in "\n".join(said)
    assert left(tmp_path) == files(2)


def test_every_storys_failure_leaves_no_card_and_is_no_quiet_map(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """The site opens each view somewhere else, so each card would mark the wrong places."""
    site, base = served
    world(site, {"39": 24, "42": 12})
    site.lng_offset = 0.5
    taken, said, quiet = take(base, tmp_path, attempts=2)
    assert (taken, quiet) == (None, False)
    assert sum("did not open at the center asked" in line for line in said) == 4
    assert "::warning::social: storm try 2 made no card" in said
    assert left(tmp_path) in ([], ["picture.png"])


def test_no_further_story_starts_once_a_card_is_made_and_time_runs_on(
    served: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The first card must still find its closings current at the post job; a run with no card
    yet goes on."""
    site, base = served
    world(site, {"39": 24, "42": 12, "54": 18})
    clock = Clock()

    def slow(browser: Any, taken: Any, story: Any, number: int, *rest: Any, **more: Any) -> Card:
        clock.now += MORE_FOR + timedelta(seconds=1)
        if number in failing:
            raise CardError("SYNTHETIC")
        return storm_card(browser, taken, story, number, *rest, **more)

    monkeypatch.setattr(render_module, "storm_card", slow)
    assert MORE_FOR * 2 < FRESH
    failing: tuple[int, ...] = ()
    taken, said, _ = take(base, tmp_path / "a", now=clock)
    assert taken is not None, said
    assert left(tmp_path / "a") == files(1)
    assert "social: no time left for storm-2026-12-10-m-d2-54: no card" in said
    assert "social: no time left for storm-2026-12-10-m-d1-42: no card" in said
    clock.now, failing = NOW, (1,)
    taken, said, _ = take(base, tmp_path / "b", now=clock)
    assert taken is not None, said
    assert left(tmp_path / "b") == files(2)
