"""G12b's standing blocks (SYNTHETIC stations): a source whose every read for 12 hours was a 401
or 403 leaves the share while no more than 15% of the polled sources are blocked, so one
platform's lasting block of the runner no longer holds the share at 0.84-0.88 on mornings and
0.35-0.58 on day passes (the 97 to 102 holds since Dec 2 2026, against 7 before). A new block
still counts for its first 12 hours, and a broad one (more blocked sources than the cap, new
or lasting) counts in full, as before."""

import json
import math
import random
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from live.test_cadence import at, cadence, station
from live.test_health_window import PASS_READS, Health, reads_of, refuses
from snowlight.live.cadence import (
    BLOCKED_FOR,
    STANDING_AFTER,
    STANDING_CAP,
    Blocks,
    Cadence,
    merge_holds,
)
from snowlight.live.causes import Cause
from snowlight.live.ingest import SourceRead
from snowlight.live.ledger import Outcome

OTHERS = (
    Outcome.OK,
    Outcome.NOT_MODIFIED,
    Outcome.EMPTY,
    Outcome.ERROR,
    Outcome.PARTIAL,
    Outcome.LATE,
    Outcome.DEFERRED,
)
"""Every outcome but a refusal: each ends a run of refusals."""


def wait_of(outcome: Outcome) -> float | None:
    return 60.0 if outcome is Outcome.DEFERRED else None


@pytest.mark.parametrize("other", OTHERS, ids=lambda outcome: outcome.value)
def test_a_refusal_run_keeps_its_first_refusal_until_any_other_outcome(other: Outcome) -> None:
    clock = cadence()
    sid = "synthetic-ks"
    first = at("2026-12-08 15:20:01")
    clock.record(first, [(sid, Outcome.BLOCKED, None)])
    assert clock.clocks[sid].refused_since == first
    # refused again at its re-read: the run goes on from its first refusal
    again = first + BLOCKED_FOR + timedelta(minutes=5)
    clock.record(again, [(sid, Outcome.BLOCKED, None)])
    assert clock.clocks[sid].refused_since == first
    # any other answer ends it
    answered = again + BLOCKED_FOR + timedelta(minutes=5)
    clock.record(answered, [(sid, other, wait_of(other))])
    assert clock.clocks[sid].refused_since is None
    # and a refusal after it starts a new run
    later = answered + timedelta(minutes=30)
    clock.record(later, [(sid, Outcome.BLOCKED, None)])
    assert clock.clocks[sid].refused_since == later
    # the outcome alone never starts one
    fresh = cadence()
    fresh.record(first, [(sid, other, wait_of(other))])
    assert fresh.clocks[sid].refused_since is None


def test_a_refusal_long_after_its_hold_ended_starts_a_new_run() -> None:
    clock = cadence(station("synthetic-a"), station("synthetic-b"))
    first = at("2026-03-10 15:00:01")
    clock.record(
        first, [("synthetic-a", Outcome.BLOCKED, None), ("synthetic-b", Outcome.BLOCKED, None)]
    )
    ended = first + BLOCKED_FOR
    # read again 12 hours after its hold ended: still the same run
    clock.record(ended + STANDING_AFTER, [("synthetic-a", Outcome.BLOCKED, None)])
    assert clock.clocks["synthetic-a"].refused_since == first
    # 30 days unread, then refused: a new block, not standing for its first 12 hours
    later = ended + timedelta(days=30)
    clock.record(later, [("synthetic-b", Outcome.BLOCKED, None)])
    assert clock.clocks["synthetic-b"].refused_since == later
    assert "synthetic-b" not in clock.blocks(later + timedelta(hours=1), 100).standing
    assert "synthetic-b" in clock.blocks(later + STANDING_AFTER, 100).standing
    # one second past 12 hours after the hold's end starts a new run too
    past = ended + STANDING_AFTER + BLOCKED_FOR + STANDING_AFTER + timedelta(seconds=1)
    clock.record(past, [("synthetic-a", Outcome.BLOCKED, None)])
    assert clock.clocks["synthetic-a"].refused_since == past


