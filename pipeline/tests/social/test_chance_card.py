"""A chance post's card (snowlight.social.cards.chance_card): the stamp with the post's own
place, number, day and time, and each school of the story a soft light by its chance. Every
chance here is SYNTHETIC, over real place names; the maps are drawn by the tests. The pictures
are taken in the pre-installed headless Chromium (skipped where none is installed)."""

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import numpy.typing as npt
import pytest
from playwright.sync_api import Browser, Page, sync_playwright
from playwright.sync_api import Error as PlaywrightError
from pydantic import ValidationError

from snowlight.social.cards import (
    MAX_BYTES,
    Card,
    CardError,
    ChanceNote,
    Chances,
    Name,
    chance_alt,
    chance_card,
    chance_slots,
    compose,
    lay,
    rgb_of,
)
from snowlight.social.chance import ChanceStory
from snowlight.social.outlook import alt_text, check_alt, write
from snowlight.social.picture import ChancePicture, Counts, Picture, Seen, Taken
from social.test_cards import SPECK, canvas, png, switches
from social.test_outlook import AT, FORT_WAYNE, LOUISVILLE, NEW_YORK, district, story

SHOWN = switches("LIVE", "LIVE")
SEEN = Seen(lit=0, closings_at=AT, closings_read=True)
GRAY = (165, 165, 165)

type Lights = list[tuple[int, int, int]]


