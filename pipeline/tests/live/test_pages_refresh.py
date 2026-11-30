"""PAGES-REFRESH: the site deployed about every 5 minutes, and the live map unhurt by it.

The live loop's directory handshake (:class:`snowlight.live.edition.EditionWatch` over
:class:`~snowlight.live.edition.PagesDeployed` and the real deployed-edition reader, as
``snowlight.live.cli.make_deployed`` builds them) against a SYNTHETIC GitHub that deploys the
same directory every 5 minutes, each deploy in progress for 80 s as measured on Nov 30, checked
every 60 s as the reader checks it: no blank, no edition alert, no "code ahead of the deploy",
and the stamp never moves. The serving pass's read of the deployed directory
(:func:`snowlight.predict.inputs.read_deployed_meta`) waits for a deploy in progress instead of
going dark. Test data only: a synthetic directory.
"""

import hashlib
import io
import tarfile
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from snowlight.directory import points
from snowlight.directory.deployed import DEPLOY_POLL, DIRECTORY_ARTIFACT, PAGES_ARTIFACT, Reader
from snowlight.live.alerts import AlertBook, Open, ReaderAlerts
from snowlight.live.edition import EditionState, EditionWatch, PagesDeployed
from snowlight.output import dumps_json
from snowlight.predict import inputs as inputs_module
from snowlight.schemas.directory import DirectoryEdition, written_edition

REPO = "viaate/synthetic"
SITE = "https://snowlight.example"
START = datetime(2026, 12, 1, 12, 0, 30, tzinfo=UTC)
EVERY = timedelta(minutes=5)
IN_PROGRESS = timedelta(seconds=80)  # 74 and 81 s on Nov 30 (deployments 8176699678, 8177930453)
# A synthetic directory (test data only): four schools, two districts.
NEW_META = dumps_json(
    {
        "schema_version": 1,
        "count": 4,
        "ids": ["000000000001", "000000000002", "000000000003", "0000000A"],
        "names": [f"Synthetic School {letter}" for letter in "ABCD"],
        "districts": {"ids": ["0000001", "0000002"], "names": ["District One", "District Two"]},
        "school_years": {"public": "2024-2025", "private": "2023-2024"},
        "generated_on": "2026-11-30",
    }
)


def example_points() -> bytes:
    return points.encode(
        lon_e6=[-94_600_000, -94_700_000, -94_800_000, -94_900_000],
        lat_e6=[38_900_000, 39_000_000, 39_100_000, 39_200_000],
        district=[0, 0, 1, points.NO_DISTRICT],
        kind=[0, 2, 0, 1],
        district_count=2,
    )


OWN = written_edition(NEW_META, example_points())


def _hashed(path: str, data: bytes) -> str:
    stem, suffix = path.rsplit(".", 1)
    return f"{stem}.{hashlib.sha256(data).hexdigest()[:10]}.{suffix}"


def _artifact(files: dict[str, bytes]) -> bytes:
    """A Pages artifact as actions/upload-pages-artifact makes one: a zip of artifact.tar."""
    tar_bytes = io.BytesIO()
    with tarfile.open(fileobj=tar_bytes, mode="w") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as outer:
        outer.writestr("artifact.tar", tar_bytes.getvalue())
    return archive.getvalue()


def _cdn_site() -> dict[str, bytes]:
    """The site as the CDN serves the page its directory: index.html, its entry, the data-files
    chunk naming the directory (web/tools/data-files.ts), and the directory."""
    meta_name = _hashed("meta.json", NEW_META)
    points_name = _hashed("points.bin", example_points())
    listed = f"`schools/{meta_name}`,`schools/{points_name}`".encode()
    return {
        "/index.html": (
            b'<!doctype html><script type="module" src="/assets/index-Ab12Cd3.js"></script>'
        ),
        "/assets/index-Ab12Cd3.js": b"var e=Object.freeze([" + listed + b"]);export{e as t};",
        f"/data/schools/{meta_name}": NEW_META,
        f"/data/schools/{points_name}": example_points(),
    }


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _site_files(n: int) -> dict[str, bytes]:
    """Deploy ``n``'s site: the same directory each time, and pages that differ."""
    points = example_points()
    return {
        "./index.html": b"<!doctype html>",
        f"./{_hashed('data/schools/meta.json', NEW_META)}": NEW_META,
        f"./{_hashed('data/schools/points.bin', points)}": points,
        "./data/schools/edition.json": OWN.to_json_bytes(),
        f"./schools/ks/school-{n}/index.html": f"<p>built {n}</p>".encode(),
    }


