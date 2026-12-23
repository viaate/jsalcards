"""A county's board that lists every school every day, beside a TV list.

Flathead County's page and Trinity County's sheet, read whole (:mod:`live.lists`) with
SYNTHETIC schools: most rows say "Open" on most days, and none says which day it is for. What
such a row says is for the day it was put up. It never stands against another day.
"""

from dataclasses import replace
from pathlib import Path

from live.lists import ALDER, TUESDAY, WEDNESDAY, Lists, Where, both
from live.test_dated_lists import WEST_VIRGINIA, Said, feed, posting
from snowlight.live.guards import Withheld
from snowlight.live.resolve import Derived

PAGE = "flathead-county"
MONTANA = Where("MT", "30", "30029", "America/Denver")
HIGH = "SYNTHETIC Alder High"
OPEN_DAYS = "October 8, 26 11:06 AM"


def page(updated: str, status: str = "Open", comment: str = "") -> bytes:
    """The county's page: four schools, one of them the Alder district's high school."""
    rows = "".join(
        f"<tr><td>{name}</td><td>{shown}</td><td>{why or '&nbsp;'}</td></tr>"
        for name, shown, why in (
            (HIGH, status, comment),
            *((f"SYNTHETIC Other {number}", "Open", "") for number in range(3)),
        )
    )
    return (
        f'<html><body><p class="ccm-block-page-attribute-display-wrapper">Last Updated {updated}'
        '</p><h2 id="public">Public Schools</h2><table class="closure-table" '
        'aria-labelledby="public"><thead><tr><th>School</th><th>Status</th><th>Comments</th></tr>'
        f"</thead><tbody>{rows}</tbody></table></body></html>"
    ).encode()


def county(folder: Path, when: str) -> Lists:
    lists = Lists(folder, MONTANA, PAGE)
    lists.school(HIGH, ALDER + 1)
    lists.warm(when, {PAGE: page(OPEN_DAYS)})
    return lists


ONE = {(ALDER + 1, WEDNESDAY): "CLOSED"}


def test_a_page_set_back_to_open_for_the_night_leaves_the_next_days_closing(tmp_path: Path) -> None:
    # Closed on Tuesday, and set back to "Open" that afternoon. A TV list has just said the
    # school is closed on Wednesday too.
    lists = county(tmp_path, "2027-01-12 05:00")
    lists.school("SYNTHETIC Alder High TV", ALDER + 1)
    closed = page("January 12, 27 5:25 AM", "Closed", "Snow")
    for when in ("2027-01-12 05:30", "2027-01-12 10:30", "2027-01-12 15:40"):
        lists.read(PAGE, when, closed)
        lists.tv_row(when, "SYNTHETIC Alder High TV", "Closed Tuesday")
    lists.read(PAGE, "2027-01-12 16:10", closed)
    lists.tv_row("2027-01-12 16:10", "SYNTHETIC Alder High TV", "Closed Wednesday")
    assert lists.lit("2027-01-12 16:11").items() >= ONE.items()
    for when in ("2027-01-12 16:40", "2027-01-12 17:10", "2027-01-12 21:10", "2027-01-13 05:10"):
        lists.read(PAGE, when, page("January 12, 27 4:35 PM"))
        lists.tv_row(when, "SYNTHETIC Alder High TV", "Closed Wednesday")
        assert lists.lit(when).items() >= ONE.items(), when


def test_a_schools_open_since_october_leaves_its_districts_closing(tmp_path: Path) -> None:
    lists = county(tmp_path, "2027-01-11 18:00")
    for when in ("2027-01-11 18:10", "2027-01-12 05:10"):
        lists.read(PAGE, when, page(OPEN_DAYS))
        lists.tv(when, alder="Closed Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")


