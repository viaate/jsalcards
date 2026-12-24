"""The predict pass's trial reads (stage 2, docs/predict.md "The trial on the passes"): the
files and the blend window under one budget, on a worker the pass never waits past. Every file,
host and value here is made up."""

import json
import threading
from concurrent.futures import Future
from datetime import timedelta
from typing import Any

import httpx
import numpy as np
import pytest

from predict import trial_fake as tf
from snowlight.competitor import blend, mapping
from snowlight.predict import blendwin, nbm, ndfd, trial, trial_read, zips

NOW = tf.CYCLE + timedelta(hours=2, minutes=37)
"""03:37 UTC on Jan 26: the top cycle is 01Z (two hours posted, floored)."""


def _job(bucket: tf.Bucket, directory: trial_read.PassDirectory) -> tuple[np.ndarray, ...]:
    """The stage-1 job's read of the same window (its own reader, ``forecast_or_older`` with C's
    fields) and the amounts per district, as ``trial_issue.c_file`` takes them."""
    zctas = tf.zctas()
    places = zips.zip_places(
        zctas,
        directory.lat,
        directory.lon,
        directory.district,
        directory.district_ids,
        directory.school_zone,
    )
    reader = blend.Reader(bucket.get, bucket.get_range, nbm.cells(zctas.lat, zctas.lon), workers=2)
    hourly, plan_of = blend.forecast_or_older(
        reader, tf.DAY, places.zone, NOW, tf.CYCLE, fields=trial_read.C_FIELDS
    )
    inputs = mapping.inputs_of(hourly)
    snow, ice, schools = trial.amounts(
        range(len(directory.district_ids)),
        directory.district,
        directory.eligible,
        places.school_zip,
        np.isfinite(inputs.t),
        inputs.snow,
        inputs.ice,
    )
    return snow, ice, schools, np.array([plan_of.newest.timestamp()])


@pytest.mark.parametrize("no_ice", [False, True])
def test_the_window_read_equals_the_stage_1_job_read_on_the_same_bucket(no_ice: bool) -> None:
    bucket = tf.Bucket(no_ice={tf.CYCLE, tf.CYCLE - 12 * tf.HOUR} if no_ice else set())
    directory = tf.directory()
    found = tf.reader(bucket, tf.api_with(None)).blend(directory, tf.DAY, tf.CYCLE, NOW)
    snow, ice, schools, cycle = _job(tf.Bucket(no_ice=bucket.no_ice), directory)
    assert found.cycle.timestamp() == cycle[0]
    assert found.stepped == 0
    np.testing.assert_array_equal(found.snow_d, snow)
    np.testing.assert_array_equal(found.ice_d, ice)
    np.testing.assert_array_equal(found.schools_d, schools)
    assert found.snow_d[0] == pytest.approx(3.5, abs=1e-3)  # 7 hours of half an inch
    assert found.ice_d[0] == pytest.approx(0.1, abs=1e-4)
    # The second Illinois district's only eligible school is on the grid; its charter is not.
    assert found.schools_d.tolist() == [1, 1, 1, 1]
    if not no_ice:
        # The stand-ins are never read where the cycle has a 1-hour ice.
        read = [r.headers.get("range") for r in bucket.requests if "range" in r.headers]
        assert len(read) < len(bucket.requests)


def test_a_missing_newest_cycle_steps_back_an_hour_and_four_misses_give_no_blend() -> None:
    directory = tf.directory()
    bucket = tf.Bucket(missing={tf.CYCLE})
    found = tf.reader(bucket, tf.api_with(None)).blend(directory, tf.DAY, tf.CYCLE, NOW)
    assert (found.cycle, found.stepped) == (tf.CYCLE - tf.HOUR, 1)
    # A 404 on a range steps back too.
    ranged = tf.Bucket(missing_range={tf.CYCLE})
    found = tf.reader(ranged, tf.api_with(None)).blend(directory, tf.DAY, tf.CYCLE, NOW)
    assert (found.cycle, found.stepped) == (tf.CYCLE - tf.HOUR, 1)
    gone = tf.Bucket(missing={tf.CYCLE - k * tf.HOUR for k in range(4)})
    with pytest.raises(blendwin.MissingFileError):
        tf.reader(gone, tf.api_with(None)).blend(directory, tf.DAY, tf.CYCLE, NOW)


