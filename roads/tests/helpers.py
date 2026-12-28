"""What the tests share: a web that never leaves the computer, and a source made up for them."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any, Callable, Union

from road_reports import scale
from road_reports.net import DownError, Web
from road_reports.sources.base import MINUTE, Piece, Reading, Report, Source
from road_reports.store import Store

NOON = 1_798_459_200  # 2026-12-28 12:00 UTC
Answer = Union[bytes, str, dict[str, Any], list[Any], Exception]


class FakeWeb(Web):
    """Gives prepared answers. The first whose words are all in the address is taken."""

    def __init__(self, answers: dict[str, Answer]) -> None:
        super().__init__(clock=lambda: 0.0, sleep=lambda _: None)
        self.answers = answers
        self.asked: list[tuple[str, dict[str, Any]]] = []

    def get(self, url: str, params: Any = None) -> bytes:
        self.asked.append((url, dict(params or {})))
        self.requests += 1
        whole = url + " " + json.dumps(params or {})
        for words, answer in self.answers.items():
            if all(word in whole for word in words.split(" & ")):
                if isinstance(answer, Exception):
                    raise answer
                if isinstance(answer, bytes):
                    return answer
                return (answer if isinstance(answer, str) else json.dumps(answer)).encode()
        raise DownError(f"the test has no answer for {whole}")


class Made(Source):
    """A source whose next answer the test decides."""

    name = "made"
    title = "Made up"
    states = ("MO",)
    every = 10 * MINUTE
    credit = "nobody"
    licence = "none"
    terms = "none"
    hosts = ("example.com",)

    def __init__(self, name: str = "made") -> None:
        self.name = name  # type: ignore[misc]
        self.next: Callable[[], dict[str, int]] = dict
        self.asked = 0
        self.times: dict[str, int] = {}

    def say(self, **values: int) -> Made:
        self.next = lambda: values
        return self

    def fail(self, error: Exception) -> Made:
        def raising() -> dict[str, int]:
            raise error

        self.next = raising
        return self

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del web, known, shapes, now
        self.asked += 1
        reports = [
            Report(key, scale.REPORT, value, "", scale.NAMES[value], self.times.get(key))
            for key, value in self.next().items()
        ]
        line = [[(-94.5, 39.0), (-94.4, 39.0)]]
        return Reading(
            reports, [Piece(r.key, "MO", "I-1", r.key, "interstate", line) for r in reports]
        )


class Clock:
    def __init__(self, now: float = NOON) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds


class FolderCase(unittest.TestCase):
    """A test with a folder of its own, gone afterwards."""

    def setUp(self) -> None:
        made = tempfile.TemporaryDirectory()
        self.addCleanup(made.cleanup)
        self.folder = Path(made.name)

    def store(self) -> Store:
        store = Store(self.folder, write=True)
        self.addCleanup(store.close)
        return store
