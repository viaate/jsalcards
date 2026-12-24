"""The storm report's words (snowlight.social.report): the one layout a kind of story, its
tags, the fit and the check. Stories here are SYNTHETIC (made-up counts, <placeholder> names,
or real place names with made-up counts); the fit loop runs over the real place words of the
map's files (web/public/geo)."""

import re
from collections import Counter
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from pathlib import Path

import pytest

from snowlight.social import report
from snowlight.social.picture import STATES
from snowlight.social.post import draft_mark
from snowlight.social.report import (
    AIM,
    HARD,
    PLUG,
    NoFitError,
    Prev,
    check,
    check_alt,
    hashtags,
    write,
    x_weight,
)
from snowlight.social.rules import emoji_count
from snowlight.social.storm import (
    FIPS_OF,
    POSTAL,
    TWIN_CITIES,
    Named,
    Story,
    anchors,
    cities_of,
    city_tag,
    clear_name,
    district_name,
    name_ok,
    short_name,
    state_name_tag,
    state_shapes,
    tag,
    tags_of,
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
    *,
    city: str | None = "<City>",
    state: str = "Indiana",
    cause: str | None = None,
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
            "city": None if kind in {"s", "w"} else city,
            "state": state,
            "tags": tags,
            "fips": ("18",),
            "closed": counts[0],
            "delayed": counts[1],
            "remote": counts[2],
            "total": total,
            "named": named,
            "cause": cause,
            "closings_at": CLOSINGS_AT if part == "m" else EVENING_AT,
        }
    )


def named(*names: tuple[str, int, int]) -> tuple[Named, ...]:
    return tuple(
        Named(index=i, name=name, status=status, schools=size, short=short_name(name))  # type: ignore[arg-type]
        for i, (name, status, size) in enumerate(names)
    )


def district(  # noqa: PLR0913, PLR0917 - a story's parts
    name: str,
    count: int = 11,
    lead: int = 0,
    part: str = "m",
    city: str | None = "Des Moines",
    state: str = "Iowa",
) -> Story:
    counts = [0, 0, 0]
    counts[lead] = count
    return story(
        "d", name, (tag(FIPS_OF[state]),), tuple(counts), count, part,  # type: ignore[arg-type]
        named((name, lead, count)), city=city, state=state,
    )  # fmt: skip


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


def test_a_metro_report_leads_with_the_place_then_the_number() -> None:
    names = named(
        ("Fort Wayne Community Schools", 0, 50),
        ("East Allen County Schools", 0, 20),
        ("Northwest Allen County Schools", 0, 12),
        ("Bluffton Schools", 1, 4),
    )
    one = story(
        where="the Fort Wayne area", counts=(127, 31, 0), total=204, named=names,
        city="Fort Wayne", cause="snow",
    )  # fmt: skip
    assert write(one) == (
        "Fort Wayne area, Indiana: school closings today\n\n"
        "\u2022 127 schools closed (62% of area schools)\n"
        "\u2022 31 delayed\n"
        "\u2022 Closed include Fort Wayne and East Allen County\n\n"
        "Updated 6:40 AM ET, Wed, Dec 2\n"
        "Map: snowlightmap.com\n"
        "#INwx #FortWayne #SchoolClosings #SnowDay"
    )
    assert x_weight(write(one)) <= AIM
    assert check(write(one), one) == []


def test_a_state_report_counts_public_schools_and_takes_the_states_name_as_a_tag() -> None:
    one = story("w", "Missouri", ("#MOwx",), (912, 120, 8), 2300, state="Missouri")
    assert write(one) == (
        "Missouri: school closings today\n\n"
        "\u2022 912 public schools closed (39% of the state's)\n"
        "\u2022 120 delayed\n"
        "\u2022 8 remote\n\n"
        "Updated 6:40 AM ET, Wed, Dec 2\n"
        "Map: snowlightmap.com\n"
        "#MOwx #Missouri #SchoolClosings"
    )
    dc = story("w", "the District of Columbia", ("#DCwx",), (180, 0, 0), 240,
               state="the District of Columbia")  # fmt: skip
    assert write(dc).startswith("Washington, D.C.: school closings today\n\n")
    assert "180 public schools closed (75% of the city's)" in write(dc)
    assert write(dc).endswith("#DCwx #WashingtonDC #SchoolClosings")
    assert check(write(dc), dc) == []