def test_a_closing_left_on_the_page_for_weeks_leaves_a_new_delay(tmp_path: Path) -> None:
    lists = county(tmp_path, "2026-12-17 05:00")
    old = page("December 17, 26 5:25 AM", "Closed", "Snow")
    lists.read(PAGE, "2026-12-17 05:30", old)
    lists.warm("2027-01-11 18:00", {PAGE: old})
    for when in ("2027-01-11 18:10", "2027-01-12 05:10"):
        lists.read(PAGE, when, old)
        lists.tv(when, alder="2 Hour Delay Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "DELAYED")


def test_a_page_set_to_open_in_the_morning_stands_against_that_day(tmp_path: Path) -> None:
    # Three hours after it said "Closed" (a sooner "Open" is the page's old row back again).
    lists = county(tmp_path, "2027-01-12 05:00")
    lists.read(PAGE, "2027-01-12 05:10", page("January 12, 27 5:05 AM", "Closed", "Snow"))
    lists.tv("2027-01-12 05:10", alder="Closed Tuesday and Wednesday")
    for when in ("2027-01-12 09:10", "2027-01-12 14:10"):
        lists.read(PAGE, when, page("January 12, 27 9:05 AM"))
        lists.tv(when, alder="Closed Tuesday and Wednesday")
        shown = both(ALDER, WEDNESDAY, "CLOSED") | {(ALDER, TUESDAY): "CLOSED"}
        assert lists.lit(when) == shown


def test_a_page_put_up_this_morning_disputes_its_districts_word_for_today(tmp_path: Path) -> None:
    # The page never lights, but a school it closed this morning is not shown with its district's
    # delay either: for today, and for no other day.
    lists = county(tmp_path, "2027-01-12 05:00")
    closed = page("January 12, 27 5:25 AM", "Closed", "Snow")
    lists.read(PAGE, "2027-01-12 05:30", closed)
    lists.tv("2027-01-12 05:40", alder="2 Hour Delay Tuesday")
    lists.read(PAGE, "2027-01-12 05:45", closed)
    assert lists.lit("2027-01-12 05:46") == {(ALDER, TUESDAY): "DELAYED"}
    lists.read(PAGE, "2027-01-12 18:10", closed)
    lists.tv("2027-01-12 18:10", alder="2 Hour Delay Wednesday")
    assert lists.lit("2027-01-12 18:11").items() >= both(ALDER, WEDNESDAY, "DELAYED").items()


# --- a sheet whose rows have a time of their own --------------------------------------------------

SHEET = "coesheet-trinity"
CALIFORNIA = Where("CA", "06", "06105", "America/Los_Angeles")
FRAME = "https://docs.google.com/spreadsheets/d/e/SYNTHETIC/pubhtml?gid=0&single=true"


def sheet(updated: str, status: str) -> dict[str, bytes]:
    """The county's page, and the sheet it frames with one school in ``status``."""
    heads = ("DISTRICT NAME", "SCHOOL NAME", "DATE/TIME UPDATED", "OPEN/CLOSED INFO")
    rows = (
        heads,
        ("SYNTHETIC ALDER UNIFIED", "", "", ""),
        ("", HIGH, updated, status),
        ("", "SYNTHETIC Other", "10/08/2026 8:47 AM", "Open"),
    )
    table = "".join(f"<tr>{''.join(f'<td>{cell}</td>' for cell in row)}</tr>" for row in rows)
    return {
        "/school-districts/school-closure-information": (
            f'<html><body><iframe src="{FRAME}"></iframe></body></html>'
        ).encode(),
        "/spreadsheets/d/e/SYNTHETIC/pubhtml": (
            f'<html><body><table class="waffle">{table}</table></body></html>'
        ).encode(),
    }


def test_a_sheets_row_typed_open_for_the_night_leaves_the_next_days_closing(tmp_path: Path) -> None:
    # A bare "Closed" typed at 4:35 PM would be for tomorrow. An "OPEN" typed then is today's row
    # put back.
    lists = Lists(tmp_path, CALIFORNIA, SHEET)
    lists.school(HIGH, ALDER + 1)
    lists.warm("2027-01-12 05:00", {SHEET: sheet("10/08/2026 8:47 AM", "Open")})
    closed = sheet("01/12/2027 5:25 AM", "CLOSED")
    lists.read(SHEET, "2027-01-12 05:30", closed)
    assert lists.lit("2027-01-12 05:31") == {(ALDER + 1, TUESDAY): "CLOSED"}
    lists.read(SHEET, "2027-01-12 16:10", closed)
    lists.tv("2027-01-12 16:10", alder="Closed Wednesday")
    for when in ("2027-01-12 16:40", "2027-01-12 21:10", "2027-01-13 05:10"):
        lists.read(SHEET, when, sheet("01/12/2027 4:35 PM", "OPEN"))
        lists.tv(when, alder="Closed Wednesday")
        assert lists.lit(when) == both(ALDER, WEDNESDAY, "CLOSED")


def test_what_a_row_stands_for_is_kept_with_its_derivation(tmp_path: Path) -> None:
    lists = county(tmp_path, "2027-01-12 05:00")
    lists.read(PAGE, "2027-01-12 05:30", page("January 12, 27 5:25 AM", "Closed", "Snow"))
    (row,) = [
        result.derived
        for resolved in lists.world.resolve()
        for result in resolved.rows
        if result.present and result.derived.stands
    ]
    assert row.withheld is Withheld.BOARD_DATE
    assert row.stand_days == (TUESDAY,)
    assert Derived.from_json(row.to_json()) == row
    # A TV list's row held back stands for every day, and is stored as it always was.
    plain = replace(row, stand_days=())
    assert "stand_days" not in plain.to_json()
    assert Derived.from_json(plain.to_json()) == plain


def test_a_rows_own_day_is_all_its_open_word_or_its_denial_stands_against(tmp_path: Path) -> None:
    # West Virginia's sentence for Tuesday denies a closing: Wednesday's is another matter.
    lists = Lists(tmp_path, WEST_VIRGINIA, "wveis-statewide")
    name = "All schools in SYNTHETIC Alder County"
    lists.district(name)
    lists.warm("2027-01-11 18:00", {"wveis-statewide": feed()})
    lists.tv("2027-01-11 18:10", alder="Closed Tuesday and Wednesday")
    words = f"{name} will not be closed on Tue. Jan. 12, 2027."
    for when in ("2027-01-11 18:40", "2027-01-12 05:10"):
        lists.read("wveis-statewide", when, feed(posting(Said(posted=when), words)))
        lists.tv(when, alder="Closed Tuesday and Wednesday")
        assert (ALDER, TUESDAY) not in lists.lit(when)
    assert lists.lit("2027-01-12 05:10") == both(ALDER, WEDNESDAY, "CLOSED")