def test_a_whole_file_for_a_range_a_long_message_and_too_many_bytes_are_refused() -> None:
    directory = tf.directory()
    with pytest.raises(nbm.NbmUnreadableError, match="whole file"):
        tf.reader(tf.Bucket(whole_for_range=True), tf.api_with(None)).blend(
            directory, tf.DAY, tf.CYCLE, NOW
        )
    short = tf.serving(max_message_bytes=100)
    with pytest.raises(blendwin.BlendError, match="over 100"):
        tf.reader(tf.Bucket(), tf.api_with(None), short).blend(directory, tf.DAY, tf.CYCLE, NOW)
    few = tf.serving(max_read_bytes=5_000)
    with pytest.raises(trial_read.TrialReadError, match="5,000 bytes"):
        tf.reader(tf.Bucket(), tf.api_with(None), few).blend(directory, tf.DAY, tf.CYCLE, NOW)


def test_the_files_are_read_with_etags_and_the_tokens_go_only_where_they_belong() -> None:
    api = tf.api_with(tf.switch_bytes("A"), None, b"serve: off\n")
    bucket = tf.Bucket()
    read = tf.reader(bucket, api)
    first = read.files()
    assert first.switch is not None
    assert first.switch.served == "A"
    assert first.switch_fresh
    assert first.fits == ()
    assert first.fits_fresh
    # The code's trial.yaml is read for its kill switch alone (stage 3): a copy holding only
    # ``serve: off`` is off, though it does not read as settings.
    assert first.kill == "off"
    second = read.files()
    assert second.switch == first.switch
    assert second.switch_fresh
    statuses = [r.headers.get("if-none-match") for r in api.requests]
    assert statuses[:3] == [None, None, None]
    assert statuses[3] is not None
    live = [r for r in api.requests if "/owner/live/" in r.url.path]
    code = [r for r in api.requests if "/owner/code/" in r.url.path]
    assert {r.headers["authorization"] for r in live} == {"Bearer live-token"}
    assert {r.headers["authorization"] for r in code} == {"Bearer code-token"}
    read.blend(tf.directory(), tf.DAY, tf.CYCLE, NOW)
    assert bucket.requests
    assert all("authorization" not in r.headers for r in bucket.requests)


def test_the_kill_switch_is_read_from_the_branch_head() -> None:
    text = trial.CONFIG_PATH.read_text(encoding="utf-8").replace("serve: auto", "serve: off")
    found = tf.reader(tf.Bucket(), tf.api_with(None, None, text.encode())).files()
    assert found.kill == "off"
    assert found.switch is None
    assert found.switch_why == "none"
    assert found.switch_fresh


def test_a_head_copy_of_trial_yaml_with_an_unknown_key_still_reads_its_kill_switch() -> None:
    # Stage 3 (test 20): a newer trial.yaml at the branch head (a setting this run's code does
    # not know) still gives its kill switch; only the ``serve`` line is read.
    text = trial.CONFIG_PATH.read_text(encoding="utf-8")
    for serve, kill in (("auto", "auto"), ("off", "off")):
        newer = text.replace("serve: auto", f"serve: {serve}") + "\nnewer_setting: 1\n"
        with pytest.raises(trial.TrialError):
            trial.read_settings(newer)
        found = tf.reader(tf.Bucket(), tf.api_with(None, None, newer.encode())).files()
        assert found.kill == kill


@pytest.mark.parametrize(
    "line",
    ["serve: disabled", 'serve: "off "', "serve: Auto", "serve: 1", "serve: [auto]", "other: 1"],
    ids=["disabled", "off-space", "capital", "number", "list", "missing"],
)
def test_a_readable_head_copy_whose_serve_is_not_auto_is_off(line: str) -> None:
    # Anything but exactly ``auto`` at the branch head turns C off (a value the run's own
    # settings would refuse, a trailing space, a number, a list or no ``serve`` at all).
    text = trial.CONFIG_PATH.read_text(encoding="utf-8").replace("serve: auto", line)
    found = tf.reader(tf.Bucket(), tf.api_with(None, None, text.encode())).files()
    assert found.kill == "off"


def test_an_unparseable_head_copy_keeps_the_run_s_own_kill_switch() -> None:
    # A head copy that is not UTF-8 is not read, nor one that is not YAML whose serve lines
    # all say auto (or that has none): the run keeps its own value.
    text = trial.CONFIG_PATH.read_text(encoding="utf-8")
    slip = text + "\nnewer: [1\n"
    for body in (b"\xff\xfe serve: off", slip.encode(), b"other: [1\n"):
        found = tf.reader(tf.Bucket(), tf.api_with(None, None, body)).files()
        assert found.kill is None


