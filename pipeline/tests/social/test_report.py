"""The storm report's words (snowlight.social.report): the templates in the voice of a weather
office account (LR-SR15), the fit and the check. Stories here are SYNTHETIC (made-up counts,
<placeholder> names); the fit loop runs over the real place words of the map's files
(web/public/geo)."""

import re
from collections import Counter
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime
from itertools import pairwise
from pathlib import Path

import pytest
from shapely.geometry import Point

from snowlight.social import report
from snowlight.social.picture import STATES
from snowlight.social.report import (
    DISTRICT,
    EVENING,
    FOLLOW,
    HALF,
    HARD,
    MORNING,
    MOSTLY,
    NAMES,
    PLUG,
    STATEWIDE,
    NoFitError,
    Prev,
    Template,
    check,
    templates_of,
    turns,
    write,
    x_weight,
)
from snowlight.social.rules import emoji_count
from snowlight.social.storm import (
    FIPS_OF,
    HOOK_WORDS,
    Named,
    Story,
    cities_of,
    district_name,
    name_ok,
    state_shapes,
    tag,
    tags_of,
    words,
)

ROOT = Path(__file__).resolve().parents[3]
CLOSINGS_AT = datetime(2026, 12, 2, 11, 40, tzinfo=UTC)
"""6:40 AM Eastern."""
EVENING_AT = datetime(2026, 12, 2, 1, 5, tzinfo=UTC)
"""8:05 PM Eastern the evening before."""


def story(  # noqa: PLR0913, PLR0917 - a story's parts
    kind: str = "m",
    where: str = "the <City> area",
    tags: tuple[str, ...] = ("#INwx",),
    counts: tuple[int, int, int] = (212, 31, 9),
    total: int = 560,
    part: str = "m",
    named: tuple[Named, ...] = (),
) -> Story:
    return Story.model_validate(
        {
            "kind": kind,
            "slot": f"storm-2026-12-02-{part}-{kind}5-18",
            "part": part,
            "day": date(2026, 12, 2),
            "day_word": "today" if part == "m" else "tomorrow",
            "zone": "America/New_York",
            "where": where,
            "tags": tags,
            "fips": ("18",),
            "closed": counts[0],
            "delayed": counts[1],
            "remote": counts[2],
            "total": total,
            "named": named,
            "closings_at": CLOSINGS_AT if part == "m" else EVENING_AT,
        }
    )


def named(*names: tuple[str, int, int]) -> tuple[Named, ...]:
    return tuple(
        Named(index=i, name=name, status=status, schools=size)  # type: ignore[arg-type]
        for i, (name, status, size) in enumerate(names)
    )


def prev(lead: int, count: int, total: int = 560) -> Prev:
    return Prev(lead=lead, count=count, total=total, at=EVENING_AT)  # type: ignore[arg-type]


A = named(("<District A> Schools", 0, 30), ("<District B> City SD", 0, 12))

# What no report may hold (LR-SR15, the voice guide's section 2), read here on the raw text
# apart from report.check.
NOT_OURS = re.compile(
    r"\bNWS\b|National Weather Service|\b(APX|GRR|DTX|MQT|BUF|MPX|BOU|BOX)\b|weather\.gov"
    r"|\b(likely|forecast\w*|expect\w*|possibl[ey]|inch(es)?|snowfall|accumulat\w*|roads?"
    r"|could|might|will)\b|more closings|BREAKING|ALERT|URGENT",
    re.IGNORECASE,
)


def _every_template() -> Iterator[Template]:
    for table in (MORNING, EVENING, DISTRICT):
        for shapes in table.values():
            yield from shapes
    yield from (*FOLLOW, HALF, MOSTLY, STATEWIDE)


def test_no_template_holds_the_weather_services_words_an_at_or_a_shout() -> None:
    pieces = [
        text
        for shape in _every_template()
        for text in (shape.head, shape.numbers, shape.action or "")
    ]
    pieces += [*NAMES.values(), PLUG]
    for text in pieces:
        assert not NOT_OURS.search(text), text
        assert "@" not in text, text
        assert "!" not in text, text
        assert emoji_count(text) == 0, text
        caps = set(re.findall(r"\b[A-Z]{2,}\b", re.sub(r"\{\w+\}", "", text)))
        assert caps <= {"AM", "PM"}, text


