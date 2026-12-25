"""The chance posts' words (snowlight.social.outlook): the one layout, its tags, the fit, the
check and the card's alt text. Stories here are SYNTHETIC: real place names or <placeholder>
ones, every chance made up; the fit loop runs over the real place words of the map's files
(web/public/geo)."""

import re
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from snowlight.social import outlook
from snowlight.social.chance import ChanceStory, District
from snowlight.social.outlook import HARD, alt_text, check, check_alt, hashtags, write, x_weight
from snowlight.social.report import NoFitError
from snowlight.social.rules import emoji_count
from snowlight.social.storm import (
    DC,
    FIPS_OF,
    anchors,
    cities_of,
    state_shapes,
    tag,
    tags_of,
)

ROOT = Path(__file__).resolve().parents[3]
DAY = date(2027, 1, 7)
AT = datetime(2027, 1, 6, 22, 10, tzinfo=UTC)
"""5:10 PM Eastern, 4:10 PM Central."""

type Names = tuple[tuple[str, int], ...]


def story(  # noqa: PLR0913 - a story's parts
    kind: str = "m",
    city: str | None = "Fort Wayne",
    state: str = "Indiana",
    numbers: tuple[int, int, int] = (59, 58, 66),
    named: Names = (),
    *,
    fips: tuple[str, ...] = (),
    tags: tuple[str, ...] = (),
    weather: str = "snow",
    schools: int = 120,
    own: str = "",
    announced: int = 0,
    zone: str = "America/New_York",
) -> ChanceStory:
    codes = fips or (FIPS_OF[state],)
    middle, low, high = numbers
    return ChanceStory.model_validate(
        {
            "kind": kind,
            "slot": f"chance-{DAY}-{kind}5-{'.'.join(codes)}",
            "day": DAY,
            "zone": zone,
            "city": city,
            "state": state,
            "tags": tags or tuple(tag(code) for code in codes),
            "fips": codes,
            "chance": middle,
            "low": low,
            "high": high,
            "schools": schools,
            "announced": announced,
            "weather": weather,
            "named": [
                {"name": name, "chance": chance, "schools": 20, "tag": own}
                for name, chance in named
            ],
            "predictions_at": AT,
            "closings_at": AT,
        }
    )


def district(  # noqa: PLR0913 - a story's parts
    name: str = "Rockford",
    own: str = "#Rockford",
    schools: int = 42,
    *,
    city: str | None = "Rockford",
    state: str = "Illinois",
    zone: str = "America/Chicago",
) -> ChanceStory:
    return story("d", city, state, (61, 61, 61), ((name, 61),), schools=schools, own=own, zone=zone)


FORT_WAYNE = story(
    named=(("Fort Wayne", 58), ("East Allen County", 61), ("Northwest Allen County", 66))
)
LOUISVILLE = story(
    "m",
    "Louisville",
    "Kentucky",
    (58, 57, 63),
    (("Jefferson County", 58), ("Bullitt County", 57), ("Oldham County", 59)),
    fips=("18", "21"),
    tags=("#KYwx", "#INwx"),
    weather="mix",
)
NEW_YORK = story(
    "s",
    None,
    "New York",
    (60, 33, 64),
    (("New York City", 33), ("Buffalo City", 60), ("Rochester City", 62)),
)
LONG = district(
    "Rosemount-Apple Valley-Eagan",
    "#RosemountAppleValleyEagan",
    39,
    city="Minneapolis",
    state="Minnesota",
)

