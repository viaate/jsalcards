"""The sender's side of Apple's push service, against a fake Apple over real HTTP/2 and TLS
(``notify.apple``): its sign-in, headers and bodies, every answer, and dead connections.

Every key, token and name here is SYNTHETIC.
"""

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat

from notify.apple import APNS_ENV, Asked, FakeApple, Reply, at_once, key, refuse, serve_apple
from snowlight.notify.apns import DEAD, TOKEN_AGE, Answer, ApnsKeyError, Apple, Key, Said

TOKEN = "ab" * 32
NOW = 1_799_748_000


@pytest.fixture
def fake(tmp_path: Path) -> Iterator[FakeApple]:
    yield from serve_apple(tmp_path)


def through(apple: Apple, work: Callable[[Apple], Awaitable[list[Answer]]]) -> list[Answer]:
    async def run() -> list[Answer]:
        async with apple:
            return await work(apple)

    return asyncio.run(run())


def alerts(apple: Apple, count: int = 1, body: bytes = b'{"aps":{}}') -> list[Answer]:
    """``count`` alerts at once, to phones 0, 1, 2, ..."""

    async def work(one: Apple) -> list[Answer]:
        return await asyncio.gather(
            *(
                one.alert(f"{n:064x}", body, env="production", expiration=NOW + 60, collapse="st-1")
                for n in range(count)
            )
        )

    return through(apple, work)


def test_an_alert_has_apples_headers_and_the_body_as_it_was(fake: FakeApple) -> None:
    body = '{"aps":{"alert":{"title":"École","body":"Closed today."}}}'.encode()

    async def work(apple: Apple) -> list[Answer]:
        return [
            await apple.alert(TOKEN, body, env="production", expiration=NOW, collapse="st-1-0112")
        ]

    assert through(fake.apple(), work) == [Answer(Said.SENT)]
    [asked] = fake.asked
    assert (asked.method, asked.path, asked.body) == ("POST", f"/3/device/{TOKEN}", body)
    ours = {name: said for name, said in asked.headers.items() if name.startswith("apns-")}
    assert ours == {
        "apns-topic": "com.snowlightmap.app",
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": str(NOW),
        "apns-collapse-id": "st-1-0112",
    }
    assert fake.faults == []


def test_a_test_builds_phone_goes_to_apples_test_host(fake: FakeApple) -> None:
    async def work(apple: Apple) -> list[Answer]:
        return [await apple.alert(TOKEN, b'{"aps":{}}', env="sandbox", expiration=1, collapse="a")]

    through(fake.apple(), work)
    assert [asked.path for asked in fake.asked] == [f"/sandbox/3/device/{TOKEN}"]


def test_a_card_and_its_channel(fake: FakeApple) -> None:
    fake.now = lambda: NOW

    async def work(apple: Apple) -> list[Answer]:
        made = await apple.make_channel()
        assert made.channel is not None
        start = {
            "aps": {
                "event": "start",
                "input-push-channel": made.channel,
                "alert": {"title": "Lincoln High", "body": "Storm morning."},
            }
        }
        change = {"aps": {"event": "update"}}
        answers = [
            made,
            await apple.start_card(TOKEN, json.dumps(start).encode(), expiration=NOW + 9),
            await apple.broadcast(
                made.channel, json.dumps(change).encode(), priority=5, expiration=NOW + 9
            ),
        ]
        assert await apple.channels() == [made.channel]
        answers.append(await apple.drop_channel(made.channel))
        assert await apple.channels() == []
        answers.append(await apple.drop_channel(made.channel))  # gone already is as good
        return answers

    assert {answer.said for answer in through(fake.apple(clock=lambda: NOW), work)} == {Said.SENT}
    seen = [(asked.method, asked.path) for asked in fake.asked]
    assert seen == [
        ("POST", "/1/apps/com.snowlightmap.app/channels"),
        ("POST", f"/3/device/{TOKEN}"),
        ("POST", "/4/broadcasts/apps/com.snowlightmap.app"),
        ("GET", "/1/apps/com.snowlightmap.app/all-channels"),
        ("DELETE", "/1/apps/com.snowlightmap.app/channels"),
        ("GET", "/1/apps/com.snowlightmap.app/all-channels"),
        ("DELETE", "/1/apps/com.snowlightmap.app/channels"),
    ]
    start = fake.asked[1].headers
    assert start["apns-topic"] == "com.snowlightmap.app.push-type.liveactivity"
    assert start["apns-push-type"] == "liveactivity"
    assert "apns-topic" not in fake.asked[2].headers, "the address names the app"
    assert fake.asked[2].headers["apns-priority"] == "5"


