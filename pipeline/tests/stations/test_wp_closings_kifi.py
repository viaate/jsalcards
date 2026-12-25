# ruff: noqa: E501, RUF001 - the real links, titles and datelines are kept whole, dashes and all
"""KIFI's closings articles: which posts the poller reads as closings, and how old its list is.

The cases are REAL: every post of KIFI's WordPress REST list (localnews8.com) whose title
speaks of closing, cancelling or delaying school, found by searches of that list from
2022-09 to 2026-10 (read 2026-10-13 with the project's User-Agent; robots.txt: no rule
matches). Each case keeps the post's date, link, title and the opening of its dateline only
(the article's text is not kept); the expected verdicts are the ones the titles call for:
47 of the station's own closings articles (27 storm-day lists, 20 stories of one closing),
and the wire's stories and the stories about closings that announce none. Four posts of
December 2026 (read 2026-12-24) are added to them, among them the first two titles of a new
kind of list, whose schools stand in it with no status.

The articles further down are MADE UP in the form of those two and of the story of a whole
district's closing, and so are their schools and districts (SYNTHETIC) and their days, in
January 2027: only their titles and sentences are the newsroom's kind.
"""

import json
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from snowlight.live.resolve import f5_reader
from snowlight.replays.rows import detail_of, reader_text
from snowlight.sources.stations import fetch, wp_closings
from snowlight.sources.stations.model import ListingState, ParsedRow, stale_before
from snowlight.sources.stations.seasons import ClosureEvent, ClosureSeasons

