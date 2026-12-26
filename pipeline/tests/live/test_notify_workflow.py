"""Contract tests for live-ingest.yml's notify job (docs/notify.md): it runs after the publish
job on every run whose check finished (well or not), holds no live host token, and its first
step asks whether any browser gets notifications, so that with none, no Cloudflare secrets or
the tables not there yet the job says one line and sets nothing up.

The count step's script runs here against a SYNTHETIC stub of the Cloudflare API on a
loopback port (it needs bash, curl and jq, as the runner has).
"""

import json
import os
import shutil
import sqlite3
import subprocess
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

REPO_ROOT = Path(__file__).resolve().parents[3]
LIVE = REPO_ROOT / ".github" / "workflows" / "live-ingest.yml"
PREDICT = REPO_ROOT / ".github" / "workflows" / "predict.yml"
TOOLS = all(shutil.which(tool) for tool in ("bash", "curl", "jq"))
needs_tools = pytest.mark.skipif(not TOOLS, reason="needs bash, curl and jq")
DB = "11111111-2222-3333-4444-555555555555"
LIST = "/cf/accounts/acct/d1/database?name=snowlight-accounts"
QUERY = f"/cf/accounts/acct/d1/database/{DB}/query"
FOUND = (200, json.dumps({"success": True, "result": [{"uuid": DB, "name": "snowlight-accounts"}]}))


def notify_job() -> dict[str, object]:
    found = yaml.safe_load(LIVE.read_text(encoding="utf-8"))["jobs"]["notify"]
    assert isinstance(found, dict)
    return found


def test_runs_after_publish_without_the_live_host_token() -> None:
    job = notify_job()
    assert job["needs"] == ["check", "publish"]
    # a check that failed (the admin's statuses could not be read) holds no notification back:
    # the reader goes on publishing the lists, and the sender refuses a file that is not current
    assert job["if"] == (
        "always() && (needs.check.result == 'success' || needs.check.result == 'failure')"
    )
    assert job["continue-on-error"] is True, "a notification problem never fails the run"
    assert "environment" not in job
    assert job["permissions"] == {"contents": "read", "actions": "read", "deployments": "read"}
    assert "SNOWLIGHT_LIVE_TOKEN" not in json.dumps(job)
    env = job["env"]
    assert isinstance(env, dict)
    token = "${{ secrets.CLOUDFLARE_API_TOKEN }}"  # noqa: S105 - the secret's name
    assert env["CLOUDFLARE_API_TOKEN"] == token
    assert env["CLOUDFLARE_ACCOUNT_ID"] == "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}"
    steps = job["steps"]
    assert isinstance(steps, list)
    assert steps[0]["id"] == "count"
    for step in steps[1:]:
        assert step["if"] == "steps.count.outputs.send == 'true'"
    assert steps[-1]["run"] == "uv run snowlight notify status"


def test_the_predictions_loop_gets_the_cloudflare_secrets() -> None:
    job = yaml.safe_load(PREDICT.read_text(encoding="utf-8"))["jobs"]["predict"]
    token = "${{ secrets.CLOUDFLARE_API_TOKEN }}"  # noqa: S105 - the secret's name
    # Only the step that runs the loop, and the evidence step (advisory-sane L0): never the
    # job, whose other steps run third-party actions and fetches.
    assert "CLOUDFLARE_API_TOKEN" not in json.dumps(job.get("env", {}))
    holders = [step for step in job["steps"] if "CLOUDFLARE_API_TOKEN" in json.dumps(step)]
    assert [step.get("id") for step in holders] == ["run", "evidence"]
    step, kept = holders
    assert kept["run"] == "uv run snowlight predict evidence"
    assert kept["continue-on-error"] is True
    assert set(kept["env"]) == {"CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"}
    assert step["run"].startswith("uv run snowlight predict run")
    assert step["env"]["CLOUDFLARE_API_TOKEN"] == token
    assert step["env"]["CLOUDFLARE_ACCOUNT_ID"] == "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}"


@dataclass
class Cloudflare:
    answers: dict[str, tuple[int, str]] = field(default_factory=dict)
    posted: list[str] = field(default_factory=list)
    url: str = ""


