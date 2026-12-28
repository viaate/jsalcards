"""The admin's statuses in every reader pass (S8-E section 3). SYNTHETIC world, host and API.

* each pass applies them on top of the lists (``with_overrides``), in ``shadow`` as in ``on``;
* an API error refuses the pass, so nothing is dropped on a blip; no API means none;
* a pass refused by health (G12b) or the spike hold (G12e) alone, when they changed since
  the last upload, publishes the last published list rows unchanged with the new statuses,
  under ``generated_at`` = the last published + 1 s (a status set after that has no
  "Posted" time); unchanged statuses wait for the gate;
* a file that holds the admin's statuses alone (a run that reads no list; or one of them set
  after a blank) says so in the season file beside it, as a blank does;
* an API that cannot be read for longer than a blip no longer holds the lists back: from the
  third such pass in a row the statuses are its last good answer
  (:class:`~snowlight.live.cli.ReaderOverrides`), each inside its own expiry, and one the admin
  deleted never comes back, in the same run or the next;
* :class:`~snowlight.live.overrides.ApiRoot` follows live-ingest.yml's check job, and
  :func:`~snowlight.live.overrides.fetch_live` asks a 404, a 5xx or no answer again once.
"""

import shutil
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from live.test_cli import MORNING, Rig, make_rig
from live.test_edition import OWN, Source
from live.test_publish import Host
from live.test_rehearse import _schools
from live.world import ALPHA, ALPHA_CHARTER
from snowlight.live.cli import ReaderOverrides, reader_overrides
from snowlight.live.edition import EditionWatch
from snowlight.live.ingest import Ingest, SourceRead
from snowlight.live.ledger import Outcome
from snowlight.live.merge import AdminStatus
from snowlight.live.overrides import ApiRoot, OverridesError, fetch_live
from snowlight.live.publish import ADMIN_ONLY, CLOSINGS, Exit, LivePublisher, Mode
from snowlight.live.season import LEDGER, SEASON
from snowlight.notify.sources import emptied
from snowlight.schemas.live import ClosingsFile
from snowlight.schemas.vocab import Status

DAY = date(2026, 11, 17)
NEXT_DAY = datetime(2026, 11, 18, 20, 0, tzinfo=UTC)
"""When that day is over everywhere."""


def _admin(rig: Rig, index: int, at: datetime, status: Status = Status.CLOSED) -> AdminStatus:
    nces = next(nces for nces, school in rig.world.dir.schools.items() if school.index == index)
    return AdminStatus(
        school=index,
        nces_id=nces,
        day=DAY,
        status=status,
        shift_minutes=None,
        clock_minute=None,
        set_at=at,
        level="school",
        key=f"synthetic-{index}-{status.name}",
    )


def _ingest(
    rig: Rig,
    host: Host,
    tmp: Path,
    mode: Mode,
    overrides: Callable[[datetime], Sequence[AdminStatus]],
) -> Ingest:
    publisher = LivePublisher(
        host=host,
        directory=rig.world.dir,
        state_dir=tmp / f"state-{mode.value}",
        internal_dir=tmp / "i",
        mode=mode,
    )
    return Ingest(
        ledger=rig.world.ledger,
        resolver=rig.world.resolver(),
        stations=rig.world.stations,
        publisher=publisher,
        watch=EditionWatch(own=OWN, source=Source([OWN])),
        internal_dir=tmp / "i",
        overrides=overrides,
    )


def _file(host: Host, prefix: str) -> ClosingsFile:
    return ClosingsFile.from_json_bytes((host.root / prefix / CLOSINGS).read_bytes())


def _reads(rig: Rig, at: datetime, outcome: Outcome = Outcome.OK) -> list[SourceRead]:
    return [replace(read, fetched_at=at, outcome=outcome) for read in rig.reads]