# (published day, link, title, dateline opening, a closings article, a list article)
CASES: list[tuple[str, str, str, str, bool, bool]] = [
    (
        "2022-10-12",
        "https://localnews8.com/news/blackfoot/2022/10/12/blackfoot-high-school-cancels-school-thursday/",
        "Blackfoot High School cancels school Thursday",
        "BLACKFOOT, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2022-11-18",
        "https://localnews8.com/news/2022/11/18/school-canceled-for-teton-elementary-today/",
        "School canceled for Teton Elementary today",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2022-12-02",
        "https://localnews8.com/news/2022/12/02/school-closures-for-dec-2/",
        "School closures for Friday, Dec. 2",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2022-12-12",
        "https://localnews8.com/news/top-stories/2022/12/12/school-closure-december-12-2022/",
        "School Closures and Delays – December 12, 2022",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2022-12-22",
        "https://localnews8.com/news/idaho/2022/12/21/school-closures-for-thursday-dec-22/",
        "School closures for Thursday, Dec. 22",
        "MACKAY, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-01-11",
        "https://localnews8.com/news/2023/01/11/school-closures-january-11-2023/",
        "School Closures – January 11, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-01-29",
        "https://localnews8.com/news/2023/01/29/schools-canceling-monday-classes-due-to-extreme-cold/",
        "Schools canceling Monday classes due to extreme cold",
        "IDAHO FALLS, Idaho (KIFI)-",
        True,
        False,
    ),
    (
        "2023-01-29",
        "https://localnews8.com/news/2023/01/29/blackfoot-school-district-cancels-monday-classes/",
        "Blackfoot School District cancels Monday classes",
        "BLACKFOOT, Idaho (KIFI)-",
        True,
        False,
    ),
    (
        "2023-01-29",
        "https://localnews8.com/news/top-stories/2023/01/29/pocatello-and-firth-school-districts-cancel-classes/",
        "Updated list of Monday school cancelations in Eastern Idaho",
        "EASTERN IDAHO (KIFI)-",
        True,
        True,
    ),
    (
        "2023-01-31",
        "https://localnews8.com/news/idaho/2023/01/30/school-closures-for-tuesday-jan-31/",
        "School closures for Tuesday, Jan. 31",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-01",
        "https://localnews8.com/news/education/2023/02/01/canceling-school-is-not-an-easy-task-when-it-comes-to-idaho-weather/",
        "Canceling school is not an easy task when it comes to Idaho weather",
        "REXBURG, Idaho (KIFI) -",
        False,
        False,
    ),
    (
        "2023-02-14",
        "https://localnews8.com/news/top-stories/2023/02/14/school-closures-february-14-2023/",
        "School Closures – February 14, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-15",
        "https://localnews8.com/news/local-news/2023/02/14/school-closures-for-wednesday-and-i-15-closure/",
        "School closures – February 15, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-17",
        "https://localnews8.com/news/top-stories/2023/02/17/school-closures-february-17-2023/",
        "School Closures – February 17, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-21",
        "https://localnews8.com/news/top-stories/2023/02/21/school-closures-february-21-2023/",
        "School Closures – February 21, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-22",
        "https://localnews8.com/news/top-stories/2023/02/22/school-closures-early-release-feb-22-2023/",
        "School closures, early release – Feb. 22, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-02-27",
        "https://localnews8.com/news/2023/02/26/delayed-start-time-for-jefferson-county-schools/",
        "School Closures or Delays – Monday, Feb. 27, 2023",
        "IDAHO FALLS, Idaho (KIFI)-",
        True,
        True,
    ),
    (
        "2023-02-28",
        "https://localnews8.com/news/top-stories/2023/02/27/school-closures-for-feb-28th/",
        "School closures for Feb. 28, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-04-04",
        "https://localnews8.com/news/top-stories/2023/04/04/school-closure-april-4-2023/",
        "School Closure – April 4, 2023",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2023-04-06",
        "https://localnews8.com/news/blackfoot/2023/04/05/blackfoot-school-district-55-canceling-thurs-classes/",
        "Blackfoot School District 55 canceling Thursday classes",
        "BLACKFOOT, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2023-05-12",
        "https://localnews8.com/news/education/2023/05/12/bonneville-high-school-cancels-in-person-classes-due-to-well-failure/",
        "Bonneville High School cancels in-person classes due to well failure",
        "BONNEVILLE COUNTY, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2023-08-24",
        "https://localnews8.com/news/2023/08/24/kentucky-school-districts-cancel-classes-less-than-2-weeks-into-school-year-due-to-covid-19-viruses-and-strep-outbreaks/",
        "Kentucky school districts cancel classes less than 2 weeks into school year due to Covid-19, viruses and strep outbreaks",
        "By Zenebou Sylla, CNN (CNN) —",
        False,
        False,
    ),
    (
        "2023-08-31",
        "https://localnews8.com/news/2023/08/31/5-people-shot-in-illinois-neighborhood-and-2-are-in-critical-condition/",
        "5 people shot and wounded, 2 critically, in Illinois city, as gun violence cancels school events",
        "PEORIA, Ill. (AP) —",
        False,
        False,
    ),
    (
        "2023-09-01",
        "https://localnews8.com/news/2023/09/01/with-some-schools-crumbling-uk-government-orders-action-on-aging-concrete-risk/",
        "UK orders more than 100 schools to keep buildings closed, citing risk of crumbling concrete",
        "By DANICA KIRKA Associated Press LONDON (AP) —",
        False,
        False,
    ),
    (
        "2023-09-05",
        "https://localnews8.com/news/2023/09/05/2-pennsylvania-school-districts-close-after-authorities-say-search-for-escaped-murderer-has-expanded/",
        "Manhunt for escaped killer continues for 6th day, leaving school districts closed and a Pennsylvania community on edge",
        "By Lauren Mascarenhas and Alisha Ebrahimji, CNN Chester County, Pennsylvania (CNN) —",
        False,
        False,
    ),
    (
        "2023-09-06",
        "https://localnews8.com/news/2023/09/06/are-heat-days-the-new-snow-days-schools-are-canceling-class-because-of-dangerous-heat-this-week/",
        "Are heat days the new snow days? Schools are canceling class as temperatures soar",
        "By Rachel Ramirez and Gabe Cohen, CNN (CNN) —",
        False,
        False,
    ),
    (
        "2023-10-25",
        "https://localnews8.com/news/2023/10/25/new-jersey-school-district-cancels-halloween-themed-events/",
        "New Jersey school district cancels Halloween-themed events",
        "By Web Staff Click here for updates on this story MAPLEWOOD, New Jersey ( WCBS ) —",
        False,
        False,
    ),
    (
        "2024-01-10",
        "https://localnews8.com/news/2024/01/09/school-closures-for-wednesday-2/",
        "School Closures for Wednesday",
        "",
        True,
        True,
    ),
    (
        "2024-01-11",
        "https://localnews8.com/news/2024/01/11/school-closures-for-friday-jan-12/",
        "School closures for Friday, Jan 12",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2024-01-16",
        "https://localnews8.com/news/top-stories/2024/01/15/school-closures-and-delays-for-tuesday-jan-16th/",
        "UPDATE: School Closures and Delays for Tuesday, Jan 16th",
        "",
        True,
        True,
    ),
    (
        "2024-01-18",
        "https://localnews8.com/news/top-stories/2024/01/18/school-closures-today-jan-18th/",
        "School closures for today, Jan. 18th",
        "POCATELLO, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2024-03-04",
        "https://localnews8.com/news/top-stories/2024/03/03/regional-charter-schools-and-public-school-districts-announce-closures-for-monday/",
        "More schools in Eastern Idaho announce closures for Monday",
        "IDAHO (KIFI)-",
        True,
        True,
    ),
    (
        "2024-03-05",
        "https://localnews8.com/news/2024/03/04/schools-closed-for-tuesday-mar-5-2024/",
        "Schools closed for Tuesday, Mar. 5, 2024",
        "BONNEVILLE COUNTY, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2024-03-06",
        "https://localnews8.com/news/2024/03/06/school-closures-delays-for-wednesday-march-6/",
        "School closures and delays for Wednesday, March 6",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2024-12-05",
        "https://localnews8.com/news/education/2024/12/04/ririe-elementary-school-canceled-for-thursday/",
        "Ririe Elementary School canceled for Thursday",
        "RIRIE, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2025-01-20",
        "https://localnews8.com/news/2025/01/19/schools-announcing-closures-due-to-cold-temperatures-on-monday-jan-20/",
        "Schools announcing closures due to cold temperatures on Monday, Jan. 20",
        "EASTERN IDAHO, Idaho (KIFI)–",
        True,
        True,
    ),
    (
        "2025-01-20",
        "https://localnews8.com/news/pocatello/2025/01/20/tendoy-elementary-families-and-staff-hold-rally-ahead-of-possible-school-closure/",
        "Tendoy Elementary families and staff hold rally ahead of possible school closure",
        "POCATELLO, Idaho (KIFI)–",
        False,
        False,
    ),
    (
        "2025-01-22",
        "https://localnews8.com/news/pocatello/2025/01/21/school-board-votes-to-close-washington-elementary/",
        "School board votes to close Washington Elementary",
        "BANNOCK COUNTY, Idaho (KIFI) —",
        False,
        False,
    ),
    (
        "2025-02-04",
        "https://localnews8.com/news/local-news/2025/02/04/ransomware-found-on-jefferson-school-districts-computer-systems/",
        "Jefferson School District cancels Thursday’s classes following cyberattack",
        "RIGBY, Idaho (KIFI)—",
        True,
        False,
    ),
    (
        "2025-02-07",
        "https://localnews8.com/news/2025/02/07/friday-school-canceled-for-butte-county-school-district/",
        "Friday School canceled for Butte County School District",
        "ARCO, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2025-02-11",
        "https://localnews8.com/news/local-news/2025/02/11/butte-county-cancels-school-due-to-rapidly-rising-flu-cases/",
        "Butte County cancels school due to rapidly rising Flu cases",
        "BUTTE COUNTY, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2025-02-11",
        "https://localnews8.com/news/2025/02/11/extreme-cold-causes-school-dealys-wednesday/",
        "Extreme cold causes school delays Wednesday",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2025-02-13",
        "https://localnews8.com/news/top-stories/2025/02/13/mackay-school-district-cancels-classes-for-february-13/",
        "School Closures and Delays for February 13",
        "MACKAY, Idaho (KIFI) -",
        True,
        True,
    ),
    (
        "2025-02-14",
        "https://localnews8.com/news/top-stories/2025/02/13/school-closures-on-february-14-due-to-harsh-weather/",
        "School closures on February 14 due to harsh weather",
        "IDAHO FALLS, Idaho (KIFI) –",
        True,
        True,
    ),
    (
        "2025-02-25",
        "https://localnews8.com/news/2025/02/25/school-closures-tuesday-february-25-2025/",
        "School Closures – Tuesday February 25, 2025",
        "IDAHO FALLS (KIFI) -",
        True,
        True,
    ),
    (
        "2025-02-26",
        "https://localnews8.com/news/top-stories/2025/02/25/hillcrest-high-school-cancels-classes-due-to-heat-outage/",
        "Hillcrest High School cancels classes due to heat outage",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2025-04-21",
        "https://localnews8.com/news/local-news/2025/04/21/madison-high-school-cancels-classes-on-monday/",
        "Madison High School cancels classes on Monday",
        "REXBURG, Idaho (KIFI) —",
        True,
        False,
    ),
    (
        "2025-09-25",
        "https://localnews8.com/news/idaho/2025/09/25/school-cancelled-for-some-d91-schools/",
        "School Cancelled for Some D91 Schools",
        "",
        True,
        False,
    ),
    (
        "2025-12-18",
        "https://localnews8.com/news/top-stories/2025/12/18/taylorview-middle-school-closed-thursday-due-to-down-heat-pumps/",
        "Taylorview Middle School closed Thursday due to down heat pumps",
        "IDAHO FALLS, Idaho (KIFI) -",
        True,
        False,
    ),
    (
        "2026-01-28",
        "https://localnews8.com/news/2026/01/28/classes-canceled-rising-illnesses-and-absences-force-multi-day-closure-for-ririe-school-district/",
        "Classes Canceled: Rising illnesses and absences force multi-day closure for Ririe School District",
        "RIRIE, Idaho (KIFI) —",
        True,
        False,
    ),
    (
        "2026-04-11",
        "https://localnews8.com/alerts/2026/04/11/school-bus-delays-expected-as-idaho-falls-intersection-closes-for-construction/",
        "School bus delays expected as Idaho Falls intersection closes for construction",
        "IDAHO FALLS, Idaho (KIFI)—",
        False,
        False,
    ),
    (
        "2026-04-13",
        "https://localnews8.com/news/2026/04/13/road-closure-on-s-5th-west-in-idaho-falls-to-cause-traffic-disruptions-school-bus-delays/",
        "Road Closure on S. 5th West in Idaho Falls to cause traffic disruptions & school bus delays",
        "Idaho Falls, ID (KIFI) -",
        False,
        False,
    ),
    (
        "2026-04-22",
        "https://localnews8.com/news/top-stories/2026/04/22/hawthorne-middle-school-closed-thursday-due-to-plumbing-issue/",
        "Hawthorne Middle School closed Thursday due to plumbing issue",
        "POCATELLO, Idaho (KIFI) —",
        True,
        False,
    ),
    (
        "2026-04-27",
        "https://localnews8.com/alerts/2026/04/27/school-closure-2/",
        "SCHOOL CLOSURE",
        "BUTTE COUNTY, IDAHO (KIFI) -",
        True,
        True,
    ),
    (
        "2026-05-07",
        "https://localnews8.com/news/top-stories/2026/05/06/classes-cancelled-compass-academy-tomorrow-due-to-threat/",
        "Classes Cancelled Compass Academy Tomorrow due to Threat",
        "",
        True,
        False,
    ),
    (
        "2026-08-31",
        "https://localnews8.com/news/idaho-falls/2026/08/31/fox-hollow-elementary-canceled-classes-after-smoke-fills-hallways/",
        "Fox Hollow Elementary canceled classes after smoke fills hallways",
        "IDAHO FALLS, Idaho (KIFI) —",
        True,
        False,
    ),
    (
        "2026-09-25",
        "https://localnews8.com/news/top-stories/2026/09/24/teton-county-schools-closed-tomorrow-due-to-jackson-boil-order/",
        "Teton County Schools Closed Tomorrow due to Jackson Boil Order",
        "",
        True,
        False,
    ),
    (
        "2026-10-07",
        "https://localnews8.com/news/2026/10/07/school-canceled-for-chief-tahgee-elementary-academy/",
        "School canceled for Chief Tahgee Elementary Academy",
        "",
        True,
        False,
    ),
    (
        "2026-12-15",
        "https://localnews8.com/alerts/2026/12/15/madison-school-district-closes-all-schools-tuesday-due-to-icy-roads/",
        "Multiple Schools Close Tuesday Due to Icy Roads",
        "EASTERN IDAHO —",
        True,
        True,
    ),
    (
        "2026-12-16",
        "https://localnews8.com/alerts/2026/12/15/emergency-school-closures-at-district-93/",
        "Emergency school closures at District 93",
        "IDAHO FALLS, Idaho (KIFI)–",
        True,
        False,
    ),
    (
        "2026-12-16",
        "https://localnews8.com/alerts/2026/12/16/more-school-closures-announced-across-eastern-idaho/",
        "More school closures announced across Eastern Idaho",
        "EASTERN IDAHO —",
        True,
        True,
    ),
    (
        "2026-12-21",
        "https://localnews8.com/news/local-news/2026/12/21/teton-weighs-school-closures-teacher-cuts-after-accounting-errors/",
        "Teton weighs school closures, teacher cuts after accounting errors",
        "DRIGGS (IdahoEdNews.org) –",
        False,
        False,
    ),
]


