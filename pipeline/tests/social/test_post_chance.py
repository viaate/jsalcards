"""Chance runs of ``snowlight social post`` (a ``workflow_dispatch`` run of kind ``chance``)
against the fakes (mocked HTTP only). Every chance here is SYNTHETIC, over real place names."""

import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from snowlight.social import outlook
from snowlight.social.chance import STORIES, ChanceStory, school_day
from snowlight.social.content import load
from snowlight.social.outlook import alt_text, write
from snowlight.social.post import chance_on, draft_mark
from snowlight.social.rules import parse_facts
from snowlight.social.store import Store, StoreError
from social.fakes import PNG, World, queued
from social.test_outlook import AT, DAY, FORT_WAYNE, NEW_YORK, district
from social.test_outlook import story as made
from social.test_post_storm import FACTS as STORM_FACTS
from social.test_post_storm import Storm
from social.test_post_storm import picture as storm_picture
from social.test_post_storm import story as storm_story

REPO = Path(__file__).resolve().parents[3]
NOW = AT + timedelta(minutes=10)
"""5:20 PM Eastern on Wednesday, Jan 6, 2027: the evening before a school day, 10 minutes after
the stories' files."""
FACTS = STORM_FACTS.replace("STORM_POSTS = on\n", "STORM_POSTS = on\n\nCHANCE_POSTS = on\n") + (
    "- [LIVE] chances: Snowlight shows each district's chance of a snow day. | terms: chance,"
    " chances\n"
)
MASSACHUSETTS = made("s", None, "Massachusetts", (58, 48, 69), (("Boston", 58), ("Worcester", 65)))
CHICAGO = made("m", "Chicago", "Illinois", (61, 52, 63), zone="America/Chicago")


def cards(
    tmp: Path, *stories: ChanceStory, taken_at: datetime = NOW, slot: str | None = None
) -> Path:
    """A chance render's folder: each story with its picture's note, and its card."""
    folder = tmp / "picture"
    folder.mkdir(exist_ok=True)
    for stale in folder.iterdir():
        stale.unlink()
    for number, story in enumerate(stories, start=1):
        taken = {
            "kind": "chance",
            "query": "?at=41.0793,-85.1394,8.60",
            "shows": "SYNTHETIC picture of the chance of each school of the area",
            "taken_at": taken_at.isoformat(),
            "current": True,
            "lit": 0,
            "seen": {"lit": 0, "closings_read": True},
            "file": "picture.png",
            "slot": slot or story.slot,
        }
        card = {
            "post": "snow-chance",
            "style": "c",
            "why": "SYNTHETIC",
            "alt": alt_text(story),
            "file": f"snow-chance-{number}.png",
            "fallback": False,
        }
        note = {"story": json.loads(story.model_dump_json()), "picture": taken}
        (folder / f"chance-{number}.json").write_text(json.dumps(note))
        (folder / f"snow-chance-{number}.json").write_text(json.dumps(card))
        (folder / f"snow-chance-{number}.png").write_bytes(PNG + f"CHANCE {number}".encode())
    return folder


def edit(folder: Path, name: str, **changes: Any) -> None:
    """One file of the render's folder with some of its fields changed."""
    told = json.loads((folder / name).read_text())
    (folder / name).write_text(json.dumps(told | changes))


class Chance(Storm):
    def __call__(
        self,
        kind: str = "chance",
        event: str = "workflow_dispatch",
        schedule: str = "",
        actor: str = "github-actions[bot]",
    ) -> int:
        return super().__call__(kind, event, schedule, actor)

    def told(self, slot: str, *, claimed: datetime, day: date = DAY, state: str = "posted") -> None:
        """An earlier post's row: a chance post's on its school day, a storm report's on its
        UTC day."""
        kind = slot.partition("-")[0]
        self.seed(slot, kind=kind, claimed=claimed)
        on = day if kind == "chance" else claimed.date()
        self.world.d1.db.execute(
            "UPDATE social_posts SET day = ?, state = ? WHERE slot = ?",
            (on.isoformat(), state, slot),
        )


