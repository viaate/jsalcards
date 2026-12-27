"""KRGV's, KRIS's and KMVT's closings articles: prose is believed only where it is plain.

Every name, date and sentence here is MADE UP, in the forms of the stations' own articles (read
2026-12-26). The proof fixtures (fixtures/history/station-articles/) are real articles masked: no
district's name and none of their words is in them.
"""

import json
from datetime import UTC, date, datetime, timedelta
from time import perf_counter

import pytest
from selectolax.parser import HTMLParser

from snowlight.live.provenance import BOARD_ROW_DATES, DAY_LISTS, lights
from snowlight.predict.labels import SILENT_LISTS
from snowlight.sources.stations import history, notices, station_articles
from snowlight.sources.stations.fixtures import load_entries
from snowlight.sources.stations.model import Listing, ListingState, ShapeError
from snowlight.sources.stations.proof import Proof
from snowlight.sources.stations.registry import StationStatus, load_registry
from snowlight.sources.stations.station_articles import UNREAD, closings_title, parse
from snowlight.sources.stations.storms import WarningDay

REGISTRY = load_registry()
STATIONS = ("station-articles-kmvt", "station-articles-kris", "station-articles-krgv")
ALDER, BIRCH = "SYNTHETIC Alder ISD", "SYNTHETIC Birch CISD"
MON, TUE, WED = "2027-01-11", "2027-01-12", "2027-01-13"
"""A Monday, a Tuesday and a Wednesday; the articles are published the Sunday before."""
TUESDAY, WEDNESDAY, CLOSED = "Tuesday, Jan. 12", "Wednesday, Jan. 13", "Closed"


def krgv(
    *text: str, published: str = "2027-01-10 14:00:00", title: str = "LIST: closures"
) -> bytes:
    return (
        f"<html><head><title>{title}</title>"
        '<link rel="canonical" href="https://www.krgv.com/news/synthetic/"></head><body><article>'
        '<div class="meta-info-container"><span class="timestamp" '
        f"data-datetime=\"{{ts '{published}'}}\"></span></div>"
        f'<div class="article-content">{"".join(text)}</div></article></body></html>'
    ).encode()


def brightspot(
    *text: str,
    published: str = "2027-01-10T14:00:00-0600",
    changed: str | None = None,
    title: str = "Latest cancellations and closures",
) -> bytes:
    data = {
        "@type": "NewsArticle",
        "datePublished": published,
        "dateModified": changed or published,
    }
    return (
        f"<html><head><title>{title}</title>"
        '<link rel="canonical" href="https://www.kristv.com/news/synthetic"/>'
        f'<script type="application/ld+json">{json.dumps(data)}</script></head><body>'
        f'<div class="RichTextArticleBody"><div class="RichTextArticleBody-body">{"".join(text)}'
        "</div></div></body></html>"
    ).encode()


def head(name: str) -> str:
    return f"<p><strong>{name}</strong></p>"


def p(text: str) -> str:
    return f"<p>{text}</p>"


def said(listing: Listing) -> list[tuple[str, str, str]]:
    """Each row's name, day and status, for the rows that say a day is closed or late."""
    return [
        (row.name, str(row.extra["closure_date"]), row.status.partition(": ")[2])
        for row in listing.rows
        if row.status != UNREAD
    ]


def unread(listing: Listing) -> list[str]:
    """The districts an article names and says nothing plain of."""
    found = [row for row in listing.rows if row.status == UNREAD]
    assert all(row.extra == {"closure_date": ""} for row in found)
    return [row.name for row in found]


def one(*sentences: str, name: str = ALDER) -> list[tuple[str, str]]:
    """The days and statuses read from sentences under one district's name."""
    known = head("SYNTHETIC Known ISD") + p("Classes are canceled for Monday, Jan. 11.")
    rows = said(parse(krgv(known, head(name), *map(p, sentences))))
    assert rows[0] == ("SYNTHETIC Known ISD", MON, "Closed")
    return [(day, status) for _, day, status in rows[1:]]


# --- the index ------------------------------------------------------------------------------------