@pytest.mark.parametrize(
    ("state", "shown"),
    [("New York", "New York State"), ("Washington", "Washington State"), ("Ohio", "Ohio")],
)
def test_a_report_on_a_state_with_a_city_of_its_name_says_it_is_the_state(
    state: str, shown: str
) -> None:
    """The bare "New York" reads as the city, so the first line and the alt text say more."""
    one = story("s", state, (tag(FIPS_OF[state]),), city=None, state=state)
    text = write(one)
    assert text.split("\n", maxsplit=1)[0] == f"{shown}: school closings today"
    assert state_name_tag(state) in text
    assert check(text, one) == []
    alt = f"Snowlight map of {shown}: 212 schools closed today, Wed, Dec 2."
    assert check_alt(alt, one) == []
    if shown != state:
        assert check_alt(alt.replace(shown, state), one)
        assert check(text.replace(f"{shown}:", f"{state}:"), one)
    # Its cities' areas say the state as it is.
    metro = write(story("m", "the <City> area", (tag(FIPS_OF[state]),), state=state))
    assert metro.startswith(f"<City> area, {state}: ")


def test_a_district_report_leads_with_the_city_near_it() -> None:
    one = district("Southeast Polk Community School District")
    assert write(one) == (
        "Des Moines area, Iowa: school closings today\n\n"
        "\u2022 Southeast Polk: all 11 schools closed\n\n"
        "Updated 6:40 AM ET, Wed, Dec 2\n"
        "Map: snowlightmap.com\n"
        "#IAwx #DesMoines #SchoolClosings"
    )
    alone = district("<Town> Public Schools", 30, 1, city=None)
    assert write(alone).startswith(
        "<Town>, Iowa: school delays today\n\n\u2022 All 30 schools in the district delayed\n\n"
    )
    assert write(alone).endswith("#IAwx #Iowa #SchoolDelays")
    remote = district("<Town> Public Schools", 30, 2)
    assert "\u2022 <Town>: all 30 schools on remote learning\n" in write(remote)
    assert write(remote).endswith("#IAwx #DesMoines #RemoteLearning")
    for each in (one, alone, remote):
        assert check(write(each), each) == []


def test_an_evening_report_gives_the_school_days_date_with_tomorrow() -> None:
    for lead, words in enumerate(("school closings", "school delays", "remote learning")):
        counts = [0, 0, 0]
        counts[lead] = 96
        one = story(counts=tuple(counts), total=480, part="e")  # type: ignore[arg-type]
        text = write(one)
        assert text.split("\n")[0] == f"<City> area, Indiana: {words} tomorrow (Wed, Dec 2)"
        assert "Updated 8:05 PM ET, Tue, Dec 1\n" in text
        assert "today" not in text
        assert check(text, one) == []
        assert check(text.replace(" (Wed, Dec 2)", ""), one)


def test_a_follow_up_says_it_grew_since_last_night() -> None:
    one = story()
    text = write(one, prev(0, 150))
    assert text.split("\n\n")[1].split("\n") == [
        "\u2022 212 schools closed, up from 150 last night",
        "\u2022 37% of area schools are closed",
        "\u2022 31 delayed",
        "\u2022 9 remote",
    ]
    assert check(text, one, prev(0, 150)) == []
    assert check(text, one) != []  # the evening's count is no number of the story alone
    assert check(text.replace("150", "151"), one, prev(0, 150)) != []
    state = story("w", "Ohio", ("#OHwx",), (900, 0, 0), 3000, state="Ohio")
    text = write(state, prev(0, 700, 3000))
    assert "\u2022 900 public schools closed, up from 700 last night\n" in text
    assert "\u2022 30% of the state's public schools are closed\n" in text
    assert check(text, state, prev(0, 700, 3000)) == []