APPROVED: list[tuple[ChanceStory, str]] = [
    (
        FORT_WAYNE,
        "Fort Wayne area, Indiana: 59% chance of a snow day tomorrow\n\n"
        "• Most schools: 58% to 66%\n"
        "• Fort Wayne 58%, East Allen County 61%, Northwest Allen County 66%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#INwx #FortWayne #SnowDay",
    ),
    (
        story(
            "m",
            "Chicago",
            "Illinois",
            (61, 52, 63),
            (("Chicago", 61), ("Naperville", 51), ("Evanston", 65)),
            zone="America/Chicago",
        ),
        "Chicago area, Illinois: 61% chance of a snow day tomorrow\n\n"
        "• Most schools: 52% to 63%\n"
        "• Chicago 61%, Naperville 51%, Evanston 65%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 4:10 PM CT\n"
        "Map: snowlightmap.com\n"
        "#ILwx #Chicago #SnowDay",
    ),
    (
        story(
            "s",
            None,
            "Massachusetts",
            (58, 48, 69),
            (("Boston", 58), ("Springfield", 66), ("Worcester", 65)),
        ),
        "Massachusetts: 58% chance of a snow day tomorrow\n\n"
        "• Most public schools: 48% to 69%\n"
        "• Boston 58%, Springfield 66%, Worcester 65%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#MAwx #Massachusetts #SnowDay",
    ),
    (
        district(),
        "Rockford schools, Illinois: 61% chance of a snow day tomorrow\n\n"
        "• Same chance for all 42 schools\n\n"
        "For Thu, Jan 7. The district decides.\n"
        "Our estimate at 4:10 PM CT\n"
        "Map: snowlightmap.com\n"
        "#ILwx #Rockford #SnowDay",
    ),
    (
        LOUISVILLE,  # its third name would make 281 characters
        "Louisville area, Kentucky: 58% chance of no school tomorrow\n\n"
        "• Most schools: 57% to 63%\n"
        "• Jefferson County 58%, Bullitt County 57%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#KYwx #INwx #Louisville #NoSchool",
    ),
    (
        story(
            "s",
            None,
            "Rhode Island",
            (59, 51, 66),
            (("Providence", 62), ("Cranston", 60), ("Warwick", 58)),
        ),
        "Rhode Island: 59% chance of a snow day tomorrow\n\n"
        "• Most public schools: 51% to 66%\n"
        "• Providence 62%, Cranston 60%, Warwick 58%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#RIwx #RhodeIsland #SnowDay",
    ),
    (
        NEW_YORK,
        "New York State: 60% chance of a snow day tomorrow\n\n"
        "• Most public schools: 33% to 64%\n"
        "• New York City 33%, Buffalo City 60%, Rochester City 62%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#NYwx #NewYorkState #SnowDay",
    ),
    (
        story(
            "m",
            "New York",
            "New York",
            (65, 58, 71),
            (("New York City", 64), ("Newark Public School District", 68), ("Paterson", 73)),
            fips=("34", "36"),
            tags=("#NYwx", "#NJwx"),
        ),
        "New York City area: 65% chance of a snow day tomorrow\n\n"
        "• Most schools: 58% to 71%\n"
        "• New York City 64%, Newark Public School District 68%, Paterson 73%\n\n"
        "For Thu, Jan 7. Each district decides.\n"
        "Our estimate at 5:10 PM ET\n"
        "Map: snowlightmap.com\n"
        "#NYwx #NJwx #NYC #SnowDay",
    ),
    (
        LONG,  # "In the Minneapolis area" would make it 293
        "Rosemount-Apple Valley-Eagan schools, Minnesota: 61% chance of a snow day tomorrow\n\n"
        "• Same chance for all 39 schools\n\n"
        "For Thu, Jan 7. The district decides.\n"
        "Our estimate at 4:10 PM CT\n"
        "Map: snowlightmap.com\n"
        "#MNwx #RosemountAppleValleyEagan #Minneapolis #SnowDay",
    ),
]


@pytest.mark.parametrize(("one", "text"), APPROVED, ids=[one.place for one, _ in APPROVED])
def test_the_nine_approved_posts(one: ChanceStory, text: str) -> None:
    assert write(one) == text
    assert check(text, one) == []
    assert x_weight(text) <= HARD


# What no chance post may hold, read here on the raw text apart from outlook.check.
NOT_OURS = re.compile(
    r"\bNWS\b|National Weather Service|weather\.gov|\b(warning|watch|advisory|forecast\w*"
    r"|expect\w*|likely|possibl[ey]|inch(es)?|accumulat\w*|roads?|ice|cold|could|might|will"
    r"|closed|cancel\w*|up to|about|around|sure|guarantee\w*)\b|BREAKING|ALERT|URGENT|[@!\u2014]",
    re.IGNORECASE,
)