@pytest.mark.parametrize(
    "serve",
    ["off", "off  # for the night", "'off'", "disabled", "[auto", "Auto", ""],
    ids=["off", "comment", "quoted", "disabled", "list-slip", "capital", "empty"],
)
def test_a_head_copy_with_a_slip_elsewhere_still_reads_its_serve_line(serve: str) -> None:
    # Safety review: an operator who sets ``serve: off`` and slips anywhere else in the file
    # (here a broken list after it, a tab, a second document) still stops C for the run.
    text = trial.CONFIG_PATH.read_text(encoding="utf-8").replace("serve: auto", f"serve: {serve}")
    for slip in ("\nnewer: [1\n", "\n\tnewer: 1\n", "\n---\nother: 1\n"):
        assert trial.serve_of(text + slip) == "off", slip
        found = tf.reader(tf.Bucket(), tf.api_with(None, None, (text + slip).encode())).files()
        assert found.kill == "off"
    auto = trial.CONFIG_PATH.read_text(encoding="utf-8")
    for slip in ("\nnewer: [1\n", "\n---\nother: 1\n"):
        assert trial.serve_of(auto + slip) is None
    assert trial.serve_of(auto.replace("serve: auto", "serve: 'auto'  # yes") + "\n[") is None


def test_a_failed_read_keeps_the_last_good_copy_and_says_it_is_not_fresh() -> None:
    api = tf.api_with(tf.switch_bytes("C"))
    read = tf.reader(tf.Bucket(), api)
    assert read.files().switch_fresh
    api.fail = {f"{trial_read.LIVE_PREFIX}/{trial_read.SWITCH}"}
    found = read.files()
    assert found.switch is not None
    assert found.switch.served == "C"
    assert not found.switch_fresh
    assert "HTTP 500" in found.switch_why


def test_one_window_read_an_hour_and_a_stepped_read_is_never_reused() -> None:
    bucket = tf.Bucket()
    read = tf.reader(bucket, tf.api_with(None))
    directory = tf.directory()
    first = read.blend(directory, tf.DAY, tf.CYCLE, NOW)
    count = len(bucket.requests)
    again = read.blend(directory, tf.DAY, tf.CYCLE, NOW + timedelta(minutes=30))
    assert again.reused
    assert len(bucket.requests) == count
    np.testing.assert_array_equal(again.snow_d, first.snow_d)
    # Another directory content is read anew (S1: a read is of one directory).
    other = read.blend(tf.directory("content-2"), tf.DAY, tf.CYCLE, NOW)
    assert not other.reused
    assert len(bucket.requests) > count
    stepped = tf.Bucket(missing={tf.CYCLE})
    read = tf.reader(stepped, tf.api_with(None))
    read.blend(directory, tf.DAY, tf.CYCLE, NOW)
    count = len(stepped.requests)
    found = read.blend(directory, tf.DAY, tf.CYCLE, NOW)
    assert not found.reused
    assert len(stepped.requests) > count
    # A held read serves a pass at most hold_cycles hours on, of the same directory only.
    assert read.held_read(tf.DAY, "content-1", tf.CYCLE + 2 * tf.HOUR) is not None
    assert read.held_read(tf.DAY, "content-1", tf.CYCLE + 3 * tf.HOUR) is None
    assert read.held_read(tf.DAY, "content-2", tf.CYCLE) is None