def test_every_headline_names_the_place_and_says_the_before_it_mid_sentence() -> None:
    """S-e: no headline without the place; S-h: mid-sentence a metro is "the <City> area"
    ({area}); {Area} only opens a headline (or follows its time) or is a district's name."""
    for shape in _every_template():
        assert re.search(r"\{(Area|area|area_schools)\}", shape.head), shape.head
    for table in (MORNING, EVENING):
        for shapes in table.values():
            for shape in shapes:
                for text in (shape.head, shape.numbers):
                    for found in re.finditer(r"\{Area\}", text):
                        before = text[: found.start()]
                        assert before == "" or before.endswith("] "), text
    for shape in (*FOLLOW, HALF, MOSTLY, STATEWIDE):
        for found in re.finditer(r"\{Area\}", shape.head + shape.numbers):
            assert found.start() == 0 or (shape.head + shape.numbers)[: found.start()].endswith(
                "] "
            ), shape.head
    one = story(counts=(30, 0, 0), total=200)
    text = write(one, 0)
    headless = text.replace(text.split("\n")[0], "Closings set for tomorrow", 1)
    assert "its headline does not name the place" in check(headless, one)


def test_times_carry_the_zone_when_the_schools_keep_two_clocks() -> None:
    """S-d: "6:40 AM ET" when the story's schools span two zones, else "6:40 AM"."""
    one = story()
    two = one.model_copy(update={"zones": 2})
    assert write(one, 1).split("\n")[0] == "[6:40 AM Update] <City> area closings"
    assert write(two, 1).split("\n")[0] == "[6:40 AM ET Update] <City> area closings"
    assert check(write(two, 1), two) == []
    grown = write(two, 1, prev(0, 150))
    assert "since 8:05 PM ET yesterday" in grown
    assert check(grown, two, prev(0, 150)) == []
    assert report.clock(CLOSINGS_AT, "America/Chicago", marked=True) == "5:40 AM CT"
    assert report.clock(CLOSINGS_AT, "America/Phoenix", marked=True) == "4:40 AM MT"
    assert report.clock(CLOSINGS_AT, "Pacific/Honolulu", marked=True) == "1:40 AM HT"


@pytest.mark.parametrize(
    ("fips", "expected"),
    [("26", "#MIwx"), ("36", "#NYwx"), ("11", "#DCwx"), ("02", "#AKwx"), ("15", "#HIwx")],
)
def test_the_state_tag(fips: str, expected: str) -> None:
    assert tag(fips) == expected


def test_one_tag_and_two_only_for_two_states() -> None:
    assert tags_of(["18"]) == ("#INwx",)
    assert tags_of(["39", "18"], "18") == ("#INwx", "#OHwx")
    assert tags_of(["24", "51", "11"], "11") == ("#DCwx", "#MDwx")
    assert all(f"#{code}wx" in {tag(f) for f in STATES} for code in ("MI", "MN", "NY", "CO"))


