"""A slow host never holds a pass past its time: each reader of the chance loop and the Flights
loop, on a real socket, against the made-up hosts of :mod:`predict.slow_host`. The live limits are
cut to about a second; a reader with no limit on the whole answer fails here at :data:`ENDS`."""

import functools
import sys
import threading
from collections.abc import Callable
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from predict import slow_host, world
from predict.test_publish import NOW, MemoryHost, make_pass
from snowlight import bounded
from snowlight.directory.deployed import DIRECTORY_ARTIFACT, PAGES_ARTIFACT
from snowlight.flights import cli as flights_cli
from snowlight.flights import fetch
from snowlight.live.publishers import GitHubPublisher, PublishError
from snowlight.notify import cli as notify_cli
from snowlight.notify import flights as notify_flights
from snowlight.predict import cli, inputs, nbm, ndfd, outlook_live
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.publish import DarkError
from snowlight.predict.serve import ServeModel, build_model
from snowlight.schemas.predictions import PredictionsFile
from snowlight.sources.nws.http import FetchError, HttpCache

# pytest imports only the folder of the test it runs: the made-up site is one folder over.
sys.path.append(str(Path(__file__).resolve().parents[1]))
from directory import test_directory_deployed as deployed_site

SECONDS = 1.0
FORECAST_SECONDS = 1.5
"""More, since the next pass's whole read of a well host must fit in it on a loaded machine."""
ENDS = 5.0
LIVE_LIMITS = {
    name: getattr(inputs, name) for name in ("DIRECTORY_SECONDS", "SITE_SECONDS", "WHOLE_SECONDS")
}
"""The directory's limits as a pass has them, before the tests cut them."""
GITHUB_ASKING, SITE_ASKING = 3.1, 9.0
"""The seconds one read of the live directory asked GitHub, then the site, on Dec 26, 2026."""
DAY = date(2026, 1, 7)
AT = world.utc("2026-01-07T03:30:00")

type Read = Callable[[datetime], Forecasts]
"""A pass's forecast read at a moment."""

each_slow_host = pytest.mark.parametrize("slow", slow_host.SLOW)


@pytest.fixture(autouse=True)
def _short(monkeypatch: pytest.MonkeyPatch) -> None:
    """The live limits, cut to a second."""
    slow_host.no_proxies(monkeypatch)
    monkeypatch.setattr(cli, "ADJUST_SECONDS", FORECAST_SECONDS)
    for module, names in (
        (cli, ("NEWEST_SECONDS",)),
        (inputs, ("ALERTS_SECONDS", "HISTORY_SECONDS", "DIRECTORY_SECONDS")),
        (flights_cli, ("GET_SECONDS", "FRESH_READ_SECONDS")),
        (notify_cli, ("ANSWER_SECONDS",)),
        (notify_flights, ("ANSWER_SECONDS",)),
    ):
        for name in names:
            monkeypatch.setattr(module, name, SECONDS)
    monkeypatch.setattr(inputs, "SITE_SECONDS", 0.3)
    monkeypatch.setattr(inputs, "WHOLE_SECONDS", 0.2)


@pytest.fixture(scope="module")
def model() -> ServeModel:
    return build_model(world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: None)


def _live(model: ServeModel) -> Read:
    read = cli._adjust_reader(world.CONFIG)
    return lambda now: read(model, (DAY,), now)


def _reasons(model: ServeModel) -> Read:
    read = cli._live_forecast(world.CONFIG)
    return lambda now: read(model, (DAY,), now)


def _outlook(model: ServeModel) -> Read:
    budget = outlook_live.Budget(seconds=FORECAST_SECONDS)
    read = cli._outlook_reader(world.CONFIG, budget)

    def one(now: datetime) -> Forecasts:
        budget.start()
        return read(model, (DAY,), now, None, None, None)

    return one