def test_no_follow_up_of_another_status_a_district_a_smaller_count_or_an_older_evening() -> None:
    one, plain = story(), write(story())
    assert write(one, prev(1, 150)) == plain
    assert write(one, prev(0, 212)) == plain
    assert write(story(part="e"), prev(0, 150)) == write(story(part="e"))
    town = district("<Town> Schools", 44)
    assert write(town, prev(0, 40, 44)) == write(town)
    before = Prev(lead=0, count=150, total=560, at=EVENING_AT - timedelta(days=1))
    assert write(one, before) == plain
    noon = Prev(lead=0, count=150, total=560, at=datetime(2026, 12, 1, 17, 0, tzinfo=UTC))
    assert write(one, noon) == plain  # not "last night"


def test_a_report_a_few_minutes_later_is_another_text() -> None:
    """X refuses a duplicate, and so do our own marks: one wording a story, but the time and
    the date are in it, so a later report of the same numbers is its own."""
    one = story()
    later = one.model_copy(update={"closings_at": CLOSINGS_AT + timedelta(minutes=10)})
    tomorrow = one.model_copy(
        update={"closings_at": CLOSINGS_AT + timedelta(days=1), "day": date(2026, 12, 3)}
    )
    marks = {draft_mark(write(each)) for each in (one, later, tomorrow)}
    assert len(marks) == 3
    assert write(one) == write(story())  # the same reading gives the same text


def test_times_say_the_zone_of_the_areas_clock() -> None:
    assert report.clock(CLOSINGS_AT, "America/Chicago") == "5:40 AM CT"
    assert report.clock(CLOSINGS_AT, "America/Phoenix") == "4:40 AM MT"
    assert report.clock(CLOSINGS_AT, "Pacific/Honolulu") == "1:40 AM HT"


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
        ("Lakeview Sch. District (Calhoun)", "26", "Lakeview School District (Calhoun)"),
        ("DeKalb Co Ctl United Sch Dist", "17", "DeKalb County Central United School District"),
        ("North Chicago SD 187", "17", "North Chicago SD 187"),
        ("Batavia USD 101", "17", "Batavia USD 101"),
        ("Rock Hill 3", "45", "Rock Hill District 3"),
        ("Corpus Christi ISD", "48", "Corpus Christi ISD"),
        ("Coal City CUSD 1", "17", "Coal City CUSD 1"),
        # F2: "Place 0N" is a district's number only in South Carolina, and only when no
        # word of the name already says what the number is
        ("Spartanburg 02", "45", "Spartanburg District 2"),
        ("Lexington 01", "45", "Lexington District 1"),
        ("Spartanburg 02", "18", "Spartanburg District 2"),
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
        ("NORTH KANSAS CITY 74", "29", "North Kansas City District 74"),
        # a bare number is the district's, never a count ("Independence 30 schools")
        ("INDEPENDENCE 30", "29", "Independence District 30"),
        ("Minot 1", "38", "Minot District 1"),
        # a legal tail the directory cut, or that says the place again
        ("Flint School District of the City of", "26", "Flint School District"),
        ("Harper Woods The School District of the City of", "26", "Harper Woods School District"),
        ("Littleton School District No. 6 in the county of Arapahoe", "08",
         "Littleton School District No. 6"),
        ("Pueblo School District No. 60 in the county of Pueblo and", "08",
         "Pueblo School District No. 60"),
        ("Shawnee Mission Pub Sch", "20", "Shawnee Mission Public School"),
        ("Dudley-Charlton Reg", "25", "Dudley-Charlton Regional schools"),
        ("Pitman Boro School District", "34", "Pitman Borough School District"),
        ("Detroit Lakes Public School District.", "27", "Detroit Lakes Public School District"),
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
        "community", "school", "schools", "corporation", "district", "county", "central",
        "public", "regional", "borough",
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


