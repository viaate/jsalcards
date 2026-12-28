from __future__ import annotations

import unittest

from road_reports import scale
from road_reports.scale import HOUR, shown
from tests.helpers import NOON


class Shown(unittest.TestCase):
    def ask(self, value: int | None, kind: int, time: int | None, read: int | None) -> int:
        return shown(value, kind, time, at=NOON, last_read=read, max_gap=HOUR)[0]

    def test_a_fresh_report_is_shown(self) -> None:
        self.assertEqual(self.ask(scale.CLEAR, scale.REPORT, NOON - HOUR, NOON), scale.CLEAR)

    def test_without_a_time_the_reading_counts(self) -> None:
        self.assertEqual(self.ask(scale.COVERED, scale.REPORT, None, NOON), scale.COVERED)

    def test_nothing_else_is_ever_clear(self) -> None:
        for kind in (scale.NONE, scale.UNKNOWN, scale.GONE, scale.PLOW, scale.STILL):
            self.assertEqual(self.ask(None, kind, NOON, NOON), scale.NO_REPORT)
        self.assertEqual(self.ask(scale.CLEAR, scale.REPORT, NOON - 37 * HOUR, NOON), 0)
        self.assertEqual(self.ask(scale.CLEAR, scale.REPORT, NOON, NOON - 2 * HOUR), 0)
        self.assertEqual(self.ask(scale.CLEAR, scale.REPORT, NOON, None), 0)

    def test_a_time_that_can_never_get_old_is_not_believed(self) -> None:
        self.assertEqual(self.ask(scale.CLEAR, scale.REPORT, NOON + 2 * HOUR, NOON), 0)
        for dated, value in ((True, scale.NO_REPORT), (False, scale.CLEAR)):
            told = shown(1, scale.REPORT, None, at=NOON, last_read=NOON, max_gap=HOUR, dated=dated)
            self.assertEqual(told[0], value)