def test_a_block_stands_twelve_hours_after_its_first_refusal() -> None:
    clock = cadence(station("synthetic-a"), station("synthetic-b"), station("synthetic-c"))
    refused = at("2026-12-08 15:20:01")
    clock.record(
        refused,
        [
            ("synthetic-a", Outcome.BLOCKED, None),
            ("synthetic-b", Outcome.BLOCKED, None),
            ("synthetic-c", Outcome.DEFERRED, 600.0),
            ("synthetic-gone", Outcome.BLOCKED, None),  # not a station of the cadence
        ],
        {
            "synthetic-a": Cause.REFUSED_403.value,
            "synthetic-b": Cause.REFUSED_401.value,
            "synthetic-c": Cause.DEFERRED.value,
            "synthetic-gone": Cause.REFUSED_403.value,
        },
    )
    both = frozenset({"synthetic-a", "synthetic-b"})
    young = clock.blocks(refused + STANDING_AFTER - timedelta(seconds=1), 100)
    assert young.blocked == both
    assert young.standing == young.left_out == frozenset()
    grown = clock.blocks(refused + STANDING_AFTER, 100)
    assert grown.standing == grown.left_out == both
    assert grown.line() == "2 blocked, 2 standing, 2 left out (cap 15)"
    assert clock.blocks(refused + BLOCKED_FOR, 100).blocked == frozenset()
    assert timedelta(hours=12) == STANDING_AFTER < BLOCKED_FOR


def test_past_the_cap_every_block_counts_again_at_once() -> None:
    ids = [f"synthetic-{n:02d}" for n in range(20)]
    clock = cadence(*(station(sid) for sid in ids))
    now = at("2026-12-09 10:25:01")
    standing, new = ids[:15], ids[15]
    clock.record(now - timedelta(hours=13), [(sid, Outcome.BLOCKED, None) for sid in standing])
    assert len(clock.blocks(now, 100).left_out) == 15  # cap 15: all 15 out
    clock.record(now, [(new, Outcome.BLOCKED, None)])
    over = clock.blocks(now, 100)
    assert (len(over.blocked), len(over.standing), over.left_out) == (16, 15, frozenset())
    # the 15 are refused again at their re-reads (when their holds end), and the new one
    # answers at its own: back under the cap
    held = now + timedelta(hours=11, minutes=5)
    clock.record(held, [(sid, Outcome.BLOCKED, None) for sid in standing])
    reread = now + BLOCKED_FOR
    clock.record(reread, [(new, Outcome.OK, None)])
    assert clock.blocks(reread, 100).left_out == frozenset(standing)
    assert math.floor(STANDING_CAP * 853) == 127  # the polled sources at the landing
    nothing = clock.blocks(reread, 0)
    assert nothing.cap == 0
    assert nothing.standing == frozenset(standing)
    assert nothing.left_out == frozenset()


def test_a_refused_re_read_stays_out_and_an_answer_brings_it_back() -> None:
    clock = cadence(station("synthetic-a"), station("synthetic-b"))
    both = ["synthetic-a", "synthetic-b"]
    refused = at("2026-12-08 15:20:01")
    clock.record(refused, [("synthetic-a", Outcome.BLOCKED, None)])
    assert clock.blocks(refused + STANDING_AFTER, 10).left_out == {"synthetic-a"}
    # its hold ends: the cadence reads it again, and it is refused again
    reread = refused + BLOCKED_FOR + timedelta(minutes=5)
    assert "synthetic-a" in {item.id for item in clock.due(reread, both)}
    clock.record(reread, [("synthetic-a", Outcome.BLOCKED, None)])
    assert clock.clocks["synthetic-a"].refused_since == refused
    blocks = clock.blocks(reread, 10)
    assert "synthetic-a" in blocks.left_out
    assert "synthetic-a" in clock.recently_due(reread)
    assert "synthetic-a" not in clock.recently_due(reread) - blocks.left_out
    # at the next re-read it answers: it counts by that answer at once
    answered = reread + BLOCKED_FOR + timedelta(minutes=5)
    assert "synthetic-a" in {item.id for item in clock.due(answered, both)}
    clock.record(answered, [("synthetic-a", Outcome.OK, None)])
    back = clock.clocks["synthetic-a"]
    assert back.refused_since is None
    assert clock.blocks(answered, 10).blocked == frozenset()
    assert "synthetic-a" in clock.recently_due(answered)


