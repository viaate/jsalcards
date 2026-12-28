"""``snowlight notify status`` (live-ingest.yml) and the chance notifier (predict.yml).

Both fail dark and stay quiet:

* no ``CLOUDFLARE_API_TOKEN`` or ``CLOUDFLARE_ACCOUNT_ID``: one line, nothing sent, exit 0;
* the notification tables are not there yet, no browser gets notifications, or no VAPID key
  pair yet: one line, exit 0;
* the closings file is missing, stale, for another directory, blanked or does not read: no
  status is sent, and no chance either (a school may have closed), exit 0;
* the database cannot be read or written, or anything else goes wrong: one warning line
  (the error's type and, for the database, its HTTP status; never a value), exit 0.

A notification problem never turns live-ingest.yml red and never stops the predictions
loop, which only warns too.
"""

import argparse
import os
import sys
from collections.abc import Callable, Collection, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Final

import httpx

from snowlight.live.publishers import HostRefusedError, PublishError
from snowlight.notify import store
from snowlight.notify.d1 import D1, RETRY_PAUSE, D1Error, NoTablesError, Secrets
from snowlight.notify.deliver import Clock, Report, Sender, deliver
from snowlight.notify.rules import (
    Account,
    Push,
    School,
    SentKey,
    Settings,
    Shown,
    chance_pushes,
    status_pushes,
)
from snowlight.notify.sources import (
    emptied,
    fresh,
    open_days,
    outlooks,
    status_days,
    status_facts,
    statuses,
    why_not_known,
)
from snowlight.schemas.live import ClosingsFile, OpensFile

if TYPE_CHECKING:
    from snowlight.live.cli import LiveConfig
    from snowlight.live.overrides import DeployedSchools
    from snowlight.predict.serve import DeployedDirectory
    from snowlight.schemas.predictions import PredictionsFile

type Env = Mapping[str, str]

LIVE_ROOT: Final = "v1"
"""The prefix the site reads (``LIVE_PUBLISH`` on)."""
CLOSINGS: Final = f"{LIVE_ROOT}/live/closings.json"
OPENS: Final = f"{LIVE_ROOT}/live/opens.json"
SENT_DAYS: Final = 2
"""The log is read from this many UTC days back (every school's today is within them)."""
FULL_ROWS_A_DAY: Final = 600_000
"""What each of the two senders may spend a day on reading every account, of the 5 million rows
D1's free plan reads a day (the accounts API needs its share): a full read comes round as
often as that allows, at every pass while there are few accounts (:func:`full_pause`)."""
FULL_AT_LEAST: Final = timedelta(hours=1)
"""And never less often than this: whoever saved a school, turned notifications on or changed
a setting since is found then, if nothing else led to them sooner."""

CHANCE_AT_LEAST: Final = timedelta(minutes=25)
"""The chance loop's own: under its half hour between passes, so whoever signs up or saves a
school in the last hour before their quiet hours still hears of tomorrow that evening."""


def full_pause(rows: int) -> timedelta:
    """How long after a read of every account that cost ``rows`` the next one is due."""
    return min(FULL_AT_LEAST, timedelta(days=rows / FULL_ROWS_A_DAY))


def _say(line: str) -> None:
    sys.stdout.write(f"{line}\n")


def _skip(why: str) -> int:
    """A status pass that sends nothing: one line, exit 0 (a status is never sent from a
    file that is not current)."""
    _say(f"notify: {why}: no status is sent")
    return 0


def _warn(error: Exception) -> int:
    """A pass that could not finish: one warning line for the Actions log, exit 0 (what it
    did not send or log is due again at the next pass)."""
    sys.stdout.write(f"::warning::notify: the pass stopped: {_what(error)}\n")
    return 0


def _what(error: Exception) -> str:
    """An error as the log may show it: a D1Error's own message names only the HTTP status;
    anything else only its type (its message could hold an address or a key)."""
    return str(error) if isinstance(error, D1Error) else type(error).__name__