@pytest.mark.parametrize(
    ("raw", "fips", "shown"),
    [
        ("Cave Creek Unified District (4244)", "04", "Cave Creek Unified District"),
        (
            "Garrett-Keyser-Butler Com Sch Corp",
            "18",
            "Garrett-Keyser-Butler Community School Corporation",
        ),
        ("Huntley Comm Sch Dist 158", "17", "Huntley Community School District 158"),
        ("DeKalb Co Ctl United Sch Dist", "17", "DeKalb County Central United School District"),
        ("North Chicago SD 187", "17", "North Chicago SD 187"),
        ("Batavia USD 101", "17", "Batavia USD 101"),
        ("Rock Hill 3", "45", "Rock Hill 3 schools"),
        ("Corpus Christi ISD", "48", "Corpus Christi ISD"),
        ("Coal City CUSD 1", "17", "Coal City CUSD 1"),
        # F2: "Place 0N" is a district's number only in South Carolina, and only when no
        # word of the name already says what the number is
        ("Spartanburg 02", "45", "Spartanburg District 2"),
        ("Lexington 01", "45", "Lexington District 1"),
        ("Spartanburg 02", "18", "Spartanburg 2 schools"),
        ("Regional School District 05", "09", "Regional School District 5"),
        ("Regional School District 05", "45", "Regional School District 5"),
        ("RSU 05", "23", "RSU 5"),
        ("RSU 05", "45", "RSU 5"),
        ("EDUCATIONAL SERVICE UNIT 07", "31", "Educational Service Unit 7"),
        ("EDUCATIONAL SERVICE UNIT 07", "45", "Educational Service Unit 7"),
        ("Region 04", "45", "Region 4"),
        ("Florence SD 01", "45", "Florence SD 1"),
        # F3: all-caps words recased, the acronym set kept
        ("MCALLEN ISD", "48", "McAllen ISD"),
        ("FORT BEND CISD", "48", "Fort Bend CISD"),
        ("ADRIAN R-III", "29", "Adrian R-III"),
        ("NORTH KANSAS CITY 74", "29", "North Kansas City 74 schools"),
        ("ST. MARY'S CO. SCHOOLS", "24", "St. Mary's County Schools"),
        ("O'NEILL PUBLIC SCHOOLS", "31", "O'Neill Public Schools"),
        ("SCHOOL DISTRICT OF THE CHATHAMS", "34", "School District of the Chathams"),
        ("GARRETT-KEYSER-BUTLER COM SCH CORP", "18", ("Garrett-Keyser-Butler Community"
                                                    " School Corporation")),
        ("MSAD 52", "23", "MSAD 52"),
        ("SAU 16", "33", "SAU 16"),
        ("ERIE 1 BOCES", "36", "Erie 1 BOCES"),
        ("NYACK UFSD", "36", "Nyack UFSD"),
        ("KING PHILIP REGIONAL SAD", "25", "King Philip Regional SAD"),
        ("JEFFERSON COUNTY USD VIII", "08", "Jefferson County USD VIII"),
        ("ACE-Charter Schools", "06", "ACE-Charter Schools"),
        # SF-3: a short capital run of a name that is not all caps stays as written; the
        # added short forms and codes
        ("MFL MarMac Comm School District", "19", "MFL MarMac Community School District"),
        ("AHSTW Community School District", "19", "AHSTW Community School District"),
        ("IKM-Manning Community School District", "19", "IKM-Manning Community School District"),
        ("Brownstown Cnt Com Sch Corp", "18", "Brownstown Central Community School Corporation"),
        ("WAUNETA-PALISADE PUBLIC SCHS", "31", "Wauneta-Palisade Public Schools"),
        ("PLATTE VALLEY RE-7", "08", "Platte Valley RE-7"),
        ("BERRIEN RESA", "26", "Berrien RESA"),
        ("ROCK HILL SCHOOLS SC", "45", "Rock Hill Schools SC"),
        # SF-1: a name with no school word is the district's schools, never the bare place
        ("Boston", "25", "Boston schools"),
        ("BROWARD", "12", "Broward schools"),
        ("Clay County", "12", "Clay County schools"),
        ("Valier H S", "30", "Valier H S"),
        ("Lincoln DIST 12", "31", "Lincoln District 12"),
        ("Re1J", "08", "Re1J"),
        # SF1: a short form spelled out to "District" is never numbered again
        ("Dist 02", "45", "District 2"),
        ("Spartanburg Dist 02", "45", "Spartanburg District 2"),
    ],
)  # fmt: skip
def test_district_names_drop_ids_and_spell_out_short_forms(raw: str, fips: str, shown: str) -> None:
    assert district_name(raw, fips) == shown
    # only letter case changes, the spelled-out short forms and a dropped leading zero
    added = set(shown.lower().split()) - set(raw.lower().split())
    assert added <= {
        "community", "school", "schools", "corporation", "district", "county", "central"
    } | {str(n) for n in range(1, 10)}  # fmt: skip
    lowered = shown.lower().split()
    assert all(a != b for a, b in pairwise(lowered))  # no repeat


SHOUTED = (
    "MCALLEN ISD",
    "ST. MARY'S CO. SCHOOLS",
    "O'NEILL PUBLIC SCHOOLS",
    "GREATER JOHNSTOWN SCHOOL DISTRICT",
    "BROWNSVILLE ISD",
    "ADRIAN R-III",
    "NORTH SAINT FRANCOIS CO. R-I",
    "EDUCATIONAL SERVICE UNIT 07",
    "SPARTANBURG 07",
    "MSAD 52",
    "ERIE 1 BOCES",
    "SCHOOL DISTRICT OF THE CHATHAMS",
)
"""Real-shaped all-caps directory names (the directory writes about 5,000 so)."""


