"""The predict pass's trial reads (stage 2, docs/predict.md "The trial on the passes"): the
trial's small files and the blend's snow, ice and 7 AM temperature for the one school day whose C
phase is open, read on a worker thread under one hard wall-clock budget a pass.

**Two tasks a pass, on one worker thread, under one budget** (:class:`TrialRead`):

* **The files** (:meth:`TrialRead.files`): ``switch.json`` and ``fits.json`` from the live host's
  contents API at its branch head (its own token, per request, never on a bucket request), and
  ``config/trial.yaml``'s ``serve`` at this code's branch head (the job's own token: the kill
  switch, answered within one pass). Each keeps its ETag, so an unchanged file is a 304 (no body,
  not counted against the rate limit); a 304 is an answer this pass. A read that fails keeps the
  last good copy, which the serving step may use only to give A (DECISIONS2 6).
* **The blend window** (:meth:`TrialRead.blend`), started after the files on the same thread: for
  day ``D*`` and the top cycle (the job's ``c_cycle`` rule), :func:`blendwin.plan` gives each
  valid time's (cycle, hour) exactly as the job's read does; one ``.idx`` per (cycle, hour), then
  each message by range (a 200 for a range refused unread, a message past ``max_message_bytes``
  refused before it is read, the pass's bytes past ``max_read_bytes`` end the read, the budget
  checked before each decode); a 404 on any ``.idx`` or range steps the plan back one hour, at
  most :data:`blendwin.FALLBACK_CYCLES` times, as the job's does. The values are the job's: the
  same decode, cells, units and :func:`blendwin.ice_of`; the ZIP places are
  :func:`snowlight.predict.zips.zip_places` of the directory the pass hands in (S1: the read
  starts after the pass read its directory, which it receives as an immutable argument with its
  content key; the worker never reads a directory).

**The main thread never waits past the budget** (DESIGN2 1.4, S2): :meth:`TrialRead.collect_files`
and :meth:`TrialRead.collect_blend` wait at most the time they are given, which the serving step
sets to 0 unless the copy it already holds says C. The worker's own client ends every lookup,
connect, TLS handshake, socket read and write at the budget's deadline
(:func:`snowlight.predict.nbm.bounded_client`), and the message reads run on an inner pool that is
shut down without waiting, so the worker ends by the deadline plus one decode.
"""

import math
import threading
import time
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import Future, ThreadPoolExecutor, wait
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta
from typing import Final

import httpx
import numpy as np
import numpy.typing as npt

from snowlight.predict import blendwin, nbm, ndfd, trial, zips
from snowlight.predict.blendwin import Field

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]
type Bools = npt.NDArray[np.bool_]

GITHUB_API: Final = "https://api.github.com"
LIVE_PREFIX: Final = "v1/competitor/trial"
SWITCH: Final = "switch.json"
FITS: Final = "fits.json"
CONFIG_IN_REPOSITORY: Final = "pipeline/config/trial.yaml"
RAW: Final = "application/vnd.github.raw"
C_FIELDS: Final[tuple[Field, ...]] = (
    Field.FREEZING_TYPE,
    Field.SNOW,
    Field.ICE,
    Field.PRECIP,
    Field.TEMP,
)
"""What C reads, as the job's own read (``trial_issue.C_FIELDS``): the 1-hour snow and ice (the
precipitation and the chance it is freezing rain stand in for a cycle with no 1-hour ice) and the
7 AM temperature, which says which ZIP codes are on the grid."""
STAND_INS: Final = frozenset({Field.FREEZING_TYPE, Field.PRECIP})
"""Read only where the ``.idx`` holds no 1-hour ice: :func:`blendwin.ice_of` takes the 1-hour ice
where a cycle has it, so not reading them there changes no value."""


class TrialReadError(RuntimeError):
    """A trial read that did not give what the pass needs (said as the reason A serves)."""


