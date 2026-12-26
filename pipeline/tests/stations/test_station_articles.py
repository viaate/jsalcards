"""KRGV's, KRIS's and KMVT's closings articles: prose is believed only where it is plain.

Every name, date and sentence here is MADE UP, in the forms of the stations' own articles (read
2026-12-26). The proof fixtures (fixtures/history/station-articles/) are real articles masked: no
district's name and none of their words is in them.
"""

import json
from datetime import UTC, date, datetime, timedelta

import pytest
from selectolax.parser import HTMLParser

from snowlight.live.provenance import BOARD_ROW_DATES, DAY_LISTS, NOT_YET_LIT
from snowlight.predict.labels import SILENT_LISTS
from snowlight.sources.stations import history, notices, station_articles
from snowlight.sources.stations.fixtures import load_entries
from snowlight.sources.stations.model import Listing, ListingState, ShapeError
from snowlight.sources.stations.proof import Proof
from snowlight.sources.stations.registry import StationStatus, load_registry
from snowlight.sources.stations.station_articles import closings_title, parse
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
    """Each row's name, day and status."""
    return [
        (row.name, str(row.extra["closure_date"]), row.status.partition(": ")[2])
        for row in listing.rows
    ]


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
        "All summer school classes have been canceled for Tuesday, Jan. 12.",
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
    ):
        assert one(closed, update) == []
    # Said of the next day, it takes nothing back.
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
    listing = parse(
        brightspot(p("A winter storm has reached SYNTHETIC."), STORY, published=morning)
    )
    names = ["SYNTHETIC Cedar School District", "SYNTHETIC Dogwood Charter School"]
    assert said(listing) == [(name, MON, "Closed") for name in names]
    # Posted the evening before, the weekday is the next day.
    assert len(parse(brightspot(STORY, published="2027-01-10T19:00:00-0700")).rows) == 2
    for published, changed in (
        ("2027-01-08T19:00:00-0700", None),  # three days before
        (morning, "2027-01-12T08:00:00-0700"),  # changed on another day: which Monday?
        ("2027-01-12T07:00:00-0700", None),  # the day after
    ):
        with pytest.raises(ShapeError, match="no closing or delay"):
            parse(brightspot(STORY, published=published, changed=changed))
    for other in (
        "So far, SYNTHETIC Cedar School District and city hall are closed on Monday.",
        "SYNTHETIC Cedar School District may be closed on Monday.",
        "So far, SYNTHETIC Cedar School District offices are closed on Monday.",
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
        head(ALDER), p("All summer school classes have been canceled for Tuesday, Jan. 12.")
    )
    wire = krgv(p("SYNTHETIC CITY, N.Y. (AP) — Schools closed across the Northeast."))
    for body in (summer, wire):
        assert parse(body).state is ListingState.EMPTY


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
    assert "station-articles" not in NOT_YET_LIT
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
        krgv(head(ALDER), p("Classes are canceled for Monday, Jan. 11. Call SYNTHETIC Jo."))
    )
    assert b"Alder" not in masked
    assert b"Jo" not in masked
    assert said(parse(masked)) == [("SYNTHETIC 1 School District", MON, "Closed")]
    with pytest.raises(ShapeError):
        station_articles.mask_body(news_page(("SYNTHETIC", "/news/a")))


def test_dates_are_real() -> None:
    assert [date.fromisoformat(day).weekday() for day in (MON, TUE, WED)] == [0, 1, 2]
