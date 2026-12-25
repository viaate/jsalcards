"""The ``platform`` alert and the daily ``source`` digest (:mod:`snowlight.live.health`).
Made-up reads and issues; the ids are the registry's or invented.

The replay is shaped as Dec 17 to 22 2026 was (UTC): 47 lists of one platform, two unread from
Dec 10, the rest but one from between 18:00 and 21:25 on Dec 17, repaired late on Dec 22; 90
lists of another platform refused since Dec 1; the rest reading. Runs hand over every 5 h 20 min
and each starts with an empty memory, the kept ``alerts.json`` and the ledger's facts.
"""

import json
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from live.test_alerts import Clock, FakeIssues, Host
from live.test_cli import MORNING, _common, _loaders, _run, make_rig, serve
from live.test_cli import Clock as RunClock
from snowlight.live import cli as live_cli
from snowlight.live.alerts import (
    _SOURCE,
    ALERTS,
    AlertBook,
    IssueSink,
    Kind,
    Open,
    ReaderAlerts,
    ShadowSink,
    load_book,
    platform_ids,
)
from snowlight.live.cadence import Cadence
from snowlight.live.health import ListHealth, ListRead, enough, polled_lists
from snowlight.live.ingest import SourceRead
from snowlight.live.ledger import Ledger, Outcome
from snowlight.live.reads import ReadsFn, Tick, due_sources
from snowlight.live.versions import PUBLISHING_FILES
from snowlight.sources.stations.registry import Registry, load_registry

PASS = timedelta(minutes=5)
NOW = datetime(2026, 12, 17, 12, tzinfo=UTC)


def lists(
    platform: str, count: int, *, good: bool | None = True, ago: timedelta | None = None
) -> list[ListRead]:
    at = None if ago is None else NOW - ago
    return [
        ListRead(f"{platform}-l{n:03}", platform, good, at, "ok" if good else "error")
        for n in range(count)
    ]


FINE = lists("gray", 60, ago=PASS)


@dataclass
class Rig:
    """One run after another over the same issues and ``alerts.json``."""

    root: Path
    clock: Clock = field(default_factory=lambda: Clock(NOW))
    issues: FakeIssues = field(default_factory=FakeIssues)
    health: ListHealth = field(init=False)

    def __post_init__(self) -> None:
        self.start_run()

    @property
    def book(self) -> AlertBook:
        return self.health.book

    def start_run(self) -> None:
        host = Host(self.root)
        book = AlertBook(IssueSink(self.issues, self.clock, ShadowSink(host, self.clock)), "v1")
        load_book(book, host.read(f"v1/{ALERTS}"))
        self.health = ListHealth(book)

    def passes(self, reads: Sequence[ListRead], minutes: int) -> None:
        """Passes over the same facts for ``minutes``, one every 5 from the clock's time."""
        for _ in range(minutes // 5):
            self.health.after_pass(self.clock.now, reads)
            self.clock.now += PASS

    def kept(self) -> dict[str, Any]:
        """The open alerts of ``alerts.json``, as the next run reads them."""
        document = json.loads((self.root / "v1" / ALERTS).read_bytes())
        return {f"{one['kind']}:{one.get('platform', '')}": one for one in document["open"]}

    def github_down(self, patch: pytest.MonkeyPatch) -> None:
        def refuse(*_args: object) -> int:
            raise RuntimeError("SYNTHETIC")

        for call in ("create", "comment", "close"):
            patch.setattr(self.issues, call, refuse)

    def titles(self, state: str = "open") -> list[str]:
        return [
            str(item["title"]) for item in self.issues.issues.values() if item["state"] == state
        ]


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    return Rig(tmp_path)


HOURS = timedelta(hours=2)
DOWN = "platform:tegna"


# When a platform's alert opens --------------------------------------------------------------


def test_the_threshold_is_half_and_three() -> None:
    assert [enough(n) for n in (0, 2, 3, 5, 6, 7, 47, 90)] == [3, 3, 3, 3, 3, 4, 24, 45]


def test_it_opens_with_its_number_since_when_reason_and_ten_ids(rig: Rig) -> None:
    bad = lists("tegna", 26, good=False, ago=HOURS)
    fine = [ListRead(f"tegna-f{n}", "tegna", True, NOW - PASS, "ok") for n in range(21)]
    rig.passes([*FINE, *bad, *fine], 30)
    assert rig.titles() == []  # a run's first passes open nothing
    rig.passes([*FINE, *bad, *fine], 5)
    assert rig.titles() == ["Live alert: platform tegna (v1)"]
    body = str(rig.issues.issues[1]["body"])
    assert "<!-- live-alert:platform:tegna:v1 -->" in body
    assert "26 of the 47 polled `tegna` lists have had no good read for 60 minutes" in body
    assert "since 2026-12-17T10:00:00Z" in body
    assert "commonest reason: `error`" in body
    assert "10 of the 26: tegna-l000, " in body
    assert "tegna-l009" in body
    assert "tegna-l010" not in body


@pytest.mark.parametrize(
    "group",
    [
        lists("tegna", 2, good=False, ago=HOURS),  # under three lists
        [*lists("tegna", 23, good=False, ago=HOURS), *lists("tegna", 47, ago=PASS)[23:]],
        lists("tegna", 47, ago=6 * HOURS),  # not due, or no run: the last read was good
        lists("tegna", 47, good=None),  # never tried
    ],
    ids=["two lists", "under half", "not due", "never tried"],
)
def test_it_does_not_open(rig: Rig, group: list[ListRead]) -> None:
    rig.passes([*FINE, *group], 90)
    assert rig.titles() == []


def test_it_opens_an_hour_after_the_last_good_reads(rig: Rig) -> None:
    group = lists("tegna", 47, good=False, ago=PASS)
    rig.passes([*FINE, *group], 55)
    assert rig.titles() == []
    rig.passes([*FINE, *group], 5)
    assert rig.titles() == ["Live alert: platform tegna (v1)"]


def test_blocks_count_as_errors_do(rig: Rig) -> None:
    group = [
        ListRead(f"finalsite-l{n}", "finalsite", False, NOW - HOURS, cause)
        for n, cause in enumerate(["refused_403"] * 3 + ["error"] * 2)
    ]
    rig.passes([*FINE, *group], 35)
    assert rig.book.open["platform:finalsite"].detail["unread"] == 5
    assert rig.book.open["platform:finalsite"].detail["reason"] == "refused_403"


def test_lists_that_never_read_well_count_and_have_no_since(rig: Rig) -> None:
    rig.passes([*FINE, *lists("tegna", 5, good=False)], 35)
    assert "since" not in rig.book.open[DOWN].detail
    body = str(rig.issues.issues[1]["body"])
    assert "for 60 minutes or more, or have none on record (counted at " in body
    assert "no good read on record" in body


def test_one_failed_read_after_a_time_with_no_run_opens_nothing(rig: Rig) -> None:
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=2 * HOURS)], 25)
    rig.passes([*FINE, *lists("tegna", 47, ago=PASS)], 5)  # tried again: read
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=2 * HOURS)], 25)
    assert rig.titles() == []