def test_no_post_over_any_real_place_says_what_it_may_not() -> None:
    """Every city and state of the map's files, at the longest: three names, two states."""
    places = anchors(cities_of(ROOT), state_shapes(ROOT))
    names: Names = (("<District A> County", 58), ("<District B> County", 61), ("<C> Valley", 66))
    stories = [
        story("s", None, state, (59, 58, 66), names, weather=weather)
        for state in FIPS_OF
        for weather in ("snow", "mix")
    ]
    for place in places:
        home = FIPS_OF[place.state]
        other = "39" if home != "39" else "18"
        both = tuple(sorted((home, other)))
        for fips, tags in (((home,), (tag(home),)), (both, tags_of(both, home))):
            stories.append(
                story("m", place.city.name, place.state, named=names, fips=fips, tags=tags)
            )
        valley = (("<A> Valley", 61),)
        stories.append(
            story("d", place.city.name, place.state, (61, 61, 61), valley, own="#AValley")
        )
    assert len(stories) > 500
    for one in stories:
        text = write(one)
        assert check(text, one) == [], text
        assert x_weight(text) <= HARD, text
        assert not NOT_OURS.search(text), text
        assert not emoji_count(text)
        assert text.startswith(f"{one.place}: {one.chance}% chance of ")
        assert text.count("\n\n") == 2
        assert 3 <= text.count("#") <= 5


def test_a_state_with_a_city_of_its_name_says_it_is_the_state() -> None:
    names: Names = (("<District>", 60),)
    for state, shown in (
        ("New York", "New York State"),
        ("Washington", "Washington State"),
        (DC, "Washington, D.C."),
        ("Ohio", "Ohio"),
    ):
        one = story("s", None, state, (60, 50, 70), names)
        assert one.place == shown
        assert write(one).startswith(f"{shown}: 60% chance of a snow day tomorrow\n")
        assert alt_text(one).startswith(f"Snowlight map of {shown}: 60% chance")
    # A city's area and one district name the state as it is.
    assert story("m", "Buffalo", "New York").place == "Buffalo area, New York"
    assert district(state="New York", city=None).place == "Rockford schools, New York"
    # Washington's own district says where it is, as the others in it do not.
    assert district("D.C. Public Schools", state=DC).place == "D.C. Public Schools"
    assert district(state=DC).place == "Rockford schools, Washington, D.C."


def test_one_chance_for_most_schools_says_so() -> None:
    same = (60, 60, 60)
    assert "\n• Same chance for most schools\n" in write(story(numbers=same))
    assert "\n• Same chance for most public schools\n" in write(
        story("s", None, "Ohio", numbers=same)
    )


def test_a_post_about_one_district() -> None:
    one = district("Southeast Polk", "#SoutheastPolk", 1240, city="Des Moines", state="Iowa")
    text = write(one)
    assert text == (
        "Southeast Polk schools, Iowa: 61% chance of a snow day tomorrow\n\n"
        "• Same chance for all 1,240 schools\n"
        "• In the Des Moines area\n\n"
        "For Thu, Jan 7. The district decides.\n"
        "Our estimate at 4:10 PM CT\n"
        "Map: snowlightmap.com\n"
        "#IAwx #SoutheastPolk #DesMoines #SnowDay"
    )
    assert check(text, one) == []
    # A name that says it is a school district's takes no second "schools".
    named = district("Detroit Public Schools Community District", "#Detroit", city="Detroit")
    assert named.place == "Detroit Public Schools Community District, Illinois"
    # A name that says it is many schools' takes no second "schools" either.
    many = district("Kern High schools", "#KernHigh", city="Bakersfield", state="California")
    assert write(many).startswith(
        "Kern High schools, California: 61% chance of a snow day tomorrow\n"
    )
    assert "\n• In the Bakersfield area\n" in write(many)
    assert write(many).endswith("#CAwx #KernHigh #Bakersfield #SnowDay")
    assert check(write(many), many) == []
    # No city near: no line for it, and the state's own tag.
    alone = write(district("Southeast Polk", "#SoutheastPolk", city=None, state="Iowa"))
    assert "In the" not in alone
    assert alone.endswith("#IAwx #SoutheastPolk #Iowa #SnowDay")