def news_page(*items: tuple[str, str]) -> bytes:
    body = "".join(
        f'<article class=" image-grid-item"><a title="{title}" href="{address}"></a></article>'
        for title, address in items
    )
    return f"<html><head><title>News</title></head><body>{body}</body></html>".encode()


def sitemap(*items: tuple[str, str, str]) -> bytes:
    body = "".join(
        f"<url><loc>{address}</loc><news:news><news:publication_date>{stamp}"
        f"</news:publication_date><news:title>{title}</news:title></news:news></url>"
        for title, address, stamp in items
    )
    return (
        "<?xml version='1.0' encoding='UTF-8'?>\n"
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        f'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">{body}</urlset>'
    ).encode()


def test_an_index_without_a_closings_article_is_empty() -> None:
    other = "SYNTHETIC school board votes on school closures"
    for body in (
        news_page(("SYNTHETIC forecast: cold front", "/news/a"), (other, "/news/b")),
        sitemap((other, "https://www.kristv.com/a", "2027-01-10T14:00:00-05:00")),
    ):
        listing = parse(body)
        assert (listing.state, listing.rows, listing.follows) == (ListingState.EMPTY, (), ())


def test_an_index_leads_to_its_newest_list_before_any_story() -> None:
    story = "SYNTHETIC snowstorm prompts Friday school closures"
    lists = "LIST: SYNTHETIC school districts delaying classes due to weather"
    page = news_page((story, "/news/s"), (lists, "/news/new"), (lists, "/news/old"))
    assert parse(page).state is ListingState.DEFERRED
    assert parse(page).follows == ("/news/new",)
    assert parse(news_page((story, "/news/s"))).follows == ("/news/s",)
    found = parse(
        sitemap(
            (lists, "https://www.kristv.com/old", "2027-01-10T14:00:00-05:00"),
            (lists, "https://www.kristv.com/new", "2027-01-10T14:30:00-05:00"),
            (story, "https://www.kristv.com/story", "2027-01-10T19:00:00-05:00"),
        )
    )
    assert found.follows == ("https://www.kristv.com/new",)


@pytest.mark.parametrize(
    ("title", "sure"),
    [
        ("LIST: School closures and delays announced due to cold weather", 2),
        ("LIST: Delays in effect for SYNTHETIC school districts due to cold front", 2),
        ("SYNTHETIC school districts announce delays due to cold front in the forecast", 2),
        ("SCHOOL CLOSURES: SYNTHETIC districts", 2),
        ("EXTREME WINTER WEATHER: Latest cancellations and closures", 2),
        ("WEDNESDAY SCHOOL UPDATES", 2),
        ("SYNTHETIC snowstorm prompts Friday school closures", 1),
        ("LIST: Best places for SYNTHETIC tacos", 0),
        ("LIST: Schools with the best SYNTHETIC bands", 0),
        ("SYNTHETIC ISD announces school delay due to cold front in the forecast", 0),
        ("School districts vote on closures", 0),
        ("Parents protest possible school closures", 0),
        ("SYNTHETIC road closures due to winter weather", 0),
        ("How school districts decide on closures", 0),
        ("Winter weather: cold front arrives", 0),
        ("Are SYNTHETIC schools closed due to winter weather?", 0),
        ("LIST: Will any SYNTHETIC schools be closed on Tuesday?", 0),
        ("No school closures in SYNTHETIC after winter storm", 0),
        ("LIST: SYNTHETIC summer school closures and delays", 0),
    ],
)
def test_titles(title: str, sure: int) -> None:
    assert closings_title(title) == sure