@pytest.mark.parametrize(
    ("reply", "said"),
    [
        (refuse(410, "Unregistered", timestamp=1_799_000_000_000), Said.GONE),
        (refuse(410, "ExpiredToken", timestamp=1_799_000_000_000), Said.GONE),
        (refuse(400, "BadDeviceToken"), Said.GONE),
        (refuse(400, "DeviceTokenNotForTopic"), Said.GONE),
        (refuse(400, "BadTopic"), Said.REFUSED),
        (refuse(400, "TopicDisallowed"), Said.REFUSED),
        (refuse(404, "BadPath"), Said.REFUSED),
        (refuse(405, "MethodNotAllowed"), Said.REFUSED),
        (refuse(413, "PayloadTooLarge"), Said.REFUSED),
        (refuse(429, "TooManyRequests"), Said.LATER),
        (refuse(429, "TooManyProviderTokenUpdates"), Said.LATER),
        (refuse(500, "InternalServerError"), Said.LATER),
        (refuse(503, "ServiceUnavailable"), Said.LATER),
        (refuse(503, "Shutdown"), Said.LATER),
        (refuse(403, "InvalidProviderToken"), Said.WRONG_KEY),
        (refuse(403, "BadEnvironmentKeyIdInToken"), Said.WRONG_KEY),
        (refuse(403, "SomethingNew"), Said.WRONG_KEY),
    ],
)
def test_each_of_apples_answers(fake: FakeApple, reply: Reply, said: Said) -> None:
    fake.answer = lambda _asked: reply
    [answer] = alerts(fake.apple())
    assert (answer.said, answer.reason) == (said, reply[1]["reason"])
    assert answer.gone_ms == reply[1].get("timestamp")
    assert len(fake.asked) == 1, "none is asked again at once"


@pytest.mark.parametrize(
    ("status", "value"), [(410, {}), (400, {"reason": 7}), (400, {"reason": "a b\n::warning::"})]
)
def test_an_odd_answer_never_writes_a_line_of_its_own(
    fake: FakeApple, status: int, value: dict[str, object]
) -> None:
    fake.answer = lambda _asked: (status, value, {})
    [answer] = alerts(fake.apple())
    assert answer.reason in {"", "HTTP400"}


def test_a_wrong_key_stops_after_one_request(fake: FakeApple) -> None:
    other = Key("TESTKEY123", "TESTTEAM12", ec.generate_private_key(ec.SECP256R1()))
    apple = fake.apple(other)
    answers = alerts(apple, 300)
    assert {answer.said for answer in answers} == {Said.WRONG_KEY}
    assert len(fake.asked) == 1
    assert apple.wrong_keys() == ["InvalidProviderToken"]


def test_many_alerts_share_one_connection_and_the_first_goes_alone(fake: FakeApple) -> None:
    answers = alerts(fake.apple(), 1000)
    assert {answer.said for answer in answers} == {Said.SENT}
    assert at_once(fake.asked) == {1: 1000}
    assert len({asked.token for asked in fake.asked}) == 1000
    assert len({asked.headers["authorization"] for asked in fake.asked}) == 1
    assert fake.faults == []


def test_apple_may_allow_only_a_few_at_once(fake: FakeApple) -> None:
    fake.streams = 5
    assert {answer.said for answer in alerts(fake.apple(), 200)} == {Said.SENT}
    assert fake.most_at_once <= 5
    assert fake.faults == []


def test_a_closed_connection_is_replaced_and_everyone_is_told(fake: FakeApple) -> None:
    fake.cut = [40]
    apple = fake.apple()
    answers = alerts(apple, 300)
    assert {answer.said for answer in answers} == {Said.SENT}
    assert len({asked.token for asked in fake.asked}) == 300
    assert apple.connections == 2


def test_a_host_that_always_closes_is_left_alone(fake: FakeApple) -> None:
    fake.cut = [0] * 50
    apple = fake.apple()
    assert {answer.said for answer in alerts(apple, 300)} == {Said.LATER}
    assert apple.connections == DEAD
    assert apple.left_alone()


def test_no_answer_is_waited_for_a_short_time_only(fake: FakeApple) -> None:
    fake.silent = lambda _asked: True
    apple = fake.apple(seconds=0.2)
    assert {answer.said for answer in alerts(apple, 300)} == {Said.LATER}
    assert apple.connections == DEAD
    assert len(fake.asked) == DEAD, "one at a time asks a host that has not answered yet"