@each_slow_host
@pytest.mark.parametrize("reader", [_live, _reasons, _outlook])
def test_the_snow_forecast_is_over_in_its_time_and_the_next_pass_reads(
    slow: slow_host.Serve,
    reader: Callable[[ServeModel], Read],
    model: ServeModel,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    read = reader(model)  # made once, as a run makes it
    later = AT + timedelta(minutes=10)
    with slow_host.host(slow) as base:
        monkeypatch.setattr(ndfd, "AWS_ROOT", base)
        _took, found = slow_host.held(lambda: read(AT), ENDS)
    assert not isinstance(found, BaseException), found
    assert not any(found.by_day.values())
    assert found.unread[DAY]  # not read, so the last file's lines stand
    assert found.problems == (f"{DAY}: the forecast runs did not list",)
    # The time is each pass's own: the next pass reads the host, well again.
    empty = b"<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>"
    with slow_host.host(slow_host.answers(empty)) as base:
        monkeypatch.setattr(ndfd, "AWS_ROOT", base)
        _took, found = slow_host.held(lambda: read(later), ENDS)
    assert not isinstance(found, BaseException), found
    assert "did not list" not in " ".join(found.problems)


@each_slow_host
def test_a_pass_still_publishes_when_the_forecast_host_is_slow(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.forecast = cli._adjust_reader(run.config)
    monkeypatch.setattr(cli, "_adjusting", lambda _model: True)
    with slow_host.host(slow) as base:
        monkeypatch.setattr(ndfd, "AWS_ROOT", base)
        _took, code = slow_host.held(lambda: cli.one_pass(run), ENDS)
    assert code == 0
    assert "the forecast runs did not list" in capsys.readouterr().err
    made = PredictionsFile.from_json_bytes(host.files["v1/predictions/latest.json"])
    assert made.generated_at == NOW


@each_slow_host
def test_the_question_for_a_newer_run_is_over_in_its_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    newest = cli._outlook_newest()
    with slow_host.host(slow) as base:
        monkeypatch.setattr(ndfd, "AWS_ROOT", base)
        assert slow_host.held(lambda: newest(AT), ENDS)[1] is None


@each_slow_host
def test_the_alerts_and_their_history_are_over_in_their_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    alerts, history = inputs.alerts_reader(), inputs.alerts_history()
    with slow_host.host(slow) as base:
        monkeypatch.setattr(inputs, "ACTIVE_URL", base)
        monkeypatch.setattr(inputs, "HISTORY_URL", base)
        assert isinstance(slow_host.held(alerts.read, ENDS)[1], DarkError)
        error = slow_host.held(lambda: history.read(AT - timedelta(days=1), AT), ENDS)[1]
        assert isinstance(error, DarkError)


def test_an_alert_history_of_slow_pages_is_over_in_the_time_of_them_all(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pages = [0]

    def page(conn: Any, stop: threading.Event) -> None:
        stop.wait(0.3)
        pages[0] += 1
        feature = world.feature(
            f"/O.NEW.KEAX.WS.W.{pages[0]:04d}.260107T0600Z-260108T0000Z/",
            ("MOZ028",),
            sent="2026-01-07T02:00:00+00:00",
            onset="2026-01-07T06:00:00+00:00",
            ends="2026-01-08T00:00:00+00:00",
        )
        body = world.feed_bytes([feature], "2026-01-07T02:00:00+00:00")
        more = b'"pagination": {"next": "%s/%d"}, ' % (where[0].encode(), pages[0])
        slow_host.answers(b"{" + more + body.lstrip()[1:])(conn, stop)

    where = [""]
    history = inputs.alerts_history()
    with slow_host.host(page) as base:
        where[0] = base
        monkeypatch.setattr(inputs, "HISTORY_URL", base)
        error = slow_host.held(lambda: history.read(AT - timedelta(days=1), AT), ENDS)[1]
    assert isinstance(error, DarkError), error
    assert 1 <= pages[0] <= 4  # each page in its own time, all of them in one


@each_slow_host
def test_the_deployed_directory_is_over_in_its_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    with slow_host.host(slow) as base:
        monkeypatch.setattr(inputs, "GITHUB_API", base)
        error = slow_host.held(
            lambda: inputs.read_deployed("https://site.test", "owner/site", None), ENDS
        )[1]
    assert isinstance(error, DarkError), error


def _site(monkeypatch: pytest.MonkeyPatch) -> deployed_site.Pages:
    """The made-up site, all of it well: GitHub's API and the site's own CDN answer in memory (and
    not once the asking client's time is up), its artifacts from wherever a test puts them."""
    pages = deployed_site.Pages(deployed_site.Clock())
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=2))
    pages.cdn_answers = lambda clock: (200, deployed_site.NEW.to_json_bytes(), clock.at)

    class InMemory(bounded.Client):
        def __init__(self, **settings: Any) -> None:
            def timed(
                answer: Callable[[httpx.Request], httpx.Response],
            ) -> httpx.MockTransport:
                def one(request: httpx.Request) -> httpx.Response:
                    if self.wider is not None and self.wider() <= 0:
                        raise httpx.ReadTimeout("no time is left")
                    return answer(request)

                return httpx.MockTransport(one)

            mounts = {inputs.GITHUB_API: timed(pages.api), deployed_site.SITE: timed(pages.cdn)}
            super().__init__(mounts=mounts, **settings)

    monkeypatch.setattr(bounded, "Client", InMemory)
    monkeypatch.setattr(inputs, "DIRECTORY_SECONDS", 2.5)
    monkeypatch.setattr(inputs, "SITE_SECONDS", 1.2)
    monkeypatch.setattr(inputs, "WHOLE_SECONDS", 0.6)
    return pages


def _artifacts(small: str, whole: str) -> list[dict[str, Any]]:
    return [
        {"name": name, "expired": False, "archive_download_url": f"{base}/zip"}
        for name, base in ((DIRECTORY_ARTIFACT, small), (PAGES_ARTIFACT, whole))
    ]


@each_slow_host
def test_slow_downloads_from_github_leave_the_site_its_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    pages = _site(monkeypatch)
    asked: list[int] = []

    def counted(conn: Any, stop: threading.Event) -> None:
        asked.append(1)
        slow(conn, stop)

    with slow_host.host(counted) as base:
        pages.artifacts = _artifacts(base, base)
        _took, found = slow_host.held(
            lambda: inputs.read_deployed(deployed_site.SITE, deployed_site.REPO, "token"), ENDS
        )
    assert not isinstance(found, BaseException), found
    assert found.stamp == deployed_site.NEW.stamp()
    assert len(asked) >= 2  # the small artifact and the whole one


def test_a_slow_list_of_artifacts_leaves_the_site_its_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pages = _site(monkeypatch)
    with slow_host.host(slow_host.says_nothing) as base:
        listing = f"/repos/{deployed_site.REPO}/actions/runs/7/artifacts"
        pages.downloads[listing] = httpx.Response(302, headers={"location": base})
        _took, found = slow_host.held(
            lambda: inputs.read_deployed(deployed_site.SITE, deployed_site.REPO, "token"), ENDS
        )
    assert not isinstance(found, BaseException), found
    assert found.stamp == deployed_site.NEW.stamp()


def test_a_slow_small_artifact_leaves_the_whole_one_its_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pages = _site(monkeypatch)
    edition = deployed_site.NEW.to_json_bytes()
    archive = deployed_site._artifact(deployed_site._site(deployed_site.NEW_META, edition=edition))
    pages.cdn_answers = lambda clock: (503, b"", clock.at)  # its edition.json alone does not read
    with (
        slow_host.host(slow_host.says_nothing) as base,
        slow_host.host(slow_host.answers(archive)) as well,
    ):
        pages.artifacts = _artifacts(base, well)
        _took, found = slow_host.held(
            lambda: inputs.read_deployed(deployed_site.SITE, deployed_site.REPO, "token"), ENDS
        )
    assert not isinstance(found, BaseException), found
    assert found.stamp == deployed_site.NEW.stamp()


@pytest.mark.parametrize("artifact", [True, False], ids=["artifact", "no artifact"])
def test_the_directory_is_read_from_hosts_ten_times_slower(
    artifact: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The live limits, on a clock of the test's own that every answer moves on. With no artifact
    the site is read twice."""
    pages = _site(monkeypatch)
    for name, seconds in LIVE_LIMITS.items():
        monkeypatch.setattr(inputs, name, seconds)
    edition = deployed_site.NEW.to_json_bytes()
    pages.archive = deployed_site._artifact(
        deployed_site._site(deployed_site.NEW_META, edition=edition)
    )
    now, costs, asked = [0.0], {"api": 0.0, "cdn": 0.0}, {"api": 0, "cdn": 0}

    def moved(host: str, answer: Callable[[httpx.Request], httpx.Response]) -> Any:
        def one(request: httpx.Request) -> httpx.Response:
            asked[host] += 1
            now[0] += costs[host]
            return answer(request)

        return one

    monkeypatch.setattr(pages, "api", moved("api", pages.api))
    monkeypatch.setattr(pages, "cdn", moved("cdn", pages.cdn))
    limit = functools.partial(
        bounded.Limit,
        clock=lambda: now[0],
        pause=lambda seconds: now.__setitem__(0, now[0] + seconds),
    )
    monkeypatch.setattr(bounded, "Limit", limit)

    def read() -> object:
        return inputs.read_deployed(deployed_site.SITE, deployed_site.REPO, "token").stamp

    held = [
        {"name": name, "expired": False, "archive_download_url": f"{inputs.GITHUB_API}/download"}
        for name in (DIRECTORY_ARTIFACT, PAGES_ARTIFACT)
    ]
    pages.artifacts = held
    assert read() == deployed_site.NEW.stamp()  # how many answers one read is on this site
    costs |= {"api": 10 * GITHUB_ASKING / asked["api"], "cdn": 10 * SITE_ASKING / asked["cdn"]}
    pages.artifacts = held if artifact else []
    before = now[0]
    assert read() == deployed_site.NEW.stamp()
    assert now[0] - before >= 10 * SITE_ASKING * (1 if artifact else 1.9)


def test_a_forecast_answer_past_its_bytes_is_not_kept(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bounded, "MOST_BYTES", 1_000_000)
    sent = [0]

    def flood(conn: Any, stop: threading.Event) -> None:
        conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 100000000\r\n\r\n")
        while not stop.is_set() and sent[0] < 100_000_000:
            conn.sendall(b"x" * 100_000)
            sent[0] += 100_000

    budget = outlook_live.Budget(seconds=20.0)
    fetcher = cli._forecast_fetcher(budget)
    fetcher.attempts = 1
    with slow_host.host(flood) as base, nbm.bounded_client(lambda: 20.0) as chart:
        budget.start()
        with pytest.raises(ndfd.NdfdError, match="over 1,000,000 bytes"):
            fetcher.get(base)
        with pytest.raises(httpx.ReadError, match="over 1,000,000 bytes"):
            chart.get(base)
    assert sent[0] < 60_000_000  # let go as it came in, not read to its end


@each_slow_host
def test_a_plain_answer_of_the_loops_is_over_in_its_time(slow: slow_host.Serve) -> None:
    clients = (
        inputs.client(seconds=SECONDS),
        notify_cli.make_client(),
        notify_flights.Outside().client(),
    )
    with slow_host.host(slow) as base:
        for http in clients:
            http.follow_redirects = True
            with http:
                error = slow_host.held(lambda http=http: http.get(base), ENDS)[1]  # type: ignore[misc]
            assert isinstance(error, httpx.TimeoutException), error


@each_slow_host
def test_a_read_of_the_live_host_is_over_in_its_time(slow: slow_host.Serve) -> None:
    with slow_host.host(slow) as base, inputs.client(seconds=SECONDS) as http:
        host = GitHubPublisher(
            repository="owner/live",
            token="t",  # noqa: S106 - a made-up one
            branch="main",
            client=http,
            api=base,
        )
        error = slow_host.held(lambda: host.read("v1/predictions/latest.json"), ENDS)[1]
    assert isinstance(error, PublishError), error


def test_a_file_of_the_boundaries_is_over_in_the_time_of_the_start(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    limit = bounded.Limit(SECONDS)
    limit.start()
    with slow_host.host(slow_host.says_nothing) as base:
        monkeypatch.setenv("HTTPS_PROXY", base)
        with HttpCache(inputs.client(left=limit.left), attempts=2, sleep=limit.sleep) as cache:
            error = slow_host.held(
                lambda: cache.fetch("https://weather.test/z.zip", tmp_path / "z.zip"), ENDS
            )[1]
    assert isinstance(error, FetchError), error


@each_slow_host
def test_one_slow_source_leaves_the_flights_pass_the_rest_of_its_time(
    slow: slow_host.Serve,
) -> None:
    with (
        slow_host.host(slow) as base,
        slow_host.host(slow_host.answers(b"well")) as well,
        fetch.client(timeout=flights_cli.SOURCE_SECONDS) as http,
    ):
        get = flights_cli.budgeted(flights_cli.source_reader(http), seconds=60.0)
        error = slow_host.held(lambda: get(base), ENDS)[1]
        assert isinstance(error, fetch.FetchError), error
        assert not isinstance(error, flights_cli.OutOfTimeError)
        assert get(well) == b"well"


@each_slow_host
def test_the_flights_loop_itself_is_never_held_by_the_pages_copy(slow: slow_host.Serve) -> None:
    with slow_host.host(slow) as base:
        error = slow_host.held(lambda: flights_cli.pages_copy(base), ENDS)[1]
    assert isinstance(error, fetch.FetchError), error


def test_a_wait_between_tries_ends_with_the_time() -> None:
    now = [0.0]
    waits: list[float] = []

    def sleep(seconds: float) -> None:
        waits.append(seconds)
        now[0] += seconds

    http = httpx.Client(transport=httpx.MockTransport(lambda _request: httpx.Response(503)))
    with http, pytest.raises(fetch.FetchError, match="out of time"):
        fetch.get_bytes(
            http, "https://x.test/a", pause=5.0, sleep=sleep, deadline=7.0, clock=lambda: now[0]
        )
    assert waits == [5.0, 2.0]