@dataclass
class Clock:
    at: datetime = START
    slept: list[float] = field(default_factory=list)

    def now(self) -> datetime:
        return self.at

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.at += timedelta(seconds=seconds)


@dataclass
class Redeploys:
    """A SYNTHETIC GitHub whose Pages are deployed every 5 minutes from START, each deploy in
    progress for 80 s, the run's two artifacts there from the deploy's start."""

    clock: Clock
    calls: list[str] = field(default_factory=list)

    def deploys(self) -> list[int]:
        """The deploys created by now, newest first."""
        made = int((self.clock.at - START) / EVERY) if self.clock.at >= START else -1
        return list(range(made, -1, -1))

    def created(self, n: int) -> datetime:
        return START + n * EVERY

    def settled(self, n: int) -> bool:
        return self.clock.at >= self.created(n) + IN_PROGRESS

    def api(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        self.calls.append(path)
        base = f"/repos/{REPO}"
        answers: dict[str, Any] = {
            f"{base}/deployments": [
                {"id": 1000 + n, "sha": "5e" * 20, "created_at": _iso(self.created(n))}
                | {"updated_at": _iso(self.created(n))}
                for n in self.deploys()
            ][:1]
        }
        for n in self.deploys():
            run = f"https://github.com/{REPO}/actions/runs/{100 + n}/job/9"
            made = self.created(n)
            statuses = [{"id": 1, "state": "in_progress", "created_at": _iso(made)}]
            if self.settled(n):
                done = made + IN_PROGRESS
                statuses.insert(0, {"id": 2, "state": "success", "created_at": _iso(done)})
            answers[f"{base}/deployments/{1000 + n}/statuses"] = [
                status | {"log_url": run} for status in statuses
            ]
            answers[f"{base}/actions/runs/{100 + n}"] = {
                "status": "completed" if self.settled(n) else "in_progress"
            }
            answers[f"{base}/actions/runs/{100 + n}/artifacts"] = {
                "artifacts": [
                    {
                        "name": name,
                        "expired": False,
                        "archive_download_url": f"https://api.example/a/{n}/{name}",
                    }
                    for name in (PAGES_ARTIFACT, DIRECTORY_ARTIFACT)
                ]
            }
            site = _site_files(n)
            small = {name: data for name, data in site.items() if "/school-" not in name}
            for name, files in ((PAGES_ARTIFACT, site), (DIRECTORY_ARTIFACT, small)):
                if path == f"/a/{n}/{name}":
                    return httpx.Response(200, content=_artifact(files))
        if path in answers:
            return httpx.Response(200, json=answers[path])
        return httpx.Response(404)

    def cdn(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(f"cdn {request.url.path}")
        files = _cdn_site()
        if request.url.path not in files:
            return httpx.Response(404)
        headers = {"date": self.clock.at.strftime("%a, %d %b %Y %H:%M:%S GMT"), "age": "0"}
        return httpx.Response(200, content=files[request.url.path], headers=headers)

    def reader(self, **kwargs: Any) -> Reader:
        api = httpx.Client(base_url="https://api.example", transport=httpx.MockTransport(self.api))
        cdn = httpx.Client(transport=httpx.MockTransport(self.cdn))
        return Reader(SITE, REPO, api, cdn, now=self.clock.now, sleep=self.clock.sleep, **kwargs)


@dataclass
class Sink:
    """Every alert change, as an issue sink would get it."""

    changes: list[str] = field(default_factory=list)

    def opened(self, alert: Open, _book: AlertBook) -> None:
        self.changes.append(f"opened {alert.kind}")

    def updated(self, alert: Open, _book: AlertBook) -> None:
        self.changes.append(f"updated {alert.kind}")

    def closed(self, alert: Open, _at: datetime, _book: AlertBook) -> None:
        self.changes.append(f"closed {alert.kind}")


@pytest.fixture
def github() -> Redeploys:
    return Redeploys(Clock())


def test_a_redeploy_every_5_minutes_of_the_same_directory_hurts_nothing(
    github: Redeploys,
) -> None:
    """Two hours of the live loop's 60-s checks: 24 redeploys, every verdict equal (or the last
    one kept while a deploy is in progress), always under the same stamp, so no pass is started
    for a new stamp; never a blank, an alert or code ahead of the deploy; each deploy read once,
    from its 4 MB directory artifact, never the site's whole artifact."""
    watch = EditionWatch(own=OWN, source=PagesDeployed(github.reader()))
    sink = Sink()
    alerts = ReaderAlerts(AlertBook(sink, "v1"))
    github.clock.at = START + timedelta(seconds=90)  # the first deploy has settled
    seen: list[EditionState] = []
    for _ in range(120):
        verdict = watch.check(github.clock.at, published=(OWN.stamp(),))
        alerts.edition(
            github.clock.at, verdict.state.value, ahead=verdict.ahead, blank=verdict.wants_blank
        )
        seen.append(verdict.state)
        assert verdict.ok, verdict
        assert verdict.stamp == OWN.stamp()
        assert not verdict.wants_blank
        assert not verdict.alert
        assert not verdict.ahead
        github.clock.at += timedelta(seconds=60)
    assert set(seen) == {EditionState.EQUAL, EditionState.KEPT}
    # a deploy is in progress at about one check in four; never two kept in a row
    assert 24 <= seen.count(EditionState.KEPT) <= 26
    assert "kept, kept" not in ", ".join(state.value for state in seen)
    assert sink.changes == []
    assert github.clock.slept == []
    downloads = [call for call in github.calls if call.startswith("/a/")]
    assert all(call.endswith(DIRECTORY_ARTIFACT) for call in downloads)
    assert 23 <= len(downloads) <= 25
    assert len(downloads) == len(set(downloads))
    assert not [call for call in github.calls if call.startswith("cdn")]


def test_the_alert_is_raised_only_for_a_real_change(github: Redeploys) -> None:
    """The same handshake against a deploy of other content: refused and alerted at once, so
    the test above is not passing for want of a check."""
    other = DirectoryEdition.from_json_bytes(OWN.to_json_bytes()).model_copy(
        update={"content_sha256": "b" * 64}
    )
    watch = EditionWatch(own=other, source=PagesDeployed(github.reader()))
    github.clock.at = START + timedelta(seconds=90)
    verdict = watch.check(github.clock.at, published=(OWN.stamp(),))
    assert verdict.state is EditionState.DIFFERENT
    assert verdict.alert
    assert verdict.blank == OWN.stamp()


def test_a_serving_pass_waits_for_a_deploy_in_progress_instead_of_going_dark(
    github: Redeploys, monkeypatch: pytest.MonkeyPatch
) -> None:
    """predict's read of the deployed directory (and the admin's statuses', through
    make_schools) met a deploy in progress as a dark pass; it now waits for it to end."""
    made: list[dict[str, Any]] = []

    def reader(**kwargs: Any) -> Reader:
        made.append(kwargs)
        kwargs.pop("api")
        kwargs.pop("cdn")
        return github.reader(**{k: v for k, v in kwargs.items() if k.endswith("wait")})

    monkeypatch.setattr(inputs_module, "Reader", reader)
    # 20 s into the third deploy: 60 s still to go
    github.clock.at = START + 2 * EVERY + timedelta(seconds=20)
    directory, meta = inputs_module.read_deployed_meta(SITE, REPO, "token")
    assert made[-1]["deploy_wait"] == timedelta(minutes=4)
    assert (directory.stamp, directory.content_sha256) == (OWN.stamp(), OWN.content_sha256)
    assert meta.count == OWN.schools
    assert github.clock.slept == [DEPLOY_POLL.total_seconds()] * 4
    assert github.calls.count(f"/a/2/{DIRECTORY_ARTIFACT}") == 1