# --- what a sentence says -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("sentence", "rows"),
    [
        (f"{ALDER} announced all classes for {TUESDAY}, 2027 are canceled.", [(TUE, CLOSED)]),
        ("All campuses and offices will be closed on Tuesday, January 12th.", [(TUE, CLOSED)]),
        (f"There will be no school for {ALDER} on {TUESDAY}.", [(TUE, CLOSED)]),
        (f"Due to inclement weather, {ALDER} will not have classes on {TUESDAY}.", [(TUE, CLOSED)]),
        (
            f"Classes and district operations will be cancelled for {TUESDAY} and {WEDNESDAY}.",
            [(TUE, CLOSED), (WED, CLOSED)],
        ),
        (
            f"{ALDER} is cancelling classes for Monday, Jan. 11 through {WEDNESDAY}.",
            [(MON, CLOSED), (TUE, CLOSED), (WED, CLOSED)],
        ),
        (f"The district will have a two-hour delay on {WEDNESDAY}.", [(WED, "2 Hour Delay")]),
        (f"{ALDER} will delay classes by 1.5 hours on {WEDNESDAY}.", [(WED, "1.5 Hour Delay")]),
        ("Classes will be delayed until 10 a.m. on Wednesday, January 13.", [(WED, "Delayed")]),
        (f"Classes will resume on {WEDNESDAY} with a delayed start.", [(WED, "Delayed")]),
        (f"The district announced a 2-hour or 4-hour delay for {WEDNESDAY}.", [(WED, "Delayed")]),
        (
            f"Classes will be canceled on {TUESDAY}, "
            f"and students will start classes two hours late on {WEDNESDAY}.",
            [(TUE, CLOSED), (WED, "2 Hour Delay")],
        ),
        (
            f"The district has made the decision to close all campuses on {TUESDAY}.",
            [(TUE, CLOSED)],
        ),
        (f"The district will be closed on {TUESDAY}.", [(TUE, CLOSED)]),
        (
            f"The Synthetic Alder Independent School District will be closed on {TUESDAY}.",
            [(TUE, CLOSED)],
        ),
    ],
)
def test_a_plain_sentence_is_a_row_for_its_day(sentence: str, rows: list[tuple[str, str]]) -> None:
    assert one(sentence) == rows


