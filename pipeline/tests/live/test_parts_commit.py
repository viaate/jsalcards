"""On GitHub the chances file and its 127 parts are one commit (docs/predict.md, "The parts").

Every id and file here is SYNTHETIC."""

import json
from datetime import UTC, datetime, timedelta

import pytest

from live.github_fake import GitHubFake
from snowlight.predict import parts
from snowlight.predict.publish import DarkError, upload

NOW = datetime(2026, 1, 7, 2, tzinfo=UTC)
KEY = "v1/predictions/latest.json"
FOLDER = "v1/predictions/"
DATA = json.dumps(
    {"districts": [{"district": 0}, {"district": 1}], "schema_version": 1},
    sort_keys=True,
    separators=(",", ":"),
).encode()
KEYED = {
    f"{FOLDER}{name}": body for name, body in parts.cut(DATA, ("2900001", "2900002"), None).items()
}


def test_the_file_and_its_parts_are_one_commit() -> None:
    fake = GitHubFake(clock=lambda: NOW)
    assert upload(fake.publisher(), KEY, DATA, parts=KEYED)
    [(_when, files)] = fake.uploads
    assert files == {KEY: DATA, **KEYED}
    assert len(files) == 128
    trees = [request for request in fake.log if str(request.path) == "git/trees"]
    assert len(trees) == 1  # one request holds them all: no host call more than before


def test_the_hold_refuses_the_file_and_its_parts_alike() -> None:
    fake = GitHubFake(clock=lambda: NOW)
    fake.commit_other({f"{FOLDER}hold.json": b"{}"})
    with pytest.raises(DarkError, match="held"):
        upload(fake.publisher(), KEY, DATA, parts=KEYED)
    assert fake.uploads == []


def test_a_rate_limit_is_never_asked_again_without_the_parts() -> None:
    fake = GitHubFake(clock=lambda: NOW)
    fake.refuse_from("POST git/trees", timedelta(minutes=5))
    with pytest.raises(Exception, match="rate_limit"):
        upload(fake.publisher(), KEY, DATA, parts=KEYED)
    assert sum(request.path == "git/trees" for request in fake.log) == 1
    assert fake.uploads == []
