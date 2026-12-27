"""An iPhone alert's words and body: to the byte as the app reads them, each plain detail as
the site says it (``web/src/copy-details.ts``), and by the copy lint's own list of words.

Every school here is SYNTHETIC.
"""

import json
import re
from datetime import UTC, date, datetime
from itertools import product
from pathlib import Path
from typing import Any

import pytest

from snowlight.notify import card, words
from snowlight.notify.rules import Push, School
from snowlight.schemas.vocab import Detail

WEB = Path(__file__).resolve().parents[3] / "web"
LINCOLN = School("130000000001", "Lincoln High")
ZONE = "America/New_York"
DAY = date(2027, 1, 12)
MORNING = datetime(2027, 1, 12, 10, 7, tzinfo=UTC)  # 5:07 AM in New York
EVENING = datetime(2027, 1, 12, 1, 0, tzinfo=UTC)  # 8 PM on Jan 11


def push(day: date = DAY, school: School = LINCOLN, **payload: Any) -> Push:
    said = {"v": 1, "school": school.id, "name": school.name, "zone": ZONE, **payload}
    return Push("phone:p1", school, "status", day, "x", said, 60, "high", "t")


def body(day: date = DAY, now: datetime = MORNING, **payload: Any) -> str:
    aps = json.loads(words.alert(push(day, **payload), now))["aps"]
    text = aps["alert"]["body"]
    assert isinstance(text, str)
    return text


def test_the_alert_of_the_contract_to_the_byte() -> None:
    delayed = push(kind="status", status="delayed", shift=120, details=[9, 4])
    details = {Detail.BUSES_SNOW_ROUTES, Detail.NO_BREAKFAST}
    delayed.payload["details"] = sorted(int(one) for one in details)  # type: ignore[index]
    assert words.alert(delayed, MORNING) == (
        b'{"aps":{"alert":{"title":"Lincoln High","body":"2-hour delay today. Buses run snow '
        b'routes. No breakfast."},"sound":"default","thread-id":"130000000001","category":'
        b'"SCHOOL","interruption-level":"time-sensitive","relevance-score":1,"mutable-content":1}'
        b',"v":1,"school":"130000000001","name":"Lincoln High","day":"2027-01-12","zone":'
        b'"America/New_York","kind":"status","status":"delayed"}'
    )


@pytest.mark.parametrize(
    ("payload", "today", "tomorrow"),
    [
        ({"status": "closed"}, "Closed today.", "Closed tomorrow, Tuesday."),
        ({"status": "delayed", "shift": 120}, "2-hour delay today.", None),
        ({"status": "delayed", "shift": 60}, "1-hour delay today.", None),
        ({"status": "delayed", "shift": 90}, "90-minute delay today.", None),
        ({"status": "delayed", "shift": 150}, "2½-hour delay today.", None),
        ({"status": "delayed"}, "Delayed today.", "Delayed tomorrow, Tuesday."),
        ({"status": "delayed", "clock": 600}, "Starts at 10:00 AM today.", None),
        (
            {"status": "delayed", "shift": 120, "clock": 600},
            "2-hour delay today. Starts at 10:00 AM.",
            None,
        ),
        ({"status": "remote"}, "Remote today.", "Remote tomorrow, Tuesday."),
        (
            {"status": "early_dismissal", "clock": 750},
            "Early dismissal today at 12:30 PM.",
            "Early dismissal tomorrow, Tuesday at 12:30 PM.",
        ),
        (
            {"status": "early_dismissal", "shift": 180},
            "Early dismissal today. 3 hours early.",
            None,
        ),
        ({"kind": "lifted"}, "Open today.", "Open tomorrow, Tuesday."),
        (
            {"kind": "chance", "percent": 65, "rise": False},
            "65% chance of no school today.",
            "65% chance of no school tomorrow, Tuesday.",
        ),
        (
            {"kind": "chance", "percent": 85, "rise": True},
            "85% chance of no school today. It went up.",
            "85% chance of no school tomorrow, Tuesday. It went up.",
        ),
        (
            {"kind": "night", "percent": 40},
            "40% chance of no school today.",
            "40% chance of no school tomorrow, Tuesday.",
        ),
    ],
)
def test_what_each_alert_says(payload: dict[str, Any], today: str, tomorrow: str | None) -> None:
    said = {"kind": "status", **payload}
    assert body(**said) == today
    if tomorrow is not None:
        assert body(now=EVENING, **said) == tomorrow


def test_the_details_are_the_sites_own_sentences() -> None:
    text = (WEB / "src" / "copy-details.ts").read_text(encoding="utf-8")
    block = text.split("said: {", 1)[1].split("} satisfies", 1)[0]
    site = dict(re.findall(r"^\s*(\w+): '([^']+)',$", block, re.MULTILINE))
    assert site == {detail.name.lower(): words.SAID[detail] for detail in Detail}
    assert len(site) == len(Detail)