@pytest.mark.parametrize(("mode", "prefix"), [(Mode.SHADOW, "v1-shadow"), (Mode.ON, "v1")])
def test_each_pass_applies_the_admins_statuses(mode: Mode, prefix: str, tmp_path: Path) -> None:
    rig = make_rig()
    host = Host(tmp_path / "host")
    admin = _admin(rig, 3, MORNING - timedelta(minutes=30))
    ingest = _ingest(rig, host, tmp_path, mode, lambda _now: [admin])
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    found = {(row.school, row.status, row.manual) for row in _file(host, prefix).closings()}
    assert (3, Status.CLOSED, True) in found
    assert (0, Status.CLOSED, False) in found  # the lists' own row stands beside it


def test_an_api_error_refuses_the_pass_and_no_api_means_none(tmp_path: Path) -> None:
    rig = make_rig()
    host = Host(tmp_path / "host")

    def broken(_now: datetime) -> Sequence[AdminStatus]:
        raise OverridesError("GET v1/overrides: HTTP 503", answered=True, status=503)

    ingest = _ingest(rig, host, tmp_path, Mode.SHADOW, broken)
    report = ingest.run_pass(rig.reads, MORNING)
    assert (report.exit, report.refusals) == (Exit.REFUSED, ("overrides",))
    assert not (host.root / "v1-shadow" / CLOSINGS).exists()
    quiet = _ingest(rig, host, tmp_path, Mode.SHADOW, lambda _now: ())
    assert quiet.run_pass(rig.reads, MORNING + timedelta(minutes=5)).exit is Exit.OK


def test_the_admin_does_not_wait_for_the_health_gate(tmp_path: Path) -> None:
    rig = make_rig()
    host = Host(tmp_path / "host")
    statuses: list[AdminStatus] = []
    ingest = _ingest(rig, host, tmp_path, Mode.SHADOW, lambda _now: list(statuses))
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    first = _file(host, "v1-shadow")
    # the lists go unhealthy (every read errs) and the admin sets a status
    later = MORNING + timedelta(minutes=20)
    statuses.append(_admin(rig, 3, later - timedelta(minutes=10)))
    report = ingest.run_pass(_reads(rig, later, Outcome.ERROR), later)
    assert report.refusals == ("health",)
    assert report.uploaded
    shown = _file(host, "v1-shadow")
    assert shown.generated_at == first.generated_at + timedelta(seconds=1)  # the list's age
    lists = {(row.school, row.status) for row in first.closings()}
    assert {(row.school, row.status) for row in shown.closings() if not row.manual} == lists
    manual = [row for row in shown.closings() if row.manual]
    assert [(row.school, row.status) for row in manual] == [(3, Status.CLOSED)]
    assert manual[0].announced_at is None  # set after the file's moment: no "Posted" time
    # the same statuses on the next unhealthy pass wait for the gate
    again = ingest.run_pass(
        _reads(rig, later + timedelta(minutes=5), Outcome.ERROR), later + timedelta(minutes=5)
    )
    assert (again.exit, again.uploaded) == (Exit.REFUSED, ())
    assert {"health", "spike_hold"} == ADMIN_ONLY


@pytest.mark.parametrize(
    ("last", "shown"),
    [
        (datetime(2026, 11, 18, 4, 55, tzinfo=UTC), [18, 19]),
        (datetime(2026, 11, 18, 3, 55, tzinfo=UTC), [18]),
    ],
)
def test_the_admin_does_not_wait_for_the_health_gate_across_midnight(
    last: datetime, shown: list[int], tmp_path: Path
) -> None:
    """The lists' last file is from before the school's midnight, and the admin sets the new
    today and tomorrow while the lists are unhealthy. The file keeps the lists' age, so it
    holds what it can say: no list row of the day that ended beside the new tomorrow, and no
    day that is not yet tomorrow anywhere at that age."""
    rig = make_rig()
    host = Host(tmp_path / "host")
    statuses: list[AdminStatus] = []
    ingest = _ingest(rig, host, tmp_path, Mode.SHADOW, lambda _now: list(statuses))
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    assert ingest.run_pass(_reads(rig, last), last).exit is Exit.OK
    lists = {(row.school, row.day.day) for row in _file(host, "v1-shadow").closings()}
    assert (0, 17) in lists  # closed that day, by a list
    later = datetime(2026, 11, 18, 6, 10, tzinfo=UTC)  # 12:10 AM at the school
    set_at = later - timedelta(minutes=5)
    statuses.extend(
        replace(_admin(rig, 0, set_at), day=DAY + timedelta(days=ahead)) for ahead in (1, 2)
    )
    report = ingest.run_pass(_reads(rig, later, Outcome.ERROR), later)
    assert report.refusals == ("health",)
    assert report.uploaded
    manual = [row for row in _file(host, "v1-shadow").closings() if row.manual]
    assert [(row.school, row.day.day) for row in manual] == [(0, day) for day in shown]