def test_every_city_and_state_has_a_tag_of_its_own() -> None:
    """Every city a report can lead with and every state: letters and digits only, no two
    alike, no bare name that is another state, a word or a better known place."""
    found = anchors(cities_of(ROOT), state_shapes(ROOT))
    assert len(found) > 200
    tags = [city_tag(anchor.city.name, anchor.state) for anchor in found]
    names = [state_name_tag(state) for state in STATES.values() if "Columbia" not in state]
    assert len(set(tags) | set(names)) == len(tags) + len(names)
    for each in tags + names:
        assert re.fullmatch(r"#[A-Z][A-Za-z]{2,30}", each), each
    bare = {state.replace(" ", "").lower() for state in STATES.values()}
    assert not {each[1:].lower() for each in tags} & bare
    repeated = {name for name, n in Counter(anchor.city.name for anchor in found).items() if n > 1}
    assert repeated <= TWIN_CITIES
    for anchor in found:
        if anchor.city.name in TWIN_CITIES:
            assert city_tag(anchor.city.name, anchor.state).endswith(POSTAL[FIPS_OF[anchor.state]])
    for city, state, shown in (
        ("Fort Wayne", "Indiana", "#FortWayne"),
        ("St. Louis", "Missouri", "#StLouis"),
        ("O'Fallon", "Missouri", "#OFallonMO"),
        ("Mobile", "Alabama", "#MobileAL"),
        ("Portland", "Maine", "#PortlandME"),
        ("New York", "New York", "#NYC"),
        ("Washington", "the District of Columbia", "#WashingtonDC"),
    ):
        assert city_tag(city, state) == shown
    assert state_name_tag("North Carolina") == "#NorthCarolina"
    assert state_name_tag("Washington") == "#WashingtonState"


def test_a_report_has_3_to_5_tags_and_snow_only_from_the_storys_own_data() -> None:
    two = ("#OHwx", "#KYwx")
    snowy = story(tags=two, cause="snow")
    assert hashtags(snowy) == ("#OHwx", "#KYwx", "#City", "#SchoolClosings", "#SnowDay")
    assert write(snowy).split("\n")[-1] == " ".join(hashtags(snowy))
    for other in (
        story(cause="cold"),
        story(),
        story(counts=(3, 90, 0), cause="snow"),
    ):
        assert "#SnowDay" not in write(other)
        assert len(hashtags(other)) == 3
        assert check(write(other) + " #SnowDay", other) != []


@pytest.mark.parametrize(
    ("name", "short"),
    [
        ("Southeast Polk Community School District", "Southeast Polk"),
        ("East Allen County Schools", "East Allen County"),
        ("Fort Wayne Community Schools", "Fort Wayne"),
        ("Des Moines Independent Community School District", "Des Moines"),
        ("Hempstead Union Free School District", "Hempstead"),
        ("Newton Falls Exempted Village School District", "Newton Falls"),
        ("Rochester City School District", "Rochester City"),
        ("Kansas City Public Schools", "Kansas City"),
        ("Indian Prairie CUSD 204", "Indian Prairie"),
        ("Adrian R-III", "Adrian"),
        ("MSD Lawrence Township", "Lawrence Township"),
        ("School District of Philadelphia", "Philadelphia"),
        ("Boston schools", "Boston"),
        ("Shawnee Mission Public School", "Shawnee Mission"),
        ("Littleton School District No. 6", "Littleton"),
        ("Douglas County School District No. Re 1", "Douglas County"),
        ("Limon School District No. Re 4J", "Limon"),
        ("Palmyra District O R 1", "Palmyra"),
        ("Independence District 30", "Independence District 30"),
        ("Saginaw Intermediate School District", "Saginaw Intermediate School District"),
        ("Mountain Valley School District No. Re 1", "Mountain Valley School District No. Re 1"),
        # kept whole: a direction, a state, a plain word, a number, a high school district,
        # the letters alone, a far away place
        ("Northwest Local Schools", "Northwest Local Schools"),
        ("North Central School District", "North Central School District"),
        ("Nevada Community School District", "Nevada Community School District"),
        ("Reading School District", "Reading School District"),
        ("University Schools", "University Schools"),
        ("Paris ISD", "Paris ISD"),
        ("Region 4", "Region 4"),
        ("District 2", "District 2"),
        ("Phoenix Union High School District", "Phoenix Union High School District"),
        ("Hawaii Department of Education", "Hawaii Department of Education"),
        ("AHSTW Community School District", "AHSTW Community School District"),
        ("School District of the Chathams", "School District of the Chathams"),
    ],
)
def test_a_short_name_drops_only_the_words_that_say_it_is_a_district(name: str, short: str) -> None:
    assert short_name(name) == short