@pytest.mark.parametrize(
    "sentence",
    [
        # Not the whole district, or not its classes.
        "All extracurricular activities for Tuesday, Jan. 12 are canceled.",
        "All after school programs are canceled on Tuesday, Jan. 12.",
        "Elementary schools will be closed on Tuesday, Jan. 12.",
        "The SYNTHETIC Elm campus will be closed on Tuesday, Jan. 12.",
        "Bus routes will be delayed two hours on Tuesday, Jan. 12.",
        "District offices will be closed on Tuesday, Jan. 12 for a meeting.",
        "Staff will have a delayed start on Tuesday, Jan. 12.",
        "Some campuses will be closed on Tuesday, Jan. 12.",
        "Two campuses will be closed on Tuesday, Jan. 12.",
        "The following schools will be closed on Tuesday, Jan. 12.",
        "School offices will be closed on Tuesday, Jan. 12.",
        "SYNTHETIC Alder ISD offices will be closed on Tuesday, Jan. 12.",
        "Classes will run as scheduled and offices will be closed on Tuesday, Jan. 12.",
        # Not certain.
        "Classes may be canceled on Tuesday, Jan. 12.",
        "If roads freeze, classes will be canceled on Tuesday, Jan. 12.",
        "The district is considering a delay on Tuesday, Jan. 12.",
        "A decision on closing schools Tuesday, Jan. 12 will be made tonight.",
        "The district will announce closures for Tuesday, Jan. 12.",
        "Schools are expected to be closed on Tuesday, Jan. 12.",
        "The district announced potential closures for Tuesday, Jan. 12.",
        "Schools will not be closed on Tuesday, Jan. 12.",
        "Classes are no longer canceled on Tuesday, Jan. 12.",
        # Another status.
        "Classes will be remote on Tuesday, Jan. 12 while campuses are closed.",
        "Schools will open on Tuesday, Jan. 12 after being closed.",
        "Classes will resume on Tuesday, Jan. 12.",
        # Another district's.
        "SYNTHETIC Elm ISD will be closed on Tuesday, Jan. 12.",
        # No sure day.
        "Classes are canceled.",
        "Classes are canceled tomorrow.",
        "Classes are canceled on Tuesday.",
        "Classes are canceled on Wednesday, Jan. 12.",
        "Classes are canceled on Tuesday, Feb. 30.",
        "Classes are canceled on Tuesday, Jan. 12, 2026.",
        "Classes are canceled on Tuesday, March 2.",
        "Classes are canceled on Jan. 12.",
        # The words of a closing, in a sentence that says none.
        "There are no school closures on Tuesday, Jan. 12.",
        "There are no classes canceled on Tuesday, Jan. 12.",
        "School closures for Tuesday, Jan. 12 have been canceled.",
        "The district has canceled the closure for Tuesday, Jan. 12.",
        "The closure of schools on Tuesday, Jan. 12 has been suspended.",
        "The announcement of the school closure is on Tuesday, Jan. 12.",
        "On Tuesday, Jan. 12, the district will say schools closed.",
        "The district was closed on Tuesday, Jan. 12.",
        # A part of the district, or a building.
        "One of our campuses will be closed on Tuesday, Jan. 12.",
        "Three of its campuses will be closed on Tuesday, Jan. 12.",
        "Any campus following a delay will be closed on Tuesday, Jan. 12.",
        "Schools without power will be closed on Tuesday, Jan. 12.",
        "Schools with power outages will be closed on Tuesday, Jan. 12.",
        "Classes in buildings with power outages are canceled on Tuesday, Jan. 12.",
        "The district is closing its offices on Tuesday, Jan. 12.",
        "The district will close the building on Tuesday, Jan. 12.",
        "All district and school offices will be closed on Tuesday, Jan. 12.",
        # Other schools, and what is no school at all.
        "Public schools in the area will be closed on Tuesday, Jan. 12.",
        "All public charter schools will be closed on Tuesday, Jan. 12.",
        "School road closures are expected on Tuesday, Jan. 12.",
        "Road closures are in effect in the district on Tuesday, Jan. 12.",
        "Roads in the district are closed on Tuesday, Jan. 12.",
        "Student travel will be canceled on Tuesday, Jan. 12 for all schools.",
        "Classes for staff will be canceled on Tuesday, Jan. 12.",
        "The football game on Tuesday, Jan. 12 is canceled.",
        "Travel to school is delayed on Tuesday, Jan. 12.",
        "The district decision will be made late on Tuesday, Jan. 12.",
        "The district announcement on classes is delayed to Tuesday, Jan. 12.",
        # A closing with something said beside it.
        "Classes for Tuesday, Jan. 12 were canceled last year.",
        "All campuses will be closed on Tuesday, Jan. 12, unless the weather improves.",
        "Classes are canceled for Tuesday, Jan. 12 at two campuses.",
        "Classes are canceled for Tuesday, Jan. 12 only for pre-K.",
        "All schools will be closed on Tuesday, Jan. 12 to visitors.",
        "Schools will be closed on Tuesday, Jan. 12 if needed.",
        "All campuses will be closed to the public on Tuesday, Jan. 12.",
        "Classes on Tuesday, Jan. 12 will not be canceled.",
        "Rumors that classes are canceled on Tuesday, Jan. 12 are false.",
        '"Schools are closed on Tuesday, Jan. 12" is a false post.',
        "A post saying all schools will be closed on Tuesday, Jan. 12 is not true.",
        "Night classes are canceled on Tuesday, Jan. 12.",
        "Dual credit classes are canceled on Tuesday, Jan. 12.",
        "Adult education classes will be canceled on Tuesday, Jan. 12.",
        "Swim classes are canceled on Tuesday, Jan. 12.",
        "Classes at the high school are canceled on Tuesday, Jan. 12.",
        "There will be no school buses on Tuesday, Jan. 12.",
        "There will be no school board meeting on Tuesday, Jan. 12.",
        "No school activities on Tuesday, Jan. 12.",
        "No classes will be missed on Tuesday, Jan. 12.",
        "School will be closed on Tuesday, Jan. 12 for the MLK holiday parade.",
        "All schools in the county are closed on Tuesday, Jan. 12.",
        "All schools but one will be closed on Tuesday, Jan. 12.",
        "Most schools will be closed on Tuesday, Jan. 12.",
        "Almost all campuses will be closed on Tuesday, Jan. 12.",
        "All campuses will be closed on Tuesday, Jan. 12 for students in grades 6-12.",
        "The district will close schools at noon on Tuesday, Jan. 12.",
        "All campuses will close early on Tuesday, Jan. 12.",
        "Classes will be dismissed early on Tuesday, Jan. 12.",
        "Schools will be closed on Tuesday, Jan. 12 from 3 p.m.",
        "All campuses will be closed on Tuesday, Jan. 12 after 2 p.m.",
        "Classes are canceled on Tuesday, Jan. 12 after 1 p.m.",
        "Classes will be canceled on Tuesday, Jan. 12 afternoon.",
        "The district will be closed on Tuesday, Jan. 12 evening.",
        "The district has not canceled classes for Tuesday, Jan. 12.",
        "The district is closed on Tuesday, Jan. 12 in the virtual world.",
        "The district says it is untrue schools are closed on Tuesday, Jan. 12.",
        "All campuses will be closed on Tuesday, Jan. 12?",
        "Will schools be closed on Tuesday, Jan. 12?",
        "Is the district closed on Tuesday, Jan. 12?",
        # A name that only looks like the district's own.
        "East SYNTHETIC Alder ISD will be closed on Tuesday, Jan. 12.",
        "Alderville ISD will be closed on Tuesday, Jan. 12.",
        "SYNTHETIC Alder High School will be closed on Tuesday, Jan. 12.",
        "The City of SYNTHETIC will be closed on Tuesday, Jan. 12.",
    ],
)
def test_any_other_sentence_says_nothing(sentence: str) -> None:
    assert one(sentence) == []