def _post(case: tuple[str, str, str, str, bool, bool], number: int = 1) -> dict[str, Any]:
    day, link, title, opening, _, _ = case
    return {
        "id": number,
        "date_gmt": f"{day}T12:00:00",
        "modified_gmt": f"{day}T13:00:00",
        "link": link,
        "title": {"rendered": title},
        "content": {"rendered": f"<p>{opening} The rest of the story.</p>"},
    }


@pytest.mark.parametrize("case", CASES, ids=[case[2][:50] for case in CASES])
def test_every_real_kifi_post_is_read_as_its_title_calls_for(
    case: tuple[str, str, str, str, bool, bool],
) -> None:
    post = _post(case)
    assert wp_closings.closings_article(post) is case[4]
    if case[4]:
        assert wp_closings.list_article(post) is case[5]


def test_the_recall_covers_every_kind_of_closings_title() -> None:
    closings = [case for case in CASES if case[4]]
    assert len(closings) == 47 + 3
    assert sum(1 for case in closings if case[5]) == 27 + 2
    newest = max(case[0] for case in closings)
    assert newest == "2026-12-16"


def test_a_wire_story_under_the_stations_own_news_path_is_not_its_list() -> None:
    # REAL shape: the AP's story of 2024-11-19 as KIFI's site carries it (post 1452251),
    # under /news/YYYY/MM/DD/ with no wire marker in its path.
    post = {
        "id": 1452251,
        "date_gmt": "2024-11-19T12:33:36",
        "modified_gmt": "2024-11-19T12:33:36",
        "link": "https://localnews8.com/news/2024/11/19/school-closures-and-travel-delays-as-arctic-"
        "air-brings-snow-and-sleet-to-parts-of-the-uk/",
        "title": {
            "rendered": "School closures and travel delays as Arctic air brings snow and sleet to "
            "parts of the UK"
        },
        "content": {"rendered": "<p>LONDON (AP) &#8212; Dozens of schools closed ...</p>"},
    }
    assert not wp_closings.own_article(post)
    assert not wp_closings.closings_article(post)
    listing = wp_closings.parse(f"[{json.dumps(post)}]".encode())
    assert listing.state is ListingState.EMPTY
    assert listing.list_updated_at is None