def test_an_intermediate_district_of_michigan_keeps_its_letters() -> None:
    """Michigan's "ISD" is a county's intermediate district; anywhere else an independent one."""
    assert short_name("Saginaw ISD", "26") == "Saginaw ISD"
    assert short_name("Saginaw ISD", "48") == "Saginaw"


@pytest.mark.parametrize(
    ("short", "shown"),
    [
        ("Billings Elem", "Billings Elementary schools"),
        ("Chula Vista Elementary", "Chula Vista Elementary schools"),
        ("Kern High", "Kern High schools"),
        ("Sweetwater Union High", "Sweetwater Union High schools"),
        ("Billings H S", "Billings High schools"),
        ("<Town> HS", "<Town> High schools"),
        ("<Town> Middle", "<Town> Middle schools"),
        ("<Town> Jr High", "<Town> Jr High schools"),
        ("<Town> Primary", "<Town> Primary schools"),
        ("<Town> Academy", "<Town> Academy schools"),
        ("<Town> Charter", "<Town> Charter schools"),
        ("<Town> Prep", "<Town> Prep schools"),
        ("Plains K-12", "Plains K-12 schools"),
        ("Greece Central", "Greece Central schools"),
        ("Greenfield-Central", "Greenfield-Central schools"),
        ("Fall Mountain Regional", "Fall Mountain Regional schools"),
        ("Shawnee Mission Public School", "Shawnee Mission Public Schools"),
        # a district's own words, or a place: nothing is added
        ("Southeast Polk", "Southeast Polk"),
        ("East Allen County", "East Allen County"),
        ("Kansas City (Kansas)", "Kansas City (Kansas)"),
        ("Cleveland schools", "Cleveland schools"),
        ("Orange Unified", "Orange Unified"),
        ("Sioux Center", "Sioux Center"),
        ("Central Bucks", "Central Bucks"),
        ("Highlands", "Highlands"),
        ("S and S", "S and S"),
        ("Phoenix Union High School District", "Phoenix Union High School District"),
    ],
)
def test_no_name_in_a_list_reads_as_one_school(short: str, shown: str) -> None:
    assert clear_name(short) == shown
    assert clear_name(shown) == shown


def test_a_name_with_schools_in_it_is_not_followed_by_schools_again() -> None:
    for label in ("Kern High schools", "Pearl Public Schools"):
        one = story("d", label, counts=(25, 0, 0), total=25, named=named((label, 0, 25)))
        one = one.model_copy(update={"named": (one.named[0].model_copy(update={"short": label}),)})
        assert f"\u2022 {label}: all 25 closed\n" in write(one)
        assert check(write(one), one) == []


def test_the_check_refuses_a_name_that_reads_as_one_school() -> None:
    for name in ("Kern High", "Billings Elem", "School of the <Osage>", "<Town> High School"):
        one = story(named=(Named(index=0, name=name, status=0, schools=9, short=name),))
        assert f'"{name}" reads as one school' in check(write(one), one)


def test_a_report_about_one_district_carries_its_tag() -> None:
    def of(name: str, own: str, city: str | None, part: str = "m") -> Story:
        one = district(name, city=city, part=part)
        return one.model_copy(
            update={"named": (one.named[0].model_copy(update={"tag": own}),), "cause": "snow"}
        )

    one = of("Southeast Polk Community School District", "#SoutheastPolk", "Des Moines")
    last = "#IAwx #DesMoines #SoutheastPolk #SchoolClosings #SnowDay"
    assert write(one).split("\n")[-1] == last
    assert check(write(one), one) == []
    assert check(write(one).replace(" #SoutheastPolk", " #WestPolk"), one) != []
    alone = of("<Town> Public Schools", "#Town", None)
    assert write(alone).split("\n")[-1] == "#IAwx #Iowa #Town #SchoolClosings #SnowDay"
    same = of("Des Moines Independent Community School District", "#DesMoines", "Des Moines")
    assert write(same).split("\n")[-1] == "#IAwx #DesMoines #SchoolClosings #SnowDay"
    # too long: the snow tag goes, then the district's, never the city's
    long = of("<Q> " + "y" * 90, "#Qyyyyy", "Des Moines", "e")
    assert write(long).split("\n")[-1] == "#IAwx #DesMoines #SchoolClosings"
    assert check(write(long), long) == []
    metro = story(named=(Named(index=0, name="<A>", status=0, schools=9, tag="#Aaaa"),))
    assert "#Aaaa" not in write(metro)


