from __future__ import annotations

import signal
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from road_reports import collector as c
from road_reports.collector import BusyError, Collector, only_one, wait_after
from road_reports.net import ChangedError, DownError, RefusedError
from road_reports.scale import GONE
from road_reports.sources.base import DAY, HOUR, MINUTE
from road_reports.store import Span
from tests.helpers import NOON, Clock, FakeWeb, FolderCase, Made

ROADS = {f"r{number}": 1 for number in range(40)}


class Asking(FolderCase):
    def setUp(self) -> None:
        super().setUp()
        self.clock = Clock()
        self.source = Made()
        self.made = self.store()
        c.log.disabled = True
        self.addCleanup(setattr, c.log, "disabled", False)

    def worker(self, *sources: Made) -> Collector:
        web = FakeWeb({})
        return Collector(
            self.made, sources or [self.source], web, clock=self.clock, sleep=self.clock.sleep
        )

    def test_a_source_is_asked_when_it_is_due(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)
        worker.once()
        self.clock.sleep(9 * MINUTE)
        self.assertIn("not due", worker.once()[0])
        self.assertEqual(self.source.asked, 1)
        self.clock.sleep(MINUTE)
        worker.once()
        self.assertEqual(self.source.asked, 2)

    def test_a_restart_does_not_ask_too_early(self) -> None:
        self.source.say(**ROADS)
        self.worker().once()
        self.clock.sleep(MINUTE)
        self.assertIn("not due", self.worker().once()[0])

    def test_a_clock_set_back_does_not_stop_it(self) -> None:
        self.source.say(**ROADS)
        self.worker().once()
        self.clock.now -= 30 * DAY
        self.worker().once()
        self.assertEqual(self.source.asked, 2)

    def test_trouble_in_one_source_leaves_the_others_alone(self) -> None:
        broken, good = Made("broken").fail(KeyError("what")), Made("good").say(**ROADS)
        lines = self.worker(broken, good).once()
        self.assertIn("CHANGED", lines[0])
        self.assertIn("40 pieces", lines[1])

    def test_a_source_that_is_down_changes_nothing_that_is_stored(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)
        worker.once()
        self.source.fail(DownError("HTTP 500"))
        self.clock.sleep(HOUR)
        worker.once()
        self.assertEqual({s.value for s in self.made.now("made").values()}, {1})
        self.assertEqual(self.made.last_read("made", int(self.clock.now)), NOON)

    def test_each_failure_in_a_row_waits_longer(self) -> None:
        def waits(outcome: str, pace: int) -> list[int]:
            return [wait_after(pace, Span(outcome, "", 0, 0, times)) for times in range(1, 8)]

        self.assertEqual(waits("down", 600), [120, 240, 480, 960, 1920, 3600, 3600])
        self.assertEqual(waits("refused", 600)[:5], [DAY, 2 * DAY, 4 * DAY, 7 * DAY, 7 * DAY])
        self.assertEqual(max(waits("empty", 400 * DAY)), 6 * HOUR)

    def test_it_waits_as_long_as_they_ask(self) -> None:
        worker = self.worker()
        self.source.fail(DownError("HTTP 429", wait=5000))
        worker.once()
        self.assertEqual(worker.due_at(self.source), NOON + 5000)

    def test_after_a_no_it_asks_again_the_next_day(self) -> None:
        worker = self.worker()
        self.source.fail(RefusedError("HTTP 403"))
        worker.once()
        self.clock.sleep(DAY - MINUTE)
        self.assertIn("not due", worker.once()[0])

    def test_an_empty_answer_is_not_believed(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)
        worker.once()
        self.source.say()
        self.clock.sleep(HOUR)
        self.assertIn("EMPTY", worker.once()[0])
        self.assertNotIn(GONE, {s.kind for s in self.made.now("made").values()})

    def test_an_answer_cut_short_is_believed_after_a_day(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)
        worker.once()
        self.source.say(r1=1, r2=3)
        self.clock.sleep(HOUR)
        self.assertIn("SHORT", worker.once()[0])
        self.assertEqual({s.value for s in self.made.now("made").values()}, {1})
        for _ in range(26):
            self.clock.sleep(HOUR)
            worker.once()
        kinds = [s.kind for s in self.made.now("made").values()]
        self.assertEqual(kinds.count(GONE), 38)

    def test_a_changed_form_is_written_down(self) -> None:
        worker = self.worker()
        self.source.fail(ChangedError("missing: ROAD_CONDITION"))
        worker.once()
        span = self.made.last_span("made")
        assert span is not None
        self.assertEqual((span.outcome, span.note), ("changed", "missing: ROAD_CONDITION"))

    def test_it_goes_on_until_it_is_told_to_stop(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)

        def sleep(seconds: float) -> None:
            self.clock.sleep(seconds)
            if self.clock.now > NOON + 3 * HOUR:
                worker.stop()

        worker.sleep = sleep
        worker.run()
        self.assertEqual(self.source.asked, 19)
        self.assertEqual(len(self.made.spans("made")), 1)

    def test_a_full_disk_does_not_make_it_ask_all_the_time(self) -> None:
        worker = self.worker()
        self.source.say(**ROADS)
        room = self.made.add

        def add(*given: Any, **more: Any) -> Any:
            if NOON + HOUR <= self.clock.now < NOON + 7 * HOUR:
                raise sqlite3.OperationalError("database or disk is full")
            return room(*given, **more)

        def sleep(seconds: float) -> None:
            self.clock.sleep(seconds)
            if self.clock.now > NOON + 10 * HOUR:
                worker.stop()

        worker.sleep = sleep
        self.made.add = add  # type: ignore[method-assign]
        worker.run()
        # 6 in the first hour, 11 in the six hours without room, then every 10 minutes again.
        self.assertLess(self.source.asked, 6 + 12 + 6 * 4)
        self.assertGreater(self.source.asked, 6 + 6 + 6 * 2)
        spans = self.made.spans("made")
        self.assertEqual({span.outcome for span in spans}, {"ok"})
        self.assertEqual(len(spans), 2)  # so the hours without room are a gap one can see


class OneCopy(FolderCase):
    def test_a_second_copy_ends(self) -> None:
        with only_one(self.folder):
            self.assertTrue(c.is_running(self.folder))
            with self.assertRaises(BusyError), only_one(self.folder):
                self.fail("two copies at once")
        self.assertFalse(c.is_running(self.folder))
        with only_one(self.folder):
            pass

    def test_a_real_process_stops_cleanly(self) -> None:
        # The real program, with a made-up source in place of all the real ones.
        code = (
            "import sys; from road_reports import cli, sources;"
            "from tests.helpers import Made; made = Made('iowa').say(a=1);"
            "cli.chosen = lambda only, also: [made]; sys.exit(cli.main(sys.argv[1:]))"
        )
        root = Path(__file__).resolve().parents[1]
        command = [sys.executable, "-c", code, "run", "--to", str(self.folder)]
        running = subprocess.Popen(command, cwd=root, stdout=subprocess.PIPE, text=True)
        log = self.folder / c.LOG
        for _ in range(200):
            if log.exists() and "1 pieces" in log.read_text():
                break
            time.sleep(0.05)
        second = subprocess.run(command, cwd=root, capture_output=True, text=True, check=False)
        self.assertEqual(second.returncode, 3)
        self.assertIn("Another copy", second.stdout)
        running.send_signal(signal.SIGTERM)
        told, _ = running.communicate(timeout=20)
        self.assertEqual(running.returncode, 0)
        self.assertIn("Stopped.", told)
        self.assertIn("stopped after", log.read_text())