def test_two_words_for_one_day_are_no_word() -> None:
    closed = "Classes are canceled on Tuesday, Jan. 12."
    assert one(closed) == [(TUE, "Closed")]
    assert one(closed, "The district will have a delayed start on Tuesday, Jan. 12.") == []
    for update in (
        "Classes will be held as normal on Tuesday, Jan. 12.",
        "UPDATE: campuses will be open on Tuesday, Jan. 12.",
        "Classes will be held online on Tuesday, Jan. 12.",
        "UPDATE: The district will now have a two-hour delay on Tuesday, Jan. 12.",
        "UPDATE: The district decided against closing on Tuesday, Jan. 12.",
        "UPDATE: SYNTHETIC Alder ISD will hold classes on Tuesday, Jan. 12.",
        "UPDATE: Classes will resume Tuesday.",
        "UPDATE: The closure has been lifted.",
        "UPDATE: Classes will be held tomorrow after all.",
        "Students will learn from home on Tuesday, Jan. 12.",
        "The start time for all students will be 10 a.m.",
        "Staff and students will return on Tuesday, Jan. 12.",
        "We will see everyone on Tuesday, Jan. 12.",
        "Classes are back on.",
        "School is on.",
        "The district has changed its mind.",
        "Correction: this was wrong.",
        "This post was about another district.",
        "An earlier version of this story said the district was closed.",
        "That is not so any more.",
        "This is a drill.",
        "The plan was dropped.",
        "The announcement was made in error.",
        "Doors open at 7 a.m.",
        "Everything is back to normal.",
        "Everyone should report on Tuesday.",
        "The superintendent called it off.",
        "The above was from last year.",
        "That applies to Birch only.",
        "It's a go for Tuesday.",
        "All staff will report and classes will be held on Tuesday, Jan. 12.",
    ):
        assert one(closed, update) == []
    # A sentence on something beside the classes takes nothing back, nor does one of the next day.
    assert one(closed, "Buses will run as normal on Tuesday, Jan. 12.") == [(TUE, "Closed")]
    assert one(closed, "Classes will resume on Wednesday, Jan. 13.") == [(TUE, "Closed")]