@pytest.fixture
def world() -> World:
    return World()


def go(tmp: Path, world: World, *stories: ChanceStory, **options: Any) -> Chance:
    tmp.mkdir(exist_ok=True)
    runner = Chance(tmp, world, **{"facts": FACTS, **options})
    runner.now = NOW
    runner.picture = cards(tmp, *(stories or (FORT_WAYNE,)))
    return runner


def test_a_chance_run_posts_the_best_story_with_its_own_card(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS)
    assert runner() == 0
    assert [post["text"] for post in world.x.posts] == [write(FORT_WAYNE)]
    assert world.x.posts[0]["text"].startswith(
        "Fort Wayne area, Indiana: 59% chance of a snow day tomorrow\n"
    )
    assert "@" not in world.x.posts[0]["text"]
    (row,) = runner.rows("SELECT slot, kind, day, state FROM social_posts")
    # the row counts on the school day: an evening in the West is already the next UTC day
    assert row == {
        "slot": FORT_WAYNE.slot,
        "kind": "chance",
        "day": "2027-01-07",
        "state": "posted",
    }
    assert "no fresh picture" not in runner.log
    assert runner.rows("SELECT * FROM social_haiku_days") == []
    assert (runner.root / "social" / "queue" / "0001.json").is_file()  # the queue waits


@pytest.mark.parametrize(
    ("options", "why"),
    [
        ({"locked": True}, "the site is not open"),
        ({"facts": FACTS.replace("CHANCE_POSTS = on", "CHANCE_POSTS = off")}, "posts are off"),
        ({"facts": FACTS.replace("CHANCE_POSTS = on\n", "")}, "chance posts are off"),
        (
            {"facts": FACTS.replace("CHANCE_POSTS = on", "CHANCE_POSTS = on\nCHANCE_POSTS = on")},
            "chance posts are off",
        ),
        ({"facts": FACTS.replace("[LIVE] chances", "[TESTING] chances")}, "are not LIVE"),
        ({"facts": FACTS.replace("[LIVE] closings", "[COMING] closings")}, "are not LIVE"),
    ],
)
def test_nothing_posts_while_dormant(
    tmp_path: Path, world: World, options: dict[str, Any], why: str
) -> None:
    runner = go(tmp_path, world, **options)
    assert runner() == 0
    assert why in runner.log
    assert world.x.posts == []
    assert world.x.refreshes == 0
    assert runner.rows("SELECT * FROM social_posts") == []


def test_the_switch_is_on_in_both_files_and_the_first_day_told_is_jan_6() -> None:
    for name in ("facts.md", "facts-at-launch.md"):
        facts = parse_facts((REPO / "social" / name).read_text(encoding="utf-8"))
        said = [line for line in facts.text.splitlines() if line.startswith("CHANCE_POSTS")]
        assert said == ["CHANCE_POSTS = on"]
        assert chance_on(facts)
    assert chance_on(load(REPO).facts)
    first, last = date(2026, 12, 24), date(2027, 1, 6)
    days = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    assert [day for day in days if school_day(day, ["18"])] == [last]