def test_at_most_three_details_in_the_sites_order_and_no_code_we_do_not_know() -> None:
    every = [int(detail) for detail in Detail]
    first = " ".join(words.SAID[detail] for detail in sorted(Detail)[:3])
    assert body(kind="status", status="closed", details=[999, *reversed(every), every[0]]) == (
        f"Closed today. {first}"
    )
    assert body(kind="status", status="closed", details="no list") == "Closed today."


@pytest.mark.parametrize(
    ("kind", "day", "now", "level"),
    [
        ("status", DAY, MORNING, "time-sensitive"),
        ("lifted", DAY, MORNING, "time-sensitive"),
        ("status", DAY, datetime(2027, 1, 12, 9, 59, tzinfo=UTC), "active"),  # 4:59 AM
        ("status", DAY, datetime(2027, 1, 12, 10, 0, tzinfo=UTC), "time-sensitive"),
        ("status", date(2027, 1, 13), MORNING, "active"),
        ("lifted", date(2027, 1, 13), MORNING, "active"),
        ("status", DAY, EVENING, "active"),
        ("chance", DAY, MORNING, "active"),
        ("night", DAY, EVENING, "active"),
    ],
)
def test_only_todays_news_from_five_on_breaks_through(
    kind: str, day: date, now: datetime, level: str
) -> None:
    said = json.loads(words.alert(push(day, kind=kind, status="closed", percent=50), now))
    assert said["aps"]["interruption-level"] == level
    assert ("status" in said) is (kind == "status")
    assert "badge" not in said["aps"]


@pytest.mark.parametrize(
    "name", ["é" * 4000, "\U0001f3eb" * 4000, '"\\\n' * 2000, "\ud83c half a pair", "学校" * 3000]
)
def test_the_longest_alert_fits_in_apples_4096_bytes(name: str) -> None:
    longest = sorted(Detail, key=lambda one: -len(words.SAID[one]))[:3]
    made = push(
        school=School("1" * 12, name),
        kind="status",
        status="delayed",
        shift=150,
        clock=750,
        details=[int(one) for one in longest],
    )
    data = words.alert(made, MORNING)
    assert len(data) <= 4096
    assert json.loads(data)["name"] == json.loads(data)["aps"]["alert"]["title"]


# --- the copy lint's rules ----------------------------------------------------------------


def everything_said() -> set[str]:
    """Every sentence an alert or a card can hold, but for numbers and names."""
    said = set(words.SAID.values())
    for status, when, shift, minute in product(
        ("closed", "remote", "delayed", "early_dismissal"),
        ("today", "tomorrow, Tuesday", "Tuesday"),
        (None, 1, 45, 60, 90, 120, 150),
        (None, 600, 750, 0),
    ):
        said.add(words.status_words(status, when, shift, minute))
    for kind, rise in product(("lifted", "chance", "night"), (True, False)):
        for today in (DAY, date(2027, 1, 11), date(2027, 1, 9)):
            said.add(words.body_words({"kind": kind, "percent": 65, "rise": rise}, DAY, today))
    start = card.start_body(
        MORNING, card.Unit(DAY, "c"), {"now": 88}, school="1", name="Lincoln High", zone=ZONE
    )
    return said | {start["aps"]["alert"]["body"]}


def test_the_copy_lints_banned_words_hold_here_too() -> None:
    lint = (WEB / "scripts" / "check-copy.mjs").read_text(encoding="utf-8")
    block = lint.split("export const BANNED = [", 1)[1].split("\n];", 1)[0]
    banned = re.findall(r"^\s*\['([^']+)', '([^']+)'\],$", block, re.MULTILINE)
    lines = [line for line in block.splitlines() if line.strip() and "//" not in line]
    assert len(banned) == len(lines) > 30, "every line of the list was read"
    texts = everything_said()
    assert len(texts) > 100
    for label, pattern in banned:
        found = re.compile(rf"(?<!\w)(?:{pattern.replace(chr(92) * 2, chr(92))})(?!\w)", re.I)
        assert [text for text in texts if found.search(text)] == [], label


def test_every_sentence_is_plain() -> None:
    for text in everything_said():
        assert not re.search(r"[!¡—―'\"\t\n…]|--|\.\.|  |\bAI\b", text), text
        assert text == text.strip()
        assert text[-1] == "."
        assert text[0].isupper() or text[0].isdigit()
        for sentence in re.split(r"(?<=\.)\s+", text):
            capitals = re.findall(r"(?<=\s)[A-Z]\w*", sentence)
            assert set(capitals) <= {"Tuesday", "AM", "PM"}, text