def lit(count: int = 120, chance: int = 59) -> Lights:
    """``count`` schools apart from each other, right of the stamp."""
    return [(860 + 45 * (k % 15), 120 + 60 * (k // 15), chance) for k in range(count)]


def drawn(
    lights: Lights,
    *,
    others: list[tuple[int, int]] | None = None,
    marks: Lights | None = None,
) -> ChancePicture:
    marks = marks or []
    seen = SEEN.model_copy(
        update={
            "marks": tuple(marks),
            "spots": tuple((x, y) for x, y, _ in marks),
            "in_view": Counts(closed=len(marks), delayed=0, remote=0, early_dismissal=0)
            if marks
            else None,
            "lit": len(marks),
        }
    )
    picture = Picture(
        "chance",
        "?at=41.0793,-85.1394,8.60",
        "SYNTHETIC picture of the chance of each school of the area",
        datetime(2027, 1, 6, 22, 14, tzinfo=UTC),
        True,
        len(marks),
        seen,
    )
    return ChancePicture(picture, tuple(lights), tuple(others or []))


def taken(told: Chances, *, slot: str | None = None) -> Taken:
    picture = told.drawn.picture
    return Taken(
        kind=picture.kind,
        query=picture.query,
        shows=picture.shows,
        taken_at=picture.taken_at,
        current=picture.current,
        lit=picture.lit,
        seen=picture.seen,
        file="picture.png",
        slot=slot or told.story.slot,
    )


def chances(
    one: ChanceStory = FORT_WAYNE,
    lights: Lights | None = None,
    *,
    names: tuple[Name, ...] = (),
    others: list[tuple[int, int]] | None = None,
    marks: Lights | None = None,
) -> Chances:
    return Chances(one, drawn(lights or lit(), others=others, marks=marks), names)


def name(text: str, x: float, y: float, size: float = 15.0) -> Name:
    return Name(lines=tuple(text.split("\n")), x=x, y=y, size=size, spacing=0.02, leading=1.15)


# -- what the card is made from --------------------------------------------------------------


def test_the_cards_words_are_the_posts() -> None:
    told = chances()
    slots = chance_slots(taken(told), told, "left")
    assert slots["place"] == "Fort Wayne area, Indiana"
    assert slots["odds"] == {
        "chance": 59,
        "words": ["chance of", "a snow day"],
        "when": ["Tomorrow (Thu, Jan 7)", "Our estimate at 5:10 PM ET"],
        "key": True,
    }
    ice = chances(LOUISVILLE)
    odds = chance_slots(taken(ice), ice, "left")["odds"]
    assert isinstance(odds, dict)
    assert odds["words"] == ["chance of", "no school"]


def test_a_districts_card_explains_no_lights_since_its_schools_share_one_chance() -> None:
    told = chances(district(), lit(42, 61))
    odds = chance_slots(taken(told), told, "left")["odds"]
    assert isinstance(odds, dict)
    assert odds["key"] is False


def test_the_alt_text_is_the_storys_and_names_announced_schools_only_when_shown() -> None:
    plain, some = chances(), chances(marks=[(1300, 700, 0)])
    assert chance_alt(taken(plain), plain.story) == alt_text(FORT_WAYNE, announced=False)
    assert chance_alt(taken(some), some.story) == alt_text(FORT_WAYNE, announced=True)
    for told in (plain, some):
        assert check_alt(chance_alt(taken(told), told.story), FORT_WAYNE) == []


def test_the_note_holds_the_story_and_the_picture_and_nothing_else() -> None:
    told = chances()
    note = ChanceNote(story=told.story, picture=taken(told))
    back = json.loads(note.model_dump_json())
    assert ChanceNote.model_validate(back) == note
    with pytest.raises(ValidationError):
        ChanceNote.model_validate(back | {"text": "SYNTHETIC"})


# -- the pictures ----------------------------------------------------------------------------


@pytest.fixture(scope="module")
def browser() -> Iterator[Browser]:
    try:
        with sync_playwright() as playwright:
            launched = playwright.chromium.launch()
            yield launched
            launched.close()
    except PlaywrightError:
        pytest.skip("no Chromium is installed here")


@pytest.fixture
def page(browser: Browser) -> Iterator[Page]:
    context = browser.new_context(viewport={"width": 1600, "height": 900})
    yield context.new_page()
    context.close()


@pytest.fixture(scope="module")
def dark(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """A bare dark map."""
    path = tmp_path_factory.mktemp("maps") / "dark.png"
    path.write_bytes(png(canvas()))
    return path


def shot(page: Page, told: Chances, path: Path) -> tuple[npt.NDArray[np.uint8], str]:
    """The laid card's pixels and its words."""
    image, words = lay(
        page, "c-left", taken(told), "snow-chance", path, fallback=False, say=print, story=told
    )
    assert len(image) < MAX_BYTES
    return rgb_of(page, image), words


@pytest.mark.parametrize("anchor", ["left", "right"])
@pytest.mark.parametrize(
    ("one", "shown"),
    [
        (
            FORT_WAYNE,
            ["Fort Wayne area, Indiana", "59", "%", "chance of", "a snow day",
             "Tomorrow (Thu, Jan 7)", "Our estimate at 5:10 PM ET", "30%", "70%",
             "chance by school"],
        ),
        (LOUISVILLE, ["Louisville area, Kentucky", "58", "chance of", "no school"]),
        (story(numbers=(88, 88, 88)), ["Fort Wayne area, Indiana", "88", "a snow day"]),
        (NEW_YORK, ["New York State", "60", "a snow day"]),
        (
            district("Rosemount-Apple Valley-Eagan", "#Rosemount", 39, city="Minneapolis",
                     state="Minnesota"),
            ["Rosemount-Apple Valley-Eagan schools, Minnesota", "61",
             "Our estimate at 4:10 PM CT"],
        ),
    ],
)  # fmt: skip
def test_the_card_says_the_posts_place_number_and_day(
    page: Page, dark: Path, one: ChanceStory, shown: list[str], anchor: str
) -> None:
    """:func:`lay` also refuses a word outside the 64 px margin or cut off."""
    told = chances(one, [(800, 700, one.chance)] * one.schools)
    _, words = lay(
        page, f"c-{anchor}", taken(told), "snow-chance", dark, fallback=False,  # type: ignore[arg-type]
        say=print, story=told,
    )  # fmt: skip
    for each in shown:
        assert each in " ".join(words.split()), (each, words)
    assert ("chance by school" in words) is (one.kind != "d")
    beside = page.evaluate("() => document.getElementById('news-word').offsetHeight")
    assert beside == 2 * 62, "two lines beside the number, none of them broken"
    assert one.place in write(one).split("\n")[0]
    for never in ("closed", "will", "likely", "@", "up to"):
        assert never not in words


def test_a_light_is_as_bright_as_its_chance_and_two_never_add_up(page: Page, dark: Path) -> None:
    lights = [(900, 200, 10), (1000, 200, 30), (1100, 200, 50), (1200, 200, 70), (1300, 200, 95)]
    rgb, _ = shot(page, chances(lights=lights + lit(115)[60:]), dark)
    blue = [int(rgb[y, x, 2]) for x, y, _ in lights]
    assert blue == sorted(blue)
    # strength at the center: a tenth and the chance, of the light's own blue
    for (x, y, chance), value in zip(lights, blue, strict=True):
        assert value == pytest.approx(255 * min(1, 0.1 + chance / 100), abs=4), (x, y)
        assert int(rgb[y, x, 2]) > int(rgb[y, x, 0]), "blue, never a closing's white center"
    alone, _ = shot(page, chances(lights=[(1000, 400, 60), *lit(119)[60:]]), dark)
    heap = [(1000 + dx, 400 + dy, 60) for dx in range(-4, 5) for dy in range(-4, 5)]
    many, _ = shot(page, chances(lights=[*heap, *lit(100)[61:]]), dark)
    assert int(many[400, 1000, 2]) == int(alone[400, 1000, 2])
    mixed, _ = shot(page, chances(lights=[(1000, 400, 60), (1000, 400, 20), *lit(118)[60:]]), dark)
    assert int(mixed[400, 1000, 2]) == int(alone[400, 1000, 2]), "the brighter one shows"


def test_the_row_of_two_lights_draws_them_as_the_map_does(page: Page, dark: Path) -> None:
    lights = [(1000, 400, 30), (1100, 400, 70), *lit(118)[60:]]
    rgb, _ = shot(page, chances(lights=lights), dark)
    spots = page.evaluate(
        "() => [...document.querySelectorAll('#key canvas')].map((c) => {"
        " const r = c.getBoundingClientRect(); return [r.left + 28.5, r.top + 28.5]; })"
    )
    assert len(spots) == 2
    for (x, y), (mx, my, _) in zip(spots, lights[:2], strict=True):
        assert abs(int(rgb[int(y), int(x), 2]) - int(rgb[my, mx, 2])) <= 8


def test_a_school_that_already_announced_outshines_every_chance(page: Page, dark: Path) -> None:
    """Its white center and its glow lie over the soft lights, whatever stands around it."""
    marks = [(1000, 400, 0), (1200, 400, 1)]
    near = [(1000 + dx, 400, 95) for dx in (-12, 12)] + [(1200 + dx, 400, 95) for dx in (-12, 12)]
    rgb, _ = shot(page, chances(lights=[*near, *lit(112)[60:]], marks=marks), dark)
    assert int(rgb[400, 1000].min()) > 235, "a white center"
    for x, _, _ in near[:2]:
        assert int(rgb[400, x].min()) < 235
    red, _, blue = (int(value) for value in rgb[400 + 8, 1200])
    assert red > blue, "a delay is amber"


def test_a_name_under_a_light_is_written_again_in_white_and_no_other(
    page: Page, dark: Path
) -> None:
    names = (
        name("Fort Wayne", 1000, 400),
        name("Old Bridge\nTownship", 1200, 400),
        name("Lima", 1450, 650),
    )
    lights = [(1000 + dx, 400, 60) for dx in (-30, 0, 30)] + [(1200, 408, 60)]
    quiet, _ = shot(page, chances(lights=[*lights, *lit(116)[90:100]]), dark)
    rgb, _ = shot(page, chances(lights=[*lights, *lit(116)[90:100]], names=names), dark)

    def white(image: npt.NDArray[np.uint8], x: int, y: int) -> int:
        around = image[y - 22 : y + 23, x - 50 : x + 51]
        return int((around.min(axis=2) > 200).sum())

    assert white(quiet, 1000, 400) == 0
    assert white(rgb, 1000, 400) > 60
    assert white(rgb, 1200, 400) > 60
    lines = np.flatnonzero((rgb[370:430, 1150:1250].min(axis=2) > 200).any(axis=1))
    assert lines.max() - lines.min() > 18, "two lines"
    assert np.array_equal(rgb[600:700, 1400:1500], quiet[600:700, 1400:1500]), "Lima stays"


def test_close_up_the_other_schools_are_small_and_gray(page: Page, tmp_path: Path) -> None:
    """The site's own white marks show through neither a light nor a school outside the story."""
    others = [(1000 + 25 * k, 500) for k in range(20)]
    lights = [(1000 + 25 * k, 300, 61) for k in range(20)]
    white = canvas()
    for x, y in [*others, *((x, y) for x, y, _ in lights)]:
        white[y - 2 : y + 3, x - 2 : x + 3] = 255
    path = tmp_path / "close.png"
    path.write_bytes(png(white))
    one = district(schools=20)
    rgb, _ = shot(page, chances(one, lights, others=others), path)
    for x, y in others:
        around = rgb[y - 6 : y + 7, x - 6 : x + 7]
        assert int(around.max()) <= max(GRAY) + 2
        assert int(around.max()) > 120
    for x, y, _ in lights:
        assert int(rgb[y - 6 : y + 7, x - 6 : x + 7, 0].max()) < 140, "no white center"


@pytest.mark.parametrize("count", [39, 1500])
def test_the_lights_show_at_a_phones_size(page: Page, dark: Path, count: int) -> None:
    lights = [(800 + 37 * k % 720, 60 + 53 * k % 640, 61) for k in range(count)]
    one = story(schools=count)
    rgb, _ = shot(page, chances(one, lights), dark)
    for x, y, _ in lights[:12]:
        if count > 100 and x < 830:
            continue
        around = rgb[y - 10 : y + 11, x - 10 : x + 11, 2]
        assert int((around > 100).sum()) >= 30


# -- the card's own guards -------------------------------------------------------------------


def test_a_chance_card_is_written_with_its_number_and_note(
    browser: Browser, dark: Path, tmp_path: Path
) -> None:
    told = chances()
    card = chance_card(
        browser, taken(told), told, 2, dark, tmp_path, facts=SHOWN, say=print
    )  # fmt: skip
    assert (card.post, card.file, card.fallback) == ("snow-chance", "snow-chance-2.png", False)
    assert card.alt == alt_text(FORT_WAYNE, announced=False)
    written = Card.model_validate_json((tmp_path / "snow-chance-2.json").read_text())
    assert written == card
    assert (tmp_path / "snow-chance-2.png").stat().st_size < MAX_BYTES
    assert {path.name for path in tmp_path.iterdir()} == {
        "snow-chance-2.png",
        "snow-chance-2.json",
    }


def test_no_card_without_the_facts_or_of_another_picture(
    browser: Browser, dark: Path, tmp_path: Path
) -> None:
    told = chances()

    def card(facts: object = SHOWN, one: Chances = told, note: Taken | None = None) -> None:
        chance_card(
            browser, note or taken(one), one, 1, dark, tmp_path,
            facts=facts, say=print,  # type: ignore[arg-type]
        )  # fmt: skip

    for facts in (switches("TESTING", "LIVE"), switches("LIVE", "COMING")):
        with pytest.raises(CardError, match="needs chances and closings LIVE"):
            card(facts)
    with pytest.raises(CardError, match="not the story's"):
        card(note=taken(told, slot=LOUISVILLE.slot))
    with pytest.raises(CardError, match="not the story's"):
        card(note=taken(told).model_copy(update={"kind": "closings"}))
    small = chances(district(schools=39), lit(38, 61))
    with pytest.raises(CardError, match="shows 38 of the story's 39 schools"):
        card(one=small)
    for post, one in (("storm", told), ("dev-log", told), ("snow-chance", None)):
        with pytest.raises(CardError, match="goes with its story"):
            compose(
                browser, taken(told), dark, post, tmp_path,  # type: ignore[arg-type]
                facts=SHOWN, say=print, story=one,
            )  # fmt: skip
    assert list(tmp_path.iterdir()) == []


def test_a_small_storys_card_hides_none_of_its_schools(browser: Browser, tmp_path: Path) -> None:
    """Under 40 schools: one under the stamp's words, in its shade or in the logo's leaves no
    card; clear of them there is one."""
    map_png = tmp_path / "map.png"
    specks = canvas()
    specks[::37, ::41] = SPECK
    map_png.write_bytes(png(specks))
    one = district(schools=20)
    rows = [(800 + 30 * k, 300, 61) for k in range(19)]

    def card(last: tuple[int, int, int]) -> Card:
        told = chances(one, [*rows, last])
        return chance_card(browser, taken(told), told, 1, map_png, tmp_path, facts=SHOWN, say=print)

    assert card((1505, 635, 61)).why.startswith("c-left is the first style that fits")
    rows[1] = (1400, 250, 61)  # under the stamp on the right, so only the left can fit
    for hidden in ((300, 200, 61), (300, 60, 61), (1400, 740, 61)):
        with pytest.raises(CardError, match="no style fits"):
            card(hidden)
