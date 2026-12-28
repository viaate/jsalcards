"""The predictions loop runs the chance notifier (docs/notify.md) after a pass whose file is
the one the site shows: on the live root only, and a notifier that fails never fails the
pass. SYNTHETIC world (tests/predict/world.py)."""

import sys
from collections.abc import Iterator
from dataclasses import replace
from datetime import datetime, timedelta
from itertools import count
from pathlib import Path

import httpx
import pytest

from predict import world as predict_world
from predict.test_publish import MemoryHost, make_pass
from snowlight.live.publish import emergency_blank
from snowlight.notify.cli import ChanceNotifier
from snowlight.notify.sources import emptied
from snowlight.predict import cli as predict_cli
from snowlight.predict.publish import Mode
from snowlight.predict.serve import DeployedDirectory
from snowlight.schemas.predictions import PredictionsFile

# pytest imports only the folder of the test it runs: the repository and the browsers are one over.
sys.path.append(str(Path(__file__).resolve().parents[1]))
from live.github_fake import GitHubFake
from notify import test_cli as notify_world
from notify.fakes import API, Browser, PushService, add_user, add_vapid, routed, serve_push


@pytest.mark.parametrize("mode", ["on", "shadow"])
def test_the_predictions_loop_notifies_only_on_the_live_root(
    mode: str, capsys: pytest.CaptureFixture[str]
) -> None:
    calls: list[tuple[PredictionsFile, datetime]] = []

    def notify(file: PredictionsFile, _directory: DeployedDirectory, now: datetime) -> str:
        calls.append((file, now))
        return "notify chance: 0 due"

    host = MemoryHost()
    run = make_pass(host, mode=Mode(mode), directory=predict_world.directory())
    run.notify = notify
    assert predict_cli.one_pass(run) == 0
    if mode == "shadow":
        assert calls == []
        return
    [(file, _now)] = calls
    assert file.to_json_bytes() == host.files["v1/predictions/latest.json"]
    assert "notify chance: 0 due" in capsys.readouterr().out
    # Unchanged and not due: the file the site shows is still this one.
    assert predict_cli.one_pass(run) == 0
    assert len(calls) == 2

    def broken(*_args: object) -> str:
        raise RuntimeError("boom secret")

    run.notify = lambda *_args: ""  # nothing new to say: no line, not an empty one
    capsys.readouterr()
    assert predict_cli.one_pass(run) == 0
    assert "\n\n" not in f"\n{capsys.readouterr().out}"

    run.notify = broken
    assert predict_cli.one_pass(run) == 0
    err = capsys.readouterr().err
    assert "notify: RuntimeError: nothing sent this pass" in err
    assert "secret" not in err


def test_the_notifier_goes_by_the_time_it_runs_at_not_the_start_of_its_pass() -> None:
    """A slow pass ends minutes after it began, and the closings reader writes every five: by
    the pass's start, a file written meanwhile would come from the future and count for
    nothing."""
    run = make_pass(MemoryHost(), directory=predict_world.directory())
    began, minutes = run.now(), count()
    run.now = lambda: began + timedelta(minutes=next(minutes))
    told: list[datetime] = []

    def notify(_file: PredictionsFile, _directory: DeployedDirectory, now: datetime) -> str:
        told.append(now)
        return ""

    run.notify = notify
    assert predict_cli.one_pass(run) == 0
    [now] = told
    assert now > began


def test_the_loops_notifier_sees_the_owners_blank_in_the_files_it_reads() -> None:
    """``live blank`` leaves a closings file that looks like a quiet day's, so the notifier must
    be handed the season file beside it, under the live root."""
    examples = Path(__file__).resolve().parents[1] / "schemas" / "examples"
    host = MemoryHost()
    host.files = {
        "v1/live/closings.json": (examples / "synthetic-closings.json").read_bytes(),
        "v1/live/season.json": (examples / "synthetic-live-season.json").read_bytes(),
    }
    secrets = {"CLOUDFLARE_API_TOKEN": "tok", "CLOUDFLARE_ACCOUNT_ID": "acct"}
    notifier = predict_cli._make_notifier(secrets, host, Mode.ON)
    assert isinstance(notifier, ChanceNotifier)

    def reads() -> tuple[int, bool]:
        data = notifier.closings()
        assert data is not None
        return len(notifier.parse(data).closings()), emptied(notifier.season())

    lit, blanked = reads()
    assert lit > 0
    assert not blanked
    made = notifier.parse(host.files["v1/live/closings.json"]).generated_at
    assert emergency_blank(host, made + timedelta(minutes=1), ("v1",)).exit == 0
    assert reads() == (0, True)


@pytest.fixture
def push() -> Iterator[PushService]:
    yield from serve_push()


CLOSINGS_KEY, SEASON_KEY = "v1/live/closings.json", "v1/live/season.json"


@pytest.mark.parametrize("after", ["the branch", "one file"])
@pytest.mark.parametrize("change", ["nothing", "a refill", "a blank", "a season from before"])
def test_the_loop_reads_the_closings_and_the_season_as_one_publish_left_them(
    change: str, after: str, push: PushService
) -> None:
    """School 0 has closed for tomorrow. The reader's upload after a blank, or a blank, lands
    while the notifier reads its two files, or GitHub answers the second from an older commit:
    the two then said together that the files were filled and no school was closed, and everybody
    was sent a chance. Nothing may be sent, whichever file is asked for first."""
    now = notify_world.EVENING
    filled = {
        CLOSINGS_KEY: notify_world.shows(now, closed=True),
        SEASON_KEY: notify_world.SEASON,
    }
    blanked = {
        CLOSINGS_KEY: notify_world.blanked("closings", now),
        SEASON_KEY: notify_world.blanked("season", now),
    }
    github = GitHubFake(clock=lambda: now)
    before = github.commit_other(filled)
    if change != "a blank":
        github.commit_other(blanked)
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        what = "one file" if "/contents/" in request.url.path else "the branch"
        old = change == "a season from before" and what in asked
        if old and request.url.params.get("ref") == github_branch:
            request = httpx.Request(
                "GET", request.url.copy_set_param("ref", before), headers=request.headers
            )
        answered = github(request)
        if what == after and what not in asked and change in {"a refill", "a blank"}:
            github.commit_other(filled if change == "a refill" else blanked)
        asked.append(what)
        return answered

    host = github.publisher()
    github_branch = host.branch
    host.client = httpx.Client(transport=httpx.MockTransport(answer))
    fake = notify_world.database()
    add_vapid(fake)
    school = (notify_world.IDS[0], "Lincoln High")
    add_user(fake, "u1", [school], [Browser.make(push.endpoint("chance"))])
    secrets = {"CLOUDFLARE_API_TOKEN": "tok", "CLOUDFLARE_ACCOUNT_ID": "acct"}
    made = predict_cli._make_notifier(secrets, host, Mode.ON)
    assert isinstance(made, ChanceNotifier)
    notifier = replace(
        made,
        secrets=replace(made.secrets, api=API),
        client=routed(fake),
        pause=0,
        loopback=True,
    )
    predictions = PredictionsFile.from_json_bytes(
        (notify_world.EXAMPLES / "synthetic-predictions.json").read_bytes()
    )
    said = notifier(predictions, notify_world.directory(), now)
    assert push.received == []
    if change in {"nothing", "a season from before"}:
        assert said.endswith("the live files were blanked")
    # The next pass reads them as they are by then.
    said = notifier(predictions, notify_world.directory(), now)
    assert push.received == []
    if change == "a refill":
        assert said.startswith("notify chance: 0 due")
    else:
        assert said == "" or said.endswith("the live files were blanked")
