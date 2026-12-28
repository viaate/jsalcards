"""Asks each source when it is due, stores what changed, and carries on when one fails."""

from __future__ import annotations

import fcntl
import logging
import logging.handlers
import os
import signal
import sqlite3
import time
from collections.abc import Iterable, Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from types import FrameType
from typing import Callable

from road_reports.net import DownError, SourceError, Web
from road_reports.scale import GONE
from road_reports.sources.base import DAY, HOUR, MINUTE, Reading, Source
from road_reports.store import OK, Span, Store, Stored

LOCK = "collector.lock"
LOG = "collector.log"
NAP = 30  # seconds: a computer that slept wakes up to a late, not a lost, reading
LOOK_AGAIN = 2 * MINUTE

log = logging.getLogger("road_reports")


class BusyError(Exception):
    """Another copy already collects into this folder."""


class StoppedError(BaseException):
    """Somebody asked us to stop while we waited for an answer or slept. Not an Exception, so that
    nothing on the way out takes it for a source's trouble."""


@contextmanager
def only_one(folder: Path) -> Iterator[None]:
    """Holds the folder for this copy. The system lets go of it when the program ends, however it
    ends, so a crash or a power cut leaves nothing to clean up."""
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / LOCK).open("a+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            lock.seek(0)
            raise BusyError(lock.read().strip()) from None
        lock.seek(0)
        lock.truncate()
        lock.write(str(os.getpid()))
        lock.flush()
        try:
            yield
        finally:
            lock.seek(0)
            lock.truncate()


def is_running(folder: Path) -> bool:
    try:
        with (folder / LOCK).open("r") as lock:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
    except FileNotFoundError:
        return False
    except OSError:
        return True
    return False


def write_log(folder: Path) -> None:
    """The log is a text file of at most 3 MB, the oldest lines go first."""
    handler = logging.handlers.RotatingFileHandler(
        folder / LOG, maxBytes=1_000_000, backupCount=2, encoding="utf-8"
    )
    form = logging.Formatter("%(asctime)s %(message)s", "%Y-%m-%d %H:%M:%SZ")
    form.converter = time.gmtime
    handler.setFormatter(form)
    log.addHandler(handler)
    log.setLevel(logging.INFO)
    log.propagate = False


def longest_wait(outcome: str, pace: int) -> int:
    if outcome == OK:
        return pace
    return 7 * DAY if outcome == "refused" else max(HOUR, min(pace, 6 * HOUR))


def wait_after(pace: int, span: Span, asked: int | None = None) -> int:
    """Seconds to wait after a reading that ended like this. Each failure in a row doubles it."""
    if span.outcome == OK:
        return pace
    # They said no: ask again after a day, then two, four, seven. Any other trouble may be over in
    # minutes.
    first = DAY if span.outcome == "refused" else max(LOOK_AGAIN, pace // 5)
    wait = min(first << min(span.times - 1, 12), longest_wait(span.outcome, pace))
    return max(wait, asked or 0)


def gap_after(outcome: str, pace: int) -> int:
    """How far apart two readings may be with none missing between them."""
    return 2 * longest_wait(outcome, pace) + 5 * MINUTE


def pace_of(source: Source, stored: Iterable[Stored]) -> int:
    """The source's pace while these are its last reports."""
    return source.pace([one.value or 0 for one in stored if one.kind != GONE])


class Collector:
    def __init__(
        self,
        store: Store,
        sources: Sequence[Source],
        web: Web | None = None,
        clock: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.store = store
        self.sources = sources
        self.web = web or Web()
        self.clock = clock
        self.sleep = sleep
        self.stopping = False
        self._idle = False  # waiting for a website or asleep: nothing is being written
        self._paces: dict[str, int] = {}
        self._asked: dict[str, int | None] = {}  # a wait the source asked for

    # Stopping.

    def stop(self, signal_number: int = 0, frame: FrameType | None = None) -> None:
        del signal_number, frame
        self.stopping = True
        if self._idle:
            self._idle = False
            raise StoppedError

    @contextmanager
    def _leaving_allowed(self) -> Iterator[None]:
        try:
            self._idle = True
            yield
        finally:
            self._idle = False

    def listen(self) -> None:
        """Ctrl-C, `kill`, and a closed screen session all stop it cleanly."""
        for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(number, self.stop)

    # One source.

    def pace(self, source: Source) -> int:
        if source.name not in self._paces:
            # After a restart the last stored values tell if roads are covered.
            self._paces[source.name] = pace_of(source, self.store.now(source.name).values())
        return self._paces[source.name]

    def due_at(self, source: Source) -> float:
        span = self.store.last_span(source.name)
        if span is None:
            return 0
        if span.last_at > self.clock() + MINUTE:
            return 0  # the clock was set back: don't wait until it has caught up
        return span.last_at + wait_after(self.pace(source), span, self._asked.get(source.name))

    def ask(self, source: Source) -> str:
        """Reads one source and stores the result. Returns how it went, in one line."""
        now = int(self.clock())
        known = self.store.keys(source.name)
        shapes = now - self.store.shapes_read_at(source.name) >= source.shapes_every
        before = self.web.received
        try:
            with self._leaving_allowed():
                reading = source.read(self.web, known, shapes, now)
            trouble = self._doubt(source, reading, now)
        except SourceError as error:
            self._asked[source.name] = error.wait if isinstance(error, DownError) else None
            return self._failed(source, error.outcome, str(error), now)
        except Exception as error:
            # A source that changed its form can break the reading in ways nobody thought of. It
            # must not take the others down with it.
            log.exception("%s: this program could not read the answer", source.name)
            return self._failed(source, "changed", f"{type(error).__name__}: {error}"[:200], now)
        if trouble:
            return self._failed(source, *trouble, now)
        self._asked.pop(source.name, None)
        gap = gap_after(OK, self.pace(source))
        self._paces[source.name] = source.pace([report.value or 0 for report in reading.reports])
        done = self.store.add(
            source.name,
            reading,
            now,
            counts_time=source.counts_time,
            shapes=shapes,
            gap=gap,
        )
        if done.nameless:
            reading.notes.append(f"{done.nameless} reports on pieces it does not describe")
        for note in reading.notes:
            log.info("%s: %s", source.name, note)
        parts = [f"{len(reading.reports)} pieces", f"{done.changed} changed"]
        parts += [f"{done.new} new"] if done.new else []
        parts += [f"{done.gone} no longer listed"] if done.gone else []
        parts += [f"{len(reading.counts)} day counts"] if reading.counts else []
        parts += ["the whole day kept"] if done.whole else []
        parts.append(f"{(self.web.received - before) / 1000:.0f} kB")
        line = f"{source.name}: {', '.join(parts)}"
        log.info(line)
        return line

    def _doubt(self, source: Source, reading: Reading, now: int) -> tuple[str, str] | None:
        """An answer that came and still should not be believed: empty, or far too short.

        Stored as it is, it would say that hundreds of roads are "no longer listed".
        """
        got = len({report.key for report in reading.reports})
        if source.may_be_empty and (not got or not source.lists_all):
            return None
        if not got:
            return "empty", "an empty answer"
        if not source.lists_all:
            return None
        listed = sum(1 for old in self.store.now(source.name).values() if old.kind != GONE)
        if listed < 20 or got * 2 >= listed:
            return None
        span = self.store.last_span(source.name)
        if span and span.outcome == "short" and now - span.first_at >= DAY:
            log.info("%s: short for a whole day, so it is believed now", source.name)
            return None
        return "short", f"only {got} pieces, {listed} before"

    def _failed(self, source: Source, outcome: str, note: str, now: int) -> str:
        pace = self.pace(source)
        span = self.store.note(source.name, outcome, note[:200], now, gap_after(outcome, pace))
        wait = wait_after(pace, span, self._asked.get(source.name))
        line = (
            f"{source.name}: {outcome.upper()}: {note} (time {span.times}, again in {_span(wait)})"
        )
        log.warning(line)
        return line

    # All of them.

    def once(self) -> list[str]:
        """Asks every source that is due, one after the other."""
        lines = []
        for source in self.sources:
            if self.stopping:
                break
            left = self.due_at(source) - self.clock()
            if left > 0:
                lines.append(f"{source.name}: not due for {_span(left)}")
                continue
            try:
                lines.append(self.ask(source))
            except StoppedError:
                break
        return lines

    def run(self) -> None:
        """Goes on until it is told to stop."""
        log.info("started, process %s: %s", os.getpid(), ", ".join(s.name for s in self.sources))
        trouble = 0
        try:
            while not self.stopping:
                try:
                    # Always the most overdue first, so a slow source can't starve another.
                    source = min(self.sources, key=self.due_at)
                    left = self.due_at(source) - self.clock()
                    if left <= 0:
                        self.ask(source)
                        trouble = 0
                        continue
                except sqlite3.Error as error:
                    # A full disk, or a file somebody holds: nothing was half stored. Try again,
                    # ever less often: each try asks a website for something we can't keep.
                    until = self.clock() + min(MINUTE << min(trouble, 6), HOUR)
                    trouble += 1
                    log.error("the history can't be used right now: %s", error)
                    while not self.stopping and 0 < until - self.clock() <= HOUR:
                        with self._leaving_allowed():
                            self.sleep(min(until - self.clock(), NAP))
                    continue
                with self._leaving_allowed():
                    self.sleep(min(left, NAP))
        except StoppedError:
            pass
        finally:
            log.info(
                "stopped after %d requests, %.1f MB", self.web.requests, self.web.received / 1e6
            )


def _span(seconds: float) -> str:
    minutes = max(1, round(seconds / 60))
    if minutes < 120:
        return f"{minutes} min"
    return f"{minutes / 60:.0f} h" if minutes < 2880 else f"{minutes / 1440:.0f} days"