def test_a_sentence_belongs_to_the_name_right_above_it() -> None:
    closed = "All campuses will be closed on Tuesday, Jan. 12."
    known = head(ALDER) + p("Classes are canceled for Tuesday, Jan. 12.")
    alder = [(ALDER, TUE, "Closed")]
    for between in (
        "<h2>HIDALGO COUNTY</h2>",
        head("SYNTHETIC College"),
        head("RELATED STORY: SYNTHETIC forecast"),
        p("City of SYNTHETIC"),
    ):
        assert said(parse(krgv(known, between, p(closed)))) == alder
    # Someone else's words, whatever they stand in.
    for theirs in (
        p("SYNTHETIC Valley College (SVC)") + p(closed),
        p("SYNTHETIC College \u201cthe Bears\u201d") + p(closed),
        p(f"SYNTHETIC College announced changes. {closed}"),
        p("SYNTHETIC College has its own plan.") + p(closed),
        f"<div>SYNTHETIC College</div>{p(closed)}",
        f"<table><tr><td>SYNTHETIC College</td></tr></table>{p(closed)}",
        f"<p><strong>SYNTHETIC College</strong> {closed}</p>",
        p("SYNTHETIC Elm ISD has not decided yet.") + p(closed),
    ):
        listing = parse(krgv(head(ALDER), theirs))
        assert (said(listing), unread(listing)) == ([], [ALDER])
    birch = krgv(known, f"<p>{BIRCH}</p>", p(closed))
    assert said(parse(birch)) == [*alder, (BIRCH, TUE, "Closed")]
    # A district named twice is one district, and must not contradict itself.
    late = p("The district will have a two-hour delay on Tuesday, Jan. 12.")
    twice = krgv(known, head(BIRCH), p(closed), head(ALDER), late)
    assert said(parse(twice)) == [(BIRCH, TUE, "Closed")]


def test_a_name_before_a_dash_with_the_time_of_an_update() -> None:
    listing = parse(
        brightspot(
            p("<strong>SCHOOL CANCELLATIONS AND CLOSURES</strong>"),
            p("<strong>TUESDAY, JAN. 12</strong>"),
            f"<ul><li>{ALDER} - {ALDER} will have a delayed start on Tuesday. Buses run late.</li>",
            f"<li><b>{BIRCH}</b> - SUNDAY 2 PM UPDATE - All campuses will be closed on Monday."
            "</li></ul>",
            p("<strong>MONDAY, JAN. 11</strong>"),
            f"<ul><li>{BIRCH} - SUNDAY 2 PM UPDATE - All campuses will be closed on Monday. "
            "Classes will resume on Tuesday with a delayed start.</li>"
            f"<li>{ALDER} - All classes begin at normal hours.</li></ul>",
        )
    )
    # A weekday alone is the day of the heading it stands under, or no day.
    assert said(listing) == [(ALDER, TUE, "Delayed"), (BIRCH, MON, "Closed")]
    assert listing.list_updated_at == datetime(2027, 1, 10, 20, tzinfo=UTC)


STORY = p(
    "So far, SYNTHETIC Cedar School District and the SYNTHETIC Dogwood Charter School are closed "
    "on Monday."
)


def test_a_story_names_its_schools_in_one_sentence() -> None:
    morning = "2027-01-11T07:00:56-0700"
    names = ["SYNTHETIC Cedar School District", "SYNTHETIC Dogwood Charter School"]
    listing = parse(
        brightspot(p("A winter storm has reached SYNTHETIC."), STORY, published=morning)
    )
    assert said(listing) == [(name, MON, "Closed") for name in names]
    # Posted the evening before, the weekday is the next day.
    assert len(parse(brightspot(STORY, published="2027-01-10T19:00:00-0700")).rows) == 2
    for published, changed in (
        ("2027-01-08T19:00:00-0700", None),  # three days before
        (morning, "2027-01-12T08:00:00-0700"),  # changed on another day: which Monday?
        ("2027-01-12T07:00:00-0700", None),  # the day after
    ):
        listing = parse(brightspot(STORY, published=published, changed=changed))
        assert (said(listing), unread(listing)) == ([], names)
    for other in (
        "So far, SYNTHETIC Cedar School District and city hall are closed on Monday.",
        "SYNTHETIC Cedar School District may be closed on Monday.",
        "So far, SYNTHETIC Cedar School District offices are closed on Monday.",
        "If SYNTHETIC Cedar School District is closed on Monday.",
        "Only SYNTHETIC Cedar School District is closed on Monday.",
        "Unlike SYNTHETIC Elm School District, SYNTHETIC Cedar Charter School is closed on Monday.",
        "SYNTHETIC High School Gym is closed on Monday.",
        "SYNTHETIC Cedar School District was closed on Monday.",
        "SYNTHETIC Cedar School District is open on Monday.",
    ):
        with pytest.raises(ShapeError, match="no closing or delay"):
            parse(brightspot(p(other), published=morning))