def test_the_pass_never_waits_past_the_hold_and_a_dry_collect_never_waits(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The hosts answer only when the test says so, and the budget's clock is the test's own.
    # What the pass may wait is read from the wait it asks of each task, not from a clock.
    answer = threading.Event()
    here = threading.current_thread()
    waits: list[float | None] = []
    result = Future.result

    def recorded(task: Future[Any], timeout: float | None = None) -> Any:
        if threading.current_thread() is here:  # the pass's own waits, not the worker's
            waits.append(timeout)
        return result(task, timeout)

    monkeypatch.setattr(Future, "result", recorded)
    now = [100.0]
    bucket = tf.Bucket(hold=answer)
    api = tf.api_with(tf.switch_bytes("A"))
    api.hold = answer
    read = tf.reader(bucket, api, tf.serving(hold_seconds=1.0), clock=lambda: now[0])
    try:
        assert read.start(tf.directory(), tf.DAY, tf.CYCLE, NOW)
        assert read.collect_files(0.0) == "not ready"
        assert read.collect_blend(0.0) == "not ready"
        assert waits == [0.0, 0.0]
        # No new task starts while the last one runs: that pass serves A.
        assert read.running()
        assert not read.start(tf.directory(), tf.DAY, tf.CYCLE, NOW)
        # The wait left is the hold less the time already spent, and none past it.
        for at, left in ((100.0, 1.0), (100.9, 0.1), (101.5, 0.0)):
            now[0] = at
            assert read.left() == pytest.approx(left)
            assert read.collect_blend(read.left()) == "not ready"
            assert waits[-1] == pytest.approx(left)
        assert len(waits) == 5
        assert read.running()
    finally:
        answer.set()
    # The late read ends by itself, past the hold: it asks the bucket for nothing.
    found = read.collect_blend(60.0)
    assert isinstance(found, str)
    assert "NbmSlowError" in found
    assert not read.running()
    assert bucket.requests == []
    read.close()


def test_with_the_dry_run_off_the_blend_is_read_only_when_switch_json_says_c() -> None:
    bucket = tf.Bucket()
    off = tf.serving(dry_run=False)
    settings = trial.load_settings()
    rule, model = trial.rule_sha256(settings), trial.model_sha256(settings)
    read = tf.reader(bucket, tf.api_with(tf.switch_bytes("A")), off, rule=rule, model=model)
    assert read.start(tf.directory(), tf.DAY, tf.CYCLE, NOW)
    found = read.collect_blend(10.0)
    assert isinstance(found, str)
    assert "does not say C" in found
    assert bucket.requests == []
    read = tf.reader(bucket, tf.api_with(tf.switch_bytes("C")), off, rule=rule, model=model)
    assert read.start(tf.directory(), tf.DAY, tf.CYCLE, NOW)
    assert isinstance(read.collect_blend(30.0), trial_read.BlendRead)
    assert read.ended_said
    assert read.ended_said[-1].startswith("ended at +")


def test_a_range_404_is_not_found_and_an_answer_is_only_200_304_or_404() -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        status = int(request.url.path.rsplit("/", 1)[1])
        return httpx.Response(status, headers={"Content-Range": "bytes 0-9/100"})

    budget = nbm.Budget()
    budget.start()
    http = nbm.NbmHttp(httpx.Client(transport=httpx.MockTransport(handle)), budget)
    with pytest.raises(ndfd.NotFoundError):
        http.ranged("https://bucket.example/404")(0, 10)
    for ok in (200, 304, 404):
        assert http.answer(f"https://api.example/{ok}", {}, 100).status_code == ok
    with pytest.raises(nbm.NbmUnreadableError, match="403"):
        http.answer("https://api.example/403", {}, 100)


def test_a_spent_budget_places_no_zip_and_reads_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    # The ZIP placement takes about a second on the national directory: a worker whose budget
    # a slow files task used up never starts it past the deadline.
    bucket = tf.Bucket()
    read = tf.reader(bucket, tf.api_with(None))
    placed: list[int] = []
    monkeypatch.setattr(zips, "zip_places", lambda *_a, **_k: placed.append(1))
    read.budget.until = read.budget.clock() - 1.0
    with pytest.raises(nbm.NbmSlowError):
        read.blend(tf.directory(), tf.DAY, tf.CYCLE, NOW)
    assert placed == []
    assert bucket.requests == []


def test_a_fits_json_is_parsed_once_a_body_and_a_left_out_fit_said_once(
    capsys: pytest.CaptureFixture[str],
) -> None:
    body = {"schema_version": trial.FILES_SCHEMA_VERSION, "fits": [{"not": "a fit"}]}
    api = tf.api_with(tf.switch_bytes("A"), json.dumps(body).encode())
    read = tf.reader(tf.Bucket(), api)
    for _ in range(3):  # the first read, then two 304s
        found = read.files()
        assert found.fits == ()
        assert found.fits_fresh
    assert capsys.readouterr().out.count("a fit is left out") == 1
    # A new body is parsed anew.
    api.files[f"{trial_read.LIVE_PREFIX}/{trial_read.FITS}"] = json.dumps(
        {**body, "fits": [{"still": "not one"}]}
    ).encode()
    assert read.files().fits == ()
    assert capsys.readouterr().out.count("a fit is left out") == 1