def _unread(error: Exception) -> str:
    """Why a public file did not read, as the log may show it: the HTTP status with GitHub's
    reason (a fixed code), or the error's type. The live host's reader wraps what went wrong in
    an error of its own, so that one is looked into. Its text is not used: it can hold counts, a
    time and a request id, which are new at every ask, and a cause is said once."""
    if isinstance(error, HostRefusedError):
        return f"HTTP {error.refusal.status}, {error.refusal.reason}"
    if isinstance(error, PublishError) and error.__cause__ is not None:
        return type(error.__cause__).__name__
    return type(error).__name__


def public_file(
    client: httpx.Client, repository: str, path: str, env: Env
) -> bytes | None:  # pragma: no cover - GitHub's API
    """A file of the live repository through GitHub's API (never the CDN, whose copy can be
    10 minutes old): its bytes, or ``None`` when it is not there.

    Raises:
        httpx.HTTPError: it could not be read.
    """
    api = env.get("GITHUB_API_URL") or "https://api.github.com"
    headers = {"Accept": "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token := env.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    response = client.get(f"{api}/repos/{repository}/contents/{path}", headers=headers)
    if response.status_code == httpx.codes.NOT_FOUND:
        return None
    response.raise_for_status()
    return response.content


ANSWER_SECONDS: Final = 30.0
"""The most one whole answer may take a sending pass (a push service, the database, one of our own
files of under 5 MB): as long as a silent one was waited for already."""


def make_client() -> httpx.Client:  # pragma: no cover - a real network client
    from snowlight.live.cli import make_client as live_client  # noqa: PLC0415

    return live_client(ANSWER_SECONDS)


def make_schools(config: "LiveConfig", env: Env) -> "DeployedSchools":  # pragma: no cover
    from snowlight.live.cli import make_schools as live_schools  # noqa: PLC0415

    return live_schools(config, env)


def read_files(
    config: "LiveConfig", env: Env, client: httpx.Client
) -> tuple[bytes | None, bytes | None]:  # pragma: no cover - GitHub's API
    repository = str(config.host.get("repository", ""))
    return (
        public_file(client, repository, CLOSINGS, env),
        public_file(client, repository, OPENS, env),
    )


@dataclass(slots=True)
class World:
    """The parts that touch the world; tests replace them."""

    env: Callable[[], Env] = field(default=lambda: dict(os.environ))
    client: Callable[[], httpx.Client] = make_client
    files: Callable[["LiveConfig", Env, httpx.Client], tuple[bytes | None, bytes | None]] = (
        read_files
    )
    schools: Callable[["LiveConfig", Env], "DeployedSchools"] = make_schools
    clock: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    pause: float = RETRY_PAUSE
    loopback: bool = False
    deadline: Callable[[], Clock] = Clock


WORLD = World()


@dataclass(frozen=True, slots=True)
class Ready:
    """A database with browsers to send to, and the key to sign with."""

    db: D1
    sender: Sender
    seen: store.Seen | None
    """What the last status pass that finished had seen."""


def _ready(
    client: httpx.Client, secrets: Secrets, pause: float, loopback: bool, now: datetime
) -> Ready | str:
    """The database and the key, or the line that says why nothing is sent.

    Raises:
        D1Error: the database could not be read.
    """
    now_ms = int(now.timestamp() * 1000)
    try:
        db = D1.find(client, secrets, pause=pause)
        found = store.anyone(db, now_ms)
    except NoTablesError:
        return "the notification tables are not there yet (api.yml applies 0004_notify.sql)"
    if not found:
        return "no browser gets notifications"
    vapid, seen = store.read_vapid_and_seen(db)
    if vapid is None:
        return "no VAPID key pair yet (api.yml makes it)"
    return Ready(db, Sender(client, vapid, loopback), seen)


def run_status(args: argparse.Namespace, world: World | None = None) -> int:
    """Status pushes from the published closings file. Always exit 0: a pass that could not
    finish says so in one warning line."""
    world = world or WORLD
    env = world.env()
    secrets = Secrets.from_env(env)
    if secrets is None:
        _say("notify: no Cloudflare secrets: nothing to send")
        return 0
    try:
        return _status_run(args, world, env, secrets)
    except Exception as error:
        return _warn(error)


def _status_run(args: argparse.Namespace, world: World, env: Env, secrets: Secrets) -> int:
    with world.client() as client:
        ready = _ready(client, secrets, world.pause, world.loopback, world.clock())
        if isinstance(ready, str):
            _say(f"notify: {ready}: nothing to send")
            return 0
        return _status_pass(args, world, env, client, ready)


def _status_pass(  # noqa: PLR0911 - one pass's parts and its skips
    args: argparse.Namespace,
    world: World,
    env: Env,
    client: httpx.Client,
    ready: Ready,
) -> int:
    from snowlight.live.cli import LiveConfig  # noqa: PLC0415 - the status pass only

    now = world.clock()
    try:
        config = LiveConfig.load(args.config)
        closings_bytes, opens_bytes = world.files(config, env, client)
    except Exception as error:
        return _skip(f"the closings file could not be read ({type(error).__name__})")
    if closings_bytes is None:
        return _skip("no closings file")
    try:
        closings = ClosingsFile.from_json_bytes(closings_bytes)
    except ValueError:
        return _skip("the closings file does not validate")
    if not fresh(closings.generated_at, now):
        age = int((now - closings.generated_at).total_seconds() // 60)
        return _skip(f"the closings file is {age} min old")
    try:
        schools = world.schools(config, env)
    except Exception as error:
        return _skip(f"the deployed directory could not be read ({type(error).__name__})")
    if closings.directory != schools.stamp:
        return _skip("the closings file is for another directory")
    opens = None
    if opens_bytes is not None:
        try:
            found: OpensFile | None = OpensFile.from_json_bytes(opens_bytes)
        except ValueError:
            found = None
        if (
            found is not None
            and found.directory == schools.stamp
            and found.generated_at == closings.generated_at
        ):
            opens = found
    ids = schools.school_ids
    index = {school: position for position, school in enumerate(ids)}
    shown = statuses(closings, ids, index)
    open_on = open_days(opens, ids, index)
    named = {index[school] for school in (*shown, *(school for school, _day in open_on))}
    own = {place: zone for place in named if (zone := schools.zone_of(place)) is not None}
    borrowed = schools.borrowed_zones(named - own.keys())
    zones = {ids[place]: zone for place, zone in (*own.items(), *borrowed.items())}
    _status_send(ready, shown, open_on, zones, now, world.deadline())
    return 0


def _status_send(  # noqa: PLR0913, PLR0917 - the files as read, and when
    ready: Ready,
    shown: Mapping[str, Mapping[date, Shown]],
    open_on: frozenset[tuple[str, date]],
    zones: Mapping[str, str],
    now: datetime,
    deadline: Clock,
) -> None:
    """Sends what is due. It reads only the accounts that saved a school with something new
    since the last pass that finished, or with a push left over from it, and none when nothing
    is; every account comes round at :func:`full_pause`. What this pass saw is kept last. Before
    the first send, the schools it will send for are added to what the pass before kept: if this
    one stops halfway, the next looks at them again, even if the map is back to what it was."""
    db, unix = ready.db, int(now.timestamp())
    facts = status_facts(shown, open_on, zones, now)
    seen = ready.seen
    full = seen is None or not 0 <= unix - seen.full_at < full_pause(seen.full_rows).total_seconds()
    if seen is None or full:
        schools = {fact.split(" ", 1)[0] for fact in facts}
    else:
        schools = {fact.split(" ", 1)[0] for fact in facts - seen.facts} | seen.again
        if not schools:
            _say("notify status: nothing new since the last pass")
            return
    before = db.rows_read
    saved = {user: ids for user, ids in store.read_saved(db).items() if ids & schools}
    sent = store.read_sent_of(db, saved, now.date() - timedelta(days=SENT_DAYS))
    # First who has a school the log says they were not told of, then only those accounts.
    untold = status_pushes(
        (
            Account(user, tuple(School(school, "") for school in ids), Settings(), ())
            for user, ids in saved.items()
        ),
        shown,
        open_on,
        zones,
        sent,
        now,
    )
    users = {push.user_id for push in untold}
    accounts = store.read_accounts(db, int(now.timestamp() * 1000), users)
    rows = db.rows_read - before
    pushes = status_pushes(accounts, shown, open_on, zones, sent, now)
    if pushes:
        before_it = seen or store.Seen(frozenset(), frozenset(), 0, 0)
        going = before_it.again | {push.school.id for push in pushes}
        store.write_seen(db, replace(before_it, again=going))
    report = deliver(db, pushes, accounts, ready.sender, now, deadline)
    store.prune_sent(db, now.date() - timedelta(days=store.KEEP_DAYS))
    kept = store.Seen(
        facts=facts,
        again=frozenset(report.left),
        full_at=unix if seen is None or full else seen.full_at,
        full_rows=rows if seen is None or full else seen.full_rows,
    )
    store.write_seen(db, kept)
    warning = "::warning::" if report.errors else ""
    _say(f"{warning}notify status: {report.line()}; {db.rows_read} database rows read")


@dataclass(slots=True)
class Kept:
    """The accounts and their log as the predictions loop keeps them between full reads: in
    this process's memory only (they hold push keys)."""

    accounts: dict[str, Account]
    sent: dict[SentKey, str]
    """Without the status rows: the status job writes and lifts those meanwhile, so they are
    read again for whoever seems due."""
    until: datetime


EMPTIED = "the live files were blanked, or are from a run that reads no list"
"""How the log says that the closings hold no list's rows (:func:`emptied`)."""


@dataclass(slots=True)
class ChanceNotifier:
    """Chance and night-before pushes after each predictions pass (``predict run``), from
    the file the pass made (the one the site shows) and the public closings file (a
    school-day that shows a status gets no chance push, and nobody gets one while that file
    cannot say which do)."""

    secrets: Secrets
    client: httpx.Client
    closings: Callable[[], bytes | None]
    season: Callable[[], bytes | None]
    """The season file beside it, which says whether a list is in them (:func:`emptied`): as
    the publish left it that the last :attr:`closings` came from."""
    parse: Callable[[bytes], ClosingsFile] = ClosingsFile.from_json_bytes
    """How the closings bytes are read: strictly unless the chance job hands its own reader
    (:func:`snowlight.predict.host_files.closings`, which drops keys this code does not know;
    this package imports nothing of predict)."""
    pause: float = RETRY_PAUSE
    loopback: bool = False
    deadline: Callable[[], Clock] = Clock
    _kept: Kept | None = field(init=False, default=None)
    _held: str | None = field(init=False, default=None)
    """Why the last pass sent nothing: how the closings file was (``None``: they were known)."""

    def _hold(self, why: str) -> str:
        """The line of a pass that sends nothing because the closings are not known: said when
        it starts and whenever its cause changes, else empty."""
        before, self._held = self._held, why
        if why == before:
            return ""
        return f"::warning::notify chance: nothing is sent while the closings are not known: {why}"

    def _emptied(self, shown: ClosingsFile) -> str | None:
        """Why a closings file that reads still says nothing (``None``: it does): no list is in
        the live files, or the season file, the one that tells, did not read. A school that a list
        closed (no manual row) is in no blanked file, so then the season file is not asked: it
        can stay empty for a day after the reader filled the closings again (docs/live.md)."""
        if any(not row.manual for row in shown.closings()):
            return None
        try:
            return EMPTIED if emptied(self.season()) else None
        except Exception as error:
            return (
                "the season file, which says whether the live files were blanked, "
                f"did not read ({_unread(error)})"
            )

    def __call__(
        self, file: "PredictionsFile", directory: "DeployedDirectory", now: datetime
    ) -> str:
        """One pass: the line it says (counts only; empty: nothing new to say). Who is due is
        worked out on the accounts kept from the last full read; those due are read again before
        anything is sent, so a browser that logged out since gets nothing.

        While the closings are not known, a pass reads no account, sends nothing and logs
        nothing: any school may have closed since. The next pass asks for the file again, and
        what is still due then goes out.

        Raises:
            D1Error: the database could not be read or written.
        """
        from snowlight.directory.points import NO_DISTRICT  # noqa: PLC0415

        ready = _ready(self.client, self.secrets, self.pause, self.loopback, now)
        if isinstance(ready, str):
            return f"notify: {ready}: nothing to send"
        ids = directory.school_ids
        if ids is None or file.directory != directory.stamp:
            return "notify: the pass names no school ids for its directory: nothing to send"
        district_of = [
            None if int(value) == NO_DISTRICT else int(value)
            for value in directory.points.district.tolist()
        ]
        shown, unknown = None, None
        try:
            data = self.closings()
            shown = None if data is None else self.parse(data)
            unknown = why_not_known(shown, directory.stamp, now)
        except Exception as error:
            unknown = f"did not read ({_unread(error)})"
        # The season file is asked for last: where a host cannot give both as one publish left
        # them (publishers.one_publish), a blank that comes between the two is seen.
        why = (
            self._emptied(shown)
            if shown is not None and unknown is None
            else f"the closings file {unknown}"
        )
        if why is not None:
            return self._hold(why)

        def due(accounts: Collection[Account], sent: Mapping[SentKey, str]) -> list[Push]:
            wanted = {school.id for account in accounts for school in account.schools}
            return chance_pushes(
                accounts,
                outlooks(file, ids, district_of, wanted),
                status_days(shown, directory.stamp, ids, wanted, now),
                sent,
                now,
            )

        db, now_ms = ready.db, int(now.timestamp() * 1000)
        # Every school's tomorrow is the UTC date or later.
        since = now.date()
        # A pass that raises leaves nothing kept, so the next one reads every account.
        kept, self._kept = self._kept, None
        full = kept is None or now >= kept.until
        if kept is None or full:
            before = db.rows_read
            everyone = {account.user_id: account for account in store.read_accounts(db, now_ms)}
            log = store.read_sent(db, since)
            pause = min(CHANCE_AT_LEAST, full_pause(db.rows_read - before))
            kept = Kept(everyone, log, now + pause)
        pushes = due(kept.accounts.values(), kept.sent)
        if pushes and not full:
            users = {push.user_id for push in pushes}
            accounts = store.read_accounts(db, now_ms, users)
            for user in users:
                del kept.accounts[user]
            kept.accounts |= {account.user_id: account for account in accounts}
            saved = {a.user_id: [school.id for school in a.schools] for a in accounts}
            kept.sent |= store.read_sent_of(db, saved, since, chance=True)
            pushes = due(accounts, kept.sent)
        report: Report = deliver(
            db, pushes, kept.accounts.values(), ready.sender, now, self.deadline()
        )
        if pushes:
            store.prune_sent(db, now.date() - timedelta(days=store.KEEP_DAYS))
        kept.sent |= {record.key: record.value for record in report.logged}
        kept.sent = {key: value for key, value in kept.sent.items() if key.kind != "status"}
        self._kept = kept
        warning = "::warning::" if report.errors else ""
        again = "" if self._held is None else "; the closings are known again"
        self._held = None
        said = f"{warning}notify chance: {report.line()}"
        return f"{said}; {db.rows_read} database rows read{again}"


def chance_notifier(
    env: Env,
    client: httpx.Client,
    closings: Callable[[], bytes | None],
    season: Callable[[], bytes | None],
    parse: Callable[[bytes], ClosingsFile] = ClosingsFile.from_json_bytes,
) -> ChanceNotifier | None:
    """The predictions loop's notifier, or ``None`` without the Cloudflare secrets. ``parse``
    reads the closings bytes (:attr:`ChanceNotifier.parse`)."""
    secrets = Secrets.from_env(env)
    if secrets is None:
        return None
    return ChanceNotifier(
        secrets=secrets, client=client, closings=closings, season=season, parse=parse
    )


def register(subparsers: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``notify`` and its action on ``subparsers``."""
    from snowlight.live.cli import DEFAULT_CONFIG  # noqa: PLC0415

    notify = subparsers.add_parser(
        "notify",
        help="web push notifications for saved schools",
        description="Send the notifications that are due.",
    )
    actions = notify.add_subparsers(dest="notify_action", metavar="ACTION", required=True)
    status = actions.add_parser(
        "status", help="status pushes from the published closings file (live-ingest.yml)"
    )
    status.add_argument("--config", type=Path, default=DEFAULT_CONFIG, help="live.yaml")
    status.set_defaults(handler=run_status)
    from snowlight.notify import flights  # noqa: PLC0415

    flights.register(actions)