def test_every_word_of_a_report_is_cased_as_the_voice_writes_it() -> None:
    """F3: the whole text, names included, holds no all-caps word but the acronym set, the
    clock's AM/PM, a zone mark and a tag's own letters; over real-shaped all-caps names, as
    the report and the storm card's alt text."""
    from snowlight.social.cards import storm_alt  # noqa: PLC0415 - one test

    shown = [district_name(raw, "45") for raw in SHOUTED]
    allowed = report.CAPS_OK
    for name in shown:
        for one in (
            district(name, 40, city=None),
            district(name, 40),
            story(named=named(*((other, 0, 12) for other in shown[:6]))),
        ):
            text = write(one)
            assert check(text, one) == [], text
            for words in (text.rsplit("\n", 1)[0], storm_alt(one)):
                assert all(word in allowed for word in re.findall(r"\b[A-Z]{2,}\b", words)), words
    shout = district("BROWNSVILLE ISD", 40, city=None)
    assert any("all-caps" in why for why in check(write(shout), shout))


@pytest.mark.parametrize(
    ("raw", "ok"),
    [
        ("Roe 17 Dewitt/Livingston/McLean", False),
        ("Twp Hs Dst 214 Cmty", False),
        ("DeKalb Co Ctl United Sch Dist", True),
        ("North Chicago SD 187", True),
        ("Huntley Comm Sch Dist 158", True),
        ("SCHOOL OF THE <OSAGE>", False),
        ("<County> Technical High School", False),
        ("<Valley> Institute of Technology District", False),
        ("<State> School for the Deaf", False),
        ("<State> Schools for the Deaf and the Blind", True),
        ("PEMISCOT CO. SPEC. SCH. DIST.", False),
        ("School District of <Town>", True),
        ("Mattawan Consolidated School", True),
        ("Kern High", True),
    ],
)
def test_a_slash_or_three_vowelless_abbreviations_is_never_named(raw: str, ok: bool) -> None:
    """S-g: an agency's list of places ("/") or a name of abbreviations is never named, nor one
    that says one school."""
    assert name_ok(raw) is ok


LONG = named(*((f"{'Xx' * 25} {i} High School District", i % 3, 5) for i in range(6)))


def _stories() -> list[Story]:
    """A story of each kind over every real place (each city that can lead, every state), its
    widest counts, two state tags, long names, with and without snow."""
    out: list[Story] = []
    places: list[tuple[str, str, str | None, str, tuple[str, ...]]] = [
        ("m", f"the {a.city.name} area", a.city.name, a.state, ("#MDwx", "#DCwx"))
        for a in anchors(cities_of(ROOT), state_shapes(ROOT))
    ]
    places += [
        (kind, state, None, state, (tag(FIPS_OF[state]),))
        for state in STATES.values()
        for kind in ("s", "w")
    ]
    for kind, where, city, state, tags in places:
        for lead in range(3):
            for part in ("m", "e"):
                counts = [1100, 1100, 1100]
                counts[lead] = 9200
                out.append(
                    story(kind, where, tags, tuple(counts), 12123, part, LONG,  # type: ignore[arg-type]
                          city=city, state=state, cause="snow")
                )  # fmt: skip
    for name in (
        "Xx" * 20 + "x Schools Ab Cd Ef",
        "Abcdefghij Klmnopqrst Uvwxyzabcd Efgh Opqrst",
    ):
        for lead in range(3):
            for part in ("m", "e"):
                for city in (None, "Colorado Springs"):
                    out.append(district(name, 999, lead, part, city, "Colorado"))
    return out