def test_another_stations_credit_is_not_the_stations_own() -> None:
    case = (
        "2026-10-05",
        "https://localnews8.com/news/2026/10/05/x/",
        "School canceled at X",
        "",
        True,
        False,
    )
    post = _post(case)
    post["content"] = {"rendered": "<p>BOISE, Idaho (KIVI) &#8212; School is canceled ...</p>"}
    assert not wp_closings.closings_article(post)
    post["content"] = {
        "rendered": "<p>IDAHO FALLS, Idaho (KIFI) &#8212; School is canceled ...</p>"
    }
    assert wp_closings.closings_article(post)


def test_a_story_is_one_row_and_a_late_edit_does_not_make_it_new() -> None:
    post = _post(CASES[0])
    post["date_gmt"] = "2022-10-12T18:00:00"
    post["modified_gmt"] = "2026-10-13T08:00:00"
    listing = wp_closings.parse(json.dumps([post]).encode())
    assert len(listing.rows) == 1
    assert listing.rows[0].name == "Blackfoot High School cancels school Thursday"
    assert listing.rows[0].updated_text == "2022-10-12T18:00:00Z"
    assert listing.list_updated_at == datetime(2022, 10, 12, 18, 0, tzinfo=UTC)


KIFI = "npg-articles-kifi"
MOUNTAIN_WARNING = ClosureEvent(date(2025, 12, 5), date(2025, 12, 5), 0.878, ("WS.W",))