# The admin's statuses alone -----------------------------------------------------------------


def _emptied(host: Host) -> bool:
    return emptied(host.read(f"v1-shadow/{SEASON}"))


def _a_storm_over(rig: Rig, host: Host, tmp: Path, statuses: list[AdminStatus]) -> Ingest:
    """A reader whose first day, a storm by the lists, is over: the season file counts it."""
    ingest = _ingest(rig, host, tmp, Mode.SHADOW, lambda _now: list(statuses))
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    assert ingest.run_pass(_reads(rig, NEXT_DAY), NEXT_DAY).exit is Exit.OK
    assert not _emptied(host)
    return ingest


def test_a_run_that_reads_no_list_says_so_in_the_season_file_until_the_lists_are_back(
    tmp_path: Path,
) -> None:
    """Its state could not be pulled, so it publishes the admin's statuses alone. Its closings
    are fresh and read like a quiet day's, and the season file beside them stayed as the lists
    left it: every school that a list had closed was sent a chance."""
    rig = make_rig()
    host = Host(tmp_path / "host")
    statuses: list[AdminStatus] = []
    _a_storm_over(rig, host, tmp_path, statuses)
    full = host.read(f"v1-shadow/{SEASON}")
    later = NEXT_DAY + timedelta(minutes=10)
    statuses.append(replace(_admin(rig, 3, NEXT_DAY), day=NEXT_DAY.date()))
    cold = _ingest(rig, host, tmp_path / "cold", Mode.SHADOW, lambda _now: list(statuses))
    assert cold.overrides_pass(later, always=True).exit is Exit.OK
    assert [(row.school, row.manual) for row in _file(host, "v1-shadow").closings()] == [(3, True)]
    assert _emptied(host)
    # that run counts nothing: its state is never pushed, and must not look like a season
    assert not (tmp_path / "cold" / "state-shadow" / LEDGER).exists()
    # the same file goes up once, not with each of its passes
    again = cold.overrides_pass(later + timedelta(minutes=5), always=True)
    assert f"v1-shadow/{CLOSINGS}" in again.uploaded
    assert f"v1-shadow/{SEASON}" not in again.uploaded
    # the successor pulls the state of the run before: its first upload has the lists
    back = later + timedelta(minutes=10)
    successor = _ingest(rig, host, tmp_path, Mode.SHADOW, lambda _now: list(statuses))
    assert successor.run_pass(_reads(rig, back), back).exit is Exit.OK
    assert host.read(f"v1-shadow/{SEASON}") == full


def test_the_admins_statuses_on_a_blanked_file_do_not_say_the_lists_are_back(
    tmp_path: Path,
) -> None:
    """After a blank, the lists stay unhealthy and the admin sets a status: it goes up alone,
    on no list row, and the season file stays the blank's until a pass with the lists."""
    rig = make_rig()
    host = Host(tmp_path / "host")
    statuses: list[AdminStatus] = []
    ingest = _a_storm_over(rig, host, tmp_path, statuses)
    full = host.read(f"v1-shadow/{SEASON}")
    ingest.publisher.blank(now=NEXT_DAY + timedelta(minutes=5), stamp=None)
    assert _emptied(host)
    later = NEXT_DAY + timedelta(minutes=10)
    statuses.append(replace(_admin(rig, 3, NEXT_DAY), day=NEXT_DAY.date()))
    report = ingest.run_pass(_reads(rig, later, Outcome.ERROR), later)
    assert (report.refusals, bool(report.uploaded)) == (("health",), True)
    assert [(row.school, row.manual) for row in _file(host, "v1-shadow").closings()] == [(3, True)]
    assert _emptied(host)
    back = later + timedelta(minutes=5)
    assert ingest.run_pass(_reads(rig, back), back).exit is Exit.OK
    assert host.read(f"v1-shadow/{SEASON}") == full