def test_every_report_over_every_real_place_is_in_the_shape_and_fits() -> None:
    posts = 0
    for one in _stories():
        befores = [None, prev(one.lead, 9000, 12123)] if one.kind != "d" else [None]
        for before in befores if one.part == "m" else [None]:
            text = write(one, before)
            assert x_weight(text) <= HARD, text
            head, facts, end = text.split("\n\n")
            assert head.startswith(one.place + ": "), text
            assert f"{one.lead_count:,} " in facts.split("\n")[0] or one.kind == "d", text
            assert all(line.startswith("\u2022 ") for line in facts.split("\n")), text
            assert end.split("\n")[1] == PLUG
            assert 3 <= len(re.findall(r"#\w+", text)) <= 5, text
            assert one.place_tag in text, text
            assert not NOT_OURS.search(text), text
            assert "@" not in text, text
            assert "!" not in text, text
            assert emoji_count(text) == 0, text
            assert check(text, one, before) == [], text
            posts += 1
    assert posts > 1_500


def test_what_goes_first_when_a_report_is_long() -> None:
    """Districts down to one, the snow tag, the other statuses, the last district and the
    second state's tag; never the place, the number, the date and time or the map line."""

    def of(width: int, count: int = 3) -> Story:
        names = tuple(
            Named(index=i, name=f"<Q{i}>{'y' * width}", status=0, schools=9) for i in range(count)
        )
        return story(tags=("#INwx", "#OHwx"), named=names, cause="snow")

    seen: list[tuple[int, bool, bool, bool]] = []
    for width in range(1, 110):
        one = of(width)
        text = write(one)
        assert check(text, one) == [], text
        shape = (text.count("<Q"), "#SnowDay" in text, "31 delayed" in text, "#OHwx" in text)
        if not seen or seen[-1] != shape:
            seen.append(shape)
        for kept in ("<City> area, Indiana", "212 schools closed (37%", "Updated 6:40 AM ET", PLUG):
            assert kept in text
        assert "#City" in text
    assert seen == [
        (3, True, True, True),
        (2, True, True, True),
        (1, True, True, True),
        (1, False, True, True),
        (1, False, False, True),
        (0, False, False, True),
    ]
    five = of(1, 5)
    assert write(five).count("<Q") <= report.NAMES_MAX
    huge = district("W" * 119, 300, 2, "e", city=None)
    with pytest.raises(NoFitError):
        write(huge)
    assert "it is not the report the story gives" in check("", huge)


def test_only_districts_of_the_lead_status_are_named_biggest_first() -> None:
    names = named(("<Alder> Schools", 0, 30), ("<Birch> Schools", 1, 25), ("<Cedar> Schools", 0, 4))
    assert "\u2022 Closed include <Alder> and <Cedar>\n\n" in write(story(named=names))
    delays = write(story(named=names, counts=(40, 90, 0)))
    assert "\u2022 40 closed\n\u2022 Delayed include <Birch>\n\n" in delays
    alone = write(story(named=names, counts=(212, 0, 0)))
    assert "(37% of area schools)\n\u2022 Includes <Alder> and <Cedar>\n\n" in alone
    assert "nclude" not in write(story(named=names[1:2]))


def test_the_check_takes_a_names_own_short_capitals_only() -> None:
    """SF-3: a short capital run of the story's own name ("MFL") passes the check; the same
    word outside the story's names is refused."""
    one = story(named=named(("MFL MarMac Community School District", 0, 30)))
    text = write(one)
    assert "Closed include MFL MarMac\n" in text
    assert check(text, one) == []
    other = story(named=named(("<District A> Schools", 0, 30)))
    swapped = write(other).replace("<District A>", "MFL")
    assert any("all-caps" in why for why in check(swapped, other))


GOOD = story(named=A[:1])