# --- anything else --------------------------------------------------------------------------------


def test_another_form_is_refused_and_no_word_of_it_is_told() -> None:
    text = p("SYNTHETIC districts have changed their hours.")
    for body in (
        b"",
        b"{}",
        b"<html><body>Down for maintenance</body></html>",
        b"<?xml version='1.0'?><rss></rss>",
        b"<?xml version='1.0'?><urlset",
        sitemap(),
        b"<!DOCTYPE x><urlset></urlset>",
        news_page(("", "/news/a")),
        sitemap(("SYNTHETIC", "https://www.kristv.com/a", "yesterday")),
        krgv(text),
        krgv(text, published="Sunday"),
        brightspot(text),
        brightspot(STORY, published="2027-01-11"),
        brightspot(STORY).replace(b'rel="canonical"', b'rel="other"'),
        krgv(text).replace(b"article-content", b"article-text"),
        brightspot(STORY) + b'<div class="RichTextArticleBody-body"></div>',
    ):
        with pytest.raises(ShapeError) as refused:
            parse(body)
        assert "SYNTHETIC" not in str(refused.value)


def test_a_summer_or_a_wire_story_is_no_list_of_ours() -> None:
    summer = krgv(
        head(ALDER),
        p("All summer school classes have been canceled for Tuesday, Jan. 12."),
        p("Classes have been canceled for Tuesday, Jan. 12."),
        p("The SYNTHETIC summer school is back on Wednesday."),
    )
    wire = krgv(p("SYNTHETIC CITY, N.Y. (AP) — Schools closed across the Northeast."))
    for body in (summer, wire):
        assert parse(body).state is ListingState.EMPTY


def test_a_closing_taken_back_in_any_words_leaves_the_district_named_and_unread() -> None:
    """The row in new words is what takes the old one off the map at the same read."""
    closed = p("Classes are canceled on Tuesday, Jan. 12.")
    birch = head(BIRCH) + closed
    assert unread(parse(krgv(head(ALDER), closed, birch))) == []
    for now in (
        "Classes are back on.",
        "We changed our mind about Tuesday, Jan. 12.",
        "See you tomorrow!",
    ):
        listing = parse(krgv(head(ALDER), p(now), birch))
        assert (said(listing), unread(listing)) == ([(BIRCH, TUE, CLOSED)], [ALDER])


def test_two_districts_in_one_heading_are_no_name() -> None:
    both = head(f"{ALDER} and {BIRCH}") + p("Classes are canceled on Tuesday, Jan. 12.")
    with pytest.raises(ShapeError, match="no closing or delay"):
        parse(krgv(both))


def test_last_years_article_under_a_new_date_says_nothing() -> None:
    """Last year's dates fall on other weekdays, and its text names no year."""
    old = p("Classes are canceled for Tuesday, Jan. 13.") + p("Schools closed on Jan. 12.")
    listing = parse(krgv(head(ALDER), old))
    assert (said(listing), unread(listing)) == ([], [ALDER])


def test_today_in_an_article_with_no_time_of_change_may_be_any_day_since() -> None:
    closed = p("Classes are canceled on Tuesday, Jan. 12.")
    changed = p("Classes are being held today after all.")
    assert said(parse(krgv(head(ALDER), closed, changed))) == []


def test_a_long_sentence_no_form_reads_speed() -> None:
    """A sentence no form reads is given up on at once, however its known words repeat."""
    words = ("all ", "the ", "district ", "classes and ", "offices, ", "due to weather ", "on @ ")
    start = perf_counter()
    for word in words:
        for text in (word * 300, f"all campuses will be closed {word * 300}x"):
            assert station_articles._status(text) is None
    assert perf_counter() - start < 2