def test_refused_since_is_kept_and_an_older_cadence_json_reads_it_from_its_last_refusal(
    tmp_path: Path,
) -> None:
    path = tmp_path / "cadence.json"
    stations = (station("synthetic-a"), station("synthetic-b"), station("synthetic-c"))
    clock = cadence(*stations, path=path)
    first = at("2026-12-07 15:20:01")
    clock.record(
        first,
        [("synthetic-a", Outcome.BLOCKED, None), ("synthetic-b", Outcome.OK, None)],
        {"synthetic-a": Cause.REFUSED_403.value, "synthetic-b": Cause.OK.value},
    )
    clock.record(
        first + BLOCKED_FOR + timedelta(minutes=5), [("synthetic-a", Outcome.BLOCKED, None)]
    )
    clock.save()
    assert cadence(*stations, path=path).clocks == clock.clocks
    document = json.loads(path.read_text())
    assert document["version"] == 1
    assert document["sources"]["synthetic-a"]["refused_since"] == first.isoformat()
    assert "refused_since" not in document["sources"]["synthetic-b"]

    # a file kept before the runs were: a block counts from its last refusal, the start of
    # the pass that set its hold (a merged hold's last pass may be older)
    last = at("2026-12-08 15:20:01")
    older: dict[str, dict[str, object]] = {
        "synthetic-a": {
            "last_pass": last.isoformat(),
            "outcome": "blocked",
            "not_before": (last + BLOCKED_FOR).isoformat(),
            "cause": "refused_403",
        },
        "synthetic-b": {"last_pass": last.isoformat(), "outcome": "ok", "not_before": None},
        "synthetic-c": {
            "last_pass": (last - timedelta(hours=30)).isoformat(),
            "outcome": "blocked",
            "not_before": (last + BLOCKED_FOR).isoformat(),
        },
    }
    path.write_text(json.dumps({"version": 1, "sources": older}))
    loaded = cadence(*stations, path=path)
    assert loaded.clocks["synthetic-a"].refused_since == last
    assert loaded.clocks["synthetic-b"].refused_since is None
    assert loaded.clocks["synthetic-c"].refused_since == last
    young = last + STANDING_AFTER - timedelta(seconds=1)
    assert loaded.blocks(young, 100).standing == frozenset()
    standing = loaded.blocks(last + STANDING_AFTER, 100).standing
    assert standing == {"synthetic-a", "synthetic-c"}

    def reload(**changed: object) -> Cadence:
        body = {**older, "synthetic-a": {**older["synthetic-a"], **changed}}
        path.write_text(json.dumps({"version": 1, "sources": body}))
        return cadence(*stations, path=path)

    # a block with no hold's end counts from its last pass
    assert reload(not_before=None).clocks["synthetic-a"].refused_since == last
    # a run kept on a clock that is not blocked is no run
    on_ok = reload(outcome="ok", not_before=None, refused_since=first.isoformat())
    assert on_ok.clocks["synthetic-a"].refused_since is None
    # a run that does not read, or reads without its zone, drops that clock only
    for bad in ("soon", 5, "2026-12-08T15:20:01"):
        dropped = reload(refused_since=bad)
        assert set(dropped.clocks) == {"synthetic-b", "synthetic-c"}


def test_a_merged_hold_starts_its_run_at_its_own_refusal(tmp_path: Path) -> None:
    path = tmp_path / "cadence.json"
    clock = cadence(station("synthetic-a"), station("synthetic-b"), path=path)
    refused = at("2026-12-07 15:20:01")
    answered = refused - timedelta(hours=2)
    clock.record(answered, [("synthetic-b", Outcome.OK, None)])
    clock.record(refused, [("synthetic-a", Outcome.BLOCKED, None)])
    clock.save()
    # a database hold no later than the file's changes nothing
    assert merge_holds(path, [("synthetic-a", refused + BLOCKED_FOR, "blocked")], refused) == 0
    assert Cadence._load(path)["synthetic-a"].refused_since == refused
    # a later one starts its own run at the pass that set it, never the file's
    later = refused + timedelta(hours=30)
    held = refused + timedelta(hours=7)
    assert merge_holds(path, [("synthetic-a", later, "blocked")], held) == 1
    clocks = Cadence._load(path)
    assert clocks["synthetic-a"].refused_since == refused + timedelta(hours=6)
    assert clocks["synthetic-a"].not_before == later
    # a source the file last read good, blocked since (by the database alone)
    blocked_at = refused + timedelta(hours=1)
    merge_holds(path, [("synthetic-b", blocked_at + BLOCKED_FOR, "blocked")], held)
    assert Cadence._load(path)["synthetic-b"].refused_since == blocked_at
    # a merged wait is no refusal
    merge_holds(path, [("synthetic-c", held + timedelta(hours=1), "deferred")], held)
    assert Cadence._load(path)["synthetic-c"].refused_since is None