def test_a_newsroom_whose_newest_closings_article_predates_a_missed_storm_reads_stale() -> None:
    read_at = datetime(2026, 10, 13, 16, 0, tzinfo=UTC)
    record = ClosureSeasons(date(2026, 10, 12), {KIFI: (MOUNTAIN_WARNING,)})
    last_list = datetime(2025, 2, 25, 14, 0, tzinfo=UTC)
    written = fetch.old_write(None, last_list, stale_before(read_at))
    assert written == last_list
    verdict = record.judge(KIFI, written)
    assert verdict is not None
    assert verdict.stale


def test_a_newsroom_with_a_closings_article_since_the_winter_began_is_in_use() -> None:
    read_at = datetime(2026, 10, 13, 16, 0, tzinfo=UTC)
    newest = datetime(2026, 10, 7, 10, 55, tzinfo=UTC)
    assert fetch.old_write(None, newest, stale_before(read_at)) is None


# Schools named with no status, under a sentence that says it for all of them -------------

ICY = "Multiple Schools Close Tuesday Due to Icy Roads"
MORE = "More school closures announced across Eastern Idaho"
OLD = "School closures and delays for Tuesday, January 12"
DISTRICT = "Emergency school closures at District 55"
AS_OF = "As of Tuesday morning, these school districts have announced closures:"
NAMES = (
    "SYNTHETIC Alder School District 59",
    "SYNTHETIC Birch School District 321",
    "SYNTHETIC Sugar Cedar School District #322",
)
TUESDAY, WEDNESDAY, THURSDAY = date(2027, 1, 12), date(2027, 1, 13), date(2027, 1, 14)
LABEL = {
    TUESDAY: "Tuesday, January 12, 2027",
    WEDNESDAY: "Wednesday, January 13, 2027",
    THURSDAY: "Thursday, January 14, 2027",
}
BOISE = ZoneInfo("America/Boise")
READER = f5_reader()


def _p(text: str) -> str:
    return f'<p class="wp-block-paragraph">{text}</p>'


def _ul(names: Sequence[str]) -> str:
    items = "\n\n\n\n".join(f"<li>{name}</li>" for name in names)
    return f'<ul class="wp-block-list">\n{items}\n</ul>'


def _article(
    title: str, *parts: str, at: str = "2027-01-12 06:09", changed: str | None = None
) -> dict[str, Any]:
    """A MADE UP post, with the local times it was published and last changed."""
    first, last = (
        datetime.fromisoformat(text).replace(tzinfo=BOISE).astimezone(UTC)
        for text in (at, changed or at)
    )
    return {
        "id": 1,
        "date_gmt": f"{first:%Y-%m-%dT%H:%M:%S}",
        "modified_gmt": f"{last:%Y-%m-%dT%H:%M:%S}",
        "link": "https://localnews8.com/alerts/2027/01/12/synthetic/",
        "title": {"rendered": title},
        "content": {"rendered": "\n" + "\n\n\n\n".join(parts) + "\n"},
    }


def _read(*posts: dict[str, Any]) -> tuple[ParsedRow, ...]:
    return wp_closings.parse(json.dumps(posts).encode()).rows


def _days(row: ParsedRow, read_at: str) -> dict[date, str]:
    """What the status reader makes of a row first seen at a local time: each day's status."""
    text = reader_text(row.status, detail_of(row.name, row.status, row.extra))
    moment = datetime.fromisoformat(read_at).replace(tzinfo=BOISE)
    parsed = READER(text, posted_at=moment, tz="America/Boise")
    return {day: str(entry.kind) for entry in parsed.schedule for day in entry.dates}


def _closed_for(rows: Sequence[ParsedRow], day: date, names: Sequence[str] = NAMES) -> None:
    """``rows`` are ``names``, each closed on ``day`` and no other, whenever it is read."""
    assert [row.name for row in rows] == list(names)
    for row in rows:
        assert (row.status, row.extra["day_label"]) == ("Closed", LABEL[day])
        midnight = datetime.combine(day, datetime.min.time())
        for hours in (-14, -4, 6, 12, 20, 30, 54):  # the evening before to two mornings after
            when = f"{midnight + timedelta(hours=hours):%Y-%m-%d %H:%M}"
            assert _days(row, when) == {day: "closed"}, when