def test_a_date_near_the_new_year_is_in_the_right_one() -> None:
    body = krgv(
        head(ALDER),
        p("Classes are canceled for Monday, Jan. 4 and Tuesday, Jan. 5."),
        published="2026-12-31 18:00:00",
    )
    assert said(parse(body)) == [(ALDER, "2027-01-04", "Closed"), (ALDER, "2027-01-05", "Closed")]


# --- the registry and the proof -------------------------------------------------------------------


def counties(source: str) -> set[str]:
    found = REGISTRY.stations[source].counties
    assert found is not None
    return set(found.fips)


def test_the_stations_are_read_lit_by_their_day_and_their_silence_is_no_word() -> None:
    assert {s.id for s in REGISTRY.stations.values() if s.platform == "station-articles"} == set(
        STATIONS
    )
    assert BOARD_ROW_DATES["station-articles"] == "closure_date"
    assert "station-articles" in DAY_LISTS
    # Lit once three of its own lists were read right on different days: KMVT has had one.
    assert {s for s in STATIONS if not lights(s, "station-articles")} == {"station-articles-kmvt"}
    assert set(STATIONS) <= SILENT_LISTS
    for source in STATIONS:
        station = REGISTRY.stations[source]
        assert station.status is StationStatus.ACTIVE
        assert not station.leaids
        assert all(entry.allowed for entry in station.robots)
    assert counties("station-articles-krgv") == {"48061", "48215", "48427", "48489"}
    assert counties("station-articles-kmvt") == {"16083"}


ENTRIES = {
    entry.source_id: entry
    for entry in load_entries(history.DEFAULT_FOLDER)
    if entry.adapter == "station-articles"
}


def test_krgv_is_read_and_proves_nothing_yet() -> None:
    # It publishes days before the storm, and the rule asks for a warning on the article's own day.
    assert set(ENTRIES) == set(STATIONS) - {"station-articles-krgv"}


@pytest.mark.parametrize("source", sorted(ENTRIES))
def test_a_masked_article_proves_the_list_and_names_no_one(source: str) -> None:
    entry = ENTRIES[source]
    body = (history.DEFAULT_FOLDER / entry.file).read_bytes()
    listing = parse(body)
    assert all(row.name.startswith("SYNTHETIC ") for row in listing.rows)
    text = HTMLParser(body.decode()).css_first("article")
    assert text is not None
    lines = [line for line in text.text().splitlines() if line.strip()]
    assert all(line.startswith("SYNTHETIC ") for line in lines)
    # Masked again, it is the same: the slice adds nothing and drops nothing it keeps.
    assert station_articles.mask_body(body) == body
    station = REGISTRY.stations[source]
    proof = Proof(
        source, entry.mode.value, entry.url, entry.captured_at, len(listing.rows), entry.sha256,
        listing.variant, f"fixture history/{entry.file}",
    )  # fmt: skip
    assert proof.address(station) == "former"
    assert proof.proves(station)
    # The rule for a dated post stands: a warning on the day, or no proof.
    day = entry.captured_at.date()
    county = min(counties(source))
    warnings = {
        day + timedelta(days=n): WarningDay(day + timedelta(days=n), 1.0, county) for n in range(3)
    }
    for given, kept in ((warnings, 1), ({}, 0)):
        proofs = {source: [proof]}
        notices.gate_proofs(
            proofs, REGISTRY, live_rows=[], archive_rows=[],
            fixtures=history.DEFAULT_FOLDER.parent, warnings={source: given},
        )  # fmt: skip
        assert len(proofs.get(source, [])) == kept


def test_only_a_filled_article_can_be_masked() -> None:
    masked = station_articles.mask_body(
        krgv(
            head(ALDER),
            p("Classes are canceled for Monday, Jan. 11. Buses stop, says SYNTHETIC Jo."),
        )
    )
    assert b"Alder" not in masked
    assert b"Jo" not in masked
    assert said(parse(masked)) == [("SYNTHETIC 1 School District", MON, "Closed")]
    with pytest.raises(ShapeError):
        station_articles.mask_body(news_page(("SYNTHETIC", "/news/a")))


def test_dates_are_real() -> None:
    assert [date.fromisoformat(day).weekday() for day in (MON, TUE, WED)] == [0, 1, 2]