@dataclass(frozen=True, slots=True)
class PassDirectory:
    """The directory the pass read this pass, as the worker needs it (immutable, handed in at
    the start: S1). ``content`` is :func:`snowlight.predict.learn.content_key` of it."""

    content: str
    district_ids: tuple[str, ...]
    lat: Floats
    lon: Floats
    district: Ints
    """Each school's district index, -1 for none."""
    eligible: Bools
    """The schools whose status labels a district (public, a district's, no charter or virtual)."""
    school_zone: tuple[str | None, ...]
    """Each school's time zone as the pass's file gives it (its district's; a private school's
    own), ``None`` where the file gives none: the job's ``served.school_zones``."""


@dataclass(frozen=True, slots=True)
class Answered:
    """One contents-API file as last answered: its body (``None``: the host has none, a 404),
    its ETag, and when (monotonic)."""

    body: bytes | None
    etag: str | None
    at: float


@dataclass(frozen=True, slots=True)
class Files:
    """What the files task found this pass. ``*_fresh``: answered this pass (a 304 counts);
    otherwise the value is the last good copy (or ``None``), with ``*_why`` saying why."""

    switch: trial.SwitchState | None
    switch_fresh: bool
    switch_why: str
    switch_at: float | None
    fits: tuple[trial.Fit, ...] | None
    fits_fresh: bool
    fits_why: str
    fits_at: float | None
    kill: str | None
    """``config/trial.yaml``'s ``serve`` at the branch head (``None``: not read)."""
    ended: float


@dataclass(frozen=True, slots=True)
class BlendRead:
    """One window read: each district's snow and ice (NaN where none of its eligible schools is
    on the grid) and eligible schools, of ``day`` from ``cycle``."""

    day: date
    top: datetime
    """The top cycle asked (the job's ``c_cycle`` rule for the pass's time)."""
    cycle: datetime
    """The cycle read (``top`` less ``stepped`` hours)."""
    stepped: int
    content: str
    snow_d: Floats
    ice_d: Floats
    schools_d: Ints
    ms: int
    bytes: int
    ended: float
    reused: bool = False


@dataclass(slots=True)
class _Started:
    t0: float
    files: Future[Files]
    blend: Future[BlendRead] | None
    day: date | None = None
    top: datetime | None = None


@dataclass(slots=True)
class _Places:
    content: str
    zips: zips.ZipPlaces
    windows: dict[date, blendwin.Window] = field(default_factory=dict)


ClientFactory = Callable[[nbm.Budget], httpx.Client]