def test_the_runners_network_down_is_the_health_alerts_to_tell(rig: Rig) -> None:
    down = [*lists("gray", 60, good=False, ago=HOURS), *lists("tegna", 47, good=False, ago=HOURS)]
    rig.passes(down, 180)
    assert rig.titles() == []
    # it answers again and one platform is read last: nothing opens in the half hour it takes
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=HOURS)], 30)
    assert rig.titles() == []


def test_a_time_with_the_network_down_starts_the_half_hour_again(rig: Rig) -> None:
    one = [*lists("tegna", 10, good=False, ago=HOURS), *dark("cox-a")]
    rig.clock.now = AFTERNOON
    for reads in (FINE, lists("gray", 60, good=False, ago=HOURS), FINE):
        rig.passes([*reads, *one], 25)
    assert rig.titles() == []  # neither the platform's alert nor the day's digest
    rig.passes([*FINE, *one], 10)
    assert len(rig.titles()) == 2


def test_an_open_alert_is_neither_closed_nor_lost_while_the_network_is_down(rig: Rig) -> None:
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=HOURS)], 35)
    down = [*lists("gray", 60, good=False, ago=HOURS), *lists("tegna", 47, ago=PASS)]
    rig.passes(down, 90)
    assert DOWN in rig.book.open


# When it closes and what it tells meanwhile -------------------------------------------------


def test_it_closes_only_after_half_an_hour_of_reads(rig: Rig) -> None:
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=HOURS)], 35)
    rest = [*lists("tegna", 5, good=False, ago=HOURS), *lists("tegna", 47, ago=PASS)[5:]]
    rig.passes([*FINE, *rest], 30)
    assert DOWN in rig.book.open
    rig.passes([*FINE, *rest], 5)
    assert DOWN not in rig.book.open
    assert rig.issues.comments == [(1, "recovered at 13:05Z: 5 of 47 lists not read")]


def test_a_new_run_with_an_empty_memory_or_an_empty_ledger_closes_nothing(rig: Rig) -> None:
    bad = lists("tegna", 47, good=False, ago=HOURS)
    rig.passes([*FINE, *bad], 35)
    for _ in range(4):
        rig.start_run()
        rig.passes([*FINE, *bad], 60)
    rig.start_run()
    rig.passes([*FINE, *lists("tegna", 47, good=None)], 60)  # no list tried yet
    assert rig.titles() == ["Live alert: platform tegna (v1)"]
    assert rig.issues.comments == []


