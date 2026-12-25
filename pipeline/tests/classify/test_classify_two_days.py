"""Two days in one text, when the second is not the first one's status.

Every text here is a phrasing pattern written for these tests, not a claim about a real
school. Unless a test says otherwise, it is posted at 6 p.m. on Sunday 3 January 2027 in
Chicago, so "Monday" is the 4th and "Tuesday" the 5th.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from snowlight.classify import parse_status

TZ = "America/Chicago"
ZONE = ZoneInfo(TZ)
SUNDAY = datetime(2027, 1, 3, 18, 0, tzinfo=ZONE)
MONDAY = datetime(2027, 1, 4, 5, 30, tzinfo=ZONE)
SURE = 0.8  # (a reading below it is a doubt)


def said(text: str, posted: datetime = SUNDAY) -> dict[int, str]:
    """The kind each day of January 2027 is given, when the reading is no doubt."""
    parsed = parse_status(text, posted_at=posted, tz=TZ)
    if parsed.confidence < SURE:
        return {}
    days = {day: entry.kind for entry in parsed.schedule for day in entry.dates}
    assert all((day.year, day.month) == (2027, 1) for day in days)
    return {day.day: str(kind) for day, kind in days.items()}


# A word between two days that says something of the second ------------------------------

OTHER_WORDS = (
    "see you", "classes start", "school is on for", "plan to have school", "finals begin",
    "staff report", "exams moved to", "practice", "in-person", "in person", "TBD", "TBA",
    "normal", "school", "classes", "A day", "all schools in-person", "stay tuned for",
    "snow removal then school", "Holiday",
)  # fmt: skip


@pytest.mark.parametrize("posted", [SUNDAY, MONDAY])
@pytest.mark.parametrize("words", OTHER_WORDS)
@pytest.mark.parametrize(
    "shape",
    [
        "Closed Mon. {} Tues.",
        "CLOSED MON. {} TUES.",
        "Closed Monday and {} Tuesday",
        "Closed Monday & {} Tuesday",
        "Closed Monday {} Tuesday",
        "Closed 1/4 and {} 1/5",
        "Closed Monday, Jan. 4, due to snow and {} Tuesday, Jan. 5",
        "Monday closed and {} Tuesday",
        "Monday, Jan. 4, closed and {} Tuesday, Jan. 5",
    ],
)
def test_a_day_after_words_that_are_no_part_of_a_list_is_not_the_status_s(
    shape: str, words: str, posted: datetime
) -> None:
    read = said(shape.format(words), posted)
    assert 5 not in read
    if words not in {"TBD", "TBA"}:  # (an undecided word right after the status is a doubt)
        assert read == {4: "closed"}


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("2 Hour Delay Mon. Full day Tues.", "delayed"),
        ("2 hr delay Mon and normal Tues", "delayed"),
        ("Virtual Monday and in person Tuesday", "remote"),
        ("Remote learning Monday and in-person learning Tuesday", "remote"),
        ("Early dismissal Monday and finals Tuesday", "early_dismissal"),
        ("Closed Mon. See you Tues. Practice Wed.", "closed"),
        ("Closed Mon. See you Tues. and Wed.", "closed"),
    ],
)
def test_every_kind_of_status_leaves_the_second_day_alone(text: str, kind: str) -> None:
    assert said(text) == {4: kind}


@pytest.mark.parametrize(
    "text",
    [
        "Monday TBD Tuesday closed",
        "Monday in-person and Tuesday closed",
        "Monday classes start and Tuesday closed",
    ],
)
def test_a_day_before_the_status_that_says_something_else_is_not_the_status_s(text: str) -> None:
    assert said(text) == {5: "closed"}


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("Closed Monday and Tuesday", "closed"),
        ("Closed Mon. & Tues.", "closed"),
        ("Closed Monday and also Tuesday", "closed"),
        ("Closed Monday and then again Tuesday", "closed"),
        ("Closed Monday along with Tuesday", "closed"),
        ("Closed Monday and now Tuesday", "closed"),
        ("Closed Monday extended through Tuesday", "closed"),
        ("Closed Monday and will also be Tuesday", "closed"),
        ("Closed Monday and all day Tuesday", "closed"),
        ("Closed Monday for snow and Tuesday for extreme cold", "closed"),
        ("Closed Monday, due to snow and Tuesday", "closed"),
        ("Closed Monday for all students and Tuesday for all students", "closed"),
        ("Closed Monday all schools and Tuesday all schools", "closed"),
        ("Monday closed and Tuesday", "closed"),
        ("Monday plus Tuesday closed", "closed"),
        ("Delayed 2 hours Monday and 1 hour Tuesday", "delayed"),
        ("Delay Monday 2 1/2 hours and Tuesday 2 hours", "delayed"),
    ],
)
def test_a_list_of_two_days_keeps_them_both(text: str, kind: str) -> None:
    assert said(text) == {4: kind, 5: kind}


def test_two_names_of_a_day_that_disagree_still_leave_the_day_in_doubt() -> None:
    parsed = parse_status("Closed tomorrow finals Thursday", posted_at=SUNDAY, tz=TZ)
    assert parsed.notes == ("date_mismatch",)
    assert parsed.dates == ()


# A run whose last day is named twice ----------------------------------------------------


@pytest.mark.parametrize(
    ("twice", "once"),
    [
        ("until January 5 (Tuesday)", "until January 5"),
        ("until 1/5 Tuesday", "until 1/5"),
        ("until 1/6 (Wed)", "until 1/6"),
        ("until January 6, Wednesday", "until January 6"),
        ("through 1/6 (Wed)", "through 1/6"),
        ("through January 6th, Wednesday", "through January 6th"),
        ("until January 11, Monday", "until January 11"),
        ("until tomorrow (Tuesday)", "until tomorrow"),
        ("through tomorrow, Tuesday", "through tomorrow"),
        ("through tomorrow, 1/5", "through tomorrow"),
    ],
)
@pytest.mark.parametrize("status", ["Closed", "2 hour delay", "Virtual", "Delayed"])
def test_a_run_to_a_day_named_twice_is_the_run_to_that_day(
    status: str, twice: str, once: str
) -> None:
    named = parse_status(f"{status} {twice}", posted_at=MONDAY, tz=TZ)
    alone = parse_status(f"{status} {once}", posted_at=MONDAY, tz=TZ)
    assert named.schedule == alone.schedule
    assert named.confidence == alone.confidence
    assert 4 in said(f"{status} {twice}", MONDAY)


def test_the_day_school_reopens_is_not_closed() -> None:
    assert said("Closed until January 5 (Tuesday)") == {4: "closed"}
    assert said("Closed until 1/6 (Wed)") == {4: "closed", 5: "closed"}
    assert said("Closed through 1/6 (Wed)") == {4: "closed", 5: "closed", 6: "closed"}


def test_a_run_whose_last_day_has_two_names_that_disagree_is_in_doubt() -> None:
    parsed = parse_status("Closed until 1/6 (Tuesday)", posted_at=SUNDAY, tz=TZ)
    assert parsed.notes == ("date_mismatch",)
    assert said("Closed until 1/6 (Tuesday)") == {}


# A length before a day in a form that is not read ----------------------------------------


@pytest.mark.parametrize("day", ["1-5", "- 1-5", "(1-5)", "01-05", "6-12"])
@pytest.mark.parametrize("status", ["Delayed 2 hours", "Delayed two hours", "Delay 2 1/2 hours"])
def test_a_pair_after_a_delay_s_length_is_a_day_that_cannot_be_read(status: str, day: str) -> None:
    parsed = parse_status(f"{status} {day}", posted_at=SUNDAY, tz=TZ)
    assert parsed.notes == ("unreadable_date",)
    assert parsed.dates == ()


def test_the_hours_of_an_office_or_a_meal_are_no_day() -> None:
    assert said("Closed Monday, office hours 1-5") == {4: "closed"}
    assert said("Closed Monday; meal pickup 11-1") == {4: "closed"}
    assert said("Delayed 2 hours 1/5") == {5: "delayed"}


# An opening hour after the day a delay runs until ----------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "Opening delayed until Tuesday at 10 AM",
        "School delayed until Tuesday, January 5 at 10 AM",
        "School delayed until Wednesday, Jan. 6, at 9:30 AM",
        "Start of classes delayed until Tuesday at 8 AM",
        "Delayed until Tuesday (10 AM)",
        "Delayed until Tuesday at noon",
        "Delayed until 1/5 (Tuesday) at 10 AM",
        "School delayed until tomorrow at 10",
    ],
)
def test_an_hour_after_the_end_day_opens_no_day_before_it(text: str) -> None:
    parsed = parse_status(text, posted_at=MONDAY, tz=TZ)
    assert "ambiguous" in parsed.notes
    assert said(text) == said(text, MONDAY) == {}


@pytest.mark.parametrize(
    ("text", "days"),
    [
        ("Opening delayed until 10 AM Tuesday", {5: "delayed"}),
        ("Delayed until 10 AM on Tuesday", {5: "delayed"}),
        ("Opening at 10 AM until Wednesday", {4: "delayed", 5: "delayed"}),
        ("Delayed through Tuesday at 10 AM", {4: "delayed", 5: "delayed"}),
        ("Opening delayed until Tuesday", {4: "closed"}),
        ("2 hour delay until Wednesday", {4: "delayed", 5: "delayed"}),
    ],
)
def test_an_hour_before_the_day_or_none_reads_as_it_says(text: str, days: dict[int, str]) -> None:
    assert said(text) == days


# A table: each day beside its own entry --------------------------------------------------

JOINTS = ["; ", " / ", "/", ", ", " and ", " & ", " | ", "\n", ". ", " "]
PAIRS = [("Monday", "Tuesday"), ("1/4", "1/5"), ("Monday, Jan. 4", "Tuesday, Jan. 5")]
ENTRIES = {
    "Closed": "closed",
    "Open": None,
    "Virtual": "remote",
    "2 Hour Delay": "delayed",
    "In-person": None,
    "On Time": None,
}


@pytest.mark.parametrize("joint", JOINTS)
@pytest.mark.parametrize("days", PAIRS)
@pytest.mark.parametrize("mark", [" - ", ", ", ": "])
@pytest.mark.parametrize("second", ["Open", "Virtual", "2 Hour Delay", "In-person", "On Time"])
def test_a_day_before_its_entry_is_that_entry_s(
    second: str, mark: str, days: tuple[str, str], joint: str
) -> None:
    text = f"{days[0]}{mark}Closed{joint}{days[1]}{mark}{second}"
    lit = said(text)
    assert lit.get(4) in {"closed", None}
    assert lit.get(5) in {ENTRIES[second], None}
    assert 4 in lit, text


@pytest.mark.parametrize("joint", [joint for joint in JOINTS if joint != ", "])
@pytest.mark.parametrize("days", PAIRS)
@pytest.mark.parametrize("mark", [" - ", ": "])
@pytest.mark.parametrize("first", ["Open", "In-person", "Exams"])
def test_a_day_after_its_entry_is_that_entry_s(
    first: str, mark: str, days: tuple[str, str], joint: str
) -> None:
    lit = said(f"{first}{mark}{days[0]}{joint}Closed{mark}{days[1]}")
    assert 4 not in lit
    assert lit.get(5) in {"closed", None}


@pytest.mark.parametrize(
    ("text", "days"),
    [
        ("Monday, Closed; Tuesday, Open", {4: "closed"}),
        ("1/4 - Closed / 1/5 - Open", {4: "closed"}),
        ("1/4 - Closed 1/5 - Open", {4: "closed"}),
        ("Monday - Closed; Tuesday - Will reopen", {4: "closed"}),
        ("Monday (Closed), Tuesday (Open)", {4: "closed"}),
        ("Monday - Open / Tuesday - Closed", {5: "closed"}),
        ("Open - 1/4; Closed - 1/5", {5: "closed"}),
        ("Open (1/4), Closed (1/5)", {5: "closed"}),
        ("On Time - 1/4 | Closed - 1/5", {5: "closed"}),
        ("Open - Monday / 2 Hour Delay - Tuesday", {5: "delayed"}),
        ("Mon - Closed / Tue - Virtual / Wed - 2 Hour Delay",
         {4: "closed", 5: "remote", 6: "delayed"}),
        ("Monday, all schools closed; Tuesday, all schools open", {4: "closed"}),
        ("Monday - Closed; no activities / Tuesday - Open", {4: "closed"}),
        ("1/13: In-person 1/14: Late Start", {14: "delayed"}),
    ],
)  # fmt: skip
def test_each_day_of_a_table_is_lit_by_its_own_entry(text: str, days: dict[int, str]) -> None:
    assert said(text) == days


@pytest.mark.parametrize(
    "text",
    [
        "1/4 - Closed due to snow / 1/5 - Closed",
        "Monday - Closed / Tuesday - Closed",
        "Monday - Closed; Tuesday - same",
        "Closed (1/4), Closed (1/5)",
        "Closed - Monday / No School - Tuesday",
    ],
)
def test_a_table_with_two_closings_closes_both_days(text: str) -> None:
    assert said(text) == {4: "closed", 5: "closed"}


@pytest.mark.parametrize(
    ("text", "days"),
    [
        ("Monday - Closed / Tuesday - Possibly closed", {4: "closed"}),
        ("Monday, Jan. 4-Closed / Tuesday, Jan. 5-Possibly closed", {4: "closed"}),
        ("Monday - Possibly closed / Tuesday - Virtual", {}),
        ("Possibly Monday - Closed / Tuesday - Closed", {5: "closed"}),
        ("Closed - Tuesday possibly / Virtual - Wednesday", {}),
    ],
)
def test_a_hedged_entry_of_a_table_lights_nothing(text: str, days: dict[int, str]) -> None:
    assert said(text) == days


# A delay for the day school is back ------------------------------------------------------

BACK = [
    "2 hour delay when students return {}",
    "2 hour delay for first day back {}",
    "2 hour delay as school resumes {}",
    "2 Hour Delay Reopening {}",
    "Delayed return {}",
    "Early dismissal when students return {}",
]


@pytest.mark.parametrize("text", BACK)
def test_a_delay_for_the_return_is_not_for_a_day_before_it(text: str) -> None:
    for day in ("Wednesday, Jan. 6", "Wednesday", "1/6"):
        assert said(text.format(day)) == said(text.format(day), MONDAY) == {}
        assert list(said(text.format(day), datetime(2027, 1, 6, 5, 30, tzinfo=ZONE))) == [6]


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("2 hour delay; back to normal Tuesday", "delayed"),
        ("2 hour delay. Students return Tuesday", "delayed"),
        ("Early dismissal - students return Tuesday", "early_dismissal"),
        ("Closed. Students return Tuesday", "closed"),
        ("Virtual. Students return Tuesday", "remote"),
    ],
)
def test_a_return_that_only_follows_a_status_leaves_it_today_s(text: str, kind: str) -> None:
    assert said(text, MONDAY) == {4: kind}


# Tables with a heading, a note or another school word around them ------------------------

CLOSED, DELAYED, REMOTE, EARLY = "closed", "delayed", "remote", "early_dismissal"
FRIDAY = datetime(2027, 1, 8, 5, 30, tzinfo=ZONE)
MONDAY_NIGHT = datetime(2027, 1, 4, 18, 0, tzinfo=ZONE)


@pytest.mark.parametrize(
    "heading",
    ["All schools", "Update", "Snow", "Extreme cold", "All campuses", "Pine Hill Schools"],
)
@pytest.mark.parametrize("joint", [", ", " - ", " / ", "; ", ". ", " | "])
@pytest.mark.parametrize("days", PAIRS[:2])
@pytest.mark.parametrize("other", ["in-person", "finals", "TBD", "classes resume", "reopen"])
def test_a_heading_moves_no_closing_to_the_next_day(
    heading: str, joint: str, days: tuple[str, str], other: str
) -> None:
    text = f"{heading}{joint}{days[0]} closed{joint}{days[1]} {other}"
    assert said(text) in ({4: CLOSED}, {}), text
    assert 5 not in said(text, MONDAY), text


@pytest.mark.parametrize(
    "note",
    ["all schools", "stay safe", "snow", "extreme cold", "updates to follow", "due to snow"],
)
@pytest.mark.parametrize("joint", [", ", " - ", " / ", "; ", ". ", " | "])
@pytest.mark.parametrize("day", ["{}", "- {}", "({})"])
@pytest.mark.parametrize("other", ["In-person", "Finals", "MLK", "See you", "TBD"])
def test_a_note_after_the_last_day_moves_no_closing_to_the_day_before(
    note: str, joint: str, day: str, other: str
) -> None:
    monday, tuesday = day.format("Monday"), day.format("Tuesday")
    text = f"{other} {monday}{joint}closed {tuesday}{joint}{note}"
    assert 4 not in said(text), text


@pytest.mark.parametrize(
    ("text", "posted", "days"),
    [
        ("All schools, Monday closed, Tuesday in-person", SUNDAY, {4: CLOSED}),
        ("All campuses - 1/4 2 hour delay - 1/5 in person", SUNDAY, {4: DELAYED}),
        ("All schools, Monday closed, Tuesday closed, Wednesday in-person", SUNDAY,
         {4: CLOSED, 5: CLOSED}),
        ("Pine Hill Schools: 1/4 No School - 1/5 see you", SUNDAY, {4: CLOSED}),
        ("In-person Monday, closed Tuesday, extreme cold", SUNDAY, {5: CLOSED}),
        ("In-person 1/4, closed 1/5, stay safe", SUNDAY, {5: CLOSED}),
        ("In-person Friday, closed Monday, 2 hour delay Tuesday, all schools", FRIDAY,
         {11: CLOSED, 12: DELAYED}),
        # The day after "updated" is the line's own.
        ("Updated today, closed Monday, all schools", FRIDAY, {11: CLOSED}),
        ("Updated 1/4, closed 1/5, all schools", MONDAY_NIGHT, {5: CLOSED}),
        ("Exams 1/4 and Closed 1/5", SUNDAY, {5: CLOSED}),
        # A slash or a cause inside an entry.
        ("Monday: closed due to snow / Tuesday 2 hour delay / Wednesday in-person", SUNDAY,
         {4: CLOSED, 5: DELAYED}),
        ("Finals Monday / closed due to snow Tuesday / 2 hour delay Wednesday", SUNDAY,
         {5: CLOSED, 6: DELAYED}),
        ("Monday, closed due to snow / Tuesday will be early dismissal", SUNDAY,
         {4: CLOSED, 5: EARLY}),
        ("Finals Monday / closed Tuesday / 2 hour delay Wednesday", SUNDAY,
         {5: CLOSED, 6: DELAYED}),
        ("Extreme cold, Mon - virtual; Tue - in-person", SUNDAY, {4: REMOTE}),
    ],
)  # fmt: skip
def test_a_table_is_read_past_its_heading_its_note_and_its_causes(
    text: str, posted: datetime, days: dict[int, str]
) -> None:
    assert said(text, posted) == days


@pytest.mark.parametrize(
    "text",
    [
        "Finals (Mon), closed (Tue), see you",  # either day can be the closed one
        "Closed due to snow - in-person - Monday / virtual - Tuesday",
        "2 hour delay due to ice / 1/5 closed",
        "Monday - 2 hour delay / Tuesday - closed gym",
        "Monday - 2 hour delay; Tuesday - finals; Wednesday - delay cancelled all schools",
    ],
)
def test_a_table_that_can_be_read_two_ways_lights_nothing(text: str) -> None:
    parsed = parse_status(text, posted_at=SUNDAY, tz=TZ)
    assert parsed.confidence < SURE or set(parsed.notes) & {"hedged", "conflict", "ambiguous"}


@pytest.mark.parametrize("joint", [" / ", " and ", " & ", "; ", "/"])
@pytest.mark.parametrize("days", PAIRS[:2])
@pytest.mark.parametrize(
    "words",
    ["in-person", "classes resume", "see you", "school as usual", "everyone back", "on schedule",
     "finals", "school", "open", "A day"],
)  # fmt: skip
def test_a_day_before_its_status_leaves_the_next_day_its_own_words(
    joint: str, days: tuple[str, str], words: str
) -> None:
    text = f"{days[0]} closed{joint}{days[1]} {words}"
    assert said(text) == {4: CLOSED}, text


@pytest.mark.parametrize("words", ["", " too", " also", " due to snow", " for all students"])
def test_a_second_day_with_no_words_of_its_own_shares_the_status(words: str) -> None:
    assert said(f"Monday closed and Tuesday{words}") == {4: CLOSED, 5: CLOSED}


@pytest.mark.parametrize("joint", [" / ", " and ", "; "])
@pytest.mark.parametrize("first", [" ", " - ", ": "])
@pytest.mark.parametrize("second", [" ", " - ", ": "])
def test_the_marks_after_the_days_need_not_be_the_same(joint: str, first: str, second: str) -> None:
    for word, kind in (("Open", None), ("In-person", None), ("2 Hour Delay", DELAYED)):
        text = f"Monday{first}Closed{joint}Tuesday{second}{word}"
        assert said(text) == {4: CLOSED} | ({} if kind is None else {5: kind}), text


@pytest.mark.parametrize("words", ["under review for delay", "decision on closing by 5"])
def test_an_entry_under_review_lights_nothing(words: str) -> None:
    assert 5 not in said(f"Monday - closed / Tuesday - {words}")


# A status between two days whose first day has words of its own --------------------------


@pytest.mark.parametrize("joint", [" and ", " & ", " / "])
@pytest.mark.parametrize("days", PAIRS[:2])
@pytest.mark.parametrize(
    "first", ["{} in-person", "Finals {}", "{} full day", "Students report {}"]
)
@pytest.mark.parametrize(
    "details", ["", " for all students", " for students and staff", " for snow", " due to snow"]
)
def test_a_status_after_and_is_not_the_day_s_that_has_other_words(
    joint: str, days: tuple[str, str], first: str, details: str
) -> None:
    text = f"{first.format(days[0])}{joint}closed{details} {days[1]}"
    assert said(text) == {5: CLOSED}, text


@pytest.mark.parametrize(
    "text",
    [
        "Monday closed for all students and Tuesday",
        "Closed Monday and closed for all students Tuesday",
        "Closed (weather) on Monday, and closed due to snow on Tuesday at all campuses",
        "Monday and Tuesday closed for all students",
    ],
)
def test_two_closed_days_with_details_between_them_stay_closed(text: str) -> None:
    assert said(text) == {4: CLOSED, 5: CLOSED}


def test_a_practice_s_day_beside_a_closing_is_not_closed() -> None:
    text = "Practice - 1/4 & closed for students and staff on 1/5"
    assert said(text) == {5: CLOSED}


# What stands between two days can be the end of one entry and the start of the next -----

AFTERWARDS = ["teachers report", "offices open", "district wide", "K-12", "check website"]


@pytest.mark.parametrize("mark", [" - ", ", ", ": "])
@pytest.mark.parametrize("days", PAIRS[:2])
@pytest.mark.parametrize("first", ["in-person", "finals", "open", "school as usual"])
@pytest.mark.parametrize("closing", ["closed ", "closed for students and staff on "])
@pytest.mark.parametrize("note", AFTERWARDS)
def test_a_note_after_the_last_day_leaves_the_closing_on_it(
    mark: str, days: tuple[str, str], first: str, closing: str, note: str
) -> None:
    text = f"{days[0]}{mark}{first}, {closing}{days[1]}{mark}{note}"
    # (A colon after the last day heads the note: with some notes nothing is lit.)
    assert said(text) == {5: CLOSED} or (mark == ": " and not said(text)), text


@pytest.mark.parametrize("mark", [" - ", ", "])
@pytest.mark.parametrize("before", [" - ", ", "])
@pytest.mark.parametrize("note", ["teachers report", "district wide"])
def test_a_closing_with_a_mark_before_the_last_day_is_not_the_first_day_s(
    mark: str, before: str, note: str
) -> None:
    text = f"Monday{mark}in-person; closed{before}Tuesday{mark}{note}"
    assert said(text) in ({5: CLOSED}, {}), text


HEADINGS = ["Foxmere Schools", "District", "Students", "K-12", "Both campuses"]


@pytest.mark.parametrize("heading", HEADINGS)
@pytest.mark.parametrize("mark", [" - ", ", "])
@pytest.mark.parametrize("days", PAIRS[:2])
@pytest.mark.parametrize("joint", [", ", " / ", " and ", " but "])
@pytest.mark.parametrize("other", ["in-person", "classes resume", "finals", "see you"])
def test_a_heading_before_the_first_day_is_not_its_entry(
    heading: str, mark: str, days: tuple[str, str], joint: str, other: str
) -> None:
    text = f"{heading}{mark}{days[0]}{mark}closed{joint}{other} {days[1]}"
    assert said(text) == {4: CLOSED}, text
    text = f"{heading}{mark}{days[0]}{mark}closed and {other} - {days[1]}"
    assert 5 not in said(text), text


@pytest.mark.parametrize(
    ("text", "posted", "days"),
    [
        ("Monday - 2 hour delay, closed Tuesday - staff report", SUNDAY, {4: DELAYED, 5: CLOSED}),
        ("Today - open, 2 hour delay Tuesday - district wide", MONDAY, {5: DELAYED}),
        ("Foxmere Schools - Monday - virtual, closed Tuesday", SUNDAY, {4: REMOTE, 5: CLOSED}),
        ("Foxmere Schools - Today, closed due to weather and school as usual Tuesday", MONDAY, {}),
        # One entry, whatever marks are in it.
        ("Finals - Monday - closed Tuesday", SUNDAY, {5: CLOSED}),
        ("Finals - Monday - closed - Tuesday", SUNDAY, {5: CLOSED}),
        ("1/4 - Closed, virtual learning 1/5 - Open", SUNDAY, {4: REMOTE}),
        ("Monday - Offices and schools closed Tuesday - in-person", SUNDAY, {4: CLOSED}),
        ("Monday - Closed for students and staff Tuesday - finals", SUNDAY, {4: CLOSED}),
    ],
)  # fmt: skip
def test_a_status_between_two_days_is_the_day_s_beside_it(
    text: str, posted: datetime, days: dict[int, str]
) -> None:
    assert said(text, posted) == days


# Two days and nothing read as a status --------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "Travel ban lifted 1/4, in-person 1/5",
        "Mask rule lifted today; school as usual Tuesday",
        "Monday - lifted / Tuesday not",
        "Notice lifted Monday: finals Tuesday",
    ],
)
def test_words_that_call_nothing_off_beside_two_days_say_nothing(text: str) -> None:
    assert said(text) == {}


# A table that starts with a day already past --------------------------------------------

MONDAY_11 = datetime(2027, 1, 11, 5, 15, tzinfo=ZONE)
TUESDAY_EVENING = datetime(2027, 1, 5, 17, 15, tzinfo=ZONE)


@pytest.mark.parametrize(
    ("text", "posted", "days"),
    [
        ("Friday - Closed / Today - 2 hour delay", MONDAY_11, {11: DELAYED}),
        ("Friday: Closed. Today: 2 hour delay.", MONDAY_11, {11: DELAYED}),
        ("Friday - Closed / Today - Closed", MONDAY_11, {11: CLOSED}),
        ("Friday - Closed / Today - Open", MONDAY_11, {}),
        ("Thursday - Closed / Friday - Closed / Today - Closed / Tuesday - 2 hour delay", MONDAY_11,
         {11: CLOSED, 12: DELAYED}),
        ("Monday - Closed / Tomorrow - Closed", TUESDAY_EVENING, {4: CLOSED, 6: CLOSED}),
        ("Tuesday - Closed / Tomorrow - Closed", TUESDAY_EVENING, {5: CLOSED, 6: CLOSED}),
        ("Today - 2 hour delay / Friday - Closed", MONDAY_11, {11: DELAYED, 15: CLOSED}),
    ],
)  # fmt: skip
def test_a_weekday_before_today_in_a_table_is_not_next_week_s(
    text: str, posted: datetime, days: dict[int, str]
) -> None:
    assert said(text, posted) == days
