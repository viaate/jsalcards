"""The cards' way from the render job to the post job: through the render job's log, checked
against its digest, only the known files, each within its size (all SYNTHETIC)."""

import base64
import hashlib
import json
from pathlib import Path

import pytest

from snowlight.social import relay
from snowlight.social.relay import RelayError, receive, send
from social.fakes import PNG

STAMP = "2026-10-26T16:37:01.1234567Z "


def folder(tmp: Path) -> Path:
    made = tmp / "render"
    made.mkdir()
    (made / "picture.json").write_text('{"kind": "national"}')
    (made / "picture.png").write_bytes(PNG + b"MAP-ONLY" * 1000)
    for post in ("dev-log", "waitlist"):
        (made / f"{post}.png").write_bytes(PNG + post.encode() * 3000)
        (made / f"{post}.json").write_text(json.dumps({"post": post}))
    return made


def sent(tmp: Path) -> tuple[str, str, Path]:
    lines: list[str] = []
    output = tmp / "github-output"
    digest = send(folder(tmp), lines.append, output)
    assert output.read_text() == f"digest={digest}\n"
    # As the log API gives it: a timestamp before each line, other lines around them.
    log = "\n".join(
        ["2026-10-26T16:37:00.0Z ##[group]Run uv run", *(STAMP + line for line in lines), "x"]
    )
    return log, digest, tmp / "taken"


def test_the_cards_go_through_the_log_whole(tmp_path: Path) -> None:
    log, digest, out = sent(tmp_path)
    names = receive(log, digest, out)
    assert names == ["dev-log.json", "dev-log.png", "picture.json", "waitlist.json", "waitlist.png"]
    for name in names:
        assert (out / name).read_bytes() == (tmp_path / "render" / name).read_bytes()
    assert not (out / "picture.png").exists(), "the map alone is not needed to post"
    longest = max(len(line) for line in log.splitlines())
    assert longest <= len(STAMP) + len("social-relay 00001 ") + relay.LINE


@pytest.mark.parametrize(
    ("change", "problem"),
    [
        (lambda log: log.replace("social-relay 00002", "social-relay 00003", 1), "out of order"),
        (lambda log: "\n".join(line for line in log.splitlines() if "00002" not in line), "order"),
        (lambda log: log.split("social-relay end")[0], "missing or cut"),
        (lambda _log: "", "missing or cut"),
    ],
)
def test_a_cut_or_reordered_bundle_is_refused(tmp_path: Path, change: object, problem: str) -> None:
    log, digest, out = sent(tmp_path)
    with pytest.raises(RelayError, match=problem):
        receive(change(log), digest, out)  # type: ignore[operator]
    assert not out.exists()


def test_a_bundle_the_render_job_did_not_make_is_refused(tmp_path: Path) -> None:
    log, digest, out = sent(tmp_path)
    with pytest.raises(RelayError, match="not the one"):
        receive(log, "0" * 64, out)
    with pytest.raises(RelayError, match="no digest"):
        receive(log, "", out)
    rows = [line for line in log.splitlines() if "social-relay 0" in line]
    forged = log.replace(rows[0][-8:], "AAAAAAAA")
    with pytest.raises(RelayError, match="not the one"):
        receive(forged, digest, out)


def forge(files: dict[str, bytes]) -> tuple[str, str]:
    data = json.dumps(
        {"files": {name: base64.b64encode(value).decode() for name, value in files.items()}}
    ).encode()
    encoded = base64.b64encode(data).decode()
    digest = hashlib.sha256(encoded.encode()).hexdigest()
    rows = [encoded[i : i + relay.LINE] for i in range(0, len(encoded), relay.LINE)]
    lines = [f"social-relay {n:05d} {row}" for n, row in enumerate(rows, start=1)]
    lines.append(f"social-relay end {len(rows)} {digest}")
    return "\n".join(lines), digest


@pytest.mark.parametrize(
    ("files", "problem"),
    [
        ({"../../etc/passwd": b"x"}, "does not take"),
        ({"post.sh": b"x"}, "does not take"),
        ({"dev-log.json": b"x" * (64 * 1024 + 1)}, "too big"),
    ],
)
def test_only_the_known_files_within_their_size_are_taken(
    tmp_path: Path, files: dict[str, bytes], problem: str
) -> None:
    log, digest = forge(files)
    with pytest.raises(RelayError, match=problem):
        receive(log, digest, tmp_path / "taken")
    assert not (tmp_path / "taken").exists()


def test_a_render_without_a_picture_hands_nothing_over(tmp_path: Path) -> None:
    with pytest.raises(RelayError, match=r"no picture\.json"):
        send(tmp_path, print, None)