def test_a_platform_retired_while_its_alert_is_open_closes_it(rig: Rig) -> None:
    rig.passes([*FINE, *lists("tegna", 5, good=False, ago=HOURS)], 35)
    rig.passes(FINE, 35)
    assert rig.titles() == []
    assert rig.issues.comments == [(1, "recovered at 13:05Z: 0 of 0 lists not read")]


def test_the_number_is_told_when_it_moved_and_not_each_pass(rig: Rig) -> None:
    def group(bad: int) -> list[ListRead]:
        return [*lists("tegna", bad, good=False, ago=HOURS), *lists("tegna", 47, ago=PASS)[bad:]]

    rig.passes([*FINE, *group(26)], 35)
    rig.passes([*FINE, *group(28)], 120)  # two more: not a tenth
    assert rig.issues.comments == []
    rig.passes([*FINE, *group(46)], 120)
    assert len(rig.issues.comments) == 1
    assert "46 of the 47 polled `tegna` lists" in rig.issues.comments[0][1]
    # past the first day at most once a day, across runs
    for hour in range(48):
        rig.start_run()
        rig.passes([*FINE, *group(30 if hour % 2 else 46)], 60)
    assert len(rig.issues.comments) <= 1 + 24 + 2
    late = len(rig.issues.comments)
    for hour in range(24):
        rig.passes([*FINE, *group(30 if hour % 2 else 46)], 60)
    assert len(rig.issues.comments) <= late + 1


def tegna(bad: int, of: int = 47) -> list[ListRead]:
    """``bad`` of the platform's lists unread for two hours, the rest reading."""
    rest = lists("tegna", of, ago=PASS)[bad:]
    return [*FINE, *lists("tegna", bad, good=False, ago=HOURS), *rest]


@pytest.mark.parametrize("handover", [False, True], ids=["one run", "a handover between"])
def test_an_issue_that_could_not_be_opened_is_opened_later(
    rig: Rig, monkeypatch: pytest.MonkeyPatch, handover: bool
) -> None:
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        rig.passes(tegna(47), 35)
    assert rig.titles() == []
    assert rig.kept()[DOWN]["untold"] == "2026-12-17T12:30:00Z"
    if handover:
        rig.start_run()
    rig.passes(tegna(47), 55)
    assert rig.titles() == []  # an hour after the failed try, not at each pass
    rig.passes(tegna(47), 10)
    assert rig.titles() == ["Live alert: platform tegna (v1)"]
    assert "untold" not in rig.kept()[DOWN]
    for _ in range(4):  # told once
        rig.start_run()
        rig.passes(tegna(47), 120)
    assert (len(rig.issues.issues), rig.issues.comments) == (1, [])


