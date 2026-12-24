"""KIFI's closings articles read whole: from the bytes its REST list answers with to the map.

The registry's own entry is read by its real adapter, the live row reader, the ledger and the
resolver with the real status reader. The articles are MADE UP in the form the newsroom has
written since December 2026, schools named with no status under a sentence that says they are
closed, and so are their districts."""

import json
from datetime import UTC, date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from live.lists import ALDER, BIRCH, CEDAR, Lists, Where, both

KIFI = "npg-articles-kifi"
IDAHO = Where("ID", "16", "16019", "America/Boise")
TUESDAY, WEDNESDAY = date(2027, 1, 12), date(2027, 1, 13)
ALDER_NAME, BIRCH_NAME = "SYNTHETIC Alder School District 58", "SYNTHETIC Birch School District 59"
CEDAR_NAME = "SYNTHETIC Cedar Academy"
ICY = "Multiple Schools Close Tuesday Due to Icy Roads"
AS_OF = "<p>As of Tuesday morning, these school districts have announced closures:</p>"
LATE = f"<p>{CEDAR_NAME} opens after a <strong>two-hour late start</strong>.</p>"
NOTHING = b"[]"


def names(*found: str) -> str:
    return f"<ul>{''.join(f'<li>{name}</li>' for name in found)}</ul>"


def article(title: str, text: str, *, at: str, changed: str | None = None) -> bytes:
    """The REST list with one article, published and last changed at these local times."""
    first, last = (
        datetime.fromisoformat(when)
        .replace(tzinfo=ZoneInfo(IDAHO.zone))
        .astimezone(UTC)
        .strftime("%Y-%m-%dT%H:%M:%S")
        for when in (at, changed or at)
    )
    post = {
        "id": 1,
        "date_gmt": first,
        "modified_gmt": last,
        "link": "https://localnews8.com/alerts/2027/01/12/synthetic/",
        "title": {"rendered": title},
        "content": {"rendered": text},
    }
    return json.dumps([post]).encode()


def lists(folder: Path) -> Lists:
    found = Lists(folder, IDAHO, KIFI)
    found.district(ALDER_NAME, ALDER)
    found.district(BIRCH_NAME, BIRCH)
    found.school(CEDAR_NAME, CEDAR)
    found.warm("2027-01-11 18:00", {KIFI: NOTHING})
    return found


def test_an_article_lights_its_names_on_the_day_it_names_and_no_other(tmp_path: Path) -> None:
    found = lists(tmp_path)
    posted = article(ICY, AS_OF + names(ALDER_NAME) + LATE, at="2027-01-12 06:09")
    found.read(KIFI, "2027-01-12 06:10", posted)
    assert found.lit("2027-01-12 06:10") == both(ALDER, TUESDAY, "CLOSED")
    # Two hours later it names one more district.
    more = article(
        ICY,
        AS_OF + names(ALDER_NAME, BIRCH_NAME) + LATE,
        at="2027-01-12 06:09",
        changed="2027-01-12 08:50",
    )
    found.read(KIFI, "2027-01-12 08:55", more)
    tuesday = {**both(ALDER, TUESDAY, "CLOSED"), **both(BIRCH, TUESDAY, "CLOSED")}
    assert found.lit("2027-01-12 08:55") == tuesday
    # It stands on the site through Wednesday morning, and says nothing of Wednesday.
    for when in ("2027-01-12 19:00", "2027-01-13 05:30", "2027-01-13 09:00"):
        found.read(KIFI, when, more)
        assert not {place for place in found.lit(when) if place[1] != TUESDAY}


def test_an_article_posted_the_evening_before_lights_the_next_day(tmp_path: Path) -> None:
    found = lists(tmp_path)
    lead = "<p>Many other districts have also announced closures Tuesday, including:</p>"
    title = "More school closures announced across Eastern Idaho"
    posted = article(title, lead + names(ALDER_NAME, BIRCH_NAME), at="2027-01-11 20:30")
    found.read(KIFI, "2027-01-11 20:35", posted)
    lit = {**both(ALDER, TUESDAY, "CLOSED"), **both(BIRCH, TUESDAY, "CLOSED")}
    assert found.lit("2027-01-11 20:35") == lit
    found.read(KIFI, "2027-01-12 06:00", posted)
    assert found.lit("2027-01-12 06:00") == lit


def test_an_article_first_read_a_day_late_lights_nothing_of_that_day(tmp_path: Path) -> None:
    found = lists(tmp_path)
    posted = article(ICY, AS_OF + names(ALDER_NAME), at="2027-01-12 06:09")
    found.read(KIFI, "2027-01-13 05:30", posted)
    assert not {place for place in found.lit("2027-01-13 05:30") if place[1] == WEDNESDAY}


def test_names_under_any_other_sentence_light_nothing(tmp_path: Path) -> None:
    found = lists(tmp_path)
    for lead in (
        "<p>As of Tuesday morning, the following districts are closed or delayed:</p>",
        "<p>The following districts have announced closures:</p>",
        "<p>The following districts have announced a two-hour late start Tuesday:</p>",
    ):
        posted = article(ICY, lead + names(ALDER_NAME) + LATE, at="2027-01-12 06:09")
        found.read(KIFI, "2027-01-12 06:10", posted)
        assert found.lit("2027-01-12 06:10") == {}


def test_a_whole_districts_story_lights_the_date_it_gives(tmp_path: Path) -> None:
    found = lists(tmp_path)
    text = (
        "<p>IDAHO FALLS, Idaho (KIFI)&#8211; Following a night of heavy snow, all "
        "Alder School District 58 schools will be closed tomorrow, Wednesday Jan. 13.</p>"
    )
    found.district("Alder School District 58", ALDER)
    title = "Emergency school closures at District 58"
    found.read(KIFI, "2027-01-12 20:35", article(title, text, at="2027-01-12 20:32"))
    assert found.lit("2027-01-12 20:35") == both(ALDER, WEDNESDAY, "CLOSED")