def test_every_word_of_a_report_is_cased_as_the_voice_writes_it() -> None:
    """F3: the whole text, names included, holds no all-caps word but the acronym set, the
    clock's AM/PM and a zone mark; over every shape of real-shaped all-caps names, as the
    report, the storm card's headline and its alt text."""
    from snowlight.social.cards import storm_alt, storm_place  # noqa: PLC0415 - one test

    shown = [district_name(raw, "45") for raw in SHOUTED]
    allowed = report.CAPS_OK
    for name in shown:
        assert all(word in allowed for word in re.findall(r"\b[A-Z]{2,}\b", name)), name
    posts = 0
    for name in shown:
        one = story("d", name, counts=(40, 0, 0), total=40, named=named((name, 0, 40)))
        metro = story(named=named(*((other, 0, 12) for other in shown[:6])))
        for each in (one, metro):
            for text in report.reports_of(each):
                assert check(text, each) == [], text
                assert all(word in allowed for word in re.findall(r"\b[A-Z]{2,}\b", text))
                posts += 1
            for text in (storm_place(each), storm_alt(each)):
                assert all(word in allowed for word in re.findall(r"\b[A-Z]{2,}\b", text))
    assert posts > 20
    shout = story("d", "BROWNSVILLE ISD", counts=(40, 0, 0), total=40)
    text = write(shout, 0)
    assert any("all-caps" in why for why in check(text, shout))


@pytest.mark.parametrize(
    ("raw", "ok"),
    [
        ("Roe 17 Dewitt/Livingston/McLean", False),
        ("Twp Hs Dst 214 Cmty", False),
        ("DeKalb Co Ctl United Sch Dist", True),
        ("North Chicago SD 187", True),
        ("Huntley Comm Sch Dist 158", True),
    ],
)
def test_a_slash_or_three_vowelless_abbreviations_is_never_named(raw: str, ok: bool) -> None:
    """S-g: an agency's list of places ("/") or a name of abbreviations is never named."""
    assert name_ok(raw) is ok


def _places() -> list[tuple[str, str, tuple[str, ...]]]:
    """Every real place word a story can take (every city, not only the metro anchors, so a
    superset), with two state tags, and the widest district names (57 characters, 5 words)."""
    cities, shapes = cities_of(ROOT), state_shapes(ROOT)
    repeated = Counter(city.name for city in cities)
    two = ("#MDwx", "#DCwx")
    out: list[tuple[str, str, tuple[str, ...]]] = []
    for city in cities:
        home = next((n for n, g in shapes if g.contains(Point(city.lon, city.lat))), None)
        if city.name == "Washington":
            out.append(("m", "the D.C. area", two))
        elif home is not None:
            where = (
                f"the {city.name} area"
                if repeated[city.name] == 1
                else f"the {city.name}, {home} area"
            )
            out.append(("m", where, two))
    for state in STATES.values():
        out += [("s", state, (tag(FIPS_OF[state]),)), ("w", state, (tag(FIPS_OF[state]),))]
    out += [
        ("d", "Xx" * 20 + "x Schools Ab Cd Ef", ("#NCwx",)),
        ("d", "Abcdefghij Klmnopqrst Uvwxyzabcd Efghijklmn Opqrstuvwxyzabc", ("#SCwx",)),
    ]
    return out


LONG = named(*((f"{'Xx' * 25} {i}", i % 3, 5) for i in range(6)))


def _stories(kind: str, where: str, tags: tuple[str, ...]) -> list[tuple[Story, Prev | None]]:
    out: list[tuple[Story, Prev | None]] = []
    for lead in range(3):
        for part in ("m", "e"):
            for share in (5600, 9200, 2500):
                counts = [0, 0, 0]
                if kind == "d":
                    counts[lead] = 999
                    total = 999
                    names = named((where, lead, 999))
                else:
                    counts[lead] = share
                    counts[(lead + 1) % 3] = 500
                    counts[(lead + 2) % 3] = 100
                    total = 10123
                    names = LONG
                one = story(kind, where, tags, tuple(counts), total, part, names)  # type: ignore[arg-type]
                out.append((one, None))
                if part == "m" and kind != "d":
                    out += [(one, prev(lead, 1000, total)), (one, prev(lead, 5100, total))]
    return out


def _widest() -> list[tuple[str, str, tuple[str, ...]]]:
    places = _places()
    widest = []
    for kind in ("m", "s", "w", "d"):
        mine = [p for p in places if p[0] == kind]
        widest += sorted(mine, key=lambda p: -len(p[1]))[:4]
        widest += sorted(mine, key=lambda p: -words(p[1]))[:3]
    return list(dict.fromkeys(widest))


def test_every_group_has_a_headline_over_every_real_place() -> None:
    for kind, where, tags in _places():
        for one, before in _stories(kind, where, tags):
            assert templates_of(one, before), (kind, where, one.lead_word, one.part)