def test_every_kind_whose_issue_failed_is_tried_again_by_the_next_run(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        rig.book.set(Kind.EVIDENCE, True, NOW, {"count": 2})
    rig.start_run()
    rig.passes(FINE, 65)
    assert rig.titles() == ["Live alert: evidence (v1)"]


@pytest.mark.parametrize("handover", [False, True], ids=["one run", "a handover between"])
def test_a_number_that_could_not_be_told_is_told_later(
    rig: Rig, monkeypatch: pytest.MonkeyPatch, handover: bool
) -> None:
    rig.passes(tegna(26), 100)
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        rig.passes(tegna(46), 5)
    if handover:
        rig.start_run()
    rig.passes(tegna(46), 55)
    assert rig.issues.comments == []
    rig.passes(tegna(46), 24 * 60)
    ((number, text),) = rig.issues.comments
    assert number == 1
    assert "46 of the 47 polled `tegna` lists" in text


# A platform that hovers ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("total", "always", "down", "up"),
    [(47, 23, 120, 120), (3, 0, 70, 35)],
    ids=["one list at the threshold", "one host up and down"],
)
def test_a_platform_that_hovers_opens_two_issues_and_no_more(
    rig: Rig, total: int, always: int, down: int, up: int
) -> None:
    every = always + 1 if always else total
    for _ in range(2 * 24 * 60 // (down + up)):
        rig.passes(tegna(every, total), down)
        rig.passes(tegna(always, total), up)
        rig.start_run()  # nor does a handover end the wait
    assert len(rig.issues.issues) == 2
    assert rig.titles() == ["Live alert: platform tegna (v1)"]
    assert [text.split(" at ")[0] for _, text in rig.issues.comments] == ["recovered"]
    rig.passes(tegna(0, total), 180)
    assert DOWN in rig.book.open  # three hours of reads close it now, not half of one
    rig.passes(tegna(0, total), 5)
    assert rig.titles() == []


def test_a_day_after_the_last_closing_half_an_hour_closes_it_again(rig: Rig) -> None:
    rig.passes(tegna(47), 35)
    rig.passes(tegna(0), 24 * 60)
    for _ in range(2):  # opens over 24 hours, then within 24 hours, of the closing before
        rig.passes(tegna(47), 35)
        rig.passes(tegna(0), 35)
    assert [item["state"] for item in rig.issues.issues.values()] == ["closed", "closed", "open"]


def test_an_issue_left_open_by_a_failed_closing_tells_the_next_break(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    rig.passes(tegna(47), 35)
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        rig.passes(tegna(0), 35)
    assert (list(rig.book.open), len(rig.titles())) == ([], 1)
    rig.passes(tegna(30), 60)
    assert len(rig.issues.issues) == 1
    ((_, text),) = rig.issues.comments
    assert "30 of the 47 polled `tegna` lists" in text


def test_a_change_after_its_issue_was_closed_by_hand_opens_a_new_one(rig: Rig) -> None:
    rig.passes(tegna(26), 100)
    rig.issues.issues[1]["state"] = "closed"
    rig.passes(tegna(46), 10)
    assert rig.titles() == ["Live alert: platform tegna (v1)"]
    assert "46 of the 47 polled `tegna` lists" in str(rig.issues.issues[2]["body"])


# The runner's network -----------------------------------------------------------------------


@pytest.mark.parametrize(("reading", "judged"), [(36, True), (35, False)], ids=["60%", "58%"])
def test_a_platform_is_judged_while_60_percent_of_the_others_read(
    rig: Rig, reading: int, judged: bool
) -> None:
    others = [replace(item, good=n < reading) for n, item in enumerate(FINE)]
    rig.passes([*others, *lists("tegna", 47, good=False, ago=HOURS)], 90)
    assert (DOWN in rig.book.open) is judged


def test_a_network_outage_starts_the_time_before_a_closing_again(rig: Rig) -> None:
    rig.passes(tegna(47), 35)
    rig.passes(tegna(0), 20)
    rig.passes([*lists("gray", 60, good=False, ago=HOURS), *lists("tegna", 47, ago=PASS)], 15)
    rig.passes(tegna(0), 30)
    assert DOWN in rig.book.open
    rig.passes(tegna(0), 5)
    assert DOWN not in rig.book.open


def test_in_shadow_a_change_is_kept_for_the_next_run(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    host, clock = Host(tmp_path), Clock(NOW)
    health = ListHealth(AlertBook(ShadowSink(host, clock), "v1-shadow"))
    for bad, minutes in ((26, 100), (46, 10)):
        for _ in range(minutes // 5):
            health.after_pass(clock.now, tegna(bad))
            clock.now += PASS
    (kept,) = json.loads(host.read(f"v1-shadow/{ALERTS}") or b"")["open"]
    assert kept["unread"] == 46
    assert "live alert platform tegna changed (v1-shadow)" in capsys.readouterr().out


def test_it_has_its_own_issue_while_the_state_alert_is_open(rig: Rig) -> None:
    rig.book.set(Kind.STATE, True, NOW, {"why": "push"})
    rig.passes([*FINE, *lists("tegna", 47, good=False, ago=HOURS)], 35)
    assert "Live alert: platform tegna (v1)" in rig.titles()


def test_a_kept_alert_this_code_does_not_know_leaves_the_others_open(rig: Rig) -> None:
    kept = [
        {"kind": "SYNTHETIC", "opened": "2026-12-17T10:00:00Z"},
        {"kind": "platform", "platform": "synthetic", "opened": "2026-12-17T10:00:00Z"},
        {"kind": "platform", "platform": "tegna", "opened": "2026-12-17T10:00:00Z", "unread": 46},
        {"kind": "state", "opened": "2026-12-17T10:00:00Z"},
    ]
    load_book(rig.book, json.dumps({"open": kept, "closed": []}).encode())
    assert set(rig.book.open) == {DOWN, "state"}
    assert rig.book.open[DOWN].detail == {"unread": 46}


# The daily digest ---------------------------------------------------------------------------


AFTERNOON = datetime(2026, 12, 18, 15, tzinfo=UTC)


def dark(*names: str, days: float = 2) -> list[ListRead]:
    at = AFTERNOON - timedelta(days=days)
    return [ListRead(name, name.split("-", 1)[0], False, at, "error") for name in names]


def digest_day(rig: Rig, reads: list[ListRead], day: int) -> None:
    """A day's afternoon: a run of its own that starts at 15:00 UTC."""
    rig.clock.now = AFTERNOON + timedelta(days=day)
    rig.start_run()
    rig.passes([*FINE, *reads], 60)


def test_the_digest_puts_the_new_names_first_and_closes_on_a_good_read(rig: Rig) -> None:
    digest_day(rig, dark("cox-a", "npg-b"), 0)
    assert rig.titles() == ["Live alert: source (v1)"]
    assert "NEW since the last digest (2): cox-a, npg-b" in str(rig.issues.issues[1]["body"])
    digest_day(rig, dark("cox-a", "npg-b"), 1)
    assert rig.issues.comments == []  # nothing changed: nothing said, and never "recovered"
    digest_day(rig, dark("cox-a", "npg-b", "blox-c"), 2)
    text = rig.issues.comments[-1][1]
    assert "3 lists have had no good read for over 24 hours, or have none on record" in text
    assert "(digest of 2026-12-20)" in text
    assert "NEW since the last digest (1): blox-c" in text
    assert "named before and still not read (2): cox-a, npg-b" in text
    digest_day(rig, dark("npg-b", "blox-c"), 3)
    assert "NEW since the last digest (0): none" in rig.issues.comments[-1][1]
    assert "read well again or no longer polled (1): cox-a" in rig.issues.comments[-1][1]
    digest_day(rig, [], 4)
    assert rig.titles() == []
    assert rig.issues.comments[-1][1].startswith("recovered at 15:30Z: every list it named has")


@pytest.mark.parametrize("handover", [False, True], ids=["one run", "a handover between"])
def test_a_digest_that_could_not_be_told_is_told_later_with_its_new_names(
    rig: Rig, monkeypatch: pytest.MonkeyPatch, handover: bool
) -> None:
    digest_day(rig, dark("cox-a"), 0)
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        digest_day(rig, dark("cox-a", "blox-c"), 1)
    if handover:
        rig.start_run()
    rig.passes([*FINE, *dark("cox-a", "blox-c")], 25)
    assert rig.issues.comments == []
    rig.passes([*FINE, *dark("cox-a", "blox-c")], 10)
    assert "NEW since the last digest (1): blox-c" in rig.issues.comments[-1][1]
    for day in (2, 3):  # days with nothing new
        digest_day(rig, dark("cox-a", "blox-c"), day)
    assert len(rig.issues.comments) == 1


def test_a_digest_made_before_the_last_was_told_says_what_that_one_would_have(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    def two_days_untold(first: list[ListRead], second: list[ListRead], day: int) -> str:
        """GitHub is down until after the second day's digest; what the next try tells."""
        before = len(rig.issues.comments)
        with monkeypatch.context() as patch:
            rig.github_down(patch)
            digest_day(rig, first, day)
            digest_day(rig, second, day + 1)
        rig.passes([*FINE, *second], 60)
        (told,) = rig.issues.comments[before:]
        return told[1]

    digest_day(rig, dark("cox-a", "npg-b"), 0)
    text = two_days_untold(dark("npg-b", "blox-c"), dark("npg-b", "blox-c", "gray-d"), 1)
    assert "(digest of 2026-12-20)" in text
    assert "NEW since the last digest (2): blox-c, gray-d" in text
    assert "named before and still not read (1): npg-b" in text
    assert "read well again or no longer polled (1): cox-a" in text
    # a name that read well again before it was told is not told
    named = dark("npg-b", "blox-c", "gray-d")
    text = two_days_untold([*named, *dark("gray-e")], named, 3)
    assert "3 lists" in text
    assert "NEW since the last digest (0): none" in text
    assert "gray-e" not in text


def test_a_digest_after_the_book_was_lost_is_a_comment_on_the_open_issue(rig: Rig) -> None:
    digest_day(rig, dark("cox-a"), 0)
    (rig.root / "v1" / ALERTS).unlink()
    digest_day(rig, dark("cox-a", "blox-c"), 1)
    assert len(rig.issues.issues) == 1
    assert "NEW since the last digest (2): blox-c, cox-a" in rig.issues.comments[-1][1]


def test_a_named_list_the_ledger_no_longer_knows_is_not_said_to_have_read_well(rig: Rig) -> None:
    digest_day(rig, dark("cox-a"), 0)
    digest_day(rig, [ListRead("cox-a", "cox", None)], 1)
    assert rig.titles() == ["Live alert: source (v1)"]
    assert rig.issues.comments == []


def test_the_digest_does_not_say_a_list_with_no_good_read_on_record_had_a_day(rig: Rig) -> None:
    digest_day(rig, [ListRead("cox-a", "cox", False, None, "error")], 0)
    assert "over 24 hours, or have none on record" in str(rig.issues.issues[1]["body"])


def test_the_digest_waits_for_the_run_to_settle_and_is_made_once_a_day(rig: Rig) -> None:
    rig.clock.now = AFTERNOON
    rig.passes([*FINE, *dark("cox-a")], 30)
    assert rig.titles() == []
    rig.passes([*FINE, *dark("cox-a")], 5)
    assert rig.titles() == ["Live alert: source (v1)"]
    rig.start_run()  # the next run, the same day, with one name more
    rig.passes([*FINE, *dark("cox-a", "npg-b")], 60)
    assert rig.issues.comments == []


@pytest.mark.parametrize(
    "group",
    [
        dark("cox-a", days=0.9),
        [ListRead("cox-a", "cox", True, AFTERNOON - timedelta(days=3))],
        [ListRead("cox-a", "cox", None)],
    ],
    ids=["read within the day", "not due since its good read", "never tried"],
)
def test_the_digest_does_not_name(rig: Rig, group: list[ListRead]) -> None:
    digest_day(rig, group, 0)
    assert rig.titles() == []


def test_a_platforms_lists_are_its_alerts_to_name_but_a_named_list_stays(rig: Rig) -> None:
    group = [f"tegna-l{n}" for n in range(6)]
    digest_day(rig, [*dark("tegna-l0"), *lists("tegna", 5, ago=PASS)], 0)
    assert rig.book.open["source"].detail["sources"] == ["tegna-l0"]
    rig.passes([*FINE, *dark(*group)], 60)
    assert DOWN in rig.book.open
    digest_day(rig, dark(*group), 1)
    assert rig.book.open["source"].detail["sources"] == ["tegna-l0"]  # no false "recovered"
    # the platform reads again but for two lists: they are single faults now
    digest_day(rig, [*dark("tegna-l0", "tegna-l1"), *lists("tegna", 4, ago=PASS)], 2)
    digest_day(rig, [*dark("tegna-l0", "tegna-l1"), *lists("tegna", 4, ago=PASS)], 3)
    assert rig.book.open["source"].detail["new"] == ["tegna-l1"]


def test_the_digest_goes_on_from_the_issue_of_the_reader_before_this(rig: Rig) -> None:
    alert = Open("source", NOW, {"sources": ["cox-a", "npg-b"], "count": 2})
    rig.book.open["source"] = alert
    rig.clock.now = AFTERNOON
    rig.issues.create("Live alert: source (v1)", "<!-- live-alert:source:v1 -->")
    rig.passes([*FINE, *dark("cox-a", "blox-c")], 35)
    assert "NEW since the last digest (1): blox-c" in rig.issues.comments[-1][1]
    assert len(rig.issues.issues) == 1


# A list that fills for the first time -------------------------------------------------------


FARGO = "kvrr-fargo"


def fargo(cause: str, *, good: bool = False) -> list[ListRead]:
    return [*FINE, ListRead(FARGO, "kvrr", good, NOW - HOURS, cause)]


def test_a_first_filled_list_opens_an_alert_at_the_pass_that_reads_it(rig: Rig) -> None:
    rig.passes(fargo("empty", good=True), 60)
    rig.passes(fargo("error"), 5)  # yesterday's document, say: no word of a filled one
    assert rig.titles() == []
    rig.passes(fargo("first_filled"), 5)
    assert rig.titles() == ["Live alert: filled (v1)"]
    assert "kvrr-fargo" in str(rig.issues.issues[1]["body"])
    assert rig.kept()["filled:"]["sources"] == [FARGO]
    # Its other reads of that night, and the next run, say it no second time.
    rig.passes(fargo("first_filled"), 120)
    rig.start_run()
    rig.passes(fargo("error"), 300)
    rig.passes(fargo("first_filled"), 60)
    assert (len(rig.issues.issues), rig.issues.comments) == (1, [])
    assert rig.titles() == ["Live alert: filled (v1)"]
    # It closes when the list reads well again, and the next filled one is told as well.
    rig.passes(fargo("empty", good=True), 5)
    assert rig.titles() == []
    ((_, text),) = rig.issues.comments
    assert "what it held was not read" in text
    rig.passes(fargo("first_filled"), 5)
    assert rig.titles() == ["Live alert: filled (v1)"]
    assert len(rig.issues.issues) == 2


def test_a_first_filled_list_is_told_while_the_others_do_not_read(rig: Rig) -> None:
    down = lists("gray", 60, good=False, ago=HOURS)
    rig.passes([*down, ListRead(FARGO, "kvrr", False, None, "first_filled")], 5)
    assert rig.titles() == ["Live alert: filled (v1)"]


def test_a_filled_list_that_is_read_no_more_closes_its_alert(rig: Rig) -> None:
    rig.passes(fargo("first_filled"), 5)
    rig.passes(FINE, 5)
    assert rig.titles() == []


def test_a_filled_list_that_github_did_not_take_is_told_an_hour_later(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    with monkeypatch.context() as patch:
        rig.github_down(patch)
        rig.passes(fargo("first_filled"), 5)
    assert rig.titles() == []
    rig.passes(fargo("first_filled"), 65)
    assert rig.titles() == ["Live alert: filled (v1)"]


# Dec 17 to 22 -------------------------------------------------------------------------------


BROKE = datetime(2026, 12, 17, 18, tzinfo=UTC)
REPAIRED = datetime(2026, 12, 23, 0, 20, tzinfo=UTC)
RUN = timedelta(hours=5, minutes=20)


@dataclass
class World:
    """The lists' last tries and good reads, as the ledger keeps them."""

    kept: dict[str, ListRead] = field(default_factory=dict)

    def read(self, now: datetime, calm: bool, fails: Callable[[str, datetime], str | None]) -> None:
        for name, item in self.kept.items():
            if calm and now.minute % 30:
                continue
            cause = fails(name, now)
            if cause is None:
                self.kept[name] = ListRead(name, item.platform, True, now, "empty")
            else:
                self.kept[name] = ListRead(name, item.platform, False, item.last_good_at, cause)


def dec_17(name: str, now: datetime) -> str | None:
    platform, _, number = name.partition("-l")
    if platform == "finalsite":
        return "refused_403" if number != "089" else None
    if platform != "tegna" or number == "046" or now >= REPAIRED:
        return None
    if number in {"000", "001"}:
        return "error"
    return "error" if now >= BROKE + (int(number) - 2) * timedelta(minutes=4, seconds=40) else None


def test_dec_17_to_22_opens_once_stays_open_and_closes_after_the_repair(rig: Rig) -> None:
    start = datetime(2026, 12, 17, 16, 15, tzinfo=UTC)
    rig.clock.now = start
    world = World({item.source_id: item for item in lists("gray", 200, ago=PASS)})
    for item in [
        *(ListRead(f"tegna-l{n:03}", "tegna", True, start) for n in range(47)),
        *(ListRead(f"finalsite-l{n:03}", "finalsite", False, None) for n in range(90)),
    ]:
        dec_1, dec_10 = (
            datetime(2026, 12, 1, 15, tzinfo=UTC),
            datetime(2026, 12, 10, 15, tzinfo=UTC),
        )
        old = dec_10 if item.source_id in {"tegna-l000", "tegna-l001"} else dec_1
        world.kept[item.source_id] = ListRead(item.source_id, item.platform, False, old, "error")
    opened: dict[str, list[datetime]] = {}
    closed: dict[str, list[datetime]] = {}
    ends = start + RUN
    before: set[str] = set()
    while rig.clock.now < datetime(2026, 12, 24, tzinfo=UTC):
        now = rig.clock.now
        if now >= ends:  # the next run: 5 minutes without a pass, an empty memory
            ends = now + RUN
            rig.start_run()
            rig.clock.now += PASS
            continue
        world.read(now, calm=not (9 <= now.hour < 17 or now.hour >= 23), fails=dec_17)
        rig.passes(list(world.kept.values()), 5)
        for key in set(rig.book.open) - before:
            opened.setdefault(key, []).append(now)
        for key in before - set(rig.book.open):
            closed.setdefault(key, []).append(now)
        before = set(rig.book.open)

    # tegna: half (24 lists) had failed by 19:43; it opens within 65 minutes of that, once
    (tegna,) = opened[DOWN]
    assert datetime(2026, 12, 17, 20, 30, tzinfo=UTC) <= tegna
    assert tegna <= datetime(2026, 12, 17, 20, 50, tzinfo=UTC)
    # through 24 handovers it stays open, and closes 30 to 60 minutes after the repair
    (shut,) = closed[DOWN]
    assert REPAIRED + timedelta(minutes=30) <= shut <= REPAIRED + timedelta(minutes=60)
    # the refusing platform opens once, half an hour into the first run, and stays open
    assert opened["platform:finalsite"] == [start + timedelta(minutes=30)]
    assert "platform:finalsite" not in closed
    detail = rig.book.open["platform:finalsite"].detail
    assert (detail["unread"], detail["lists"], detail["reason"]) == (89, 90, "refused_403")
    # the digest names the two that broke first, on the first day, and no day says "recovered"
    # before they read again
    assert opened["source"] == [datetime(2026, 12, 17, 16, 45, tzinfo=UTC)]
    assert closed["source"] == [datetime(2026, 12, 23, 15, tzinfo=UTC)]
    # what the owner is sent in 6 days: three issues, the grown number, two closings
    assert len(rig.issues.issues) == 3
    told = [text for _, text in rig.issues.comments]
    assert [text.split(":")[0] for text in told if text.startswith("recovered")] == [
        "recovered at " + shut.strftime("%H"),
        "recovered at 15",
    ]
    grown = [text for text in told if not text.startswith("recovered")]
    assert 1 <= len(grown) <= 3
    assert "46 of the 47 polled `tegna` lists" in grown[-1]


# From the ledger, through the loop ----------------------------------------------------------


def test_the_registrys_ids_and_platforms_are_ones_an_alert_may_carry() -> None:
    registry = load_registry()
    assert platform_ids() == set(registry.platforms)
    assert all(_SOURCE.fullmatch(source_id) for source_id in registry.stations)


def test_the_alerts_code_leaves_every_stored_derivation_valid() -> None:
    assert {"alerts.py", "health.py", "cli.py"} <= PUBLISHING_FILES


def observed(ledger: Ledger, ids: Iterable[str], outcome: Outcome, at: datetime) -> None:
    for source_id in ids:
        ledger.observe(source_id, outcome, at, ())


def test_the_loop_judges_the_ledger_and_the_cadence(rig: Rig, tmp_path: Path) -> None:
    registry = load_registry()
    polled = due_sources(registry)
    tegna = sorted(sid for sid in polled if registry.stations[sid].platform == "tegna")
    retired = sorted(sid for sid, station in registry.stations.items() if sid not in polled)[:5]
    ledger = Ledger(tmp_path / "ledger.sqlite")
    cadence = Cadence(registry.stations, {}, registry.poll_minutes)
    observed(ledger, [*sorted(polled)[:80], *tegna], Outcome.EMPTY, NOW - HOURS)
    observed(ledger, [*tegna, *retired], Outcome.ERROR, NOW - PASS)
    ledger.observe(tegna[0], Outcome.PARTIAL, NOW - PASS, ())
    cadence.record(
        NOW - PASS, [(sid, Outcome.ERROR, None) for sid in tegna], dict.fromkeys(tegna, "http_5xx")
    )
    found = {
        item.source_id: item for item in polled_lists(registry, ledger.sources(), cadence.clocks)
    }
    assert set(found) == polled  # no retired list
    assert found[tegna[0]].cause == "partial"
    assert found[tegna[1]] == ListRead(tegna[1], "tegna", False, NOW - HOURS, "http_5xx")
    assert {item.good for sid, item in found.items() if sid in set(polled)} == {True, False, None}

    parts: Any = SimpleNamespace(
        reads=SimpleNamespace(registry=registry, cadence=cadence),
        ingest=SimpleNamespace(ledger=ledger),
    )
    loaders: Any = SimpleNamespace(clock=rig.clock)
    args: Any = None
    config: Any = None
    runner = live_cli.Runner(args, config, {}, parts, loaders, None, ReaderAlerts(rig.book))
    runner.list_health()  # no list alerts in this run (overrides-only): nothing is judged
    assert rig.health.failing == {}
    runner.lists = rig.health
    for _ in range(7):
        runner.list_health()
        rig.clock.now += PASS
    assert rig.book.open[DOWN].detail["unread"] == len(tegna)
    ledger.close()
    runner.list_health()  # a ledger that does not read never ends the loop


def test_a_whole_run_opens_it_and_the_next_run_keeps_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = RunClock(MORNING)
    world = make_rig()
    registry = load_registry()
    tegna = sorted(s for s in due_sources(registry) if registry.stations[s].platform == "tegna")
    world.reads += [SourceRead(sid, Outcome.ERROR, MORNING) for sid in tegna]
    cadence = Cadence(registry.stations, {}, registry.poll_minutes)
    base = _loaders(world, clock)

    @dataclass
    class Reads:
        """The synthetic reads, with what the real ones hold."""

        inner: ReadsFn
        registry: Registry
        cadence: Cadence

        def __call__(self, now: datetime, only: Sequence[str], tick: Tick) -> Sequence[SourceRead]:
            return self.inner(now, only, tick)

    def parts(config: live_cli.LiveConfig, env: live_cli.Env, args: Any) -> live_cli.Parts:
        made = base.parts(config, env, args)
        return live_cli.Parts(made.ingest, Reads(made.reads, registry, cadence))

    loaders = replace(base, parts=parts)
    for server in serve(clock):
        argv = ["live", "run", *_common(tmp_path, server), "--until"]
        assert _run([*argv, "+50m"], loaders, monkeypatch) in {0, 3}
        host = world.ingests[-1].publisher.host
        kept = json.loads(host.read(f"v1-shadow/{ALERTS}") or b"")["open"]
        (first,) = [alert for alert in kept if alert["kind"] == "platform"]
        assert (first["platform"], first["unread"], first["lists"]) == ("tegna", 47, 47)
        assert _run([*argv, "+20m"], loaders, monkeypatch) in {0, 3}
        assert first in json.loads(host.read(f"v1-shadow/{ALERTS}") or b"")["open"]