def test_what_goes_first_when_a_post_is_long() -> None:
    def with_names(*names: str) -> ChanceStory:
        return LOUISVILLE.model_copy(
            update={
                "named": tuple(
                    LOUISVILLE.named[0].model_copy(update={"name": name}) for name in names
                )
            }
        )

    long = "<" + "x" * 45 + ">"
    # Names one by one, the smallest first, then the second state's tag; nothing else.
    text = write(with_names("<A>", "<B>", long))
    assert "• <A> 58%, <B> 58%\n" in text
    assert long not in text
    text = write(with_names(long, long + "y"))
    assert long in text
    assert long + "y" not in text
    text = write(with_names("<" + "x" * 118 + ">"))
    assert text.count("•") == 1
    assert "#KYwx #INwx #Louisville" in text
    # A place so long that even a second state's tag goes.
    far = LOUISVILLE.model_copy(update={"city": "<" + "x" * 41 + ">"})
    text = write(far)
    assert "#INwx" not in text
    assert check(text, far) == []
    for kept in ("58% chance of no school tomorrow", "57% to 63%", "For Thu, Jan 7.", "5:10 PM"):
        assert kept in text
    # One district: where it is, then its own tag.
    assert "In the" not in write(LONG)
    longer = LONG.model_copy(
        update={
            "named": (LONG.named[0].model_copy(update={"name": "<" + "x" * 45 + ">"}),),
            "state": "Massachusetts",
        }
    )
    text = write(longer)
    assert "#RosemountAppleValleyEagan" not in text
    assert check(text, longer) == []
    with pytest.raises(NoFitError):
        write(LONG.model_copy(update={"city": None, "named": (_district("x" * 120),)}))


def _district(name: str) -> District:
    return LONG.named[0].model_copy(update={"name": name})


def test_a_post_that_does_not_fit_is_refused_by_the_check() -> None:
    long = LONG.model_copy(update={"named": (_district("x" * 120),)})
    assert "it is not the post the story gives" in check("anything", long)


def test_the_hashtags_are_the_states_the_places_and_what_it_is_the_chance_of() -> None:
    assert hashtags(FORT_WAYNE) == ("#INwx", "#FortWayne", "#SnowDay")
    assert hashtags(LOUISVILLE) == ("#KYwx", "#INwx", "#Louisville", "#NoSchool")
    assert hashtags(NEW_YORK) == ("#NYwx", "#NewYorkState", "#SnowDay")
    # The district's own tag is the city's: once.
    assert hashtags(district()) == ("#ILwx", "#Rockford", "#SnowDay")


GOOD = write(FORT_WAYNE)


@pytest.mark.parametrize(
    "change",
    [
        lambda t: t.replace("59%", "60%"),
        lambda t: t.replace("59%", "61%"),
        lambda t: t.replace("58% to 66%", "61% to 66%"),
        lambda t: t.replace("East Allen County 61%", "East Allen County 58%"),
        lambda t: t.replace(", Northwest Allen County 66%", ""),
        lambda t: t.replace("a snow day", "no school"),
        lambda t: t.replace("tomorrow", "today"),
        lambda t: t.replace("Thu, Jan 7", "Fri, Jan 8"),
        lambda t: t.replace("Each district decides.", ""),
        lambda t: t.replace("Our estimate", "The estimate"),
        lambda t: t.replace("5:10 PM ET", "5:40 PM ET"),
        lambda t: t.replace("Map: snowlightmap.com\n", ""),
        lambda t: t.replace("#INwx", "#OHwx"),
        lambda t: t.replace(" #SnowDay", ""),
        lambda t: t.replace("#INwx #FortWayne", "#FortWayne #INwx"),
        lambda t: t.replace("\n\n", "\n"),
        lambda t: t + " ",
        lambda t: t + "\n",
        lambda _: "",
    ],
)
def test_check_refuses_a_changed_post(change: Callable[[str], str]) -> None:
    changed = change(GOOD)
    assert changed != GOOD
    assert check(changed, FORT_WAYNE)


