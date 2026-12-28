from __future__ import annotations

from road_reports import scale
from road_reports.sources.base import DAY, HOUR, Piece, Reading, Report
from road_reports.store import Store
from tests.helpers import NOON, FolderCase

LINE = [[(-94.5, 39.0), (-94.4, 39.0)]]


def reading(time: int | None = None, **values: int) -> Reading:
    return Reading(
        [Report(key, scale.REPORT, value, "", "", time) for key, value in values.items()],
        [Piece(key, "MO", "I-1", key, "interstate", LINE) for key in values],
    )


class History(FolderCase):
    def values(self, store: Store, moment: int) -> dict[str, int | None]:
        keys = {number: piece.key for number, piece in store.pieces("s").items()}
        return {keys[n]: stored.value for n, stored in store.at("s", moment).items()}

    def test_a_report_is_stored_when_it_changes(self) -> None:
        store = self.store()
        self.assertEqual(store.add("s", reading(a=1, b=1), NOON).changed, 2)
        self.assertEqual(store.add("s", reading(a=1, b=1), NOON + 600).changed, 0)
        self.assertEqual(store.add("s", reading(a=3, b=1), NOON + 1200).changed, 1)
        self.assertEqual(self.values(store, NOON + 1199), {"a": 1, "b": 1})
        self.assertEqual(self.values(store, NOON + 1200), {"a": 3, "b": 1})
        self.assertEqual(self.values(store, NOON - 1), {})

    def test_any_past_moment_can_be_put_together_again(self) -> None:
        store = self.store()
        told = {}
        for step in range(200):  # over four days, so over several full copies
            now = NOON + step * 1800
            told[now] = {"a": 1 + step % 3, "b": 1 + step // 50, "c": 1 + step % 7 % 5}
            store.add("s", reading(**told[now]), now)
        for now, values in told.items():
            self.assertEqual(self.values(store, now), values)
            self.assertEqual(self.values(store, now + 1799), values)
        days = store.db.execute("SELECT count(*) FROM whole").fetchone()[0]
        self.assertEqual(days, 5)

    def test_a_piece_no_longer_listed_is_not_clear(self) -> None:
        store = self.store()
        store.add("s", reading(a=1, b=1), NOON)
        self.assertEqual(store.add("s", reading(a=1), NOON + 600).gone, 1)
        self.assertEqual(store.add("s", reading(a=1), NOON + 1200).gone, 0)
        self.assertEqual(self.values(store, NOON + 600), {"a": 1, "b": None})
        store.add("s", reading(a=1, b=1), NOON + 1800)
        self.assertEqual(self.values(store, NOON + 1800), {"a": 1, "b": 1})

    def test_a_clock_set_back_does_not_bring_old_values_back(self) -> None:
        store = self.store()
        store.add("s", reading(a=1, b=1), NOON)
        store.add("s", reading(a=3), NOON + DAY)  # the clock was a day ahead
        store.add("s", reading(a=3), NOON + 600)
        self.assertEqual(self.values(store, NOON + 600), {"a": 3, "b": None})
        store.add("s", reading(a=2, b=1), NOON + 1200)
        self.assertEqual(self.values(store, NOON + 2 * DAY), {"a": 2, "b": 1})

    def test_a_newer_time_alone_is_stored_in_steps(self) -> None:
        store = self.store()
        store.add("s", reading(NOON, a=1, b=2), NOON)
        self.assertEqual(store.add("s", reading(NOON + 1800, a=1, b=2), NOON + 1800).changed, 0)
        self.assertEqual(store.add("s", reading(NOON + HOUR, a=1, b=2), NOON + HOUR).changed, 1)
        later = NOON + 6 * HOUR
        self.assertEqual(store.add("s", reading(later, a=1, b=2), later).changed, 2)
        much = later + DAY
        done = store.add("s", reading(much, a=1, b=2), much, counts_time=False)
        self.assertEqual(done.changed, 0)

    def test_a_reading_is_stored_whole_or_not_at_all(self) -> None:
        store = self.store()
        store.add("s", reading(a=1), NOON)
        broken = reading(a=3, b=3)
        broken.counts = [("2026-12-28", "4", None)]  # type: ignore[list-item]
        with self.assertRaises(Exception):  # noqa: B017 - whatever the database says
            store.add("s", broken, NOON + 600)
        self.assertEqual(self.values(store, NOON + 600), {"a": 1})

    def test_a_new_line_for_a_road_keeps_the_old_one(self) -> None:
        store = self.store()
        store.add("s", reading(a=1), NOON)
        moved = reading(a=1)
        moved.pieces = [Piece("a", "MO", "I-2", "a", "interstate", LINE)]
        store.add("s", moved, NOON + 600)
        self.assertEqual(next(iter(store.pieces("s").values())).road, "I-2")
        self.assertEqual(store.db.execute("SELECT road FROM piece_was").fetchall(), [("I-1",)])

    def test_a_report_on_an_unknown_piece_is_counted_not_lost_silently(self) -> None:
        store = self.store()
        lone = Reading([Report("x", scale.REPORT, 1)])
        self.assertEqual(store.add("s", lone, NOON).nameless, 1)

    def test_equal_outcomes_are_one_line_until_one_is_missing(self) -> None:
        store = self.store()
        for minutes in (0, 10, 20):
            store.add("s", reading(a=1), NOON + minutes * 60, gap=1500)
        store.note("s", "down", "HTTP 500", NOON + 1800, 1500)
        store.add("s", reading(a=1), NOON + 2400, gap=1500)
        store.add("s", reading(a=1), NOON + 9000, gap=1500)
        told = [(span.outcome, span.times) for span in store.spans("s")]
        self.assertEqual(told, [("ok", 3), ("down", 1), ("ok", 1), ("ok", 1)])
        self.assertEqual(store.last_read("s", NOON + 700), NOON + 700)
        self.assertEqual(store.last_read("s", NOON + 2000), NOON + 1200)
        self.assertEqual(store.last_read("s", NOON + 5000), NOON + 2400)
        self.assertIsNone(store.last_read("s", NOON - 1))

    def test_counts_are_kept_once(self) -> None:
        store = self.store()
        calls = Reading([])
        calls.counts = [("2026-01-24", "4", 17)]
        store.add("s", calls, NOON)
        calls.counts = [("2026-01-24", "4", 19)]
        store.add("s", calls, NOON + DAY)
        self.assertEqual(store.db.execute("SELECT calls FROM counts").fetchall(), [(19,)])

    def test_written_means_on_the_disk(self) -> None:
        store = self.store()
        told = {
            name: store.db.execute(f"PRAGMA {name}").fetchone()[0]
            for name in ("synchronous", "fullfsync", "checkpoint_fullfsync")
        }
        self.assertEqual(told, {"synchronous": 2, "fullfsync": 1, "checkpoint_fullfsync": 1})

    def test_reading_a_folder_without_a_history(self) -> None:
        with self.assertRaisesRegex(FileNotFoundError, "no history"):
            Store(self.folder)

    def test_a_reader_can_look_while_the_collector_writes(self) -> None:
        store = self.store()
        store.add("s", reading(a=1), NOON)
        other = Store(self.folder)
        self.addCleanup(other.close)
        store.add("s", reading(a=2), NOON + 600)
        self.assertEqual(self.values(other, NOON + 600), {"a": 2})