ICY_ARTICLE = (
    _p(
        "<strong>EASTERN IDAHO</strong> &#8212; Ice on the roads keeps schools shut on Tuesday, "
        "January 12, in many districts."
    ),
    _p(AS_OF),
    _ul(NAMES),
    _p("SYNTHETIC Larch Catholic School is closed on Tuesday, too."),
    _p(
        "SYNTHETIC Dogwood School District 58 and SYNTHETIC Elm Lutheran School have both announced a "
        "<strong>two-hour late start</strong>."
    ),
    _p("Classes should be back to normal on Wednesday, January 13."),
    _p("This list may change as more closures and delays come in."),
)
MORE_LEAD = "Many other districts have also announced closures Wednesday, including:"
MORE_ARTICLE = (
    _p("<strong>EASTERN IDAHO</strong> &#8212; The snow has shut more schools for Wednesday."),
    _p("No school in SYNTHETIC Hazel School District 55 opens today."),
    _p("Games after 3 p.m. are still on."),
    _p(MORE_LEAD),
    _ul(NAMES),
    _p("Parents can ask their own school about a change of schedule."),
)


def test_the_names_under_a_sentence_of_closures_are_closed_on_the_day_it_names() -> None:
    rows = _read(_article(ICY, *ICY_ARTICLE))
    _closed_for(rows, TUESDAY)
    assert {row.updated_text for row in rows} == {"2027-01-12T13:09:00Z"}
    assert {row.extra["updated_scope"] for row in rows} == {"page"}
    assert rows[0].extra["title"] == ICY
    assert rows[0].extra["lead"] == AS_OF
    assert "note" not in rows[0].extra


def test_further_closures_are_for_the_day_their_own_sentence_names() -> None:
    _closed_for(_read(_article(MORE, *MORE_ARTICLE, at="2027-01-13 04:30")), WEDNESDAY)
    # Posted the evening before, it names the same day; the day it was posted is not it.
    _closed_for(_read(_article(MORE, *MORE_ARTICLE, at="2027-01-12 20:30")), WEDNESDAY)
    # A Sunday evening's article names Monday, and so does a Friday's.
    monday = (_p("The following schools will be closed Monday, Jan. 11:"), _ul(NAMES))
    for posted in ("2027-01-10 19:00", "2027-01-08 15:00"):
        rows = _read(_article(MORE, *monday, at=posted))
        assert [row.extra["day_label"] for row in rows] == ["Monday, January 11, 2027"] * 3


@pytest.mark.parametrize(
    "lead",
    [
        "The following schools and districts are closed Tuesday, January 12:",
        "IDAHO FALLS, Idaho (KIFI) - The following schools are closed Tuesday, Jan. 12, 2027:",
        "These districts will be closed on Tuesday due to icy roads and winter weather:",
        "Many other schools across Eastern Idaho have now announced school closures for Tuesday:",
        "The following area school districts are closing all schools Tuesday:",
        "As of early Tuesday morning, several districts in the region are closed Tuesday, including:",
    ],
)
def test_the_known_sentences_close_the_names_under_them(lead: str) -> None:
    for title in (ICY, MORE):
        _closed_for(_read(_article(title, _p(lead), _ul(NAMES))), TUESDAY)


@pytest.mark.parametrize(
    "lead",
    [
        # Another status, alone or beside the closures.
        "The following districts are closed or delayed Tuesday:",
        "The following districts have announced closures and late starts Tuesday:",
        "The following districts have announced a two-hour late start Tuesday:",
        "The following districts have announced delays Tuesday:",
        "The following districts are closed Tuesday and will learn remotely:",
        "The following districts will release early Tuesday:",
        "The following districts are open Tuesday:",
        "The following districts are not closed Tuesday:",
        "The following districts are no longer closed Tuesday:",
        "The following districts will be closed Tuesday, unless noted:",
        "The following districts were closed Tuesday but have reopened:",
        # Not every school of each name, or not surely.
        "Some schools in the following districts are closed Tuesday:",
        "Several schools in the following districts are closed Tuesday:",
        "The following districts may be closed Tuesday:",
        "The following districts are considering closures Tuesday:",
        "The following districts have canceled activities Tuesday:",
        # No closing of a day.
        "The board voted to close the following schools Tuesday:",
        "The following schools have announced closures at the end of the year:",
        "The following schools will be permanently closed Tuesday:",
        "The following roads are closed Tuesday:",
        # No day, or more than one.
        "The following districts have announced closures:",
        "The following districts have announced closures today:",
        "The following districts are closed until Wednesday:",
        "The following districts are closed Tuesday and Wednesday:",
        "As of Tuesday evening, the following districts have announced closures for Wednesday:",
        "The following districts are closed Tuesday through Thursday:",
        # A date its own weekday is not, a day gone by, and one too far ahead.
        "The following districts are closed Tuesday, January 13:",
        "The following districts are closed Tuesday, January 12, 2026:",
        "The following districts have announced closures Monday:",
        "The following districts have announced closures Friday:",
        # Not a sentence leading into the list.
        "Closures Tuesday:",
        "The following districts have announced closures Tuesday",
        "The following districts have announced closures Tuesday. Check with your school:",
    ],
)
def test_any_other_sentence_over_a_list_closes_nothing(lead: str) -> None:
    assert _read(_article(MORE, _p(lead), _ul(NAMES))) == ()
    # Under an older title the names stand as they were typed, with no status.
    rows = _read(_article("School closures and delays", _p(lead), _ul(NAMES)))
    assert [(row.name, row.status) for row in rows] == [(name, "") for name in NAMES]
    for row in rows:
        assert _days(row, "2027-01-12 06:15") == {}


