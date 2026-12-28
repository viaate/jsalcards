from __future__ import annotations

import gzip
import io
import unittest
import urllib.error
from email.message import Message
from typing import Any

from road_reports.net import GAP, USER_AGENT, ChangedError, DownError, RefusedError, Web, _seconds
from tests.helpers import NOON, Clock


class Answer(io.BytesIO):
    def __init__(self, body: bytes, packed: bool = False) -> None:
        super().__init__(body)
        self.headers = {"Content-Encoding": "gzip"} if packed else {}
        self.headers["Content-Length"] = str(len(body))


class Opener:
    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)
        self.asked: list[Any] = []

    def open(self, request: Any, timeout: float) -> Any:
        self.asked.append((request, timeout))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def refusal(code: int, wait: str | None = None) -> urllib.error.HTTPError:
    headers = Message()
    if wait:
        headers["Retry-After"] = wait
    return urllib.error.HTTPError("https://example.com", code, "no", headers, io.BytesIO())


class Asking(unittest.TestCase):
    def web(self, *answers: Any) -> Web:
        self.clock = Clock(0)
        web = Web(clock=self.clock, sleep=self.clock.sleep)
        self.opener = Opener(*answers)
        web._opener = self.opener  # type: ignore[assignment]
        return web

    def test_a_packed_answer(self) -> None:
        web = self.web(Answer(gzip.compress(b'{"a": 1}'), packed=True))
        self.assertEqual(web.json("https://example.com/x", {"b": "c d"}), {"a": 1})
        request, _ = self.opener.asked[0]
        self.assertEqual(request.full_url, "https://example.com/x?b=c+d")
        self.assertEqual(request.get_header("User-agent"), USER_AGENT)

    def test_a_second_between_two_requests_to_one_host(self) -> None:
        web = self.web(Answer(b"1"), Answer(b"2"), Answer(b"3"))
        web.get("https://example.com/1")
        web.get("https://example.org/1")
        self.assertEqual(self.clock.now, 0)
        web.get("https://example.com/2")
        self.assertAlmostEqual(self.clock.now, GAP)

    def test_what_each_refusal_means(self) -> None:
        for code, error in ((401, RefusedError), (403, RefusedError), (500, DownError)):
            with self.assertRaises(error):
                self.web(refusal(code)).get("https://example.com/")
        with self.assertRaises(DownError) as caught:
            self.web(refusal(429, "300")).get("https://example.com/")
        self.assertEqual(caught.exception.wait, 300)
        with self.assertRaises(DownError):
            self.web(TimeoutError("slow")).get("https://example.com/")
        with self.assertRaises(DownError):
            self.web(Answer(gzip.compress(b"x" * 999)[:20], packed=True)).get(
                "https://example.com/"
            )

    def test_a_page_where_data_should_be(self) -> None:
        with self.assertRaisesRegex(ChangedError, "Sign in"):
            self.web(Answer(b"<html>Sign in</html>")).json("https://example.com/")

    def test_half_an_answer_is_no_answer(self) -> None:
        half = Answer(b"<p>Bare</p>")
        half.headers["Content-Length"] = "5000"
        with self.assertRaisesRegex(DownError, "cut off after 11 of 5000"):
            self.web(half).get("https://example.com/")

    def test_only_https(self) -> None:
        with self.assertRaises(RefusedError):
            self.web().get("http://example.com/")

    def test_waiting_times(self) -> None:
        self.assertEqual(_seconds("120", NOON), 120)
        self.assertEqual(_seconds("Mon, 28 Dec 2026 12:01:00 GMT", NOON), 60)
        self.assertEqual(_seconds("999999999", NOON), 86400)
        self.assertIsNone(_seconds("soon", NOON))
        self.assertIsNone(_seconds(None, NOON))