@pytest.mark.parametrize(
    "change",
    [
        lambda t: t.replace("212", "213"),
        lambda t: t.replace("37%", "38%"),
        lambda t: t.replace("31 delayed", "9 delayed"),
        lambda t: t + "\nOne more line.",
        lambda t: t.replace("Map:", "Map @SnowlightMap"),
        lambda t: t.replace(PLUG, "Find yours: snowlightmap.com"),
        lambda t: t.replace("snowlightmap.com", "example.com"),
        lambda t: t.replace("#INwx", "#INwx #Snow"),
        lambda t: t.replace("#INwx", "#OHwx"),
        lambda t: t.replace(" #SchoolClosings", ""),
        lambda t: t.replace("#City ", ""),
        lambda t: t.replace("#City #SchoolClosings", "#SchoolClosings #City"),
        lambda t: t.replace("<District A>", "<District Z>"),
        lambda t: t.replace("closings today\n", "closings today!\n", 1),
        lambda t: "\U0001f6a8 " + t,
        lambda t: "\u2744\ufe0f " + t,
        lambda t: t.replace("<City> area", "<CITY> AREA"),
        lambda t: t.replace("Indiana", "Illinois"),
        lambda t: t.replace("Wed, Dec 2", "Thu, Dec 3"),
        lambda t: t.replace("Wed, Dec 2", "Wed"),
        lambda t: t.replace("6:40 AM", "6:41 AM"),
        lambda t: t.replace("\u2022 31 delayed", "31 delayed"),
        lambda t: t.replace("\u2022 31 delayed", "\u2022 More closings likely"),
        lambda t: t.replace("\u2022 31 delayed", "\u2022 Roads will be icy"),
        lambda t: t.replace("<City> area", "BREAKING: <City> area"),
        lambda t: t.replace("Updated", "Details at weather.gov. Updated"),
    ],
)
def test_check_refuses_a_changed_report(change: Callable[[str], str]) -> None:
    text = write(GOOD)
    assert check(text, GOOD) == []
    assert change(text) != text
    assert check(change(text), GOOD)


@pytest.mark.parametrize(
    ("bad", "why"),
    [
        ("5 delayed", "says a status"),
        ("Most schools closed", 'says "most"'),
        ("Closed statewide", 'says "most"'),
        ("All schools closed", '"all" where it is not true'),
        ("Closed tomorrow", "is not the story's day"),
        ("Closed Friday", "is not the story's day"),
        ("Up from 30 last night", "is not the story's day"),
        ("Closed on Dec 4", "a date the story does not give"),
        ("Closed for ice", "names a cause"),
        ("Closed for snow", "names a cause"),
        ("The weather service says so", "reads like the weather service"),
        ("Official closings", "reads like the weather service"),
        ("Closings forecast", "is a forecast word"),
        ("CLOSED", "all-caps"),
        ("Netflix and closings", "another company"),
        ("Closed: see example.com", "a link or a domain"),
        ("77 closed", "is not a number of the story"),
        ("16% closed", "is not a share of the story"),
    ],
)
def test_check_refuses_words_the_story_does_not_have(bad: str, why: str) -> None:
    plain = story(counts=(30, 0, 0), total=200)
    text = write(plain)
    fact = text.split("\n\n")[1]
    problems = check(text.replace(fact, f"{fact}\n\u2022 {bad}"), plain)
    assert any(why in problem for problem in problems), problems
    assert check(text, plain) == []


def test_name_and_place_words_are_not_read_as_the_reports_words() -> None:
    for name in (
        "Storm Lake Community School District",
        "Tomorrow River School District",
        district_name("BOX ELDER SD", "49"),
    ):
        one = story(counts=(30, 0, 0), total=200, named=named((name, 0, 5)))
        text = write(one)
        assert short_name(name) in text
        assert check(text, one) == []
    lake = story(where="the Lake Forest area", city="Lake Forest", counts=(30, 0, 0), total=200)
    assert check(write(lake), lake) == []


def test_the_alt_text_says_the_reports_place_number_and_day() -> None:
    from snowlight.social.cards import storm_alt  # noqa: PLC0415 - one test

    one = story(counts=(212, 31, 0))
    alt = storm_alt(one)
    assert alt == (
        "Snowlight map of <City> area, Indiana: 212 schools closed today, Wed, Dec 2. The closed"
        " and delayed schools glow."
    )
    assert check_alt(alt, one) == []
    town = district("<Town> Schools", 44, part="e")
    assert storm_alt(town) == (
        "Snowlight map of <Town>, Des Moines area, Iowa: 44 schools closed tomorrow, Wed, Dec 2."
        " The closed schools glow."
    )
    for bad in (
        alt.replace("212", "213"),
        alt.replace("today", "tomorrow"),
        alt.replace("Dec 2", "Dec 3"),
        alt.replace("delayed", "remote"),
        alt.replace("<City>", "<Town>"),
        alt + " 9 more.",
    ):
        assert check_alt(bad, one), bad