def test_every_report_over_the_widest_real_places_is_in_the_voice_and_fits() -> None:
    posts = 0
    for kind, where, tags in _widest():
        for one, before in _stories(kind, where, tags):
            for turn in range(turns(one, before)):
                text = write(one, turn, before)
                lines = text.split("\n")
                assert x_weight(text) <= HARD, text
                assert len(lines) == 3, text
                assert words(lines[0]) <= HOOK_WORDS, text
                assert lines[-1] == PLUG
                assert re.findall(r"#\w+", text) in (list(tags), list(tags[:1])), text
                assert not NOT_OURS.search(text.replace(where, "")), text
                assert "@" not in text, text
                assert "!" not in text, text
                assert emoji_count(text) == 0, text
                assert check(text, one, before) == [], text
                posts += 1
    assert posts > 1_000


def test_a_district_named_as_its_schools_takes_the_plural() -> None:
    """SF-1: a bare directory name is written "<Name> schools", and the district story
    agrees with it; the names line names it the same way."""
    one = story("d", "Boston schools", counts=(108, 0, 0), total=108)
    one = one.model_copy(update={"named": named(("Boston schools", 0, 108))})
    texts = report.reports_of(one)
    heads = [text.split("\n")[0] for text in texts]
    assert heads == ["Boston schools are closed today", "Boston schools close today"]
    assert "All 108 of their schools are closed." in texts[0]
    from snowlight.social.cards import storm_alt  # noqa: PLC0415 - one test

    assert storm_alt(one) == "Snowlight map of Boston schools today: their closed schools lit."
    for text in texts:
        assert check(text, one) == [], text
    for lead in (1, 2):
        counts = (0, 108, 0) if lead == 1 else (0, 0, 108)
        other = story("d", "Boston schools", counts=counts, total=108)
        other = other.model_copy(update={"named": named(("Boston schools", lead, 108))})
        for text in report.reports_of(other):
            assert " is " not in text.split("\n")[0], text
            assert " goes " not in text, text
            assert " its " not in text, text
            assert check(text, other) == [], text
    metro = story(named=named(("Boston schools", 0, 40), ("Cambridge schools", 0, 20)))
    assert "Closed include Boston schools and Cambridge schools." in write(metro, 0)
    # a district whose name says it is a school system keeps the singular
    kept = story("d", "<District A> Schools", counts=(40, 0, 0), total=40)
    assert write(kept, 0).startswith("<District A> Schools is closed today")


def test_a_long_place_takes_the_short_twin_headline() -> None:
    """SF-4: "[6:40 AM Update] Delays across the Fort Wayne area" (9 words) and "Over half of
    the Fort Wayne area's schools closed" (9) are kept as their 8-word twins, and HALF's
    numbers carry a verb."""
    delays = story(where="the Fort Wayne area", counts=(10, 120, 0), total=400)
    heads = [shape.head for shape in report.templates_of(delays)]
    assert "[{time}] {Area} delays" in heads
    assert any(
        text.startswith("[6:40 AM] Fort Wayne area delays\n") for text in report.reports_of(delays)
    )
    half = story(where="the Fort Wayne area", counts=(260, 10, 0), total=400)
    before = prev(0, 150, 400)
    texts = report.reports_of(half, before)
    assert texts[0].startswith("Over half of Fort Wayne area schools closed\n")
    assert "260 schools closed, 65% of the area's schools." in texts[0]
    for text in texts:
        assert check(text, half, before) == [], text
    short = story(where="the Erie area", counts=(260, 10, 0), total=400)
    assert report.reports_of(short, before)[0].startswith("Over half of the Erie area's schools")


def test_a_lone_name_too_long_to_fit_leaves_the_action_in() -> None:
    """SF-2: a story with one name that cannot fit drops the name and keeps the action."""
    one = story(counts=(212, 0, 0), named=named((f"<District> {'Yy' * 54}", 0, 30)))
    text = write(one, 0)
    assert "<District>" not in text
    assert "Check your district before heading out." in text
    assert x_weight(text) <= HARD


def test_the_check_takes_a_names_own_short_capitals_only() -> None:
    """SF-3: a short capital run of the story's own name ("MFL") passes the check; the same
    word outside the story's names, or a long shouted name, is refused."""
    name = "MFL MarMac Community School District"
    one = story(named=named((name, 0, 30)))
    text = write(one, 0)
    assert name in text
    assert check(text, one) == []
    other = story(named=named(("<District A> Schools", 0, 30)))
    swapped = write(other, 0).replace("<District A> Schools", "MFL Schools")
    assert any("all-caps" in why for why in check(swapped, other))