def test_the_admins_statuses_on_the_lists_rows_leave_the_season_file_as_it_is(
    tmp_path: Path,
) -> None:
    rig = make_rig()
    host = Host(tmp_path / "host")
    statuses: list[AdminStatus] = []
    ingest = _a_storm_over(rig, host, tmp_path, statuses)
    full = host.read(f"v1-shadow/{SEASON}")
    later = NEXT_DAY + timedelta(minutes=10)
    statuses.append(replace(_admin(rig, 3, NEXT_DAY), day=NEXT_DAY.date()))
    report = ingest.run_pass(_reads(rig, later, Outcome.ERROR), later)
    assert (report.refusals, bool(report.uploaded)) == (("health",), True)
    assert host.read(f"v1-shadow/{SEASON}") == full


# An API that cannot be read for long ---------------------------------------------------------


@dataclass
class Api:
    """A SYNTHETIC accounts API: its active overrides, or the HTTP status it answers with."""

    active: list[dict[str, object]] = field(default_factory=list)
    status: int = 200
    body: bytes | None = None

    def client(self) -> httpx.Client:
        def handler(_request: httpx.Request) -> httpx.Response:
            if self.status != 200:
                return httpx.Response(self.status, text="error code: 1027")
            if self.body is not None:
                return httpx.Response(
                    200, content=self.body, headers={"content-type": "application/json"}
                )
            return httpx.Response(200, json={"overrides": self.active})

        return httpx.Client(transport=httpx.MockTransport(handler))


def _wire(school: str, status: str = "closed", expires: str = "2026-11-18T06:00:00Z") -> dict[
    str, object
]:  # fmt: skip
    return {
        "scope": "school",
        "id": school,
        "status": status,
        "minutes": None,
        "at_local_time": None,
        "days": ["2026-11-17"],
        "time_zone": "America/Chicago",
        "set_at": "2026-11-17T10:00:00Z",
        "expires_at": expires,
    }


def _run(rig: Rig, host: Host, tmp: Path, api: Api) -> tuple[Ingest, ReaderOverrides]:
    """A reader run of its own, on the state and host the runs before it left."""
    ingest = _ingest(rig, host, tmp, Mode.ON, lambda _now: ())
    found = reader_overrides(
        {"SNOWLIGHT_API_ROOT": "https://api.synthetic.example/"},
        api.client(),
        ingest.publisher,
        lambda: _schools(rig),
        tmp / "overrides.json",
    )
    ingest.overrides = found
    return ingest, found


def _shown(host: Host) -> tuple[set[int], set[int]]:
    """The schools the map shows: a list's and the admin's."""
    rows = _file(host, "v1").closings()
    return {row.school for row in rows if not row.manual}, {
        row.school for row in rows if row.manual
    }


def _at(minutes: int) -> datetime:
    return MORNING + timedelta(minutes=minutes)


def test_an_api_down_for_hours_no_longer_holds_back_the_lists(tmp_path: Path) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[0], "open"), _wire(ALPHA[1])])
    ingest, overrides = _run(rig, host, tmp_path, api)
    quiet = [replace(read, rows=()) for read in rig.reads]
    assert ingest.run_pass(quiet, MORNING).exit is Exit.OK
    assert _shown(host) == (set(), {1})
    api.status = 429
    for minutes in (5, 10):  # a blip: nothing is dropped and nothing is guessed
        report = ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert (report.exit, report.refusals) == (Exit.REFUSED, ("overrides",))
        assert not overrides.reused
    for minutes in range(15, 120, 5):
        report = ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert (report.exit, report.refusals) == (Exit.OK, ())
        assert overrides.reused
        # the new closing of the lists shows; the admin's open still stands against a list
        assert _shown(host) == ({7}, {1})
        assert _file(host, "v1").generated_at == _at(minutes)
    api.status, api.active = 200, [_wire(ALPHA[0], "open")]
    assert ingest.run_pass(_reads(rig, _at(120)), _at(120)).exit is Exit.OK
    assert _shown(host) == ({7}, set())  # taken down meanwhile
    assert not overrides.reused