def test_one_silent_phone_does_not_hold_the_others(fake: FakeApple) -> None:
    fake.silent = lambda asked: asked.token == f"{70:064x}"
    answers = alerts(fake.apple(seconds=0.5), 300)
    assert sum(answer.said is Said.SENT for answer in answers) == 299


def test_a_busy_host_is_left_alone(fake: FakeApple) -> None:
    fake.answer = lambda _asked: refuse(503, "ServiceUnavailable")
    assert {answer.said for answer in alerts(fake.apple(), 1000)} == {Said.LATER}
    assert len(fake.asked) < 200


def test_no_connection_at_all() -> None:
    from snowlight.notify.apns import Hosts  # noqa: PLC0415

    nowhere = "https://localhost:9"
    apple = Apple(key(), hosts=Hosts(nowhere, nowhere, nowhere), seconds=1)
    assert {answer.said for answer in alerts(apple, 50)} == {Said.LATER}


def test_the_sign_in_token_is_made_new_in_time(fake: FakeApple) -> None:
    now = [float(NOW)]
    fake.now = lambda: now[0]

    async def work(apple: Apple) -> list[Answer]:
        answers = []
        for later in (0, 19 * 60, TOKEN_AGE - 1, TOKEN_AGE + 1, 2 * TOKEN_AGE + 2):
            now[0] = NOW + later
            answers.append(
                await apple.alert(TOKEN, b"{}", env="production", expiration=1, collapse="a")
            )
        return answers

    fake.answer = lambda asked: fake._signed(asked) or (200, {}, {})
    assert {a.said for a in through(fake.apple(clock=lambda: now[0]), work)} == {Said.SENT}
    tokens = [asked.headers["authorization"] for asked in fake.asked]
    assert tokens[0] == tokens[1] == tokens[2]
    assert len(set(tokens)) == 3
    assert 20 * 60 < TOKEN_AGE < 55 * 60


def test_a_token_apple_calls_old_is_made_new_once(fake: FakeApple) -> None:
    left = [1]

    def answer(_asked: Asked) -> Reply | None:
        if left[0]:
            left[0] -= 1
            return refuse(403, "ExpiredProviderToken")
        return None

    fake.answer = answer
    assert [a.said for a in alerts(fake.apple())] == [Said.SENT]
    assert len(fake.asked) == 2


def test_a_body_past_apples_limit_is_never_sent(fake: FakeApple) -> None:
    [answer] = alerts(fake.apple(), body=b"x" * 4097)
    assert (answer.said, fake.asked) == (Said.REFUSED, [])
    assert [a.said for a in alerts(fake.apple(), body=b'{"aps":"' + b"x" * 4086 + b'"}')] == [
        Said.SENT
    ]


def test_a_token_that_is_no_token_is_gone(fake: FakeApple) -> None:
    async def work(apple: Apple) -> list[Answer]:
        return [
            await apple.alert(token, b"{}", env="production", expiration=1, collapse="a")
            for token in ("", "../x", "zz", "ab\r\ncd", "\uff41\uff42")
        ]

    assert {answer.said for answer in through(fake.apple(), work)} == {Said.GONE}
    assert fake.asked == []


def test_no_log_line_holds_a_token(fake: FakeApple, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.DEBUG):
        alerts(fake.apple())
    assert TOKEN not in caplog.text
    assert f"{0:064x}" not in caplog.text
    assert "bearer" not in caplog.text


@pytest.mark.parametrize("missing", ["APNS_KEY_ID", "APNS_KEY_P8", "APNS_TEAM_ID"])
def test_a_missing_secret_is_no_key(missing: str) -> None:
    assert Key.from_env({**APNS_ENV, missing: " "}) is None


def test_a_key_pasted_on_one_line_reads_and_another_kind_does_not() -> None:
    one_line = APNS_ENV["APNS_KEY_P8"].replace("\n", "\\n")
    assert Key.from_env({**APNS_ENV, "APNS_KEY_P8": one_line}) is not None
    other = rsa.generate_private_key(65537, 2048).private_bytes(
        Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()
    )
    for text in ("hello", other.decode()):
        with pytest.raises(ApnsKeyError) as caught:
            Key.from_env({**APNS_ENV, "APNS_KEY_P8": text})
        assert "hello" not in str(caught.value)