@pytest.mark.parametrize(
    ("bad", "why"),
    [
        ("Schools will close", '"will"'),
        ("Schools are closed", '"closed"'),
        ("A snow day is likely", '"likely"'),
        ("Snow is expected", '"expected"'),
        ("Up to 66%", '"Up to"'),
        ("At least 58%", '"At least"'),
        ("About half", '"About"'),
        ("Get 6 inches", "inch"),
        ("Icy roads", '"roads"'),
        ("Winter Storm Warning", "weather service"),
        ("The NWS says so", "weather service"),
        ("In 46802", "46802"),
        ("A 72% chance", "72%"),
        ("For 12 schools", "12 is not a number"),
        ("Today", '"Today"'),
        ("On Friday", '"Friday"'),
        ("In February", "February"),
        ("See #Snow", "hashtag"),
        ("@someone", "an @"),
        ("Go to example.com", "link"),
        ("Snow day!", "exclamation"),
        ("A chance \u2014 ours", "dash"),
        ("A chance \u2744\ufe0f", "emoji"),
    ],
)
def test_check_reads_every_word_apart_from_the_layout(bad: str, why: str) -> None:
    text = GOOD.replace("• Most schools", f"• {bad}\n• Most schools", 1)
    problems = check(text, FORT_WAYNE)
    assert "it is not the post the story gives" in problems
    assert any(why.lower() in problem.lower() for problem in problems), problems


def test_a_name_is_never_read_as_the_posts_own_words() -> None:
    one = story(named=(("Storm Lake", 58), ("Watch Hill", 60), ("District 211", 66)))
    assert check(write(one), one) == []


def test_a_name_that_reads_as_one_school_is_refused() -> None:
    clear = story(named=(("Billings Elementary schools", 58), ("Kern High schools", 61)))
    assert "\n• Billings Elementary schools 58%, Kern High schools 61%\n" in write(clear)
    assert check(write(clear), clear) == []
    for name in ("Billings Elem", "Kern High", "Greece Central", "School of the <Osage>"):
        one = story(named=((name, 58),))
        assert check(write(one), one) == [f'"{name}" reads as one school']


def test_the_alt_text_says_the_place_the_number_the_day_and_whose_it_is() -> None:
    assert alt_text(FORT_WAYNE) == (
        "Snowlight map of Fort Wayne area, Indiana: 59% chance of a snow day tomorrow, "
        "Thu, Jan 7. Our estimate at 5:10 PM ET. The area's public schools glow, brighter where "
        "the chance is higher."
    )
    assert alt_text(NEW_YORK) == (
        "Snowlight map of New York State: 60% chance of a snow day tomorrow, Thu, Jan 7. Our "
        "estimate at 5:10 PM ET. The state's public schools glow, brighter where the chance is "
        "higher."
    )
    assert alt_text(district()) == (
        "Snowlight map of Rockford schools, Illinois: 61% chance of a snow day tomorrow, "
        "Thu, Jan 7. Our estimate at 4:10 PM CT. The district's schools glow."
    )
    # One chance for most schools: nothing is brighter for a reason the post gives.
    same = story(numbers=(60, 60, 60))
    assert alt_text(same).endswith(" The area's public schools glow.")
    assert check_alt(alt_text(same), same) == []
    capital = story("s", None, DC, (55, 50, 60), fips=("11",))
    assert " The city's public schools glow, brighter where " in alt_text(capital)
    assert check_alt(alt_text(capital), capital) == []
    white = " Schools that already announced have a white center."
    assert alt_text(FORT_WAYNE, announced=True) == alt_text(FORT_WAYNE) + white
    some = FORT_WAYNE.model_copy(update={"announced": 7})
    assert alt_text(some) == alt_text(FORT_WAYNE) + white
    assert alt_text(some, announced=False) == alt_text(FORT_WAYNE)


def test_only_the_storys_own_alt_text_goes_out() -> None:
    for announced in (True, False):
        assert check_alt(alt_text(FORT_WAYNE, announced=announced), FORT_WAYNE) == []
    assert check_alt(alt_text(LOUISVILLE), FORT_WAYNE)
    assert check_alt(alt_text(FORT_WAYNE).replace("59", "60"), FORT_WAYNE)
    assert check_alt("", FORT_WAYNE)


def test_the_cards_lines_are_the_posts() -> None:
    assert outlook.headline(FORT_WAYNE) == GOOD.split("\n", maxsplit=1)[0]
    assert outlook.tomorrow(FORT_WAYNE) == "Tomorrow (Thu, Jan 7)"
    assert outlook.estimate(FORT_WAYNE) == "Our estimate at 5:10 PM ET"
    later = FORT_WAYNE.model_copy(update={"predictions_at": AT + timedelta(hours=1, minutes=5)})
    assert outlook.estimate(later) == "Our estimate at 6:15 PM ET"
