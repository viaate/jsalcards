"""The trial's part of ``competitor score`` stays well inside the score step's 8 minutes on a
made-up stretch of storms (every value made up)."""

import time
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np

from snowlight.competitor import pairs, trial_board, trial_issue
from snowlight.competitor.pairs import Issue
from snowlight.competitor.places import Directory
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

DISTRICTS = 3000
STORM_DAYS = 24


def test_the_trial_score_of_many_storm_days_stays_inside_its_step_perf(tmp_path: Path) -> None:
    rng = np.random.default_rng(3)
    settings = trial.load_settings()
    start = settings.rule.start
    model_id = trial.model_sha256(settings)
    fips = {state: code for code, state in STATE_BY_FIPS.items() if state in REGION_OF}
    states = sorted(fips)
    leaids = tuple(f"{fips[states[i % len(states)]]}{i:05d}" for i in range(DISTRICTS))
    directory = Directory(
        school_ids=("s",),
        district_ids=leaids,
        lat=np.zeros(1),
        lon=np.zeros(1),
        district=np.zeros(1, dtype=np.int64),
        kind=np.zeros(1, dtype=np.uint8),
        generated_on="2026-10-14",
    )
    truth = rng.beta(0.6, 1.4, DISTRICTS)
    weights = rng.integers(1, 20, DISTRICTS)
    days: list[date] = []
    day = start.date()
    while len(days) < STORM_DAYS:
        if day.isoweekday() <= 5:
            days.append(day)
        day += timedelta(days=1)
    store = DirPublisher(tmp_path / "host")
    index = trial_issue.Index()
    files: dict[str, bytes] = {}
    ys: dict[tuple[date, str], dict[int, int]] = {}
    for day in days:
        for issue in Issue:
            a = np.clip(np.round(truth * 100 + rng.normal(0, 15, DISTRICTS)), 1, 99)
            c = np.clip(np.round(truth * 100 + rng.normal(0, 10, DISTRICTS)), 1, 99)
            y = (rng.random(DISTRICTS) < truth).astype(int)
            ys[(day, issue.value)] = dict(enumerate(y.tolist()))
            rows = tuple(
                trial_issue.CRow(
                    k,
                    leaids[k],
                    states[k % len(states)],
                    int(weights[k]),
                    int(a[k]),
                    int(c[k]),
                    int(c[k]),
                    300,
                    0,
                    k % 2,
                    int(a[k]),
                )
                for k in range(DISTRICTS)
            )
            moment = pairs.issued_at(day, issue)
            cf = trial_issue.CFile(
                day,
                issue,
                moment,
                trial_issue.zulu(moment - timedelta(minutes=23)),
                moment - timedelta(hours=3),
                moment - timedelta(hours=2),
                directory.stamp(),
                model_id,
                1 if issue is Issue.MORNING else 0,
                None,
                "A",
                rows,
            )
            key = trial_issue.key_of(day, issue)
            files[key] = trial_issue.to_bytes(cf)
            index.made[(day.isoformat(), issue.value)] = {
                "day": day.isoformat(),
                "issue": issue.value,
                "key": key,
                "districts": len(rows),
            }
    files[trial_issue.INDEX_KEY] = index.to_bytes(start)
    store.write(files)
    now = datetime.combine(days[-1] + timedelta(days=4), datetime.min.time(), tzinfo=UTC)

    def run(at: datetime) -> tuple[float, trial_board.Result]:
        began = time.monotonic()
        found = trial_board.score_trial(
            store,
            directory,
            frozenset(days),
            lambda cf: ys[(cf.day, cf.issue.value)],
            [],
            at,
            settings,
        )
        return time.monotonic() - began, found

    first, found = run(now)
    store.write(found.files)
    assert found.key["rows"] == STORM_DAYS * 2 * DISTRICTS
    assert found.key["fits"] == STORM_DAYS  # a backlog: one fit a day
    steady, again = run(now + timedelta(hours=8))
    assert again.files == {}
    # The step's limit is 8 minutes; the files' reads from the public copy come on top.
    assert first < 120
    assert steady < 30
