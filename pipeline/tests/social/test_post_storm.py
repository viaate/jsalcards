"""Storm runs of ``snowlight social post`` (a ``workflow_dispatch`` run of kind ``storm`` or
``queue``) against the fakes (mocked HTTP only). Stories, numbers and names are SYNTHETIC."""

import io
import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from snowlight.cli import main
from snowlight.social import post as post_module
from snowlight.social import render as render_module
from snowlight.social.cards import storm_alt
from snowlight.social.cli import Output
from snowlight.social.post import Deps, draft_mark, run
from snowlight.social.report import Prev, write
from snowlight.social.store import TABLES, Store, StoreError
from snowlight.social.storm import Named, Story
from snowlight.social.xapi import XClient
from social import fakes
from social.fakes import PNG, World, make_root, queued
from social.storm_world import FAR, closings, ring
from social.storm_world import World as StormWorld

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
"""07:00 Eastern: inside the morning window."""
FACTS = fakes.FACTS.replace("HAIKU_POSTS = on\n", "HAIKU_POSTS = on\n\nSTORM_POSTS = on\n").replace(
    "- [COMING] closings: Live closings on the map at launch. | terms: closings on the map, glow",
    "- [LIVE] closings: Real school closings and delays go into Snowlight within minutes, and"
    " the map shows them to everyone. | terms: closings, closing, closed, delays, delayed",
)


def story(  # noqa: PLR0913 - a story's parts
    *,
    kind: str = "m",
    code: str = "5",
    fips: tuple[str, ...] = ("18",),
    counts: tuple[int, int, int] = (60, 10, 0),
    total: int = 220,
    closings_at: datetime = NOW - timedelta(minutes=5),
    part: str = "m",
    day_word: str = "today",
) -> Story:
    where = {"m": "the <City> area", "d": "<District A> Schools"}.get(kind, "Indiana")
    return Story.model_validate(
        {
            "kind": kind,
            "slot": f"storm-2026-12-02-{part}-{kind}{code}-{'.'.join(fips)}",
            "part": part,
            "day": "2026-12-02",
            "day_word": day_word,
            "zone": "America/New_York",
            "where": where,
            "city": None if kind in {"s", "w"} else "<City>",
            "state": "Indiana",
            "tags": ("#INwx",),
            "fips": fips,
            "closed": counts[0],
            "delayed": counts[1],
            "remote": counts[2],
            "total": total,
            "named": [Named(index=3, name="<District B> Schools", status=0, schools=12)]
            if kind != "d"
            else [Named(index=3, name=where, status=0, schools=total)],
            "closings_at": closings_at.isoformat(),
        }
    )


def picture(tmp: Path, one: Story, *, slot: str | None = None, taken_at: datetime = NOW) -> Path:
    """A storm render's folder: the picture naming the story's slot, the storm card, the story."""
    folder = tmp / "picture"
    folder.mkdir(exist_ok=True)
    for stale in folder.iterdir():
        stale.unlink()
    (folder / "picture.png").write_bytes(PNG + b"MAP")
    (folder / "storm.png").write_bytes(PNG + b"STORM")
    card = {
        "post": "storm",
        "style": "c",
        "why": "SYNTHETIC: c-left is the first style that fits",
        "alt": storm_alt(one),
        "file": "storm.png",
        "fallback": False,
    }
    (folder / "storm.json").write_text(json.dumps(card))
    note = {
        "kind": "closings",
        "query": "?at=41.0000,-85.0000,8.5",
        "shows": "SYNTHETIC storm picture of the closed and delayed schools of the <City> area",
        "taken_at": taken_at.isoformat(),
        "current": True,
        "lit": one.lit,
        "seen": {"lit": one.lit, "closings_read": True},
        "file": "picture.png",
        "slot": slot or one.slot,
    }
    (folder / "picture.json").write_text(json.dumps(note))
    (folder / "story.json").write_text(one.model_dump_json())
    return folder