@pytest.mark.parametrize("body", [b"{}", b"<html>", b'{"overrides": [{"scope": "state"}]}'])
def test_an_answer_that_is_not_a_list_is_never_no_statuses(body: bytes, tmp_path: Path) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[1])])
    ingest, _ = _run(rig, host, tmp_path, api)
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    api.body = body
    for minutes in (5, 10, 15, 20):
        ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert _shown(host)[1] == {1}


def test_a_status_still_ends_at_its_own_expiry_while_the_api_is_down(tmp_path: Path) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[1], expires=_at(32).isoformat()), _wire(ALPHA_CHARTER)])
    ingest, _ = _run(rig, host, tmp_path, api)
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    api.status = 429
    for minutes in range(5, 45, 5):
        ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert _shown(host)[1] == ({1, 2} if minutes < 32 else {2})


def test_a_deleted_status_never_comes_back_from_an_older_answer(tmp_path: Path) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[1])])
    ingest, _ = _run(rig, host, tmp_path, api)
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    assert _shown(host)[1] == {1}
    pushed = (tmp_path / "overrides.json").read_bytes()  # the state's last push
    api.active = []
    assert ingest.run_pass(_reads(rig, _at(5)), _at(5)).exit is Exit.OK
    assert _shown(host)[1] == set()
    api.status = 429
    for minutes in (6, 7, 8, 9):
        ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert _shown(host)[1] == set()
    # a run after it that starts on the push from before the status was deleted: the map was
    # published since, so that answer is not the newest and stands for nothing
    (tmp_path / "overrides.json").write_bytes(pushed)
    later, overrides = _run(rig, host, tmp_path, api)
    for minutes in (10, 14, 18, 22, 26):  # inside the half hour: only the map's time tells
        report = later.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert report.refusals == ("overrides",)
        assert not overrides.reused
        assert _shown(host)[1] == set()


def test_the_next_run_goes_on_with_the_answer_the_run_before_kept(tmp_path: Path) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[1])])
    ingest, _ = _run(rig, host, tmp_path, api)
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    api.status = 429
    second, overrides = _run(rig, host, tmp_path, api)
    # the run before could still read the API: the outage's first passes are refused here
    for minutes, refusals in ((5, ("overrides",)), (10, ("overrides",)), (15, ()), (20, ())):
        report = second.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert (report.refusals, _shown(host)[1]) == (refusals, {1})
    assert overrides.reused
    # the run before went on with it already: so does the next, from its first pass
    third, overrides = _run(rig, host, tmp_path, api)
    assert third.run_pass(_reads(rig, _at(25)), _at(25)).exit is Exit.OK
    assert overrides.reused
    assert _shown(host)[1] == {1}
    # but not half an hour and more after the last pass that knew no newer answer
    fourth, overrides = _run(rig, host, tmp_path, api)
    for minutes in (56, 60, 65, 70):
        report = fourth.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert report.refusals == ("overrides",)


@pytest.mark.parametrize("change", ["deleted", "set open"])
def test_a_change_published_alone_and_then_lost_is_not_undone_by_the_next_run(
    change: str, tmp_path: Path
) -> None:
    """The admin's statuses published while the lists are refused stand a second after the last
    file: a run after it whose state missed them must not take that second for no change."""
    rig, host = make_rig(), Host(tmp_path / "host")
    api = Api([_wire(ALPHA[1])] if change == "deleted" else [])
    ingest, _ = _run(rig, host, tmp_path, api)
    assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
    report = ingest.run_pass(_reads(rig, _at(20), Outcome.ERROR), _at(20))
    assert report.refusals == ("health",)
    saved = tmp_path / "saved"  # the state's last push
    shutil.copytree(tmp_path / "state-on", saved / "state-on")
    shutil.copy(tmp_path / "overrides.json", saved / "overrides.json")
    api.active = [] if change == "deleted" else [_wire(ALPHA[0], "open")]
    report = ingest.run_pass(_reads(rig, _at(25), Outcome.ERROR), _at(25))
    assert (report.refusals, bool(report.uploaded)) == (("health",), True)
    shown = _shown(host)
    # the run ends here, and the API with it: the next starts on that push
    shutil.rmtree(tmp_path / "state-on")
    shutil.copytree(saved / "state-on", tmp_path / "state-on")
    shutil.copy(saved / "overrides.json", tmp_path / "overrides.json")
    api.status = 429
    later, overrides = _run(rig, host, tmp_path, api)
    for minutes in (30, 35, 40, 45):
        assert later.run_pass(_reads(rig, _at(minutes)), _at(minutes)).refusals == ("overrides",)
        assert not overrides.reused
        assert _shown(host) == shown