def test_a_pass_s_own_reads_leave_out_only_the_standing_blocks_it_read_again() -> None:
    started = at("2026-12-09 10:25:01")
    good = reads_of([f"synthetic-ok-{n}" for n in range(12)], started, PASS_READS)
    refused = reads_of(
        [f"synthetic-held-{n}" for n in range(8)], started, PASS_READS, Outcome.BLOCKED
    )
    reads = [*good, *refused]
    left_out = frozenset(read.source_id for read in refused)
    health = Health()
    health.ingest.due = frozenset(read.source_id for read in good)
    health.ingest.observe(reads, at=started)
    assert health.ingest.gate_share(reads, started) == 0.6
    assert health.ingest.gate_share(reads, started, left_out=left_out) == 1.0
    assert health.ingest.gate_share(reads, started, left_out=()) == 0.6
    # left out, a pass's own reads may fall under 10: the window alone decides
    nine = [*good[:9], *refused]
    health = Health()
    health.ingest.due = frozenset(read.source_id for read in good[:9]) | {"synthetic-due"}
    health.ingest.observe(nine, at=started)
    window = health.ingest.healthy_share(started)
    assert window == 0.9
    assert health.ingest.gate_share(nine, started, left_out=left_out) == window
    assert health.ingest.gate_share(nine, started) == 9 / 17


# --- a rig: 100 SYNTHETIC stations, the loop's order of things -------------------------------

POLLED = 100
"""The rig's polled sources (cap 15)."""

type Answer = Callable[[str], Outcome]


class Rig:
    """The cadence picks, the reads come back, the cadence keeps them with their causes, the
    blocks are counted, and G12b gates as :class:`~snowlight.live.reads.LiveReads` and
    :meth:`~snowlight.live.ingest.Ingest.run_pass` drive it; the share as it was before (over
    every source recently due, nothing left out) is measured beside it."""

    def __init__(self, path: Path) -> None:
        self.ids = [f"synthetic-ny-{n:03d}" for n in range(POLLED)]
        self.stations = tuple(station(sid, fips=("36061",)) for sid in self.ids)
        self.clock = cadence(*self.stations, path=path)
        self.health = Health()
        self.padded = Health()

    def run(
        self, started: datetime, answer: Answer, only: Sequence[str] = ()
    ) -> tuple[float, float, Blocks]:
        if only:
            self.clock.note(started, only)
            picked = list(only)
        else:
            picked = [item.id for item in self.clock.due(started, self.ids)]
        reads = [
            SourceRead(sid, answer(sid), started + PASS_READS * (n + 1) / len(picked))
            for n, sid in enumerate(picked)
        ]
        self.clock.record(
            started,
            [(read.source_id, read.outcome, None) for read in reads],
            {
                read.source_id: (Cause.REFUSED_403 if read.outcome is Outcome.BLOCKED else Cause.OK)
                for read in reads
            },
        )
        self.clock.save()
        blocks = self.clock.blocks(started, POLLED)
        due = self.clock.recently_due(started)
        self.health.ingest.due = due - blocks.left_out
        self.padded.ingest.due = due
        self.health.ingest.observe(reads, at=started)
        self.padded.ingest.observe(reads, at=started)
        share = self.health.ingest.gate_share(reads, started, left_out=blocks.left_out)
        return share, self.padded.ingest.gate_share(reads, started), blocks


def answering(refused: set[str]) -> Answer:
    return lambda sid: Outcome.BLOCKED if sid in refused else Outcome.OK