class Storm:
    def __init__(
        self,
        tmp: Path,
        world: World,
        *,
        locked: bool = False,
        facts: str = FACTS,
        queue: tuple[str, ...] = ("0001",),
    ) -> None:
        self.root = make_root(tmp, queue=[queued(name) for name in queue], facts=facts)
        (self.root / "web").mkdir()
        (self.root / "web" / "index.html").write_text(
            "<form class='lock-form'></form>" if locked else "<html></html>"
        )
        self.tmp = tmp
        self.world = world
        self.now = NOW
        self.picture: Path | None = None
        self.logs: list[str] = []

    def __call__(
        self,
        kind: str = "storm",
        event: str = "workflow_dispatch",
        schedule: str = "",
        actor: str = "github-actions[bot]",
    ) -> int:
        environment = fakes.env(
            GITHUB_ACTIONS="true",
            GITHUB_RUN_ID=str(2001 + len(self.logs)),
            SOCIAL_SCHEDULE=schedule,
            GITHUB_ACTOR=actor,
            GITHUB_TRIGGERING_ACTOR=actor,
        )
        stream = io.StringIO()
        output = Output(environment, stream)
        client = self.world.client()
        deps = Deps(
            http=client,
            x=XClient(client, mask=output.mask, sleep=lambda _s: None),
            say=output.say,
            mask=output.mask,
            now=lambda: self.now,
            db_pause=0.0,
        )
        code = run(environment, self.root, event, deps, self.picture, kind)
        self.logs.append(stream.getvalue())
        return code

    @property
    def log(self) -> str:
        return self.logs[-1]

    def rows(self, sql: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        return self.world.d1.rows(sql, params)

    def keep(self, slot: str, lead: int, count: int, total: int, at: datetime) -> None:
        """The numbers a claimed storm report kept (store.keep_storm)."""
        self.world.d1.db.execute(
            "INSERT INTO social_storms (slot, lead, count, total, closings_at) VALUES"
            " (?, ?, ?, ?, ?)",
            (slot, lead, count, total, at.isoformat()),
        )

    def seed(self, slot: str, *, kind: str = "storm", claimed: datetime | None = None) -> None:
        for table in TABLES:
            self.world.d1.db.execute(table)
        at = (claimed or NOW - timedelta(hours=2)).isoformat()
        self.world.d1.db.execute(
            "INSERT INTO social_posts (slot, kind, style, day, state, image, claimed_at, run)"
            " VALUES (?, ?, 'dev_log', ?, 'posted', 'x', ?, 'old')",
            (slot, kind, (claimed or NOW).date().isoformat(), at),
        )


@pytest.fixture
def world() -> World:
    return World()


def go(tmp: Path, world: World, one: Story | None = None, **options: Any) -> Storm:
    runner = Storm(tmp, world, **options)
    one = one or story()
    runner.picture = picture(tmp, one)
    return runner


def test_a_dispatched_storm_run_posts_the_storm_report_alone(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    assert runner() == 0
    assert len(world.x.posts) == 1
    assert world.x.posts[0]["text"] == write(story())
    (row,) = runner.rows("SELECT * FROM social_posts")
    assert (row["slot"], row["kind"], row["state"]) == (story().slot, "storm", "posted")
    assert runner.rows("SELECT * FROM social_haiku_days") == []
    assert (runner.root / "social" / "queue" / "0001.json").is_file()  # the queue waits


def _browserless(monkeypatch: pytest.MonkeyPatch, files: StormWorld, lit: int) -> None:
    """The render with everything real but the browser: the page's files are ``files``, whose
    first ``lit`` schools are closed today, and the picture and the storm card are stubs."""
    stamp = "2026-12-02T11:55:00Z"
    days = (NOW.date(), NOW.date() + timedelta(days=1))

    @contextmanager
    def opened(*_: object, **__: object) -> Iterator[Any]:
        yield SimpleNamespace(
            attempt=SimpleNamespace(
                take=lambda _page, _picture, out: (out / "picture.png").write_bytes(PNG)
            ),
            page=None,
            directory=files.directory(),
            closings=closings(files, {days[0]: dict.fromkeys(range(lit), 0)}, stamp),
            zones=files.predictions(days, stamp),
        )

    def card(_browser: object, _taken: object, one: Story, _map: Path, out: Path, **_: Any) -> None:
        drawn = {"post": "storm", "style": "c", "why": "SYNTHETIC", "alt": storm_alt(one)}
        drawn |= {"file": "storm.png"}
        (out / "storm.png").write_bytes(PNG + b"STORM")
        (out / "storm.json").write_text(json.dumps({**drawn, "fallback": False}))

    monkeypatch.setattr(render_module, "_open", opened)
    monkeypatch.setattr(render_module, "storm_card", card)
    monkeypatch.setattr(render_module, "sync_playwright", contextmanager(_nothing))
    monkeypatch.setattr(
        render_module, "launch", lambda *_, **__: SimpleNamespace(close=lambda: None)
    )


def _nothing() -> Iterator[Any]:
    yield SimpleNamespace(chromium=None)


def test_a_storm_of_4000_closed_schools_goes_from_the_render_job_to_x(
    tmp_path: Path,
    world: World,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The workflow's own steps (render, relay-out, relay-in, post): the note the render writes
    holds no school's place, so the biggest storm's fits the relay as the smallest's does."""
    from snowlight.social.picture import Taken  # noqa: PLC0415
    from snowlight.social.rules import parse_facts  # noqa: PLC0415

    files = StormWorld()
    for n in range(50):
        index = files.district(f"<District S{n}> Schools")
        files.schools(ring(FAR[0], FAR[1], 200, 2.0 + n / 5, turn=n), index)
    _browserless(monkeypatch, files, 4000)
    folder, taken = tmp_path / "render", tmp_path / "taken"
    shown = render_module.render(
        folder,
        facts=parse_facts(FACTS),
        now=lambda: NOW,
        say=print,
        storm=render_module.StormInputs("live", (), ()),
    )
    assert shown is not None, capsys.readouterr().out
    assert (len(shown.seen.marks), len(shown.seen.spots)) == (4000, 4000)  # the card's own
    capsys.readouterr()
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    assert main(["social", "relay-out", "--dir", str(folder)]) == 0
    log = capsys.readouterr().out
    assert "::warning::" not in log
    (tmp_path / "render.log").write_text(log)
    digest = (tmp_path / "output").read_text().strip().removeprefix("digest=")
    relay_in = ["social", "relay-in", "--log", str(tmp_path / "render.log"), "--digest", digest]
    assert main([*relay_in, "--out", str(taken)]) == 0
    runner = Storm(tmp_path, world)
    runner.picture = taken
    assert runner() == 0
    assert len(world.x.posts) == 1, runner.log
    assert "4,000 public schools closed (40% of the state's)" in world.x.posts[0]["text"]
    note = Taken.model_validate_json((taken / "picture.json").read_text())
    assert (note.seen.marks, note.seen.spots, note.seen.lit) == ((), (), 4000)


def test_a_dispatched_queue_run_posts_the_queue_alone(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    runner.picture = None
    assert runner("queue") == 0
    assert len(world.x.posts) == 1
    assert world.x.posts[0]["text"] == queued("0001")["text"]
    assert runner.rows("SELECT slot FROM social_posts") == [{"slot": "queue:0001"}]
    assert runner("other") == 0
    assert "posts nothing" in runner.log


@pytest.mark.parametrize(
    ("options", "why"),
    [
        ({"locked": True}, "the site is not open"),
        (
            {"facts": FACTS.replace("STORM_POSTS = on", "STORM_POSTS = off")},
            "storm reports are off",
        ),
        ({"facts": FACTS.replace("[LIVE] closings", "[COMING] closings")}, "closings are not LIVE"),
    ],
)
def test_nothing_storm_posts_while_dormant(
    tmp_path: Path, world: World, options: dict[str, Any], why: str
) -> None:
    runner = go(tmp_path, world, **options)
    assert runner() == 0
    assert world.x.posts == []
    assert world.x.refreshes == 0
    assert why in runner.log


def test_no_story_or_another_slots_card_posts_nothing(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    assert runner.picture is not None
    (runner.picture / "story.json").unlink()
    assert runner() == 0
    assert "told no storm story" in runner.log
    runner.picture = picture(tmp_path, story(), slot="storm-2026-12-02-m-m9-18")
    assert runner() == 0
    assert "no fresh storm card of this story" in runner.log
    assert world.x.posts == []


def test_the_closings_must_still_be_current_and_the_clock_in_its_window(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world, story(closings_at=NOW - timedelta(minutes=21)))
    assert runner() == 0
    assert "no longer current" in runner.log
    assert world.x.posts == []
    late = NOW.replace(hour=15)  # 10:00 Eastern: out of the window
    runner.picture = picture(
        tmp_path, story(closings_at=late - timedelta(minutes=5)), taken_at=late
    )
    runner.now = late
    assert runner() == 0
    assert "out of its window" in runner.log
    runner.now = NOW
    runner.picture = picture(tmp_path, story(closings_at=NOW - timedelta(minutes=19)))
    assert runner() == 0
    assert len(world.x.posts) == 1


def test_a_taken_slot_a_full_part_and_a_state_not_outranked_hold_it(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    runner.seed(story().slot)
    assert runner() == 0
    assert "its slot is taken" in runner.log
    world2 = World()
    runner = go(tmp_path / "b", world2)
    runner.seed("storm-2026-12-02-m-w18-18")  # the statewide story of the same state
    assert runner() == 0
    assert "shares a state and is not outranked" in runner.log
    world3 = World()
    runner = go(tmp_path / "c", world3)
    runner.seed("storm-2026-12-02-m-d1-26")
    runner.seed("storm-2026-12-02-m-d2-27")
    assert runner() == 0
    assert "the part already has 2 storm reports" in runner.log
    assert world.x.posts == world2.x.posts == world3.x.posts == []


def test_a_metro_then_its_state_posts_and_an_other_states_story_posts(
    tmp_path: Path, world: World
) -> None:
    state = story(kind="w", code="18", counts=(900, 0, 0), total=2000)
    runner = go(tmp_path, world, state)
    runner.seed(story().slot)  # the metro of the same state, two hours ago
    assert runner() == 0
    assert len(world.x.posts) == 1
    assert "Indiana" in world.x.posts[0]["text"].split("\n")[0]


def test_the_gap_and_the_days_cap(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    runner.seed("storm-2026-12-01-e-m7-26", claimed=NOW - timedelta(minutes=29))
    assert runner() == 0
    assert "under 30 minutes ago" in runner.log
    world2 = World()
    runner = go(tmp_path / "b", world2)
    for n in range(4):
        runner.seed(f"storm-2026-12-01-e-m{n}-3{n}", claimed=NOW - timedelta(hours=1 + n))
    assert runner() == 0
    assert "the day's cap of 4 storm reports" in runner.log
    assert world.x.posts == world2.x.posts == []


def test_a_storm_report_exactly_30_minutes_after_the_last_posts(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    runner.seed("storm-2026-12-01-e-m7-26", claimed=NOW - timedelta(minutes=30))
    assert runner() == 0
    assert len(world.x.posts) == 1


EVENING = "storm-2026-12-02-e-m5-18"
"""The metro's report of the evening before (8:05 PM Eastern)."""


def test_the_morning_after_the_evening_report_posts_only_a_grown_count(
    tmp_path: Path, world: World
) -> None:
    at = datetime(2026, 12, 2, 1, 5, tzinfo=UTC)
    runner = go(tmp_path, world)  # 60 closed this morning
    runner.seed(EVENING, claimed=at)
    runner.keep(EVENING, 0, 60, 220, at)
    assert runner() == 0
    assert "said 60 closed, and the count has not grown" in runner.log
    assert world.x.posts == []
    world2 = World()
    grown = story(counts=(90, 10, 0))
    runner = go(tmp_path / "b", world2, grown)
    runner.seed(EVENING, claimed=at)
    runner.keep(EVENING, 0, 60, 220, at)
    assert runner() == 0
    before = Prev(lead=0, count=60, total=220, at=at)
    assert world2.x.posts[0]["text"] == write(grown, before)
    assert "90 schools closed, up from 60 last night" in world2.x.posts[0]["text"]
    kept = runner.rows("SELECT slot, lead, count, total FROM social_storms ORDER BY slot")
    assert kept == [
        {"slot": EVENING, "lead": 0, "count": 60, "total": 220},
        {"slot": grown.slot, "lead": 0, "count": 90, "total": 220},
    ]
    # another status the evening before: a report of its own, no follow-up
    world3 = World()
    runner = go(tmp_path / "c", world3)
    runner.seed(EVENING, claimed=at)
    runner.keep(EVENING, 1, 80, 220, at)
    assert runner() == 0
    assert world3.x.posts[0]["text"] == write(story())


@pytest.mark.parametrize(
    ("evening", "morning", "said"),
    [
        # A state is "w" from 20% of its schools closed and "s" under it: one place all the same.
        ([("s", 0, 300)], ("w", 900), "900 public schools closed, up from 300 last night"),
        ([("w", 0, 450)], ("s", 380), None),
        ([("w", 0, 500)], ("w", 900), "900 public schools closed, up from 500 last night"),
        # Reported twice that evening: the later report is the one that counts.
        ([("s", 0, 300), ("w", 0, 500)], ("s", 380), None),
        ([("s", 0, 300), ("w", 0, 500)], ("w", 900), "closed, up from 500 last night"),
        # The later one told of delays: the closed schools' own report is the one to compare.
        ([("s", 0, 300), ("w", 1, 500)], ("s", 380), "closed, up from 300 last night"),
        ([("s", 1, 300)], ("w", 900), "900 public schools closed (45% of the state's)"),
    ],
)
def test_a_state_over_20_percent_on_one_side_of_the_night_is_the_same_place(
    tmp_path: Path,
    world: World,
    evening: list[tuple[str, int, int]],
    morning: tuple[str, int],
    said: str | None,
) -> None:
    kind, count = morning
    one = story(kind=kind, code="18", counts=(count, 0, 0), total=2000)
    runner = go(tmp_path, world, one)
    for number, (was, lead, before) in enumerate(evening):
        at = datetime(2026, 12, 2, 0, 5, tzinfo=UTC) + timedelta(minutes=40 * number)
        runner.seed(f"storm-2026-12-02-e-{was}18-18", claimed=at)
        runner.keep(f"storm-2026-12-02-e-{was}18-18", lead, before, 2000, at)
    assert runner() == 0
    if said is None:
        assert world.x.posts == []
        assert f"said {evening[-1][2]} closed, and the count has not grown" in runner.log
    else:
        assert said in world.x.posts[0]["text"]


def test_a_refused_evening_report_is_not_what_the_morning_compares_with(
    tmp_path: Path, world: World
) -> None:
    one = story(kind="s", code="18", counts=(380, 0, 0), total=2000)
    runner = go(tmp_path, world, one)
    at = datetime(2026, 12, 2, 0, 5, tzinfo=UTC)
    for was, before in (("s", 300), ("w", 500)):
        runner.seed(f"storm-2026-12-02-e-{was}18-18", claimed=at)
        runner.keep(f"storm-2026-12-02-e-{was}18-18", 0, before, 2000, at)
    runner.world.d1.db.execute(
        "UPDATE social_posts SET state = 'skipped' WHERE slot = 'storm-2026-12-02-e-w18-18'"
    )
    # The refusal was claimed the evening before by the area's clock, but on this UTC day.
    runner.world.d1.db.execute("UPDATE social_posts SET day = '2026-12-01'")
    assert runner() == 0
    assert "closed, up from 300 last night" in world.x.posts[0]["text"]


def _state(kind: str, closed: int) -> Story:
    """The state's story: statewide (``w``) from 20% of its 2,000 schools, else ``s``."""
    return story(kind=kind, code="18", counts=(closed, 0, 0), total=2000)


@pytest.mark.parametrize("morning", ["s", "w"])
@pytest.mark.parametrize("evening", ["s", "w"])
def test_a_state_is_one_place_whichever_side_of_statewide_its_count_is(
    tmp_path: Path, world: World, evening: str, morning: str
) -> None:
    """A state's share may cross 20% overnight, which changes its kind and so its slot."""
    at = datetime(2026, 12, 2, 1, 5, tzinfo=UTC)
    slot = f"storm-2026-12-02-e-{evening}18-18"
    runner = go(tmp_path, world, _state(morning, 390))
    runner.seed(slot, claimed=at)
    runner.keep(slot, 0, 410, 2000, at)
    assert runner() == 0
    assert "said 410 closed, and the count has not grown" in runner.log
    assert world.x.posts == []
    runner.picture = picture(tmp_path, _state(morning, 500))
    assert runner() == 0
    assert "500 public schools closed, up from 410 last night" in world.x.posts[0]["text"]


def test_a_state_reported_twice_in_the_evening_is_compared_with_its_statewide_report(
    tmp_path: Path, world: World
) -> None:
    at = datetime(2026, 12, 2, 1, 5, tzinfo=UTC)
    runner = go(tmp_path, world, _state("s", 390))
    for kind, count, later in (("s", 300, 0), ("w", 410, 45)):
        slot = f"storm-2026-12-02-e-{kind}18-18"
        runner.seed(slot, claimed=at + timedelta(minutes=later))
        runner.keep(slot, 0, count, 2000, at + timedelta(minutes=later))
    assert runner() == 0
    assert "said 410 closed, and the count has not grown" in runner.log
    assert world.x.posts == []


def test_a_storm_403_skips_its_slot_and_never_holds_the_queue(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    world.x.post_status = 403
    assert runner() == 1
    assert "X refused the storm report" in runner.log
    (row,) = runner.rows("SELECT slot, state FROM social_posts")
    assert row == {"slot": story().slot, "state": "skipped"}
    assert runner.rows("SELECT held FROM social_token") in ([], [{"held": None}])
    world.x.post_status = 201
    runner.picture = None
    assert runner("queue") == 0
    assert [post["text"] for post in world.x.posts] == [queued("0001")["text"]]


def test_a_storm_403_keeps_its_claim_when_the_skip_fails(
    tmp_path: Path, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """S-j: the store cannot mark the slot skipped: the claim is never dropped (the slot
    stays taken, so no later run sends it again) and the owner's issue is told once."""

    def fails(*_args: object) -> None:
        raise StoreError("synthetic")

    monkeypatch.setattr(Store, "skip", fails)
    runner = go(tmp_path, world)
    world.x.post_status = 403
    assert runner() == 1
    assert "its claim stays (never sent again)" in runner.log
    (row,) = runner.rows("SELECT slot, state FROM social_posts")
    assert row == {"slot": story().slot, "state": "claimed"}
    assert runner.log.count("tells the owner what to do") == 1
    assert runner() == 0
    assert "its slot is taken" in runner.log
    assert "tells the owner what to do" not in runner.log
    assert world.x.posts == []


def test_after_a_storm_403_no_storm_report_posts_that_utc_day(tmp_path: Path, world: World) -> None:
    """S4: X refuses a storm report (403): another story's slot later the same UTC day is
    not sent to X (no new issue either); the next UTC day's storm posts again."""
    runner = go(tmp_path, world)
    world.x.post_status = 403
    assert runner() == 1
    uploads = world.x.uploads
    world.x.post_status = 201
    runner.now = NOW + timedelta(minutes=45)
    other = story(code="7", fips=("39",), closings_at=runner.now - timedelta(minutes=5))
    runner.picture = picture(tmp_path, other, taken_at=runner.now)
    assert runner() == 0
    assert "a storm report was refused earlier this UTC day" in runner.log
    assert "tells the owner what to do" not in runner.log
    assert world.x.posts == []
    assert world.x.uploads == uploads
    # the skip of a refused text (check_report) holds the day the same way
    assert runner.rows("SELECT state FROM social_posts") == [{"state": "skipped"}]


def test_a_released_claim_keeps_no_numbers_and_a_reclaim_keeps_its_own(
    tmp_path: Path, world: World
) -> None:
    """B1: an evening claim X answers 429 is released with the numbers it kept; the same slot
    claimed again with 90 closed keeps 90, and the next morning's 75 closed is held as not
    grown (it never says "up from 60")."""
    evening_at = datetime(2026, 12, 2, 0, 10, tzinfo=UTC)  # 7:10 PM Eastern, Dec 1
    first = story(
        part="e",
        counts=(60, 10, 0),
        closings_at=evening_at - timedelta(minutes=5),
        day_word="tomorrow",
    )
    runner = go(tmp_path, world, first)
    runner.now = evening_at
    runner.picture = picture(tmp_path, first, taken_at=evening_at)
    world.x.post_status = 429
    assert runner() == 1
    assert runner.rows("SELECT * FROM social_posts") == []
    assert runner.rows("SELECT * FROM social_storms") == []
    world.x.post_status = 201
    runner.now = evening_at + timedelta(minutes=40)
    second = story(
        part="e",
        counts=(90, 10, 0),
        closings_at=runner.now - timedelta(minutes=5),
        day_word="tomorrow",
    )
    runner.picture = picture(tmp_path, second, taken_at=runner.now)
    assert runner() == 0
    assert len(world.x.posts) == 1
    assert runner.rows("SELECT slot, count FROM social_storms") == [
        {"slot": second.slot, "count": 90}
    ]
    runner.now = NOW
    morning = story(counts=(75, 10, 0))
    runner.picture = picture(tmp_path, morning)
    assert morning.slot.replace("-m-m", "-e-m") == second.slot
    assert runner() == 0
    assert "said 90 closed, and the count has not grown" in runner.log
    assert len(world.x.posts) == 1


def test_keep_storm_follows_the_claim(world: World) -> None:
    """B1, the store: keeping a slot's numbers again replaces them, and a release drops them
    with the claim."""
    store = _store(world)
    at = datetime(2026, 12, 2, 0, 10, tzinfo=UTC)
    assert store.claim("storm-x", kind="storm", style="dev_log", image="i", run="r", now=at)
    store.keep_storm("storm-x", lead=0, count=60, total=220, closings_at=at)
    store.keep_storm("storm-x", lead=0, count=90, total=230, closings_at=at)
    kept = store.storm_kept("storm-x")
    assert kept is not None
    assert (kept.get("count"), kept.get("total")) == (90, 230)
    store.release("storm-x", "r")
    assert world.d1.rows("SELECT * FROM social_storms") == []
    # a release by another run, or of a posted slot, keeps both rows
    assert store.claim("storm-y", kind="storm", style="dev_log", image="i", run="r", now=at)
    store.keep_storm("storm-y", lead=0, count=60, total=220, closings_at=at)
    store.release("storm-y", "other")
    assert store.storm_kept("storm-y") is not None


def test_a_dispatched_run_never_asks_haiku(tmp_path: Path, world: World) -> None:
    runner = Storm(tmp_path, world, queue=())
    for kind in ("queue", "storm"):
        assert runner(kind) == 0
        assert "Haiku" not in runner.log
        assert "Anthropic" not in runner.log
    assert runner.rows("SELECT * FROM social_haiku_days") == []
    assert world.x.posts == []


SLOT_A = datetime(2026, 12, 2, 13, 7, tzinfo=UTC)
LATE = datetime(2026, 12, 2, 21, 14, tzinfo=UTC)
"""The 13:07 slot, 8 hours late."""


def test_a_late_scheduled_run_posts_nothing_once_the_watch_posted_its_slot(
    tmp_path: Path, world: World
) -> None:
    """F4: the watch's own queue run claims the 13:07 slot at 13:09 and keeps it as the
    watch's; the schedule's own run of 13:07, eight hours late, posts nothing and says so;
    the 17:37 slot (another slot) is not served by it."""
    runner = Storm(tmp_path, world, queue=("0001", "0002", "0003"))
    runner.now = datetime(2026, 12, 2, 13, 9, tzinfo=UTC)
    assert runner("queue") == 0
    assert len(world.x.posts) == 1
    assert runner.rows("SELECT slot, post FROM social_watch_slots") == [
        {"slot": "2026-12-02T13:07:00Z", "post": "queue:0001"}
    ]
    runner.now = LATE
    assert runner("", "schedule", "7 13 * * *") == 0
    assert "the 13:07 UTC slot was posted by the watch's run claimed at 13:09 UTC" in runner.log
    assert len(world.x.posts) == 1
    assert runner.rows("SELECT * FROM social_haiku_days") == []
    # a watch claim of slot A never serves slot B, nor a schedule this run cannot read
    assert runner("", "schedule", "37 17 * * *") == 0
    assert len(world.x.posts) == 2
    assert runner("", "schedule", "*/5 * * * *") == 0
    assert len(world.x.posts) == 3


def test_a_watch_claim_not_yet_posted_is_said_as_claimed(tmp_path: Path) -> None:
    """S2: a watch claim still claimed or uncertain serves the slot, and the line says it was
    claimed (it may or may not be on X), never that it was posted."""
    for state in ("claimed", "uncertain"):
        runner = Storm(tmp_path / state, World())
        runner.now = LATE
        _watch_claim(runner, "queue:0900", datetime(2026, 12, 2, 13, 9, tzinfo=UTC))
        runner.world.d1.db.execute("UPDATE social_posts SET state = ?", (state,))
        assert runner("", "schedule", "7 13 * * *") == 0
        assert (
            "the 13:07 UTC slot was claimed by the watch's run at 13:09 UTC (that post may or"
            " may not be on X)" in runner.log
        )
        assert "posted by the watch" not in runner.log
        assert runner.world.x.posts == []


def test_a_persons_queue_dispatch_keeps_no_watch_claim(tmp_path: Path, world: World) -> None:
    """S1: a queue run a person dispatches (from the Actions tab, or a rerun of the watch's
    run) posts the queue but is never kept as the watch's claim, so the slot's scheduled
    run still posts."""
    runner = Storm(tmp_path, world, queue=("0001", "0002", "0003"))
    runner.now = datetime(2026, 12, 2, 13, 9, tzinfo=UTC)
    assert runner("queue", actor="someone") == 0
    assert len(world.x.posts) == 1
    assert "was not started by the storm watch" in runner.log
    assert runner.rows("SELECT * FROM social_watch_slots") == []
    runner.now = LATE
    assert runner("", "schedule", "7 13 * * *") == 0
    assert len(world.x.posts) == 2
    assert post_module.by_watch({"GITHUB_ACTOR": "github-actions[bot]"})
    assert not post_module.by_watch({})
    rerun = {"GITHUB_ACTOR": "github-actions[bot]", "GITHUB_TRIGGERING_ACTOR": "someone"}
    assert not post_module.by_watch(rerun)


def _watch_claim(runner: Storm, post: str, at: datetime) -> None:
    runner.seed(post, kind="queue", claimed=at)
    runner.world.d1.db.execute(
        "INSERT INTO social_watch_slots (slot, post, run, at) VALUES (?, ?, 'w', ?)",
        ("2026-12-02T13:07:00Z", post, at.isoformat()),
    )


def test_while_locked_every_late_scheduled_run_posts_as_before(
    tmp_path: Path, world: World
) -> None:
    """F4: with the site locked a watch claim (there is none while locked: the watch starts
    nothing) changes nothing: two late scheduled runs of the slot both post."""
    runner = Storm(tmp_path, world, locked=True, queue=("0001", "0002"))
    runner.now = LATE
    _watch_claim(runner, "queue:0900", datetime(2026, 12, 2, 13, 9, tzinfo=UTC))
    assert runner("", "schedule", "7 13 * * *") == 0
    assert runner("", "schedule", "7 13 * * *") == 0
    assert len(world.x.posts) == 2
    assert "posted by the watch" not in "".join(runner.logs)


def test_a_push_or_scheduled_claim_never_serves_a_late_run(tmp_path: Path, world: World) -> None:
    """F4: a queue claim after the slot by a push run (or an old claim with no watch record)
    never suppresses the slot's late scheduled run."""
    runner = Storm(tmp_path, world, queue=("0001", "0002"))
    runner.now = datetime(2026, 12, 2, 13, 30, tzinfo=UTC)
    assert runner("", "push") == 0
    assert len(world.x.posts) == 1
    runner.seed("queue:0900", kind="queue", claimed=datetime(2026, 12, 2, 13, 8, tzinfo=UTC))
    assert runner.rows("SELECT * FROM social_watch_slots") == []
    runner.now = LATE
    assert runner("", "schedule", "7 13 * * *") == 0
    assert len(world.x.posts) == 2
    # a watch claim the store later skipped (X refused it) does not serve the slot either
    world2 = World()
    runner = Storm(tmp_path / "b", world2)
    runner.now = LATE
    _watch_claim(runner, "queue:0900", datetime(2026, 12, 2, 13, 9, tzinfo=UTC))
    runner.world.d1.db.execute("UPDATE social_posts SET state = 'skipped'")
    assert runner("", "schedule", "7 13 * * *") == 0
    assert len(world2.x.posts) == 1


def test_a_queue_run_too_late_for_its_slot_keeps_no_watch_claim(
    tmp_path: Path, world: World
) -> None:
    runner = Storm(tmp_path, world)
    runner.now = datetime(2026, 12, 2, 15, 0, tzinfo=UTC)  # 113 min after 13:07
    assert runner("queue") == 0
    assert len(world.x.posts) == 1
    assert runner.rows("SELECT * FROM social_watch_slots") == []
    assert "serves no schedule slot" in runner.log
    runner2 = Storm(tmp_path / "b", World())
    runner2.now = datetime(2026, 12, 3, 1, 30, tzinfo=UTC)  # 00:41, 49 min on
    assert runner2("queue") == 0
    assert runner2.rows("SELECT slot FROM social_watch_slots") == [{"slot": "2026-12-03T00:41:00Z"}]


def test_the_queue_and_the_storm_caps_count_apart(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    for n in range(3):
        runner.seed(f"queue:01{n}", kind="queue", claimed=NOW - timedelta(hours=3 + n))
    assert runner() == 0
    assert len(world.x.posts) == 1
    world2 = World()
    runner = go(tmp_path / "b", world2)
    for n in range(4):
        runner.seed(f"storm-2026-12-01-e-m{n}-3{n}", claimed=NOW - timedelta(hours=1 + n))
    runner.picture = None
    assert runner("queue") == 0
    assert len(world2.x.posts) == 1


def test_a_refused_text_is_red_sends_nothing_and_skips_the_slot(
    tmp_path: Path, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    runner = go(tmp_path, world)
    monkeypatch.setattr(post_module, "write", lambda one, prev: write(one, prev) + "\n@someone")
    assert runner() == 1
    assert world.x.posts == []
    assert "is refused" in runner.log
    (row,) = runner.rows("SELECT slot, state FROM social_posts")
    assert row == {"slot": story().slot, "state": "skipped"}
    monkeypatch.undo()
    assert runner() == 0
    assert "its slot is taken" in runner.log
    assert world.x.posts == []


def test_the_duplicate_guard_posts_nothing_that_an_earlier_post_said(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    runner.seed("queue:0900", kind="queue")
    runner.world.d1.db.execute(
        "INSERT INTO social_marks (slot, mark, at) VALUES ('queue:0900', ?, ?)",
        (draft_mark(write(story())), NOW.isoformat()),
    )
    assert runner() == 0
    assert world.x.posts == []
    assert "an earlier post says the same" in runner.log


def test_a_retry_in_the_same_part_posts_with_the_same_or_a_newer_reading(
    tmp_path: Path, world: World
) -> None:
    """One wording a story: a run X turned away (429: nothing was posted, the claim is let go)
    leaves no mark, so the same story goes out on the next run, from the same closings file or
    a newer one, whose text says its own time."""
    runner = go(tmp_path, world)
    world.x.post_status = 429
    assert runner() == 1
    assert runner.rows("SELECT * FROM social_posts") == []
    world.x.post_status = 201
    assert runner() == 0
    assert [post["text"] for post in world.x.posts] == [write(story())]
    world2 = World()
    runner = go(tmp_path / "b", world2)
    world2.x.post_status = 429
    assert runner() == 1
    world2.x.post_status = 201
    runner.now = NOW + timedelta(minutes=10)
    newer = story(closings_at=NOW + timedelta(minutes=5))
    runner.picture = picture(tmp_path / "b", newer, taken_at=runner.now)
    assert runner() == 0
    assert [post["text"] for post in world2.x.posts] == [write(newer)]
    assert write(newer) != write(story())


def test_a_story_of_the_lock_never_reaches_x(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, locked=True)
    for kind in ("storm", "queue"):
        runner(kind)
    assert all("lock" not in post["text"] for post in world.x.posts)
    assert not any(post["text"] == write(story()) for post in world.x.posts)


def _store(world: World) -> Any:
    from snowlight.social.store import D1, CloudflareSecrets, Store  # noqa: PLC0415

    secrets = CloudflareSecrets.from_env(fakes.env())
    assert secrets is not None
    store = Store(D1.find(world.client(), secrets, pause=0.0))
    store.prepare()
    return store


def test_claim_caps_each_family_apart_and_the_storm_queries(world: World) -> None:
    store = _store(world)
    for n in range(3):
        assert store.claim(
            f"queue:00{n}", kind="queue", style="dev_log", image="i", run="r", now=NOW
        )
    assert not store.claim("queue:009", kind="queue", style="dev_log", image="i", run="r", now=NOW)
    for n in range(4):
        slot = f"storm-2026-12-02-m-m{n}-18"
        assert store.claim(slot, kind="storm", style="dev_log", image="i", run="r", now=NOW)
    assert not store.claim(
        "storm-2026-12-02-e-m9-18", kind="storm", style="dev_log", image="i", run="r", now=NOW
    )
    assert store.posts_on("2026-12-02") == 3
    assert store.storm_today("2026-12-02") == 4
    assert store.storm_part("2026-12-02", "m") == [f"storm-2026-12-02-m-m{n}-18" for n in range(4)]
    assert store.storm_part("2026-12-02", "e") == []
    last = store.last_storm()
    assert last is not None
    assert last["slot"].startswith("storm-2026-12-02-m-")
    store.skip_storm("storm-2026-12-03-m-m1-18", "r", NOW)
    store.skip_storm("storm-2026-12-02-m-m0-18", "r", NOW)  # a claimed slot stays claimed
    assert store.storm_today("2026-12-02") == 4
    assert "storm-2026-12-03-m-m1-18" in store.taken_slots()


def test_chance_posts_have_their_own_cap_for_each_school_day(world: World) -> None:
    store = _store(world)
    # 4:14 PM Pacific on Dec 2: already Dec 3 in UTC, and the school day is Dec 3 too.
    evening = datetime(2026, 12, 3, 0, 14, tzinfo=UTC)
    first, second = date(2026, 12, 3), date(2026, 12, 4)

    def claim(slot: str, kind: str, day: date | None, now: datetime = evening) -> bool:
        return bool(
            store.claim(slot, kind=kind, style="dev_log", image="i", run="r", now=now, day=day)
        )

    earlier = evening - timedelta(hours=2)  # still Dec 2 in UTC: the same school day
    assert claim("chance-2026-12-03-s18-18", "chance", first, earlier)
    assert not claim("chance-2026-12-03-s18-18", "chance", first)  # once ever
    assert claim("chance-2026-12-03-m5-39", "chance", first)
    assert not claim("chance-2026-12-03-m6-29", "chance", first)  # two for one school day
    assert claim("chance-2026-12-04-m6-29", "chance", second)
    # Each family is counted on its own.
    for n in range(4):
        assert claim(f"storm-2026-12-03-e-m{n}-18", "storm", None)
    assert not claim("storm-2026-12-03-e-m9-18", "storm", None)
    for n in range(3):
        assert claim(f"queue:00{n}", "queue", None)
    assert not claim("queue:009", "queue", None)
    assert store.posts_on("2026-12-03") == 3
    assert store.storm_today("2026-12-03") == 4
    assert store.chance_on("2026-12-03") == ["chance-2026-12-03-s18-18", "chance-2026-12-03-m5-39"]
    assert store.chance_on("2026-12-02") == []


def test_a_refused_chance_post_ends_that_school_days_chances_and_no_storms(world: World) -> None:
    store = _store(world)
    assert store.last_story() is None
    assert not store.chance_ended_on("2026-12-03")
    store.skip_storm("chance-2026-12-03-s18-18", "r", NOW, kind="chance", day=date(2026, 12, 3))
    assert store.chance_ended_on("2026-12-03")
    assert not store.chance_ended_on("2026-12-04")
    assert not store.storm_refused_on("2026-12-03")
    assert store.chance_on("2026-12-03") == []
    assert store.last_story() is None  # nothing was sent
    # The newest of either kind, for the 30 minutes between two.
    for slot, kind, minutes in (
        ("storm-2026-12-02-m-m1-18", "storm", 0),
        ("chance-2026-12-03-s39-39", "chance", 20),
    ):
        now = NOW + timedelta(minutes=minutes)
        assert store.claim(slot, kind=kind, style="dev_log", image="i", run="r", now=now)
        last = store.last_story()
        assert last is not None
        assert last["slot"] == slot
    last_storm = store.last_storm()
    assert last_storm is not None
    assert last_storm["slot"] == "storm-2026-12-02-m-m1-18"
    store.skip_storm("storm-2026-12-02-m-m7-18", "r", NOW)
    assert store.storm_refused_on("2026-12-02")
    # A chance post still claimed ends its day's others: what became of it is not known. A
    # posted one does not, and a refused storm report ends no chance posts.
    assert store.chance_ended_on("2026-12-02")
    store.posted("chance-2026-12-03-s39-39", "r", "1", NOW)
    assert not store.chance_ended_on("2026-12-02")


def test_the_storm_alt_text_says_the_storys_day_and_only_its_statuses() -> None:
    from snowlight.social.picture import Taken  # noqa: PLC0415
    from snowlight.social.report import check_alt  # noqa: PLC0415

    evening = story(part="e", counts=(40, 0, 0))
    evening = evening.model_copy(update={"day_word": "tomorrow"})
    alt = storm_alt(evening)
    assert alt == (
        "Snowlight map of <City> area, Indiana: 40 schools closed tomorrow, Wed, Dec 2. The"
        " closed schools glow."
    )
    assert "today" not in alt
    assert check_alt(alt.replace("tomorrow", "today"), evening)
    assert check_alt(alt.replace("closed schools", "closed and delayed schools"), evening)
    both = storm_alt(story(counts=(40, 3, 0)))
    assert both.endswith(" today, Wed, Dec 2. The closed and delayed schools glow.")
    # A picture note written before storm reports (no slot) still loads.
    old = {
        "kind": "closings",
        "query": "?at=41.0000,-85.0000,8.5",
        "shows": "SYNTHETIC picture of the busiest area with schools lit up",
        "taken_at": NOW.isoformat(),
        "current": True,
        "lit": 3,
        "seen": {},
        "file": "picture.png",
    }
    assert Taken.model_validate(old).slot is None