def test_a_storm_run_never_takes_a_chance_story_nor_the_other_way(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    assert runner("storm") == 0
    assert "told no storm story" in runner.log
    runner.picture = storm_picture(tmp_path, storm_story())
    assert runner() == 0
    assert "told no chance story" in runner.log
    assert runner("") == 0
    assert "posts nothing" in runner.log
    assert world.x.posts == []


def test_a_chance_run_with_no_story_posts_nothing_and_is_green(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    for folder in (None, tmp_path / "empty"):
        runner.picture = folder
        assert runner() == 0
        assert "told no chance story" in runner.log
        assert "::warning::" not in runner.log
    assert world.x.posts == []


@pytest.mark.parametrize(
    ("spoil", "why"),
    [
        (lambda f: (f / "snow-chance-1.png").unlink(), "is malformed"),
        (lambda f: (f / "snow-chance-1.json").unlink(), "is malformed"),
        (lambda f: (f / "snow-chance-1.png").write_bytes(b"not a picture"), "is malformed"),
        (lambda f: (f / "chance-1.json").write_text("{}"), "is malformed"),
        (lambda f: edit(f, "chance-1.json", extra=1), "is malformed"),
        (lambda f: edit(f, "snow-chance-1.json", file="snow-chance-2.png"), "something else"),
        (lambda f: edit(f, "snow-chance-1.json", post="storm"), "something else"),
        (lambda f: edit(f, "snow-chance-1.json", fallback=True), "is not this run's"),
        (
            lambda f: edit(f, "snow-chance-1.json", alt=alt_text(MASSACHUSETTS)),
            "alt text is not the story's",
        ),
        (
            lambda f: edit(f, "snow-chance-1.json", alt=alt_text(FORT_WAYNE) + " @someone"),
            "alt text is not the story's",
        ),
    ],
)
def test_a_story_whose_files_are_not_its_own_gives_way_to_the_next(
    tmp_path: Path, world: World, spoil: Any, why: str
) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS)
    assert runner.picture is not None
    spoil(runner.picture)
    assert runner() == 0
    assert why in runner.log
    assert [post["text"] for post in world.x.posts] == [write(MASSACHUSETTS)]


def test_a_picture_of_another_story_or_an_earlier_run_never_goes_out(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    runner.picture = cards(tmp_path, FORT_WAYNE, slot=MASSACHUSETTS.slot)
    assert runner() == 0
    assert "its picture is of something else" in runner.log
    runner.picture = cards(tmp_path, FORT_WAYNE, taken_at=NOW - timedelta(minutes=41))
    assert runner() == 0
    assert "its picture is not from this run" in runner.log
    assert world.x.posts == []


def test_the_clock_the_day_and_the_files_are_asked_again(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    # 7:00 PM Eastern: the closings window; and the files are over an hour old by then.
    for later, why in (
        (AT + timedelta(minutes=21), "closings are no longer current"),
        (datetime(2027, 1, 7, 0, 0, tzinfo=UTC), "out of its window"),
        (NOW - timedelta(days=1), "out of its window"),
    ):
        runner.now = later
        runner.picture = cards(tmp_path, FORT_WAYNE, taken_at=later)
        assert runner() == 0
        assert why in runner.log
    # The same evening of a week many districts take off: Monday is a holiday.
    runner.now = NOW + timedelta(days=11)
    off = FORT_WAYNE.model_copy(
        update={
            "day": date(2027, 1, 18),
            "slot": FORT_WAYNE.slot.replace("2027-01-07", "2027-01-18"),
            "predictions_at": runner.now,
            "closings_at": runner.now,
        }
    )
    runner.picture = cards(tmp_path, off, taken_at=runner.now)
    assert runner() == 0
    assert "many districts may have the day off" in runner.log
    assert world.x.posts == []


def test_a_place_is_told_once_and_a_state_once(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    assert runner() == 0
    runner.now = NOW + timedelta(minutes=5)
    assert runner() == 0
    assert "its slot is taken" in runner.log
    # another area of the same state, whose own slot is free
    other = made("m", "Indianapolis", "Indiana", (55, 50, 60))
    other = other.model_copy(update={"slot": f"chance-{DAY}-m9-18"})
    runner.picture = cards(tmp_path, other)
    assert runner() == 0
    assert "its state already has a chance post for that day" in runner.log
    assert len(world.x.posts) == 1


def test_the_next_story_goes_when_the_first_is_held_back(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS, CHICAGO)
    runner.told(FORT_WAYNE.slot, claimed=NOW - timedelta(minutes=80))
    assert runner() == 0
    assert "its slot is taken" in runner.log
    assert [post["text"] for post in world.x.posts] == [write(MASSACHUSETTS)]
    # The day's two are out: the third state is not told, whatever its chance.
    runner.now = NOW + timedelta(minutes=9)
    runner.picture = cards(tmp_path, CHICAGO, taken_at=runner.now)
    runner.world.d1.db.execute(
        "UPDATE social_posts SET claimed_at = ?", ((NOW - timedelta(hours=1)).isoformat(),)
    )
    assert runner() == 0
    assert "already has 2 chance posts" in runner.log
    assert len(world.x.posts) == 1


def test_a_closings_post_for_the_same_day_holds_its_state_alone(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS)
    runner.told(f"storm-{DAY}-e-m5-18", claimed=NOW - timedelta(minutes=40))
    assert runner() == 0
    assert "its state already has a closings post for that day" in runner.log
    assert [post["text"] for post in world.x.posts] == [write(MASSACHUSETTS)]


@pytest.mark.parametrize("slot", [f"storm-{DAY}-e-m5-39", f"chance-{DAY}-m7-39"])
def test_half_an_hour_after_any_storm_report_or_chance_post(
    tmp_path: Path, world: World, slot: str
) -> None:
    runner = go(tmp_path, world)
    runner.told(slot, claimed=NOW - timedelta(minutes=29))
    assert runner() == 0
    assert "under 30 minutes ago" in runner.log
    assert world.x.posts == []
    other = World()
    runner = go(tmp_path / "later", other)
    runner.told(slot, claimed=NOW - timedelta(minutes=30))
    assert runner() == 0
    assert len(other.x.posts) == 1


def test_a_chance_post_never_holds_a_storm_report_back(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    assert runner() == 0
    # 7:05 PM Eastern, the closings window: the same state's closings go out at once.
    runner.now = datetime(2027, 1, 7, 0, 5, tzinfo=UTC)
    for row in runner.rows("SELECT slot FROM social_posts"):
        runner.world.d1.db.execute(
            "UPDATE social_posts SET claimed_at = ? WHERE slot = ?",
            ((runner.now - timedelta(minutes=2)).isoformat(), row["slot"]),
        )
    closings = storm_story(
        part="e", day_word="tomorrow", closings_at=runner.now - timedelta(minutes=3)
    ).model_copy(update={"day": DAY, "slot": f"storm-{DAY}-e-m5-18"})
    runner.picture = storm_picture(tmp_path, closings, taken_at=runner.now)
    assert runner("storm") == 0
    assert len(world.x.posts) == 2
    kinds = runner.rows("SELECT kind FROM social_posts ORDER BY claimed_at")
    assert [row["kind"] for row in kinds] == ["chance", "storm"]


def test_a_403_skips_its_slot_tells_the_owner_and_ends_the_days_chances(
    tmp_path: Path, world: World
) -> None:
    runner = go(tmp_path, world)
    world.x.post_status = 403
    assert runner() == 1
    assert "X refused the chance post" in runner.log
    assert "tells the owner what to do" in runner.log
    assert runner.rows("SELECT slot, state FROM social_posts") == [
        {"slot": FORT_WAYNE.slot, "state": "skipped"}
    ]
    assert runner.rows("SELECT held FROM social_token") in ([], [{"held": None}])
    world.x.post_status = 201
    uploads = world.x.uploads
    runner.picture = cards(tmp_path, MASSACHUSETTS)
    assert runner() == 0
    assert "a chance post for that day was refused" in runner.log
    assert "tells the owner what to do" not in runner.log
    assert world.x.uploads == uploads
    # Nothing else is held: the queue posts.
    runner.picture = None
    assert runner("queue") == 0
    assert [post["text"] for post in world.x.posts] == [queued("0001")["text"]]


def test_a_403_keeps_its_claim_when_the_skip_fails(
    tmp_path: Path, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fails(*_args: object) -> None:
        raise StoreError("synthetic")

    monkeypatch.setattr(Store, "skip", fails)
    runner = go(tmp_path, world)
    world.x.post_status = 403
    assert runner() == 1
    assert "its claim stays (never sent again)" in runner.log
    assert runner.rows("SELECT slot, state FROM social_posts") == [
        {"slot": FORT_WAYNE.slot, "state": "claimed"}
    ]
    # The refusal ends the day's chance posts all the same: no other state's goes out.
    monkeypatch.undo()
    world.x.post_status = 201
    runner.now = NOW + timedelta(minutes=35)
    later = MASSACHUSETTS.model_copy(
        update={"predictions_at": runner.now, "closings_at": runner.now}
    )
    runner.picture = cards(tmp_path, later, taken_at=runner.now)
    assert runner() == 0
    assert "a chance post for that day was refused or never finished" in runner.log
    assert world.x.posts == []


def test_a_run_that_is_late_by_the_time_it_would_post_drops_its_claim(
    tmp_path: Path, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The window ends while the run refreshes and uploads: "tomorrow" is asked once more, right
    before the post."""
    runner = go(tmp_path, world)
    runner.now = datetime(2027, 1, 6, 23, 59, tzinfo=UTC)  # 6:59 PM Eastern
    story = FORT_WAYNE.model_copy(update={"predictions_at": runner.now, "closings_at": runner.now})
    runner.picture = cards(tmp_path, story, taken_at=runner.now)
    claim = Store.claim

    def slow(*args: Any, **more: Any) -> bool:
        runner.now = datetime(2027, 1, 7, 0, 1, tzinfo=UTC)
        return claim(*args, **more)

    monkeypatch.setattr(Store, "claim", slow)
    assert runner() == 0
    assert "the area's clock is out of its window by now: not posted" in runner.log
    assert world.x.posts == []
    assert runner.rows("SELECT slot FROM social_posts") == []


def test_a_refused_text_is_red_sends_nothing_and_ends_the_days_chances(
    tmp_path: Path, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS)
    monkeypatch.setattr(outlook, "write", lambda story: write(story) + "\n@someone")
    assert runner() == 1
    assert f"the chance post {FORT_WAYNE.slot} is refused" in runner.log
    # the run's next story of the same day is not sent either
    assert "a chance post for that day was refused" in runner.log
    assert runner.rows("SELECT slot, day, state FROM social_posts") == [
        {"slot": FORT_WAYNE.slot, "day": "2027-01-07", "state": "skipped"}
    ]
    monkeypatch.undo()
    assert runner() == 0
    assert world.x.posts == []
    assert world.x.refreshes == 0


def test_a_post_that_may_be_on_x_is_never_sent_again(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world)
    world.x.post_status = 500
    assert runner() == 1
    assert runner.rows("SELECT slot, state FROM social_posts") == [
        {"slot": FORT_WAYNE.slot, "state": "uncertain"}
    ]
    world.x.post_status = 201
    assert runner() == 0
    assert "its slot is taken" in runner.log
    assert world.x.posts == []


def test_words_an_earlier_post_said_do_not_go_out(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS)
    runner.seed("queue:0900", kind="queue")
    runner.world.d1.db.execute(
        "INSERT INTO social_marks (slot, mark, at) VALUES ('queue:0900', ?, ?)",
        (draft_mark(write(FORT_WAYNE)), NOW.isoformat()),
    )
    assert runner() == 0
    assert "an earlier post says the same" in runner.log
    assert [post["text"] for post in world.x.posts] == [write(MASSACHUSETTS)]


def test_one_big_districts_post_goes_with_both_its_tags(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, district())
    assert runner() == 0
    text = world.x.posts[0]["text"]
    assert text.startswith("Rockford schools, Illinois: 61% chance of a snow day tomorrow\n")
    assert "Same chance for all 42 schools" in text
    assert text.endswith("#ILwx #Rockford #SnowDay")


def test_a_run_reads_no_more_stories_than_a_render_makes(tmp_path: Path, world: World) -> None:
    runner = go(tmp_path, world, FORT_WAYNE, MASSACHUSETTS, CHICAGO, NEW_YORK)
    assert runner.picture is not None
    for number in range(1, STORIES + 1):
        (runner.picture / f"chance-{number}.json").unlink()
    assert (runner.picture / "chance-4.json").is_file()
    assert runner() == 0
    assert "told no chance story" in runner.log
    assert world.x.posts == []