def test_two_turns_in_a_row_never_say_the_same() -> None:
    for kind, where, tags in _widest():
        for one, before in _stories(kind, where, tags):
            assert turns(one, before) >= 2, (kind, where, one.lead_word, one.part)
            for turn in range(8):
                assert write(one, turn, before) != write(one, turn + 1, before)


def test_names_drop_after_the_breakdown_then_the_action_then_a_tag() -> None:
    """S-f: the breakdown goes first, then names down to one, and only then the action; the
    last name, then the second tag, after it."""
    many = named(*((f"<District {i}> {'Yy' * 15}", 0, 9) for i in range(6)))
    text = write(story(named=many), 0)
    body = text.split("\n")[1]
    assert "Also" not in body
    assert body.count("<District") == 1
    assert "Check your district before heading out." in body
    assert x_weight(text) <= HARD
    seen = set()
    for width in range(10, 53):
        pair = named(*((f"<District {i}> {'Yy' * width}", 0, 9) for i in range(2)))
        text = write(story(named=pair), 0)
        has_name, has_action = "<District" in text, "Check your district" in text
        bare = text.replace(" Check your district before heading out.", "")
        if not has_name:  # SF-2: with the last name gone, the action comes back if it fits
            assert (
                has_action
                or x_weight(bare.replace("\n#", " Check your district before heading out.\n#"))
                > HARD
            )
        seen.add((has_name, has_action))
    assert seen == {(True, True), (True, False), (False, True)}
    few = write(story(named=A[:1]), 0)
    assert few.split("\n")[1] == (
        "That is 37% of the area's schools. Also 31 delayed and 9 remote. Closed include"
        " <District A> Schools. Check your district before heading out. #INwx"
    )
    two = write(story(named=A), 0).split("\n")[1]
    assert "Also" not in two  # the breakdown goes first
    assert "<District A> Schools and <District B> City SD." in two
    one_tag = []
    for size in range(40, 115):
        place = "Yy" * (size // 2) + "y" * (size % 2)
        wide = story("s", place, ("#INwx", "#OHwx"), (300, 0, 0), 3000)
        try:
            text = write(wide, 0)
        except NoFitError:
            continue
        assert check(text, wide) == []
        if text.endswith(" #INwx\n" + PLUG):
            one_tag.append(size)
    assert one_tag  # the second tag goes last, and only when nothing else is left to drop
    huge = story("s", "Ww" * 55, counts=(300, 0, 0), total=3000)
    with pytest.raises(NoFitError):
        write(huge, 0)


def test_the_share_is_of_the_areas_schools_and_of_a_states_public_schools() -> None:
    one = story(counts=(0, 28, 0), total=200)
    assert write(one, 0) == (
        "<City> area: 28 schools delayed\nThat is 14% of the area's schools. Check start times"
        " before the bus comes. #INwx\n" + PLUG
    )
    assert write(one, 1).split("\n") == [
        "[6:40 AM Update] Delays across the <City> area",
        "28 schools delayed so far, 14% of the area's schools. Check your district again"
        " before leaving. #INwx",
        PLUG,
    ]
    mixed = story(counts=(40, 80, 5), total=600)
    assert (
        write(mixed, 1)
        .split("\n")[1]
        .startswith("80 delays, 40 closings and 5 remote days, delays at 13% of the area's")
    )
    # S-c: a count of 1 says its noun in the singular
    single = story(counts=(1, 80, 1), total=600)
    assert (
        write(single, 1)
        .split("\n")[1]
        .startswith("80 delays, 1 closing and 1 remote day, delays at 13% of the area's schools.")
    )
    assert report.counted(1, "school", "schools") == "1 school"
    assert report.counted(2, "school", "schools") == "2 schools"
    state = story("s", "Ohio", ("#OHwx",), (300, 20, 0), 3000)
    assert write(state, 0).split("\n")[:2] == [
        "Ohio: 300 public schools closed",
        "That is 10% of all public schools in Ohio. Also 20 delayed. Check your district"
        " before heading out. #OHwx",
    ]
    # S-b: "statewide" only at 20% of the state; 8% says "across Ohio"
    assert write(state, 3).split("\n")[:2] == [
        "School closings across Ohio today",
        "300 public schools closed across Ohio, 10% of all public schools in Ohio. Also 20"
        " delayed. #OHwx",
    ]
    assert all("statewide" not in text for text in report.reports_of(state))
    wide = story("w", "Ohio", ("#OHwx",), (900, 20, 0), 3000)
    assert write(wide, 3).split("\n")[:2] == [
        "School closings across Ohio today",
        "900 public schools closed statewide, 30% of all public schools in Ohio. Also 20"
        " delayed. #OHwx",
    ]
    lie = write(state, 3).replace("closed across Ohio", "closed statewide")
    assert any("statewide" in why for why in check(lie, state))
    district = story("d", "<District J> Public Schools", ("#VAwx",), (0, 0, 44), 44)
    assert write(district, 0) == (
        "<District J> Public Schools goes remote today\nAll 44 of its schools move classes"
        " online. #VAwx\n" + PLUG
    )


def test_the_timed_update_says_the_closings_time_on_the_areas_clock() -> None:
    assert write(story(), 1).split("\n")[0] == "[6:40 AM Update] <City> area closings"
    evening = story(part="e", counts=(96, 0, 0), total=480)
    assert write(evening, 1).split("\n")[0] == "[8:05 PM] <City> area closings for tomorrow"
    assert all("tomorrow" in write(evening, turn) for turn in range(turns(evening)))
    assert all("today" not in write(evening, turn) for turn in range(turns(evening)))


def test_mostly_delays_only_when_delays_are_over_half() -> None:
    assert templates_of(story(counts=(10, 151, 0), total=300))[0] is MOSTLY
    assert MOSTLY not in templates_of(story(counts=(10, 150, 0), total=300))  # half is not most
    assert MOSTLY not in templates_of(story(counts=(0, 40, 0), total=300))  # all lit, 13%
    some = story(counts=(30, 40, 11), total=300)
    text = write(some, 0).replace(
        "<City> area: 40 schools delayed", "Mostly delays in the <City> area today"
    )
    assert '"mostly" or "half" where it is not true' in check(text, some)


def test_a_follow_up_says_the_evenings_count_and_its_time() -> None:
    one = story(counts=(212, 31, 9))
    shapes = templates_of(one, prev(0, 150))
    assert shapes[: len(FOLLOW)] == FOLLOW
    texts = [write(one, turn, prev(0, 150)) for turn in range(3)]
    assert texts[0].split("\n")[:2] == [
        "Closings keep coming in the <City> area",
        "Now 212 schools closed, up from 150 at 8:05 PM yesterday. That is 37% of the area's"
        " schools."
        " Also 31 delayed and 9 remote. #INwx",
    ]
    assert texts[1].split("\n")[:2] == [
        "[6:40 AM Update] <City> area: 37% closed",
        "212 schools closed, 62 more since 8:05 PM yesterday. Also 31 delayed and 9 remote. #INwx",
    ]
    assert all(check(text, one, prev(0, 150)) == [] for text in texts)
    # S-h: never a bare time: past midnight it is "today", and an evening report older
    # than the night before is no follow-up at all
    late = Prev(lead=0, count=150, total=560, at=datetime(2026, 12, 2, 5, 10, tzinfo=UTC))
    assert "up from 150 at 12:10 AM today." in write(one, 0, late)
    old = Prev(lead=0, count=150, total=560, at=datetime(2026, 11, 30, 1, 5, tzinfo=UTC))
    assert not report.follow_up(one, old)
    for before in (prev(0, 150), late):
        for text in report.reports_of(one, before):
            assert not re.search(r"\d (AM|PM)[.,]", text), text
    # the evening's count with no follow-up is not a number of the story
    assert check(texts[0], one) != []


def test_over_half_only_when_the_closings_cross_half() -> None:
    one = story(counts=(300, 0, 0))
    assert templates_of(one, prev(0, 200))[0] is HALF
    head = write(one, 0, prev(0, 200)).split("\n")[0]
    assert head == "Over half of the <City> area's schools closed"
    assert HALF not in templates_of(one, prev(0, 290))  # already over half last night
    assert HALF not in templates_of(story(counts=(250, 0, 0)), prev(0, 200))  # not over half


def test_no_follow_up_for_another_status_a_district_or_a_count_that_did_not_grow() -> None:
    one = story(counts=(212, 31, 9))
    plain = templates_of(one)
    assert templates_of(one, prev(1, 150)) == plain
    assert templates_of(one, prev(0, 212)) == plain
    assert templates_of(story(part="e"), prev(0, 150)) == templates_of(story(part="e"))
    district = story("d", "<District J> Schools", ("#VAwx",), (44, 0, 0), 44)
    assert templates_of(district, prev(0, 40, 44)) == DISTRICT[0]


GOOD = story(named=A[:1])


@pytest.mark.parametrize(
    "change",
    [
        lambda t: t.replace("212", "213"),
        lambda t: t.replace("37%", "38%"),
        lambda t: t.replace("31 delayed and 9 remote", "9 delayed and 31 remote"),
        lambda t: t + "\nOne more line.",
        lambda t: t.replace("Map:", "Map @SnowlightMap"),
        lambda t: t.replace(PLUG, "Find yours: snowlightmap.com"),
        lambda t: t.replace("snowlightmap.com", "example.com"),
        lambda t: t.replace("#INwx", "#INwx #Snow"),
        lambda t: t.replace("#INwx", "#Indiana"),
        lambda t: t.replace("<District A> Schools", "<District Z> Schools"),
        lambda t: t.replace("closed\n", "closed!\n", 1),
        lambda t: "\U0001f6a8 " + t,
        lambda t: "❄️ " + t,
        lambda t: t.replace("<City> area:", "<CITY> AREA:"),
        lambda t: t.replace("Check your district", "Snow day: check your district"),
        lambda t: t.replace("Check your district before heading out.", "More closings likely."),
        lambda t: t.replace("Check your district before heading out.", "Roads will be icy."),
        lambda t: t.replace("Check your district before heading out.", "NWS APX says so."),
        lambda t: t.replace("<City> area: 212", "BREAKING: <City> area: 212"),
        lambda t: t.replace("Check your district", "Details at weather.gov. Check your district"),
    ],
)
def test_check_refuses_a_changed_report(change: Callable[[str], str]) -> None:
    text = write(GOOD, 0)
    assert check(text, GOOD) == []
    assert check(change(text), GOOD)


@pytest.mark.parametrize(
    ("bad", "why"),
    [
        ("Late starts in the <City> area", "says a status"),
        ("Most schools closed in the <City> area", '"mostly" or "half"'),
        ("School closings tomorrow in the <City> area", "is not the story's day"),
        ("Ice closings in the <City> area", "names a cause"),
        ("Weather service closings: <City> area", "reads like the weather service"),
        ("Official closings: <City> area", "reads like the weather service"),
        ("Closings forecast for the <City> area", "is a forecast word"),
        ("SCHOOL CLOSINGS: <City> area", "all-caps"),
        ("Netflix and closings: <City> area", "another company"),
        ("Closings in the <City> area, one two three four", "over 8 words"),
    ],
)
def test_check_refuses_words_the_story_does_not_have(bad: str, why: str) -> None:
    plain = story(counts=(30, 0, 0), total=200)
    base = write(plain, 0)
    problems = check(base.replace(base.split("\n")[0], bad), plain)
    assert any(why in problem for problem in problems), problems
    assert check(base, plain) == []


def test_name_and_place_words_are_not_read_as_the_reports_words() -> None:
    for name in (
        "Storm Lake Comm School District",
        "Tomorrow River School District",
        district_name("BOX ELDER SD", "49"),
    ):
        one = story(counts=(30, 0, 0), total=200, named=named((name, 0, 5)))
        text = write(one, 0)
        assert name in text
        assert check(text, one) == []
    lake = story(where="the Lake Forest area", counts=(30, 0, 0), total=200)
    assert check(write(lake, 0), lake) == []


def test_synthetic_examples_pass() -> None:
    cases = [
        (story(counts=(0, 28, 0), total=200, named=named(("<District A> Schools", 1, 14))), None),
        (story(counts=(212, 31, 9), total=560, named=A), None),
        (story("w", "<State>", ("#INwx",), (1200, 300, 80), 3400, "m", A[:1]), None),
        (story(counts=(470, 20, 0), total=500, named=A), prev(0, 120, 500)),
        (story(counts=(96, 0, 0), total=480, part="e", named=A[:1]), None),
        (story(counts=(0, 58, 0), total=390, part="e"), None),
        (story(counts=(0, 20, 47), total=250, named=named(("<District G> ISD", 2, 10))), None),
        (story("s", "<State>", ("#INwx",), (120, 160, 0), 2900), None),
        (story("d", "<District J> Schools", ("#VAwx",), (44, 0, 0), 44, "m", A[:1]), None),
        (story("d", "Spartanburg District 2", ("#SCwx",), (0, 0, 30), 30, "e"), None),
    ]
    for one, before in cases:
        for turn in range(turns(one, before)):
            text = write(one, turn, before)
            assert check(text, one, before) == [], text
            assert emoji_count(text) == 0
            assert text.endswith("\n" + PLUG)
    assert report.KEPT_NAMES == 1