def test_a_storm_renders_three_stories_and_cards_travel_and_are_size_checked(
    tmp_path: Path,
) -> None:
    """A storm run leaves no picture.json: each story holds its own picture's note."""
    folder = tmp_path / "render"
    folder.mkdir()
    (folder / "picture.png").write_bytes(PNG + b"MAP-ONLY")
    names = []
    for number in (1, 2, 3):
        (folder / f"story-{number}.json").write_text(json.dumps({"story": number}))
        (folder / f"storm-{number}.json").write_text(json.dumps({"post": "storm"}))
        (folder / f"storm-{number}.png").write_bytes(PNG + bytes(2 * 1024 * 1024))
        names += [f"story-{number}.json", f"storm-{number}.json", f"storm-{number}.png"]
    for other in ("story.json", "storm.png", "story-4.json"):
        (folder / other).write_text("never sent")
    lines: list[str] = []
    digest = relay.send(folder, lines.append, None)
    out = tmp_path / "out"
    assert sorted(relay.receive("\n".join(lines), digest, out)) == sorted(names)
    for name in names:
        assert (out / name).read_bytes() == (folder / name).read_bytes()
    # A note over its size is left out, and the others go on.
    assert relay.FILES["story-1.json"] == 64 * 1024
    (folder / "story-1.json").write_text("x" * (64 * 1024 + 1))
    lines = []
    digest = relay.send(folder, lines.append, None)
    assert "story-1.json" not in relay.receive("\n".join(lines), digest, tmp_path / "out2")
    # Never without a word: the log says which file stayed behind and why.
    assert [line for line in lines if not line.startswith(relay.MARK)] == [
        "::warning::social: story-1.json is not handed over: 65,537 bytes, and the most is 65,536"
    ]
    # The third story alone is enough; a card with no story is not.
    for name in ("story-1.json", "story-2.json"):
        (folder / name).unlink()
    assert relay.send(folder, lines.append, None)
    (folder / "story-3.json").unlink()
    with pytest.raises(RelayError, match="no storm story"):
        relay.send(folder, lines.append, None)


def test_a_picture_note_over_its_size_is_said_and_never_a_bundle_on_its_own(
    tmp_path: Path,
) -> None:
    """A bundle without what its cards were made over is no hand-over: nothing would post, on a
    green step."""
    made = folder(tmp_path)
    (made / "picture.json").write_text("x" * (64 * 1024 + 1))
    lines: list[str] = []
    with pytest.raises(RelayError, match=r"no picture\.json"):
        send(made, lines.append, None)
    assert lines == [
        "::warning::social: picture.json is not handed over: 65,537 bytes, and the most is 65,536"
    ]


def test_a_picture_note_over_its_size_fails_the_hand_over_step(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Without the note no card posts, so a storm's report must not go missing in silence."""
    from snowlight.cli import main  # noqa: PLC0415

    folder = tmp_path / "render"
    folder.mkdir()
    (folder / "storm-1.png").write_bytes(PNG)
    (folder / "picture.json").write_text("x" * 70_000)
    assert main(["social", "relay-out", "--dir", str(folder)]) == 1
    log = capsys.readouterr().out
    assert "::warning::social: picture.json is not handed over: 70,000 bytes" in log
    assert "::warning::social: the cards were not handed over" in log
    assert "social-relay" not in log


def test_a_chance_renders_three_stories_and_cards_travel_without_a_picture_note(
    tmp_path: Path,
) -> None:
    """A chance run leaves no picture.json: each story holds its own picture's note. Three
    cards of 2 MB fit one bundle (a big city's is the largest, well under that)."""
    folder = tmp_path / "render"
    folder.mkdir()
    (folder / "picture.png").write_bytes(PNG + b"MAP-ONLY")
    names = []
    for number in (1, 2, 3):
        (folder / f"chance-{number}.json").write_text(json.dumps({"story": number}))
        (folder / f"snow-chance-{number}.json").write_text(json.dumps({"post": "snow-chance"}))
        (folder / f"snow-chance-{number}.png").write_bytes(PNG + bytes(2 * 1024 * 1024))
        names += [
            f"chance-{number}.json",
            f"snow-chance-{number}.json",
            f"snow-chance-{number}.png",
        ]
    (folder / "chance-4.json").write_text("never sent")
    lines: list[str] = []
    digest = relay.send(folder, lines.append, None)
    out = tmp_path / "out"
    assert sorted(relay.receive("\n".join(lines), digest, out)) == sorted(names)
    for name in names:
        assert (out / name).read_bytes() == (folder / name).read_bytes()
    # The third story alone is enough; a card with no story is not.
    for name in ("chance-1.json", "chance-2.json"):
        (folder / name).unlink()
    assert relay.send(folder, lines.append, None)
    (folder / "chance-3.json").unlink()
    with pytest.raises(RelayError, match="no chance story"):
        relay.send(folder, lines.append, None)