def test_the_day_of_writing_alone_is_not_the_day_of_the_closures() -> None:
    article = (_p(AS_OF), _ul(NAMES))
    _closed_for(_read(_article(ICY, *article)), TUESDAY)
    assert _read(_article("Multiple Schools Close Due to Icy Roads", *article)) == ()
    # Written in the evening, it may well be about the next day, whatever day the title names.
    evening = _p("As of Tuesday evening, the following districts have announced closures:")
    for title in ("Multiple Schools Close Wednesday", "Multiple Schools Close After Tuesday Storm"):
        assert _read(_article(title, evening, _ul(NAMES), at="2027-01-12 19:00")) == ()


def test_a_day_the_title_or_the_text_gainsays_closes_nothing() -> None:
    lead = _p("The following districts have announced closures Wednesday:")
    assert _read(_article(ICY, lead, _ul(NAMES), at="2027-01-12 20:00")) == ()
    dated = _p("Several districts are closing Tuesday, January 19, because of icy roads.")
    assert _read(_article(ICY, dated, _p(AS_OF), _ul(NAMES))) == ()


def test_only_a_list_right_under_its_own_sentence_is_read() -> None:
    lead = _p("The following districts have announced closures Tuesday:")
    delays = _p("The following districts have announced a two-hour late start Tuesday:")
    late = _ul(["SYNTHETIC Dogwood School District 58"])
    rows = _read(_article(ICY, lead, _ul(NAMES), delays, late))
    _closed_for(rows, TUESDAY)
    _closed_for(_read(_article(ICY, delays, late, lead, _ul(NAMES))), TUESDAY)
    for between in (_p("Drivers are urged to slow down."), "<h3>Two-hour late start</h3>", "Late:"):
        assert _read(_article(ICY, lead, between, _ul(NAMES))) == ()
    assert _read(_article(ICY, _ul(NAMES), lead)) == ()
    # A quote's list, a table and a paragraph of names are no list of the newsroom's.
    quote = f"<blockquote>{lead}{_ul(NAMES)}</blockquote>"
    table = "<table><tr><td>SYNTHETIC Alder School District 59</td><td></td></tr></table>"
    for other in (quote, table, _p("<br>".join(NAMES))):
        assert _read(_article(ICY, lead, other)) == ()


def test_only_a_bare_name_in_the_list_is_closed_by_the_sentence() -> None:
    lead = _p("The following districts have announced closures Tuesday:")
    items = [
        NAMES[0],
        "SYNTHETIC Dogwood School District 58 - two-hour late start",
        "SYNTHETIC Elm Lutheran School (two-hour delay)",
        "SYNTHETIC Fir School District: open",
        "SYNTHETIC Hazel School District 55, elementary schools only",
        "SYNTHETIC Juniper School District 401 Wednesday",
        "SYNTHETIC Larch Catholic School until 10:30",
        "SYNTHETIC Maple Charter School activities",
        '<a href="https://localnews8.com/news/x/">SYNTHETIC Oak School District 93</a>',
        "SYNTHETIC Poplar Montessori School<ul><li>two-hour delay</li></ul>",
        "SYNTHETIC Rowan Junior and High School<br>late start",
        "",
        f"{NAMES[1]} - closed",
        NAMES[2],
        NAMES[0],
    ]
    _closed_for(_read(_article(ICY, lead, _ul(items))), TUESDAY)


def test_a_name_the_article_says_something_else_of_is_left_out() -> None:
    lead = _p("The following districts have announced closures Tuesday:")
    late = _p(f"UPDATE: {NAMES[0]} will now start two hours late.")
    _closed_for(_read(_article(ICY, lead, _ul(NAMES), late)), TUESDAY, NAMES[1:])
    _closed_for(_read(_article(ICY, late, lead, _ul(NAMES))), TUESDAY, NAMES[1:])
    # Standing in both of an article's lists, it is in neither.
    for over in (
        _p("The following districts have announced a two-hour late start Tuesday:"),
        '<h3 class="wp-block-heading">Two-hour delays</h3>',
    ):
        delayed = _ul([NAMES[0], "SYNTHETIC Dogwood School District 58"])
        rows = _read(_article(ICY, lead, _ul(NAMES), over, delayed))
        _closed_for(rows, TUESDAY, NAMES[1:])


