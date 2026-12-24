"""The pulse watcher outside Python (S8-E stuck passes): ``.github/scripts/pulse-watch.sh``
against stub processes, with its timings scaled down to seconds."""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / ".github" / "scripts" / "pulse-watch.sh"
BASH = shutil.which("bash")

pytestmark = pytest.mark.skipif(BASH is None, reason="needs bash")


# The watcher's `date +%s`, as an exported bash function: the time in a file, then a note of
# the time it gave. A SYNTHETIC reader that moves the time on by itself, a second a look, meets
# every age in turn, however slowly it starts or runs.
DATE = '() { [ "$*" = +%s ] || return 1; n=$(cat "$NOW"); echo "$n"; echo "$n" >> "$LOOKS"; }'
# Its `sleep`: noted, and scaled down to a twentieth of a second.
SLEEP = '() { echo "$1" >> "$SLEPT"; command sleep 0.05; }'

READER = """
import os, pathlib, signal, sys, time

folder = pathlib.Path(sys.argv[1])
now, looks, pulse = folder / "now", folder / "looks", folder / "pulse"


def looked():
    return looks.read_text().split() if looks.exists() else []


def second(beat):
    while not looked():  # the watcher's own start is first
        time.sleep(0.01)
    later = int(now.read_text()) + 1
    (folder / "next").write_text(str(later))
    os.replace(folder / "next", now)
    if beat:
        pulse.touch()
        os.utime(pulse, (0, later))
    while str(later) not in looked():  # a late note of the second before is not this one's
        time.sleep(0.01)


"""


def _watch(
    tmp_path: Path, child: str, *, max_age: int, grace: int = 1, set_time: bool = False
) -> tuple[int, str]:
    """The watcher over ``child``: its exit, and what it printed and gave as outputs. With
    ``set_time`` its time is the reader's (:data:`DATE`)."""
    output = tmp_path / "github_output"
    env = {**os.environ, "PULSE_POLL": "0.2", "GITHUB_OUTPUT": str(output)}
    if set_time:
        (tmp_path / "now").write_text("1763377500", encoding="utf-8")
        env |= {"BASH_FUNC_date%%": DATE, "BASH_FUNC_sleep%%": SLEEP}
        env |= {name.upper(): str(tmp_path / name) for name in ("now", "looks", "slept")}
    done = subprocess.run(  # noqa: S603 - our own script and interpreter
        [
            str(BASH),
            str(SCRIPT),
            str(tmp_path / "pulse"),
            str(max_age),
            str(grace),
            "--",
            sys.executable,
            "-c",
            READER + child,
            str(tmp_path),
        ],
        env=env,
        capture_output=True,
        text=True,
        timeout=60,  # a hung reader (120 s) the watcher does not end fails here
        check=False,
    )
    written = output.read_text(encoding="utf-8") if output.exists() else ""
    return done.returncode, done.stdout + written


def test_a_beating_reader_runs_to_its_end_and_keeps_its_exit(tmp_path: Path) -> None:
    # 20 s of beats, four times the oldest pulse allowed: only a fresh pulse keeps it running
    child = "for _ in range(20):\n    second(beat=True)\nraise SystemExit(3)\n"
    code, out = _watch(tmp_path, child, max_age=5, set_time=True)
    assert code == 3
    assert "killed" not in out
    assert "stopping" not in out


def test_a_stopped_pulse_ends_the_reader(tmp_path: Path) -> None:
    child = "time.sleep(120)\n"  # a hang: no pulse at all, by the machine's own clock
    code, out = _watch(tmp_path, child, max_age=2)
    assert code == 124
    assert "the reader's pulse is" in out
    assert "killed=true" in out


def test_a_reader_that_ignores_term_is_killed_after_the_grace(tmp_path: Path) -> None:
    child = (
        "signal.signal(signal.SIGTERM, signal.SIG_IGN)\n"
        "for _ in range(5):\n    second(beat=False)\ntime.sleep(120)\n"
    )
    code, out = _watch(tmp_path, child, max_age=5, grace=15, set_time=True)
    assert code == 124
    assert "still running after 15 s: killing it" in out
    slept = (tmp_path / "slept").read_text(encoding="utf-8").split()
    assert slept.count("1") == 15  # the grace, a second at a time


def test_a_pulse_that_stops_mid_run_ends_the_reader(tmp_path: Path) -> None:
    # beats for 20 s, then hangs while the time goes on: ended when its last beat is 5 s old,
    # neither sooner nor later
    child = (
        "for _ in range(20):\n    second(beat=True)\n"
        "(folder / 'stopped').touch()\nwhile True:\n    second(beat=False)\n"
    )
    code, out = _watch(tmp_path, child, max_age=5, set_time=True)
    assert code == 124
    assert (tmp_path / "stopped").exists()
    assert "the reader's pulse is 5 s old: stopping it" in out


def test_a_bad_call_is_refused(tmp_path: Path) -> None:
    done = subprocess.run(  # noqa: S603
        [str(BASH), str(SCRIPT), str(tmp_path / "pulse"), "2"],
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    assert done.returncode == 2