def test_standing_blocks_leave_the_share_and_a_new_or_broad_block_still_counts(
    tmp_path: Path,
) -> None:
    rig = Rig(tmp_path / "cadence.json")
    start = at("2026-12-09 10:25:01")  # 05:25 in New York: the morning window
    lasting = set(rig.ids[:11])
    rig.clock.record(start - timedelta(hours=13), [(sid, Outcome.BLOCKED, None) for sid in lasting])
    # 11 standing blocks: the share no longer counts them
    share, padded, blocks = rig.run(start, answering(lasting))
    assert padded == 89 / 100
    assert share == 1.0
    assert blocks.left_out == lasting
    assert not refuses(share, None)

    # 5 minutes on, 35 more lists answer 403: 46 blocked, over the cap of 15, all count
    broad = set(rig.ids[11:46])
    refused = lasting | broad
    share, padded, blocks = rig.run(start + timedelta(minutes=5), answering(refused))
    assert blocks.left_out == frozenset()
    assert share == padded == 0.54
    assert refuses(share, 1.0)

    # the 46 refused at every re-read, checked morning and evening for 3 days: the broad
    # block stands (every run 12 hours or more) and still counts in full, as before
    checks = [
        start + timedelta(days=day, hours=hours)
        for day in range(4)
        for hours in (0, 13)
        if (day, hours) != (0, 0)
    ]
    for started in checks[:-1]:
        share, padded, blocks = rig.run(started, answering(refused))
        assert len(blocks.blocked) == 46
        assert blocks.left_out == frozenset()
        assert share == padded
        assert refuses(share, None)
    assert len(blocks.standing) == 46

    # day 4: the 35 answer at their re-read; the 11 left are under the cap and leave again
    share, padded, blocks = rig.run(checks[-1], answering(lasting))
    assert blocks.left_out == lasting
    assert share == 1.0
    assert not refuses(share, None)

    # a new block of 4 on top of them (15 blocked, the cap): it counts for 12 hours
    new = set(rig.ids[46:50])
    onset = checks[-1] + timedelta(hours=11)
    for hours in (0, 6, 11):
        share, padded, blocks = rig.run(onset + timedelta(hours=hours), answering(lasting | new))
        assert len(blocks.blocked) == 15
        assert blocks.left_out == lasting
        assert share == 85 / 89
    share, padded, blocks = rig.run(onset + STANDING_AFTER, answering(set()))
    assert blocks.left_out == lasting | new
    assert share == 1.0

    # a new run: its first pass reads 3 sources, and the standing blocks do not refuse it
    # (``only`` stands for a cadence pass that picked these 3, not the CLI's ``--only``,
    # which counts every polled source due)
    restart = onset + STANDING_AFTER + timedelta(minutes=5)
    successor = Rig(tmp_path / "cadence.json")
    share, padded, blocks = successor.run(restart, answering(set()), only=rig.ids[60:63])
    assert blocks.left_out == lasting | new
    assert padded == 3 / 18
    assert share == 1.0
    assert not refuses(share, None)


def test_leaving_standing_blocks_out_never_hides_more_than_them_and_never_lowers_the_share() -> (
    None
):
    """1000 SYNTHETIC passes with jittered starts and random outcomes: the left-out set is only
    ever standing blocks, the share with them left out is never under the share before, and
    over the cap it is the share before exactly."""
    rng = random.Random(20261208)  # noqa: S311 - a seeded test schedule, not a secret
    anywhere = [station(f"synthetic-any-{n:02d}", fips=("99999",)) for n in range(40)]
    calm = [station(f"synthetic-la-{n:02d}", fips=("06037",), poll=30) for n in range(20)]
    clock = cadence(*anywhere, *calm)
    ids = sorted(clock.stations)
    always = set(ids[::12])  # 5 sources refused at every read
    burst = set(ids[1::4][:15])  # 15 more refused in passes 300-419
    new, old = Health(), Health()
    started = at("2026-12-09 10:00")
    over = under = higher = 0
    for index in range(1000):
        started += timedelta(minutes=5) if rng.random() < 0.85 else timedelta(minutes=2.5)
        started += timedelta(seconds=rng.uniform(0, 2))
        due = clock.due(started, ids)
        reads = []
        for item in due:
            burst_on = item.id in burst and 300 <= index < 420
            if item.id in always or burst_on or rng.random() < 0.0002:
                outcome = Outcome.BLOCKED
            else:
                outcome = rng.choice(
                    (Outcome.OK, Outcome.OK, Outcome.OK, Outcome.ERROR, Outcome.LATE)
                )
            reads.append(SourceRead(item.id, outcome, started + PASS_READS * rng.random()))
        clock.record(started, [(read.source_id, read.outcome, None) for read in reads])
        blocks = clock.blocks(started, len(ids))
        recent = clock.recently_due(started)
        new.ingest.due = recent - blocks.left_out
        old.ingest.due = recent
        new.ingest.observe(reads, at=started)
        old.ingest.observe(reads, at=started)
        assert new.ingest.due | blocks.left_out == recent
        assert not new.ingest.due & blocks.left_out
        for sid in blocks.left_out:
            kept = clock.clocks[sid]
            assert kept.outcome is Outcome.BLOCKED
            assert kept.not_before is not None
            assert kept.not_before > started
            assert kept.refused_since is not None
            assert started - kept.refused_since >= STANDING_AFTER
        was = old.ingest.gate_share(reads, started)
        now = new.ingest.gate_share(reads, started, left_out=blocks.left_out)
        if len(blocks.blocked) > blocks.cap:
            over += 1
            assert blocks.left_out == frozenset()
            assert now == was
        under += bool(blocks.left_out)
        higher += now > was
        assert now >= was
    assert over > 0
    assert under > 0
    assert higher > 0  # leaving them out did lift the share