@pytest.fixture
def cloudflare() -> Iterator[Cloudflare]:
    stub = Cloudflare()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002, ARG002
            return

        def answer(self) -> None:
            assert self.headers.get("authorization") == "Bearer cf-token"
            code, body = stub.answers.get(self.path, (404, '{"success": false}'))
            data = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self.answer()

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            stub.posted.append(self.rfile.read(length).decode())
            self.answer()

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    stub.url = f"http://127.0.0.1:{httpd.server_address[1]}"
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield stub
    httpd.shutdown()
    httpd.server_close()


def run_count(tmp_path: Path, stub: Cloudflare, secrets: bool = True) -> tuple[int, str, str]:
    steps = notify_job()["steps"]
    assert isinstance(steps, list)
    outputs = tmp_path / "outputs"
    outputs.write_text("", encoding="utf-8")
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(tmp_path),
        "NO_PROXY": "*",
        "GITHUB_OUTPUT": str(outputs),
        "CLOUDFLARE_API_URL": f"{stub.url}/cf",
        "CLOUDFLARE_API_TOKEN": "cf-token" if secrets else "",
        "CLOUDFLARE_ACCOUNT_ID": "acct" if secrets else "",
    }
    done = subprocess.run(  # noqa: S603 - the workflow's own script, in a temporary folder
        ["bash", "-e", "-c", str(steps[0]["run"])],  # noqa: S607 - bash from PATH
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    return done.returncode, done.stdout + done.stderr, outputs.read_text(encoding="utf-8")


def count(n: int) -> tuple[int, str]:
    return 200, json.dumps({"success": True, "result": [{"results": [{"n": n}]}]})


@needs_tools
def test_no_secrets_one_line(tmp_path: Path, cloudflare: Cloudflare) -> None:
    _code, out, outputs = run_count(tmp_path, cloudflare, secrets=False)
    assert out == "notify: no Cloudflare secrets: nothing to send\n"
    assert outputs == "send=false\n"


@needs_tools
def test_no_browser_one_line_and_nothing_set_up(tmp_path: Path, cloudflare: Cloudflare) -> None:
    cloudflare.answers = {LIST: FOUND, QUERY: count(0)}
    _code, out, outputs = run_count(tmp_path, cloudflare)
    assert out == "notify: no browser gets notifications: nothing to send\n"
    assert outputs == "send=false\n"
    [body] = cloudflare.posted
    sql = json.loads(body)["sql"]
    # It stops at the first browser: a count reads them all, at every run.
    assert sql.startswith("SELECT EXISTS (SELECT 1 FROM push_subscriptions")
    assert "COUNT(" not in sql
    # The same question as the sender's: on the API's own tables, only browsers of accounts
    # that are not disabled whose sign-in lasts.
    db = sqlite3.connect(":memory:")
    for path in sorted((REPO_ROOT / "api" / "migrations").glob("*.sql")):
        db.executescript(path.read_text(encoding="utf-8"))
    for user, disabled, until in (("u1", 0, 10**15), ("u2", 0, 1), ("u3", 1, 10**15)):
        db.execute(
            "INSERT INTO users (id, login, email, name, role, schools, disabled, created_at)"
            " VALUES (?, ?, ?, 'Pat Lee', 'user', '[]', ?, 1)",
            (user, f"{user}@example.com", f"{user}@example.com", disabled),
        )
        db.execute("INSERT INTO sessions VALUES (?, ?, 1, ?, 1)", (f"s-{user}", user, until))
        assert db.execute(sql).fetchall() == [(0 if user == "u1" else 1,)]
        db.execute(
            "INSERT INTO push_subscriptions (endpoint, user_id, session_hash, p256dh, auth,"
            " created_at) VALUES (?, ?, ?, 'p', 'a', 1)",
            (f"https://fcm.googleapis.com/{user}", user, f"s-{user}"),
        )
        assert db.execute(sql).fetchall() == [(1,)]
    db.execute("DELETE FROM push_subscriptions WHERE user_id = 'u1'")
    assert db.execute(sql).fetchall() == [(0,)], "one signed out, one disabled"


@needs_tools
@pytest.mark.parametrize(
    ("answers", "says"),
    [
        ({LIST: (200, '{"success": true, "result": []}')}, "the accounts database was not found"),
        (
            {
                LIST: FOUND,
                QUERY: (
                    400,
                    json.dumps({"success": False, "errors": [{"message": "no such table: x"}]}),
                ),
            },
            "the notification tables cannot be read yet (HTTP 400",
        ),
    ],
)
def test_dark_until_the_database_and_tables_are_there(
    tmp_path: Path, cloudflare: Cloudflare, answers: dict[str, tuple[int, str]], says: str
) -> None:
    cloudflare.answers = answers
    _code, out, outputs = run_count(tmp_path, cloudflare)
    assert says in out
    assert out.count("\n") == 1
    assert outputs == "send=false\n"


@needs_tools
@pytest.mark.parametrize(
    ("answers", "says"),
    [
        ({}, "the accounts database cannot be looked up (HTTP 404)"),
        ({LIST: (429, '{"success": false}')}, "the accounts database cannot be looked up"),
        ({LIST: FOUND, QUERY: (429, '{"success": false}')}, "cannot be read (HTTP 429)"),
        ({LIST: FOUND, QUERY: (200, "{}")}, "cannot be read (HTTP 200)"),
    ],
)
def test_a_database_that_refuses_is_a_warning(
    tmp_path: Path, cloudflare: Cloudflare, answers: dict[str, tuple[int, str]], says: str
) -> None:
    """As when the free plan's rows for the day are used up: nobody is told anything then."""
    cloudflare.answers = answers
    _code, out, outputs = run_count(tmp_path, cloudflare)
    assert out.startswith("::warning::notify: ")
    assert says in out
    assert out.count("\n") == 1
    assert outputs == "send=false\n"


@needs_tools
def test_browsers_to_send_to(tmp_path: Path, cloudflare: Cloudflare) -> None:
    cloudflare.answers = {LIST: FOUND, QUERY: count(1)}
    _code, out, outputs = run_count(tmp_path, cloudflare)
    assert out == "notify: there are browsers that get notifications\n"
    assert outputs == "send=true\n"


# --- the phones job (docs/notify.md, "iPhones") -------------------------------------------

SWITCHES = "/gh/repos/o/r/contents/pipeline/config/phones.yaml?ref=abc123"
OFF = (REPO_ROOT / "pipeline" / "config" / "phones.yaml").read_text(encoding="utf-8")
ON = OFF.replace('alerts: "off"', 'alerts: "on"')
CARD_ON = OFF.replace('card: "off"', 'card: "on"')
APNS = ("APNS_KEY_ID", "APNS_KEY_P8", "APNS_TEAM_ID")


def phones_job() -> dict[str, object]:
    found = yaml.safe_load(LIVE.read_text(encoding="utf-8"))["jobs"]["phones"]
    assert isinstance(found, dict)
    return found


def test_the_phones_job_holds_nothing_else_back() -> None:
    jobs = yaml.safe_load(LIVE.read_text(encoding="utf-8"))["jobs"]
    job = phones_job()
    assert job["needs"] == ["check", "publish", "watch"]
    assert job["if"] == f"{notify_job()['if']} && needs.watch.outputs.phones == 'on'"
    assert job["continue-on-error"] is True, "a problem with Apple never fails the run"
    assert job["timeout-minutes"] == 4
    assert job["permissions"] == notify_job()["permissions"]
    assert "environment" not in job
    for name, other in jobs.items():
        needs = other.get("needs", [])
        assert "phones" not in needs, f"{name} waits for the phones"
        assert name == "phones" or "watch" not in needs, f"{name} waits for the switches"
        if name != "phones":
            assert "APNS" not in json.dumps(other), name


def test_only_the_sending_step_gets_apples_key() -> None:
    text = json.dumps(phones_job())
    assert "SNOWLIGHT_LIVE_TOKEN" not in text
    assert "APPLE_TEAM_ID" not in text
    assert "APP_STORE" not in text
    job = phones_job()
    assert "env" not in job
    steps = job["steps"]
    assert isinstance(steps, list)
    first, *rest = steps
    assert first["id"] == "count"
    for step in rest:
        assert step["if"] == "steps.count.outputs.send == 'true'"
    # The first step learns whether the three are there, never what they hold.
    present = " && ".join(f"secrets.{name} != ''" for name in APNS)
    assert first["env"]["APNS_KEY"] == f"${{{{ {present} }}}}"
    assert "APNS" not in json.dumps(rest[:-1])
    last = rest[-1]
    assert last["run"] == "uv run --no-sync python -m snowlight.notify.phones"
    assert (last["timeout-minutes"], last["continue-on-error"]) == (3, True)
    for name in APNS:
        assert last["env"][name] == f"${{{{ secrets.{name} }}}}"
    assert [step["run"] for step in rest if "uv sync" in step.get("run", "")] == [
        "uv sync --locked --no-dev --extra push"
    ], "HTTP/2 for this job alone"
    assert "--extra push" not in json.dumps(notify_job())
    for workflow in (REPO_ROOT / ".github" / "workflows").glob("*.yml"):
        if workflow != LIVE:
            assert "APNS_" not in workflow.read_text(encoding="utf-8"), workflow.name


def run_switches(tmp_path: Path, stub: Cloudflare) -> tuple[str, str]:
    """The watch job's last step, which says whether the phones job is wanted."""
    watch = yaml.safe_load(LIVE.read_text(encoding="utf-8"))["jobs"]["watch"]
    assert watch["continue-on-error"] is True
    assert watch["outputs"] == {"phones": "${{ steps.phones.outputs.phones }}"}
    step = watch["steps"][-1]
    assert (step["id"], step["if"], step["timeout-minutes"]) == ("phones", "always()", 1)
    outputs = tmp_path / "outputs"
    outputs.write_text("", encoding="utf-8")
    done = subprocess.run(  # noqa: S603 - the workflow's own script, in a temporary folder
        ["bash", "-e", "-c", str(step["run"])],  # noqa: S607 - bash from PATH
        cwd=tmp_path,
        env={
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": str(tmp_path),
            "NO_PROXY": "*",
            "GITHUB_OUTPUT": str(outputs),
            "GITHUB_API_URL": f"{stub.url}/gh",
            "GITHUB_REPOSITORY": "o/r",
            "GITHUB_SHA": "abc123",
            "GH_TOKEN": "cf-token",
        },
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    out = done.stdout + done.stderr
    assert out.count("\n") == 1, "one line"
    return out, outputs.read_text(encoding="utf-8")


@needs_tools
@pytest.mark.parametrize(
    ("answer", "says", "wanted"),
    [
        ((200, OFF), "phones: both switches are off: nothing to send\n", "off"),
        ((200, "alerts: on\ncard: true\n"), "phones: both switches are off", "off"),
        ((200, '# alerts: "on"\n'), "phones: both switches are off", "off"),
        ((200, ""), "phones: both switches are off", "off"),
        ((200, ON), "phones: switched on\n", "on"),
        ((200, CARD_ON), "phones: switched on\n", "on"),
        ((404, ""), "::warning::phones: the switches cannot be read (HTTP 404)", "off"),
        ((503, ""), "::warning::phones: the switches cannot be read (HTTP 503)", "off"),
    ],
)
def test_no_machine_is_asked_for_while_both_switches_are_off(
    tmp_path: Path, cloudflare: Cloudflare, answer: tuple[int, str], says: str, wanted: str
) -> None:
    assert ON != OFF != CARD_ON
    cloudflare.answers = {SWITCHES: answer}
    out, outputs = run_switches(tmp_path, cloudflare)
    assert out.startswith(says)
    assert outputs == f"phones={wanted}\n"


@needs_tools
def test_github_that_does_not_answer_asks_for_no_machine(tmp_path: Path) -> None:
    out, outputs = run_switches(tmp_path, Cloudflare(url="http://127.0.0.1:9"))
    assert out.startswith("::warning::phones: the switches cannot be read (HTTP 000)")
    assert outputs == "phones=off\n"


@pytest.fixture
def host(cloudflare: Cloudflare) -> Cloudflare:
    cloudflare.answers = {LIST: FOUND, QUERY: count(1)}
    return cloudflare


def run_phones(tmp_path: Path, stub: Cloudflare, **env: str) -> tuple[str, str]:
    steps = phones_job()["steps"]
    assert isinstance(steps, list)
    outputs = tmp_path / "outputs"
    outputs.write_text("", encoding="utf-8")
    done = subprocess.run(  # noqa: S603 - the workflow's own script, in a temporary folder
        ["bash", "-e", "-c", str(steps[0]["run"])],  # noqa: S607 - bash from PATH
        cwd=tmp_path,
        env={
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": str(tmp_path),
            "NO_PROXY": "*",
            "GITHUB_OUTPUT": str(outputs),
            "CLOUDFLARE_API_URL": f"{stub.url}/cf",
            "CLOUDFLARE_API_TOKEN": "cf-token",
            "CLOUDFLARE_ACCOUNT_ID": "acct",
            "APNS_KEY": "true",
            **env,
        },
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    out = done.stdout + done.stderr
    assert out.count("\n") == 1, "one line"
    return out, outputs.read_text(encoding="utf-8")


@needs_tools
@pytest.mark.parametrize(
    ("env", "answers", "says"),
    [
        ({"APNS_KEY": "false"}, {}, "phones: no key for Apple's push service"),
        ({"CLOUDFLARE_API_TOKEN": ""}, {}, "phones: no Cloudflare secrets"),
        ({"CLOUDFLARE_ACCOUNT_ID": ""}, {}, "phones: no Cloudflare secrets"),
        (
            {},
            {LIST: (200, '{"success": true, "result": []}')},
            "phones: the accounts database was not found",
        ),
        ({}, {LIST: (500, "")}, "::warning::phones: the accounts database cannot be looked up"),
        (
            {},
            {QUERY: (400, '{"success": false, "errors": [{"message": "no such table: phones"}]}')},
            "phones: the tables for phones are not there yet (HTTP 400",
        ),
        ({}, {QUERY: (429, "")}, "::warning::phones: the tables for phones cannot be read"),
        ({}, {QUERY: count(0)}, "phones: no phone gets alerts: nothing to send"),
    ],
)
def test_the_phones_job_stops_before_any_setup(
    tmp_path: Path,
    host: Cloudflare,
    env: dict[str, str],
    answers: dict[str, tuple[int, str]],
    says: str,
) -> None:
    host.answers |= answers
    out, outputs = run_phones(tmp_path, host, **env)
    assert out.startswith(says)
    assert outputs == "send=false\n"
    if QUERY not in answers:
        assert host.posted == []


@needs_tools
def test_one_phone_or_a_channel_left_over_is_enough(tmp_path: Path, host: Cloudflare) -> None:
    out, outputs = run_phones(tmp_path, host)
    assert out == "phones: there are phones to send to\n"
    assert outputs == "send=true\n"
    [body] = host.posted
    asked = json.loads(body)
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE phones (id TEXT PRIMARY KEY)")
    db.execute("CREATE TABLE phone_state (name TEXT PRIMARY KEY, value TEXT NOT NULL)")

    def n() -> int:
        named = {str(i + 1): value for i, value in enumerate(asked["params"])}
        [(found,)] = db.execute(asked["sql"], named).fetchall()
        assert isinstance(found, int)
        return found

    assert n() == 0
    db.execute("""INSERT INTO phone_state VALUES ('seen', '{"channel":"x"}')""")
    db.execute("""INSERT INTO phone_state VALUES ('card', '{"units":{"d1":{"channel":null}}}')""")
    assert n() == 0
    db.execute("""UPDATE phone_state SET value = '{"units":{"d1":{"channel":"x"}}}'""")
    assert n() == 1
    db.execute("DELETE FROM phone_state")
    db.execute("INSERT INTO phones VALUES ('p1')")
    assert n() == 1