def test_an_edited_article_is_for_the_day_it_names_then() -> None:
    before = _read(_article(ICY, _p(AS_OF), _ul(NAMES[:1])))
    _closed_for(before, TUESDAY, NAMES[:1])
    # Two hours later: more names, the first one's row the same but for the page's time.
    after = _read(_article(ICY, *ICY_ARTICLE, changed="2027-01-12 08:50"))
    _closed_for(after, TUESDAY)
    assert after[0].extra["day_label"] == before[0].extra["day_label"]
    assert after[0].updated_text == "2027-01-12T15:50:00Z"
    # Changed the next morning and still about Tuesday, it says nothing of Wednesday.
    _closed_for(_read(_article(ICY, *ICY_ARTICLE, changed="2027-01-13 06:00")), TUESDAY)
    # Rewritten the next evening for Thursday, it is for Thursday.
    lead = _p("The following districts have announced closures Thursday:")
    thursday = "Multiple Schools Close Thursday Due to Icy Roads"
    rewritten = _article(thursday, lead, _ul(NAMES), changed="2027-01-13 17:00")
    _closed_for(_read(rewritten), THURSDAY)
    # A change more than a day and a half on does not make its day this week's.
    late = _read(_article(ICY, *ICY_ARTICLE, changed="2027-01-19 06:00"))
    _closed_for(late, TUESDAY)
    assert {row.updated_text for row in late} == {"2027-01-12T13:09:00Z"}


def test_an_older_title_gives_the_names_its_sentence_closes_the_sentences_day() -> None:
    lead = _p("The following schools and districts are closed Tuesday, January 12:")
    late = "SYNTHETIC Spruce County School District 1 - 2 hour late start"
    rows = _read(_article(OLD, lead, _ul([f"{NAMES[0]} - closed", *NAMES[1:], late])))
    _closed_for(rows[:3], TUESDAY)
    assert (rows[3].name, rows[3].status) == (
        "SYNTHETIC Spruce County School District 1",
        "2 hour late start",
    )
    assert "day_label" not in rows[3].extra


@pytest.mark.parametrize(
    "title",
    [
        "Alder weighs school closures, teacher cuts after accounting errors",
        "Multiple schools close for good as enrollment drops",
        "Several schools close permanently in Eastern Idaho",
        "More school closures announced in budget plan",
        "Several schools close after board votes to merge",
    ],
)
def test_a_title_of_closures_for_good_is_not_read_under_the_stations_own_credit(title: str) -> None:
    post = _article(title, *ICY_ARTICLE)
    assert not wp_closings.closings_article(post)
    assert _read(post) == ()


def test_a_whole_districts_closing_is_its_opening_sentences() -> None:
    opening = (
        "IDAHO FALLS, Idaho (KIFI)&#8211; Following a night of heavy snow, all "
        "SYNTHETIC Hazel School District 55 schools will be closed tomorrow, Wednesday Jan. 13."
    )
    more = _p("The district had kept its schools open on Tuesday.")
    rows = _read(_article(DISTRICT, _p(opening), more, at="2027-01-12 20:32"))
    _closed_for(rows, WEDNESDAY, ["SYNTHETIC Hazel School District 55"])
    # Changed the next morning, it is still for the date it gives.
    rows = _read(
        _article(DISTRICT, _p(opening), more, at="2027-01-12 20:32", changed="2027-01-13 07:00")
    )
    _closed_for(rows, WEDNESDAY, ["SYNTHETIC Hazel School District 55"])


@pytest.mark.parametrize(
    "opening",
    [
        "All SYNTHETIC Hazel School District 55 schools will be closed tomorrow.",
        "All SYNTHETIC Hazel School District 55 schools will be closed Wednesday.",
        "All SYNTHETIC Hazel School District 55 schools will be closed Wednesday, Jan. 14.",
        "All SYNTHETIC Hazel School District 55 schools will be closed Thursday, Jan. 21.",
        "All SYNTHETIC Hazel School District 55 schools will be closed Wednesday Jan. 13 if it snows.",
        "All SYNTHETIC Hazel School District 55 elementary schools will be closed Wednesday Jan. 13.",
        "All SYNTHETIC Hazel School District 55 schools will be delayed Wednesday Jan. 13.",
        "Not all SYNTHETIC Hazel School District 55 schools will be closed Wednesday Jan. 13.",
        "The board will decide if all SYNTHETIC Alder School District 59 schools will be closed Wednesday Jan. 13.",
        "All schools will be closed Wednesday Jan. 13.",
    ],
)
def test_any_other_opening_of_a_districts_story_closes_nothing(opening: str) -> None:
    (row,) = _read(_article(DISTRICT, _p(opening), at="2027-01-12 20:32"))
    assert row.name == DISTRICT  # the story's own row, as before: a headline names no district
    assert "day_label" not in row.extra


def test_a_site_whose_clock_is_not_known_names_no_day() -> None:
    post = _article(ICY, *ICY_ARTICLE)
    post["link"] = "https://example.invalid/alerts/2027/01/12/synthetic/"
    assert _read(post) == ()