class TrialRead:
    """One per ``predict run`` (DESIGN2 1.2): its own budget, client, worker and memory."""

    def __init__(  # noqa: PLR0913 - the settings, the hosts and their tokens, and the parts tests replace
        self,
        serving: trial.ServingSettings,
        *,
        rule: str,
        model: str,
        live_repository: str,
        live_token: str | None,
        code_repository: str | None = None,
        code_branch: str | None = None,
        code_token: str | None = None,
        client: ClientFactory | None = None,
        zctas: Callable[[], zips.Zctas] = zips.load_zctas,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        api: str = GITHUB_API,
    ) -> None:
        self.serving = serving
        self._rule = rule
        self._model = model
        self._live = live_repository
        self._live_token = live_token
        self._code = (code_repository, code_branch, code_token)
        self._api = api.rstrip("/")
        self._clock = clock
        self.budget = nbm.Budget(seconds=serving.hold_seconds, clock=clock)
        made = client if client is not None else _live_client
        self._client = made(self.budget)
        self._http = nbm.NbmHttp(self._client, self.budget, sleep=sleep)
        self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="trial-read")
        self._zctas_of = zctas
        self._zctas: zips.Zctas | None = None
        self._cells: ndfd.Cells | None = None
        self._places: _Places | None = None
        self._fits_parsed: tuple[bytes | None, tuple[trial.Fit, ...]] | None = None
        self._answered: dict[str, Answered] = {}
        self._held: dict[tuple[date, str], BlendRead] = {}
        self._started: _Started | None = None
        self._lock = threading.Lock()
        self._bytes = 0
        self.ended_said: list[str] = []
        """What the done callbacks said of reads that ended after their pass collected them."""

    # --- the pass's side -------------------------------------------------------------------

    def running(self) -> bool:
        """Whether the last pass's tasks are still running (no new task starts then)."""
        started = self._started
        if started is None:
            return False
        tasks: list[Future[Files] | Future[BlendRead]] = [started.files]
        if started.blend is not None:
            tasks.append(started.blend)
        return not all(task.done() for task in tasks)

    def start(
        self,
        directory: PassDirectory | None,
        day: date | None,
        top: datetime | None,
        now: datetime,
    ) -> bool:
        """Start this pass's tasks (T0 is now): the files always, the blend window of ``day``
        from ``top`` when both are given (a C phase is open and the feed holds a winter alert).
        ``False`` (nothing started) while the last pass's tasks still run."""
        if self.running():
            return False
        self.budget.start()
        t0 = self._clock()
        files = self._worker.submit(self.files)
        blend: Future[BlendRead] | None = None
        if directory is not None and day is not None and top is not None:
            blend = self._worker.submit(self.blend, directory, day, top, now, files)
            blend.add_done_callback(self._said_when_done(t0))
        self._started = _Started(t0=t0, files=files, blend=blend, day=day, top=top)
        return True

    def t0(self) -> float | None:
        """When this pass's tasks started (monotonic)."""
        return None if self._started is None else self._started.t0

    def left(self) -> float:
        """The seconds left of this pass's budget (0 at most once it is up)."""
        return max(0.0, self.budget.left())

    def collect_files(self, timeout: float) -> Files | str:
        """The files task's result, waiting at most ``timeout`` seconds, or why there is none
        (``not ready``, or the exception's type)."""
        started = self._started
        if started is None:
            return "no read was started"
        return _result(started.files, timeout)

    def collect_blend(self, timeout: float) -> BlendRead | str:
        """The blend task's result, waiting at most ``timeout`` seconds, or why there is none."""
        started = self._started
        if started is None or started.blend is None:
            return "no blend read was started"
        return _result(started.blend, timeout)

    def held_read(self, day: date, content: str, top: datetime) -> BlendRead | None:
        """The newest read of ``day`` and directory ``content`` at most ``hold_cycles`` hours
        older than ``top`` (the read kept for a pass whose own read is not ready)."""
        with self._lock:
            found = self._held.get((day, content))
        if found is None:
            return None
        if found.cycle < top - timedelta(hours=self.serving.hold_cycles) or found.cycle > top:
            return None
        return found

    def close(self) -> None:
        """Stop the worker without waiting (every read ends by its deadline)."""
        self._worker.shutdown(wait=False, cancel_futures=True)

    def _said_when_done(self, t0: float) -> Callable[[Future[BlendRead]], None]:
        def done(task: Future[BlendRead]) -> None:
            try:
                found = task.result()
            except BaseException as error:
                said = f"ended at +{self._clock() - t0:.1f} s ({type(error).__name__})"
            else:
                said = f"ended at +{found.ended - t0:.1f} s"
            with self._lock:
                self.ended_said = [*self.ended_said[-9:], said]

        return done

    # --- the files (on the worker) -----------------------------------------------------------

    def _fits_of(self, body: bytes | None) -> tuple[trial.Fit, ...]:
        """The fits of one fits.json body, parsed once per body: a 304 gives the held body
        again, so neither the parse nor a left-out fit's line repeats each pass.

        Raises:
            trial.TrialError: the body does not read.
        """
        held = self._fits_parsed
        if held is not None and held[0] == body:
            return held[1]
        found = tuple(trial.fits_from_bytes(body, _said))
        self._fits_parsed = (body, found)
        return found

    def _live_url(self, name: str) -> str:
        return f"{self._api}/repos/{self._live}/contents/{LIVE_PREFIX}/{name}?ref=main"

    def _ask(self, name: str, url: str, token: str | None) -> Answered:
        """One contents-API file, conditional on the ETag held.

        Raises:
            nbm.NbmError: no answer (or one other than 200, 304 and 404), or a body past the cap.
            TrialReadError: a 304 for a file never held.
        """
        held = self._answered.get(name)
        headers = {"Accept": RAW, "X-GitHub-Api-Version": "2022-11-28"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if held is not None and held.etag is not None:
            headers["If-None-Match"] = held.etag
        response = self._http.answer(url, headers, self.serving.max_api_bytes)
        now = self._clock()
        if response.status_code == httpx.codes.NOT_MODIFIED:
            if held is None:
                raise TrialReadError(f"{name}: a 304 for a file never read")
            found = Answered(held.body, held.etag, now)
        elif response.status_code == httpx.codes.NOT_FOUND:
            found = Answered(None, None, now)
        else:
            found = Answered(response.content, response.headers.get("etag"), now)
        self._answered[name] = found
        return found

    def files(self) -> Files:
        """``switch.json``, ``fits.json`` and the branch head's kill switch, each read once
        (the files task: it never raises; what failed is said in the result)."""
        switch, switch_fresh, switch_why, switch_at = None, False, "", None
        try:
            got = self._ask(SWITCH, self._live_url(SWITCH), self._live_token)
            switch = trial.switch_of(got.body, self._rule, self._model) if got.body else None
            switch_fresh, switch_at = True, got.at
            switch_why = "" if got.body else "none"
        except Exception as error:  # the pass says why; a held copy only ever gives A
            switch_why = _why(error)
            held = self._answered.get(SWITCH)
            if held is not None and held.body:
                try:
                    switch = trial.switch_of(held.body, self._rule, self._model)
                    switch_at = held.at
                except trial.SwitchError:
                    switch = None
        fits: tuple[trial.Fit, ...] | None = None
        fits_fresh, fits_why, fits_at = False, "", None
        try:
            got = self._ask(FITS, self._live_url(FITS), self._live_token)
            fits = self._fits_of(got.body)
            fits_fresh, fits_at = True, got.at
        except Exception as error:  # as above
            fits_why = _why(error)
            held = self._answered.get(FITS)
            if held is not None:
                try:
                    fits = self._fits_of(held.body)
                    fits_at = held.at
                except trial.TrialError:
                    fits = None
        kill: str | None = None
        repository, branch, token = self._code
        if repository and branch:
            url = f"{self._api}/repos/{repository}/contents/{CONFIG_IN_REPOSITORY}?ref={branch}"
            try:
                got = self._ask("trial.yaml", url, token)
                if got.body is not None:
                    kill = trial.serve_of(got.body.decode("utf-8"))
            except Exception:  # an unreachable or unparseable head copy keeps the run's own value
                kill = None
        return Files(
            switch=switch,
            switch_fresh=switch_fresh,
            switch_why=switch_why,
            switch_at=switch_at,
            fits=fits,
            fits_fresh=fits_fresh,
            fits_why=fits_why,
            fits_at=fits_at,
            kill=kill,
            ended=self._clock(),
        )

    # --- the blend (on the worker) -----------------------------------------------------------

    def _where(self) -> tuple[zips.Zctas, ndfd.Cells]:
        if self._zctas is None or self._cells is None:
            self._zctas = self._zctas_of()
            self._cells = nbm.cells(self._zctas.lat, self._zctas.lon)
        return self._zctas, self._cells

    def _places_of(self, directory: PassDirectory) -> _Places:
        if self._places is None or self._places.content != directory.content:
            zctas, _cells = self._where()
            placed = zips.zip_places(
                zctas,
                directory.lat,
                directory.lon,
                directory.district,
                directory.district_ids,
                directory.school_zone,
            )
            self._places = _Places(directory.content, placed)
        return self._places

    def blend(
        self,
        directory: PassDirectory,
        day: date,
        top: datetime,
        now: datetime,
        files: Future[Files] | None = None,
    ) -> BlendRead:
        """``day``'s window from ``top`` (stepping back an hour where a file is missing), each
        district's snow, ice and eligible schools. With the dry run off, nothing is read unless
        this pass's ``switch.json`` says C. A held read of the same day, top cycle and directory
        that did not step back is reused (the :07 and :37 passes of an hour share it).

        Raises:
            TrialReadError: the dry run is off and switch.json does not say C.
            blendwin.MissingFileError: every cycle tried misses a file.
            blendwin.BlendError, nbm.NbmError, ndfd.NdfdError: a read or decode failed.
        """
        started = self._clock()
        if not self.serving.dry_run and files is not None:
            found = files.result()
            if found.switch is None or found.switch.served != "C" or not found.switch_fresh:
                raise TrialReadError("no blend read: switch.json does not say C")
        with self._lock:
            held = self._held.get((day, directory.content))
        if held is not None and held.top == top and held.stepped == 0:
            return replace(held, reused=True, ms=0, ended=self._clock())
        self.budget.check()  # the ZIP places take about a second: none starts past the budget
        places = self._places_of(directory)
        self.budget.check()
        window = places.windows.get(day)
        if window is None:
            window = blendwin.window_of(day, places.zips.zone)
            places.windows = {day: window}
        _zctas, cells = self._where()
        self._bytes = 0
        values: dict[tuple[datetime, int], dict[Field, Floats | None]] = {}
        bus = sorted({window.times[k] for k in set(window.bus.tolist())})
        for step in range(blendwin.FALLBACK_CYCLES + 1):
            plan_of = blendwin.plan(now, window.times, top - step * blendwin.HOUR)
            wanted = blendwin.needs(plan_of, bus, C_FIELDS)
            try:
                self._read_all(wanted, values, cells)
            except blendwin.MissingFileError:
                if step == blendwin.FALLBACK_CYCLES:
                    raise
                continue
            hourly = blendwin.hourly_of(
                plan_of,
                values,
                window.valid,
                window.bus,
                window.times,
                len(places.zips.zone),
            )
            snow_z, ice_z, t_z = blendwin.window_sums(hourly)
            n = len(directory.district_ids)
            snow_d, ice_d, schools_d = trial.amounts(
                range(n),
                directory.district,
                directory.eligible,
                places.zips.school_zip,
                np.isfinite(t_z),
                snow_z,
                ice_z,
            )
            self.budget.check()
            ended = self._clock()
            found_read = BlendRead(
                day=day,
                top=top,
                cycle=plan_of.newest,
                stepped=step,
                content=directory.content,
                snow_d=snow_d,
                ice_d=ice_d,
                schools_d=schools_d,
                ms=round((ended - started) * 1000),
                bytes=self._bytes,
                ended=ended,
            )
            with self._lock:
                self._held = {(day, directory.content): found_read}
            return found_read
        raise AssertionError("unreachable")  # pragma: no cover

    def _read_all(
        self,
        wanted: Mapping[tuple[datetime, int], Sequence[Field]],
        values: dict[tuple[datetime, int], dict[Field, Floats | None]],
        cells: ndfd.Cells,
    ) -> None:
        """Every (cycle, hour) of ``wanted`` not read this task, ``workers`` at once on a pool
        this never waits past the budget for.

        Raises:
            blendwin.MissingFileError: a file of the plan is missing (a 404).
            nbm.NbmSlowError: the budget is up.
        """
        todo = [key for key in sorted(wanted) if key not in values]
        if not todo:
            return
        pool = ThreadPoolExecutor(max_workers=self.serving.workers, thread_name_prefix="trial-msg")
        try:
            tasks = {
                key: pool.submit(self._hour, key[0], key[1], wanted[key], cells) for key in todo
            }
            left = self.budget.left()
            _done, pending = wait(
                tasks.values(), timeout=None if math.isinf(left) else max(0.0, left)
            )
            if pending:
                self.budget.check()
                raise nbm.NbmSlowError("the trial's blend reads are out of time")
            missing: Exception | None = None
            for key, task in tasks.items():
                try:
                    values[key] = task.result()
                except blendwin.MissingFileError as error:
                    missing = error
            if missing is not None:
                raise missing
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

    def _count(self, size: int) -> None:
        with self._lock:
            self._bytes += size
            if self._bytes > self.serving.max_read_bytes:
                raise TrialReadError(f"the blend read passed {self.serving.max_read_bytes:,} bytes")

    def _hour(
        self, cycle: datetime, hour: int, fields: Sequence[Field], cells: ndfd.Cells
    ) -> dict[Field, Floats | None]:
        """One (cycle, hour)'s fields at the ZIP code points (the job's units).

        Raises:
            blendwin.MissingFileError: the ``.idx`` or a range answered 404.
            blendwin.BlendError: a message is past its cap or does not decode.
        """
        url = blendwin.core_url(cycle)(hour)
        try:
            idx = self._http.get(url + ".idx")
        except ndfd.NotFoundError as error:
            raise blendwin.MissingFileError(f"{url}.idx: not in the bucket") from error
        self._count(len(idx))
        has_ice = blendwin.locate(idx, Field.ICE, hour) is not None
        found: dict[Field, Floats | None] = {}
        for name in fields:
            if name in STAND_INS and has_ice:
                continue
            spot = blendwin.locate(idx, name, hour)
            if spot is None:
                found[name] = None
                continue
            offset, length = spot
            most = self.serving.max_message_bytes
            if length is not None and length > most:
                raise blendwin.BlendError(f"{url}: a {length:,}-byte message, over {most:,}")
            size = most if length is None else length
            self._count(size)
            try:
                raw = self._http.ranged(url)(offset, size)
            except ndfd.NotFoundError as error:
                raise blendwin.MissingFileError(f"{url}: not in the bucket") from error
            self.budget.check()  # the decode is the pass's time too: none starts past the budget
            found[name] = blendwin.in_units(name, blendwin.sample(blendwin.decode(raw), cells))
        return found


def _result[T](task: Future[T], timeout: float) -> T | str:
    try:
        return task.result(timeout=max(0.0, timeout))
    except TimeoutError:
        return "not ready"
    except Exception as error:  # the reason A serves
        return _why(error)


def _why(error: BaseException) -> str:
    said = str(error).splitlines()[0][:160] if str(error) else ""
    return f"{type(error).__name__}: {said}" if said else type(error).__name__


def _said(text: str) -> None:
    """A fit left out of fits.json (the job logs the same)."""
    import sys  # noqa: PLC0415

    sys.stdout.write(f"predict: trial: {text}\n")


def _live_client(budget: nbm.Budget) -> httpx.Client:  # pragma: no cover - the network
    from snowlight.predict import inputs  # noqa: PLC0415

    return nbm.bounded_client(
        budget,
        headers={"User-Agent": inputs.USER_AGENT},
        verify=inputs.verify(),
        proxy=nbm.env_proxy(),
    )


def pass_directory(  # noqa: PLR0913, PLR0917 - the directory's parts
    content: str,
    district_ids: Sequence[str],
    lat: Floats,
    lon: Floats,
    district: Ints,
    kind: npt.NDArray[np.uint8],
    school_zone: Sequence[str | None],
) -> PassDirectory:
    """The directory as the worker reads it (eligible: public, a district's, no charter and not
    wholly virtual: the labels' rule, the job's ``Directory.eligible``)."""
    flags = 0x01 | 0x02 | 0x04
    eligible = ((kind & flags) == 0) & (district >= 0)
    return PassDirectory(
        content=content,
        district_ids=tuple(district_ids),
        lat=np.asarray(lat, dtype=np.float64),
        lon=np.asarray(lon, dtype=np.float64),
        district=np.asarray(district, dtype=np.int64),
        eligible=np.asarray(eligible, dtype=np.bool_),
        school_zone=tuple(school_zone),
    )
