"""The writer's service when it is slow: made-up hosts on this machine (:mod:`predict.slow_host`)
in its place, and the client the Post step makes for real."""

import functools
import gzip
import json
import socket
import sqlite3
import sys
import threading
from collections.abc import Callable
from dataclasses import fields
from pathlib import Path
from typing import Any

import anthropic
import pytest

from snowlight.social import post, writer
from snowlight.social.post import Deps
from snowlight.social.writer import AnswerError, FatalAnswerError, Writer
from social import fakes
from social.fakes import FakeAnthropic, FakeD1, World
from social.test_post import GOOD_DEV_LOG, OK, Runner, make

# pytest imports only the folder of the test it runs: the slow hosts are one folder over.
sys.path.append(str(Path(__file__).resolve().parents[1]))
from predict import slow_host

WRITES = {"ANTHROPIC_API_KEY": fakes.ANTHROPIC_KEY}


@pytest.fixture(autouse=True)
def _short(monkeypatch: pytest.MonkeyPatch) -> None:
    """No proxy, the made-up key, and an answer's time short enough to wait for."""
    slow_host.no_proxies(monkeypatch)
    monkeypatch.setenv("ANTHROPIC_API_KEY", fakes.ANTHROPIC_KEY)
    monkeypatch.setattr(post, "ANSWER_SECONDS", 1.0)


class Real(FakeAnthropic):
    """The Post step's own client."""

    def client(self) -> anthropic.Anthropic:
        return post._anthropic()


def _world() -> World:
    """The other services, all well; the database answers a run on a thread of its own."""
    return World(d1=FakeD1(sqlite3.connect(":memory:", check_same_thread=False)))


def _message(answer: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": "msg_test",
        "type": "message",
        "role": "assistant",
        "model": writer.MODEL,
        "content": [{"type": "text", "text": json.dumps(answer)}],
        "stop_reason": "end_turn",
        "stop_sequence": None,
        "usage": {"input_tokens": 10, "output_tokens": 10},
    }


def _in_turn(*serves: slow_host.Serve) -> slow_host.Serve:
    """The first for the first connection, the second for the next, and so on."""
    left = list(serves)

    def serve(conn: socket.socket, stop: threading.Event) -> None:
        left.pop(0)(conn, stop)

    return serve


def _well(
    answer: dict[str, Any], *, status: str = "200 OK", packed: bool = False
) -> slow_host.Serve:
    """A host that answers at once, and reads the request to its end."""

    def serve(conn: socket.socket, stop: threading.Event) -> None:
        del stop
        body = json.dumps(answer).encode()
        kind = "Content-Type: application/json\r\n"
        if packed:
            body, kind = gzip.compress(body), kind + "Content-Encoding: gzip\r\n"
        head = (
            f"HTTP/1.1 {status}\r\n{kind}Content-Length: {len(body)}\r\nConnection: close\r\n\r\n"
        )
        conn.sendall(head.encode() + body)
        conn.shutdown(socket.SHUT_WR)
        while conn.recv(65536):
            pass

    return serve


def test_the_post_step_asks_the_writer_with_a_whole_answers_limit() -> None:
    (client,) = (one.default for one in fields(Deps) if one.name == "haiku_client")
    assert client is post._anthropic


def _writes(runner: Runner) -> Callable[[], int]:
    """A scheduled run that asks the writer."""
    runner.haiku = Real()
    return functools.partial(runner, "schedule", **WRITES)


@pytest.mark.parametrize("slow", slow_host.SLOW)
def test_an_answer_of_the_writer_is_over_in_its_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    with slow_host.host(slow) as base:
        monkeypatch.setenv("ANTHROPIC_BASE_URL", base)
        asked = Writer(post._anthropic())
        took, ended = slow_host.held(lambda: asked.write("A prompt."), 6)
    assert took < 4
    assert isinstance(ended, AnswerError)
    assert not isinstance(ended, FatalAnswerError), "a second try can help"
    assert str(ended) == "the Anthropic API failed (APITimeoutError)"


def test_the_post_goes_out_when_the_writer_drips_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = _world()
    runner = make(tmp_path, world)
    serve = _in_turn(slow_host.body_drips, _well(_message(GOOD_DEV_LOG)), _well(_message(OK)))
    with slow_host.host(serve) as base:
        monkeypatch.setenv("ANTHROPIC_BASE_URL", base)
        _took, code = slow_host.held(_writes(runner), 12)
    assert code == 0
    assert "social: try 1: the Anthropic API failed (APITimeoutError)" in runner.log
    assert [sent["text"] for sent in world.x.posts] == [GOOD_DEV_LOG["text"]]


def test_a_writer_that_only_drips_leaves_the_day_as_a_failed_draft_does(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The try is a failed one, said and counted, and the day's next run writes the post."""
    world = _world()
    runner = make(tmp_path, world, when="2026-10-27T13:07:00")
    with slow_host.host(slow_host.body_drips) as base:
        monkeypatch.setenv("ANTHROPIC_BASE_URL", base)
        _took, code = slow_host.held(_writes(runner), 12)
    assert code == 0
    assert "no Haiku draft passed: no post from this try" in runner.log
    assert "Haiku calls this run: 2" in runner.log
    assert world.x.posts == []
    tries = "SELECT day, state FROM social_haiku_days"
    assert world.d1.rows(tries) == [{"day": "2026-10-27#1", "state": "failed"}]
    runner.clock.at = fakes.at("2026-10-27T17:37:00")
    with slow_host.host(_in_turn(_well(_message(GOOD_DEV_LOG)), _well(_message(OK)))) as base:
        monkeypatch.setenv("ANTHROPIC_BASE_URL", base)
        assert _writes(runner)() == 0
    assert [sent["text"] for sent in world.x.posts] == [GOOD_DEV_LOG["text"]]


def test_the_writers_answers_arrive_whole(monkeypatch: pytest.MonkeyPatch) -> None:
    """Packed or plain, and an answer that refuses the key still says so."""
    refused = {"type": "error", "error": {"type": "authentication_error", "message": "made up"}}
    serve = _in_turn(
        _well(_message(GOOD_DEV_LOG)),
        _well(_message(GOOD_DEV_LOG), packed=True),
        _well(refused, status="401 Unauthorized"),
    )
    with slow_host.host(serve) as base:
        monkeypatch.setenv("ANTHROPIC_BASE_URL", base)
        asked = Writer(post._anthropic())
        assert asked.write("A prompt.").text == GOOD_DEV_LOG["text"]
        assert asked.write("A prompt.").text == GOOD_DEV_LOG["text"]
        with pytest.raises(FatalAnswerError, match="HTTP 401"):
            asked.write("A prompt.")
    assert asked.output_tokens == [10, 10]