@pytest.mark.parametrize("kept", [None, b"", b"{}", b'{"known_at": "2026-11-17T11:05:00"}', b"[1]"])
def test_with_no_answer_to_go_on_with_every_pass_stays_refused(
    kept: bytes | None, tmp_path: Path
) -> None:
    rig, host = make_rig(), Host(tmp_path / "host")
    if kept is not None:
        (tmp_path / "overrides.json").write_bytes(kept)
    ingest, _ = _run(rig, host, tmp_path, Api(status=429))
    for minutes in (0, 5, 10, 15, 20):
        report = ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
        assert report.refusals == ("overrides",)
    assert not (host.root / "v1" / CLOSINGS).exists()


# The API root ------------------------------------------------------------------------------


def _cloudflare(subdomain: object, scripts: object, status: int = 200) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer SYNTHETIC-token"
        if request.url.path.endswith("/workers/subdomain"):
            return httpx.Response(
                status, json={"success": status == 200, "result": {"subdomain": subdomain}}
            )
        return httpx.Response(status, json={"success": status == 200, "result": scripts})

    return httpx.Client(transport=httpx.MockTransport(handler))


SECRETS = {"CLOUDFLARE_API_TOKEN": "SYNTHETIC-token", "CLOUDFLARE_ACCOUNT_ID": "synthetic-account"}


def test_the_api_root_follows_the_check_job() -> None:
    none = httpx.Client(transport=httpx.MockTransport(lambda _r: httpx.Response(500)))
    assert (
        ApiRoot({"SNOWLIGHT_API_ROOT": "https://api.synthetic.example/"}, none).find()
        == "https://api.synthetic.example/"
    )
    with pytest.raises(OverridesError):
        ApiRoot({"SNOWLIGHT_API_ROOT": "http://api.synthetic.example/"}, none).find()
    assert ApiRoot({}, none).find() is None  # no root and no secrets: no API
    found = ApiRoot(SECRETS, _cloudflare("synthetic", [{"id": "snowlight-api"}])).find()
    assert found == "https://snowlight-api.synthetic.workers.dev/"
    assert ApiRoot(SECRETS, _cloudflare("synthetic", [{"id": "other"}])).find() is None
    assert ApiRoot(SECRETS, _cloudflare(None, [])).find() is None
    with pytest.raises(OverridesError):
        ApiRoot(SECRETS, _cloudflare("synthetic", [], status=500)).find()
    with pytest.raises(OverridesError):
        ApiRoot(SECRETS, _cloudflare("Not A Name!", [])).find()


def _api(answers: list[int]) -> httpx.Client:
    def handler(_request: httpx.Request) -> httpx.Response:
        status = answers.pop(0)
        if status == 200:
            return httpx.Response(
                200, json={"overrides": []}, headers={"content-type": "application/json"}
            )
        return httpx.Response(status)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_fetch_live_asks_again_once() -> None:
    pauses: list[float] = []
    root = "https://api.synthetic.example/"
    assert fetch_live(_api([404, 404]), root, sleep=pauses.append) == ()  # not deployed
    assert fetch_live(_api([503, 200]), root, sleep=pauses.append) == ()
    with pytest.raises(OverridesError):
        fetch_live(_api([503, 502]), root, sleep=pauses.append)
    with pytest.raises(OverridesError):
        fetch_live(_api([403]), root, sleep=pauses.append)
    assert pauses == [10.0, 10.0, 10.0]
