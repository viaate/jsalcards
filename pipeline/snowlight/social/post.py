"""One run of ``snowlight social post``: at most one post (docs/social.md, "A run").

1. Read ``social/`` (facts, image library, queue). A malformed file stops the run red.
2. Without the X secrets, or the Cloudflare ones, say what is missing and stop (green).
3. Stop before anything else while posting is stopped for the current secret: the token
   chain stopped (X refused the refresh token, the stored token did not open or could not
   be stored, a scope is missing) and the secret the chain starts from (``X_REFRESH_TOKEN``,
   or the ``X_ACCESS_TOKEN`` pair when both are set) is still the one it stopped
   with (or the open token issue says the chain stopped at the stored version from this
   secret, when the database could not record the stop); or X refused a post for good
   (:data:`snowlight.social.xapi.FOR_GOOD`) and its issue is still open, or was never opened
   (each run then tries to open it). No Haiku call, no claim and no refresh: the owner's
   issue says what to do, and a new secret (or, for a refused post, closing the issue) starts
   it again.
4. Pick the post: the oldest queued post not posted yet that passes the checks (one marked
   ``fresh_only`` waits, and holds the queue, until a fresh card fits it); else, on the
   daily scheduled run only, with the Haiku writer switched on in ``social/facts.md``
   (:data:`HAIKU_SWITCH`, read once a run; off, no run calls Anthropic),
   ``ANTHROPIC_API_KEY`` set, nothing posted in the last :data:`QUIET` and Haiku asked fewer
   than :data:`MAX_HAIKU_PER_DAY` times today, one post Haiku writes (styles alternate, the
   model fact turns with each try, and a draft the same as a recent post of any kind, or a
   queued one, is dropped).
5. Keep the post's mark (:func:`draft_mark`, ``social_marks``), then claim its slot in D1
   (the claim also holds the day's cap), take the token chain, refresh, store the rotated
   token, upload the image and post. Every failure after the claim drops
   the claim, except a post X may have made (``uncertain``: never sent again, with the
   owner's issue, and the run ends red; any 2xx answer but a 201 with the post's id is one)
   and a post X refused twice in a row with the same 4xx (``skipped``: never sent again, with
   the owner's issue; a 429 or a 5xx is never counted).
6. A run the storm watch starts posts by its ``kind`` alone: ``storm`` the first of the
   render's up to three closings stories that nothing holds back (:meth:`Run.storm`),
   ``chance`` the first of its up to three chance stories (:meth:`Run.chance`), or nothing.
7. A scheduled run with nothing to post still refreshes once when the chain stopped and the
   chain's secret is not the one that stopped (the owner pasted a new one), so the
   new token is checked and the owner's issue closes without waiting for a post.

Caps (all in code): one post a run; :data:`snowlight.social.store.MAX_POSTS_PER_DAY` a UTC
day; at most :data:`MAX_HAIKU_PER_DAY` Haiku tries a UTC day, at least :data:`QUIET` after the
last post (each try's row in ``social_haiku_days``, named by the day and the try's number, is
made before its first call, and its post's slot carries the same name), each of at most four
calls, each at most
1,024 tokens (:mod:`snowlight.social.writer`). No refresh starts past :data:`REFRESH_BY`
into the step, so the refresh and its store always finish before the step's timeout.
"""

import contextlib
import hashlib
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Final

import anthropic
import httpx
from pydantic import ValidationError

from snowlight import bounded
from snowlight.social import outlook, seal
from snowlight.social.cards import Card, ChanceNote, Post, StormNote
from snowlight.social.chance import STORIES, ChanceStory, day_rule, held
from snowlight.social.content import Content, ContentError, Image, Site, check_image, load, site_of
from snowlight.social.issue import REFUSED, SKIPPED, TOKEN, UNCERTAIN, GitHub, Issue
from snowlight.social.picture import FRESH, LEAD, NOTE, Taken
from snowlight.social.report import NoFitError, Prev, check_alt, write
from snowlight.social.report import check as check_report
from snowlight.social.rules import (
    HOOK,
    MENTION,
    URL,
    Facts,
    QueueStyle,
    Style,
    chances_shown,
    check,
    closings_shown,
    launched,
    mentions_chance,
    mentions_closings,
)
from snowlight.social.store import (
    CHANCE,
    D1,
    MAX_CHANCE_PER_DAY,
    MAX_POSTS_PER_DAY,
    MAX_STORM_PER_DAY,
    MAX_STORM_PER_PART,
    REFUSALS_TO_SKIP,
    STORM,
    Chain,
    ChainBusyError,
    CloudflareSecrets,
    Gave,
    MissingDatabaseError,
    Store,
    StoreError,
)
from snowlight.social.storm import (
    KIND_RANK,
    MILDEST_FIRST,
    Story,
    city_of,
    in_washington,
    parse_slot,
    place_of,
    window_at,
    worse_slot,
)
from snowlight.social.storm import STORIES as STORMS
from snowlight.social.writer import (
    ANSWER_SECONDS,
    ATTEMPTS,
    MAX_TOKENS,
    FatalAnswerError,
    Timed,
    Writer,
    draft,
    usable_commits,
)
from snowlight.social.xapi import (
    NEEDED_SCOPES,
    RefreshRefusedError,
    RefreshUnknownError,
    RefusedError,
    Tokens,
    UnknownOutcomeError,
    XClient,
)

GITHUB_ERRORS: Final = (httpx.HTTPError, ValueError)
"""What a GitHub call may raise: no answer, an error status, or an answer that is not JSON (a
proxy's or GitHub's error page): each is said in one line and left to the database."""
FRESH_FOR: Final = timedelta(minutes=40)
"""How old the render job's picture may be when the post step reads it (the render job's
Render step times out after 15 minutes, and the post job starts right after it)."""
REFRESH_BY: Final = timedelta(minutes=6)
"""The latest a refresh may start, from the start of the run: the Post step times out after
10 minutes, and the refresh and the store of the rotated token need room before that."""
QUIET: Final = timedelta(hours=3)
"""Haiku writes only when nothing was posted for this long. The three daily runs are at least
4.5 hours apart (13:07 and 17:37 UTC), so a run GitHub starts up to 90 minutes late still
leaves the next one room."""
RECENT: Final = timedelta(days=14)
"""How far back a Haiku draft is held against earlier Haiku posts (X refuses a duplicate
post, and a refusal for good holds all posting until the owner acts)."""
MAX_HAIKU_PER_DAY: Final = 3
"""Haiku tries in one UTC day (each of at most :data:`snowlight.social.writer.MAX_CALLS`
calls, its row made before the first call), so at most this many Haiku posts a day."""
HAIKU_SWITCH: Final = re.compile(r"^HAIKU_POSTS[ \t]*=[ \t]*(\S+)[ \t]*$", re.MULTILINE)
"""The switch for the posts Haiku writes: a line of ``social/facts.md`` (docs/social.md,
"The Haiku writer's switch"). Only one such line, saying ``on``, switches it on; no line, a
line saying anything else, or two lines leave it off, and then no run calls Anthropic."""
QUEUE_SWITCH: Final = re.compile(r"^QUEUE_POSTS[ \t]*=[ \t]*(\S+)[ \t]*$", re.MULTILINE)
"""The switch for the queued posts (``social/queue/``): a line of ``social/facts.md``
(docs/social.md, "Closings and chances only"). Only one such line, saying ``on``, switches them on;
off, no push, scheduled or dispatched run posts from the queue, whatever waits in it."""
STORM_SWITCH: Final = re.compile(r"^STORM_POSTS[ \t]*=[ \t]*(\S+)[ \t]*$", re.MULTILINE)
"""The switch for storm reports: a line of ``social/facts.md`` (docs/social.md, "Storm
reports"). Only one such line, saying ``on``, switches them on."""
CHANCE_SWITCH: Final = re.compile(r"^CHANCE_POSTS[ \t]*=[ \t]*(\S+)[ \t]*$", re.MULTILINE)
"""The switch for the chance posts: a line of ``social/facts.md`` (docs/social.md, "Chance
posts"). Only one such line, saying ``on``, switches them on."""
WATCH_SLOTS: Final = ((13, 7), (17, 37), (0, 41))
"""The schedule's queue slots, (hour, minute) UTC: social-post.yml's crons and the storm
watch's slots (storm-start.sh)."""
WATCH_LATE: Final = timedelta(minutes=90)
"""How long after its slot a watch-dispatched queue run still serves it (the watch dispatches
within 30 minutes of the slot; a run can wait 30 more to start)."""
STORM_GAP: Final = timedelta(minutes=30)
"""The least time between two storm reports, and between any storm report or chance post and a
chance post after it (a chance post never holds a storm report back)."""
OVER_MILDER: Final = 2
OVER_CLOSED: Final = 3
"""A morning's third storm report is about closings of at least this many times the schools of one
of its reports of delays or remote learning, or of the smaller of its two reports of closings
(:func:`outgrows`)."""
EPOCH: Final = datetime(2000, 1, 1, tzinfo=UTC)
SCHEDULE: Final = re.compile(r"^(\d{1,2}) (\d{1,2}) \* \* \*$")
"""A daily cron of social-post.yml's schedule (minute, hour, UTC)."""
ACCOUNT: Final = "SnowlightMap"
MAX_COMMITS: Final = 30

type Env = Mapping[str, str]


@dataclass(frozen=True, slots=True)
class XSecrets:
    """The X app's OAuth 2.0 client and the secret the token chain starts from: the account's
    OAuth 1.0a access token and its secret when both are set (``X_ACCESS_TOKEN``,
    ``X_ACCESS_TOKEN_SECRET``; the run exchanges them for a token pair with every scope, as
    X's console generator leaves ``media.write`` out), else ``X_REFRESH_TOKEN``."""

    client_id: str = field(repr=False)
    client_secret: str = field(repr=False)
    refresh_seed: str = field(repr=False)
    access_token: str = field(default="", repr=False)
    access_secret: str = field(default="", repr=False)

    @classmethod
    def from_env(cls, env: Env) -> "XSecrets | None":
        client_id, client_secret = env.get("X_CLIENT_ID", ""), env.get("X_CLIENT_SECRET", "")
        refresh = env.get("X_REFRESH_TOKEN", "")
        access, secret = env.get("X_ACCESS_TOKEN", ""), env.get("X_ACCESS_TOKEN_SECRET", "")
        if not (client_id and client_secret):
            return None
        if access and secret:
            return cls(client_id, client_secret, refresh, access, secret)
        return cls(client_id, client_secret, refresh) if refresh else None

    @property
    def exchanges(self) -> bool:
        """Whether the chain starts from the OAuth 1.0a pair (exchanged) over the refresh token."""
        return bool(self.access_token and self.access_secret)

    @property
    def name(self) -> str:
        """The secret the owner pastes again to start a stopped chain."""
        return "X_ACCESS_TOKEN pair" if self.exchanges else "X_REFRESH_TOKEN"

    @property
    def start(self) -> str:
        """What the seed fingerprint is taken of: the pair (both parts) or the refresh token."""
        if self.exchanges:
            return f"oauth1\n{self.access_token}\n{self.access_secret}"
        return self.refresh_seed


@dataclass(frozen=True, slots=True)
class Pick:
    slot: str
    kind: str
    style: QueueStyle
    text: str
    image: Image
    day: date | None = None
    """The day the post counts on, a chance post's school day; the UTC day when ``None``."""


def _anthropic() -> anthropic.Anthropic:
    """The real client: it retries nothing, so :data:`snowlight.social.writer.MAX_CALLS`
    counts every request, and each whole answer, with its redirects, is over in
    :data:`snowlight.social.writer.ANSWER_SECONDS`."""
    client = bounded.Client(seconds=ANSWER_SECONDS, timeout=ANSWER_SECONDS, follow_redirects=True)
    return anthropic.Anthropic(
        max_retries=0,
        timeout=ANSWER_SECONDS,
        http_client=anthropic.DefaultHttpxClient(transport=Timed(client)),
    )


@dataclass(slots=True)
class Deps:
    http: httpx.Client
    x: XClient
    say: Callable[[str], None]
    mask: Callable[[str], None]
    now: Callable[[], datetime] = lambda: datetime.now(UTC)
    commits: Callable[[datetime | None], Sequence[str]] = lambda _since: ()
    haiku_client: Callable[[], anthropic.Anthropic] = _anthropic
    db_pause: float = 3.0


def draft_mark(text: str) -> str:
    """A short mark of a post's words (case, spacing and punctuation aside), kept with its
    Haiku try so a later draft that says the same is never sent (X refuses a duplicate)."""
    words = " ".join(re.findall(r"[a-z0-9]+", text.lower()))
    return hashlib.sha256(words.encode()).hexdigest()[:16]


def haiku_on(facts: Facts) -> bool:
    """Whether the facts file switches the Haiku writer on (:data:`HAIKU_SWITCH`)."""
    return [value.lower() for value in HAIKU_SWITCH.findall(facts.text)] == ["on"]


def queue_on(facts: Facts) -> bool:
    """Whether the facts file switches the queued posts on (:data:`QUEUE_SWITCH`)."""
    return [value.lower() for value in QUEUE_SWITCH.findall(facts.text)] == ["on"]


def storm_on(facts: Facts) -> bool:
    """Whether the facts file switches storm reports on (:data:`STORM_SWITCH`)."""
    return [value.lower() for value in STORM_SWITCH.findall(facts.text)] == ["on"]


def chance_on(facts: Facts) -> bool:
    """Whether the facts file switches the chance posts on (:data:`CHANCE_SWITCH`)."""
    return [value.lower() for value in CHANCE_SWITCH.findall(facts.text)] == ["on"]


def got_worse(story: Story, posted: Mapping[str, Gave | None]) -> bool:
    """Whether ``story`` says that the status of a place the part has told got worse: exactly one
    of the part's reports (``posted``, their slots and what each gave, ``None`` when it was not
    kept) is about its place (:func:`_one_place`), that one gave a milder lead status
    (:data:`snowlight.social.storm.MILDEST_FIRST`), the story's lead count is at least half of
    that report's (a few schools that changed make no post), and the part has not told the whole
    state around it."""
    mine: list[Gave | None] = []
    for slot, gave in posted.items():
        found = parse_slot(slot)
        if found is None:
            continue
        if _one_place(slot, story.slot):
            mine.append(gave)
        elif found[2] in {"s", "w"} and set(found[3]) & set(story.fips):
            return False
    if len(mine) != 1 or mine[0] is None:
        return False
    return _worse(story.lead, mine[0].lead) and 2 * story.lead_count >= mine[0].schools


def _one_place(slot: str, other: str) -> bool:
    """Whether two reports of a part name one place in their first line: the same one, or a metro
    and a district near its city, whichever came first. Both say "Louisville area, Kentucky", so
    one that says "school closings today" takes back the other's "school delays today". So do the
    reports of Washington, its own district, its area and the city itself."""
    mine, theirs = place_of(slot), place_of(other)
    if mine is None or theirs is None:
        return False
    if mine == theirs:
        return True
    if in_washington(slot) and in_washington(other):
        return mine[:2] == theirs[:2]
    return city_of(slot) is not None and city_of(slot) == city_of(other)


def same_news(slot: str, other: str) -> bool:
    """Whether a morning report and one of the evening before, ``other``, tell one place
    (:func:`_one_place`), so that the evening's count holds the morning's back. Two districts near
    one city do not: the second one's closings are news."""
    evening = slot.replace("-m-", "-e-", 1)
    found, before = parse_slot(slot), parse_slot(other)
    if found is None or before is None:
        return False
    if found[2] == before[2] == "d":
        return place_of(evening) == place_of(other)
    return _one_place(evening, other)


def _worse(lead: int, than: int) -> bool:
    return MILDEST_FIRST.index(lead) > MILDEST_FIRST.index(than)


def outgrows(story: Story, posted: Mapping[str, Gave | None]) -> bool:
    """Whether a morning whose two storm reports are out (``posted``, as :func:`got_worse` takes
    them) has a third for ``story``: it is about closings, with at least :data:`OVER_MILDER` times
    the schools of a report of delays or remote learning, or at least :data:`OVER_CLOSED` times
    those of the smaller of two reports of closings. A count that was not kept makes none."""
    if story.part != "m" or story.lead != 0 or len(posted) != MAX_STORM_PER_PART:
        return False
    gave = [one for one in posted.values() if one is not None]
    if any(one.lead != 0 and story.lead_count >= OVER_MILDER * one.schools for one in gave):
        return True
    return (
        len(gave) == MAX_STORM_PER_PART
        and all(one.lead == 0 for one in gave)
        and story.lead_count >= OVER_CLOSED * min(one.schools for one in gave)
    )


def part_rule(story: Story, posted: Mapping[str, Gave | None]) -> str | None:
    """Why the part's storm reports (``posted``, as :func:`got_worse` takes them) hold ``story``
    back, or ``None``: at most :data:`snowlight.social.store.MAX_STORM_PER_PART` a part, and in the
    morning one more about much bigger closings (:func:`outgrows`). Each after the first says that
    its place's status got worse (:func:`got_worse`), or shares no state with the part's reports,
    or is about a bigger place (district < metro < state < statewide) than every one it shares a
    state with, and gives at least twice its count: "Massachusetts" after
    "Boston area" with much the same closings tells nobody anything new. No place is told a milder
    status than the part already told it."""
    out = {slot: gave for slot, gave in posted.items() if place_of(slot) is not None}
    if len(out) >= MAX_STORM_PER_PART and not outgrows(story, out):
        return f"the part already has {len(out)} storm reports"
    if got_worse(story, posted):
        return None
    for slot, gave in posted.items():
        found = parse_slot(slot)
        if found is None or not set(found[3]) & set(story.fips):
            continue
        if KIND_RANK[story.kind] <= KIND_RANK[found[2]]:
            return "a report of the part shares a state and is not outranked"
        if gave is None or story.lead_count < 2 * gave.schools:
            return "a report of the part shares a state and the count is not twice as big"
        if _one_place(slot, story.slot) and _worse(gave.lead, story.lead):
            return "the part told this place with a worse status"
    return None


def evening_word(told: Sequence[Prev], lead: int) -> Prev | None:
    """Which of the evening's reports of one place (``told``, in the order they went out) the
    morning's, of status ``lead``, is compared with, or ``None``. One that a later report of a
    worse status took back is out ("school closings tomorrow" after "school delays tomorrow"); of
    the others one of the same status counts first, then the later and the bigger."""
    stands = [
        one
        for n, one in enumerate(told)
        if not any(_worse(later.lead, one.lead) for later in told[n + 1 :])
    ]
    return max(stands, key=lambda one: (one.lead == lead, one.at, one.count), default=None)


def past(story: Story, now: datetime) -> str | None:
    """Why the clock holds a closings story back, or ``None``: its area's window is over, or the
    closings it counts are no longer current."""
    if window_at(now, story.zone) != (story.part, story.day):
        return "the area's clock is out of its window"
    if not -LEAD <= now - story.closings_at <= FRESH:
        return "its closings are no longer current"
    return None


def fresh_storms(
    folder: Path | None, now: datetime, say: Callable[[str], None], *, chances: bool
) -> tuple[tuple[Story, Image], ...]:
    """The render job's closings stories of this run, the best first, each with its own card
    (``story-<n>.json`` and ``storm-<n>.png``); one whose files are missing, malformed, not from
    the last :data:`FRESH_FOR` or not of the same story is left out (the reason said), and so is
    one whose card's alt text does not say its story, holds a link, or, without ``chances`` (the
    facts file's switch), gives a chance."""
    found: list[tuple[Story, Image]] = []
    for number in range(1, STORMS + 1):
        note = folder / f"story-{number}.json" if folder is not None else None
        if folder is None or note is None or not note.is_file():
            continue
        try:
            told = StormNote.model_validate_json(note.read_text(encoding="utf-8"))
            card = Card.model_validate_json(
                (folder / f"storm-{number}.json").read_text(encoding="utf-8")
            )
            check_image(folder / card.file)
        except (OSError, ValidationError, ContentError):
            say(f"::warning::social: storm story {number} or its card is malformed: left out")
            continue
        story, taken = told.story, told.picture
        why = None
        if not timedelta(minutes=-2) <= now - taken.taken_at <= FRESH_FOR:
            why = "its picture is not from this run"
        elif taken.kind != "closings" or taken.slot != story.slot:
            why = "its picture is of something else"
        elif (card.post, card.file) != ("storm", f"storm-{number}.png"):
            why = "its card is of something else"
        elif card.fallback:
            why = "its card is not this run's"
        elif URL.search(card.alt) or MENTION.search(card.alt):
            why = "its card's alt text holds a link"
        elif not chances and (
            taken.seen.chance is not None
            or mentions_chance(taken.shows)
            or mentions_chance(card.alt)
        ):
            why = "its card gives a chance while chances are TESTING"
        elif alt := check_alt(card.alt, story):
            why = "; ".join(alt)
        if why is not None:
            say(f"::warning::social: {story.slot}: {why}: left out")
            continue
        found.append((story, _told_image(folder, number, taken, card, STORM)))
    if not found:
        say("social: the Render step told no storm story: nothing posts")
    return tuple(found)


def _told_image(folder: Path, number: int, taken: Taken, card: Card, style: str) -> Image:
    """The card of a render's ``number``-th story, as the post's image."""
    return Image(
        id=f"fresh-{taken.taken_at.astimezone(UTC):%Y%m%dt%H%M}-{number}",
        path=folder / card.file,
        day=taken.taken_at.astimezone(UTC).date(),
        shows=taken.shows,
        fresh=taken.kind,
        current=taken.current,
        alt=card.alt,
        style=style,
        slot=taken.slot,
    )


def fresh_chances(
    folder: Path | None, now: datetime, say: Callable[[str], None]
) -> tuple[tuple[ChanceStory, Image], ...]:
    """The render job's chance stories of this run, the best first, each with its own card
    (``chance-<n>.json`` and ``snow-chance-<n>.png``); one whose files are missing, malformed,
    not from the last :data:`FRESH_FOR` or not of the same story is left out (the reason said)."""
    found: list[tuple[ChanceStory, Image]] = []
    for number in range(1, STORIES + 1):
        note = folder / f"chance-{number}.json" if folder is not None else None
        if folder is None or note is None or not note.is_file():
            continue
        try:
            told = ChanceNote.model_validate_json(note.read_text(encoding="utf-8"))
            card = Card.model_validate_json(
                (folder / f"snow-chance-{number}.json").read_text(encoding="utf-8")
            )
            check_image(folder / card.file)
        except (OSError, ValidationError, ContentError):
            say(f"::warning::social: chance story {number} or its card is malformed: left out")
            continue
        story, taken = told.story, told.picture
        why = None
        if not timedelta(minutes=-2) <= now - taken.taken_at <= FRESH_FOR:
            why = "its picture is not from this run"
        elif taken.kind != "chance" or taken.slot != story.slot:
            why = "its picture is of something else"
        elif (card.post, card.file) != ("snow-chance", f"snow-chance-{number}.png"):
            why = "its card is of something else"
        elif card.fallback:
            why = "its card is not this run's"
        elif alt := outlook.check_alt(card.alt, story):
            why = "; ".join(alt)
        if why is not None:
            say(f"::warning::social: {story.slot}: {why}: left out")
            continue
        found.append((story, _told_image(folder, number, taken, card, CHANCE)))
    if not found:
        say("social: the Render step told no chance story: nothing posts")
    return tuple(found)


def _when(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


CARD_OF: Final[Mapping[str, Post]] = {"dev_log": "dev-log", "waitlist": "waitlist"}
"""The card each queued or Haiku post's style goes out with (a storm report's and a chance
post's come with their stories: :func:`fresh_storms`, :func:`fresh_chances`)."""


def card_style(style: QueueStyle) -> Style:
    """The style whose card a post goes out with: a hook post goes with the dev log's (never
    the waitlist's, which would ask to join a waitlist the open site no longer has)."""
    return "dev_log" if style == HOOK else style


type Fresh = Mapping[str, Image]
"""The run's fresh cards by post style."""


def fresh_picture(  # noqa: PLR0911 - one reason a return
    folder: Path | None,
    now: datetime,
    say: Callable[[str], None],
    *,
    chances: bool,
    closings: bool,
) -> Fresh:
    """The render job's fresh cards of this run by post style (handed over by
    :mod:`snowlight.social.relay`); none (the reason said) when there is no picture, or it is
    malformed, or it is not from the last :data:`FRESH_FOR`, or, without ``chances`` (the
    facts file's switch), it gives a chance, or, without ``closings``, it shows or speaks of
    closings. A style whose card failed, or whose alt text holds a link, a chance or (without
    ``closings``) closings, is left out (that post goes with the library's card)."""
    if folder is None:
        return {}
    note = folder / NOTE
    if not note.is_file():
        say("::warning::social: the Render step left no fresh picture")
        return {}
    try:
        taken = Taken.model_validate_json(note.read_text(encoding="utf-8"))
    except (OSError, ValidationError):
        say("::warning::social: the fresh picture is malformed; it is not used")
        return {}
    age = now - taken.taken_at
    if not timedelta(minutes=-2) <= age <= FRESH_FOR:
        say("::warning::social: the fresh picture is not from this run; it is not used")
        return {}
    if not chances and (
        taken.kind == "district" or taken.seen.chance is not None or mentions_chance(taken.shows)
    ):
        say("::warning::social: the fresh picture gives a chance while chances are TESTING")
        return {}
    if not closings and (
        taken.kind == "closings"
        or taken.lit
        or taken.seen.lit
        or taken.seen.closings_read
        or mentions_closings(taken.shows)
    ):
        say("::warning::social: the fresh picture shows closings while they are not LIVE")
        return {}
    cards: dict[str, Image] = {}
    for style, post in CARD_OF.items():
        try:
            card = Card.model_validate_json((folder / f"{post}.json").read_text(encoding="utf-8"))
            check_image(folder / card.file)
        except (OSError, ValidationError, ContentError):
            say(f"::warning::social: no fresh {post} card; that post uses the library's card")
            continue
        if card.post != post or card.fallback:
            say(f"::warning::social: the {post} card is not this run's; it is not used")
            continue
        if URL.search(card.alt) or MENTION.search(card.alt):
            say(f"::warning::social: the {post} card's alt text holds a link; it is not used")
            continue
        if not chances and mentions_chance(card.alt):
            say(f"::warning::social: the {post} card's alt text gives a chance; it is not used")
            continue
        if not closings and mentions_closings(card.alt):
            say(f"::warning::social: the {post} card's alt text shows closings; it is not used")
            continue
        cards[style] = Image(
            id=f"fresh-{taken.taken_at.astimezone(UTC):%Y%m%dt%H%M}",
            path=folder / card.file,
            day=taken.taken_at.astimezone(UTC).date(),
            shows=taken.shows,
            fresh=taken.kind,
            current=taken.current,
            alt=card.alt,
            style=style,
        )
    return cards


def picture_for(  # noqa: PLR0913 - the post's parts
    content: Content,
    fresh: Fresh,
    style: str,
    kinds: tuple[str, ...] | None,
    own: Image | None,
    *,
    say: Callable[[str], None],
) -> Image | None:
    """A post's picture: the fresh card for its style when the picture's kind fits, else
    ``own``, else the library's newest card (stored cards keep their own day and
    description). An older picture is said in the log, by the one the post goes with."""
    image = fresh.get(style)
    if image is not None and (kinds is None or image.fresh in kinds):
        return image
    older = own or content.newest(style)
    if older is not None:
        why = "no fresh card fits it" if fresh.get(style) is not None else "no fresh card"
        say(
            f"::warning::social: {why}: the {style} post uses {older.id} from"
            f" {older.day.isoformat()}, as an older picture"
        )
    return older


def _queued(
    content: Content,
    taken: set[str],
    fresh: Fresh,
    say: Callable[[str], None],
    site: Site | None = None,
) -> tuple[Pick | None, bool, bool]:
    """The oldest queued post that may go while the site is ``site`` (one whose ``when`` does
    not fit waits, and holds nothing), whether one was refused by the checks, and whether a
    ``fresh_only`` post waits for a fresh card (it holds the queue). Nothing at all while the
    facts file switches the queue off (:data:`QUEUE_SWITCH`)."""
    if not queue_on(content.facts):
        say(
            "social: the queued posts are off (QUEUE_POSTS in social/facts.md): only the posts the"
            " storm watch starts go out"
        )
        return None, False, False
    refused = False
    waits = [item.id for item in content.queue if item.slot not in taken and not item.fits(site)]
    if waits:
        say(
            f"social: {len(waits)} queued posts wait for "
            + {"live": "the site to be locked", "locked": "the site to be open", None: "a page"}[
                site
            ]
            + f" (from {waits[0]})"
        )
    for item in content.queue:
        if item.slot in taken or not item.fits(site):
            continue
        look = card_style(item.style)
        if item.fresh_only:
            card = fresh.get(look)
            if card is None or (item.pictures is not None and card.fresh not in item.pictures):
                say(
                    f"::warning::social: queued post {item.id} waits for a fresh card taken"
                    " for it (no fresh card fits): nothing posts this run"
                )
                return None, refused, True
        image = picture_for(content, fresh, look, item.pictures, item.image, say=say)
        problems = (
            ["it has no picture: no fresh one fits and the library is empty"]
            if image is None
            else check(
                item.text,
                style=item.style,
                facts=content.facts,
                image_description=image.describe(),
                image_is_today=image.current,
            )
        )
        if problems or image is None:
            refused = True
            say(f"::error::social: queued post {item.id} is refused: " + "; ".join(problems))
            continue
        return Pick(item.slot, "queue", item.style, item.text, image), refused, False
    return None, refused, False


@dataclass(slots=True)
class Run:
    """One run's state once the store is reached."""

    env: Env
    deps: Deps
    content: Content
    store: Store
    secrets: XSecrets
    github: GitHub | None
    run_id: str
    now: datetime
    begun: datetime
    """When the run started (the refresh's time budget, :data:`REFRESH_BY`)."""
    fresh: Fresh = field(default_factory=dict)
    haiku_on: bool = False
    """Whether the facts file switches the Haiku writer on (read once, when the run starts)."""
    chain_lost: bool = False
    """The rotated token could not be stored (the run may still post, and ends red)."""
    red: bool = False
    """Something the owner or the lead must look at happened (the run ends red)."""
    sent: bool = False
    """The post request went to X (from then on the claim is never dropped): only X's own
    3xx or 4xx answer, which says it did not post, or a request that never reached X lets it
    go; any 2xx without the post's id, a 5xx, no answer or an error keeps it ``uncertain``."""
    version: int = 0
    """The stored chain's version after this run's refresh."""
    told: Story | None = None
    """The storm story this run picked (its numbers are kept once it is claimed)."""
    chance_told: ChanceStory | None = None
    """The chance story this run picked (the clock is asked once more before it is sent)."""
    refused_storms: set[str] = field(default_factory=set)
    """The storm slots X refused with 403 in this run: their claims are never dropped and
    the owner's issue is updated once a slot (LR-SR16 S-j)."""
    refused_chances: set[str] = field(default_factory=set)
    """The same for the chance posts' slots."""

    def say(self, line: str) -> None:
        self.deps.say(line)

    def haiku(self, event: str, taken: set[str]) -> Pick | None:  # noqa: PLR0911 - one reason a return
        """The day's Haiku post, when every condition for one holds."""
        today = self.now.date()
        if not self.haiku_on:
            self.say("social: nothing queued, and the Haiku writer is off: no post")
            return None
        if event != "schedule":
            self.say("social: nothing queued; Haiku writes only on the daily scheduled run")
            return None
        if not self.env.get("ANTHROPIC_API_KEY"):
            self.say("social: nothing queued, and no Anthropic key (ANTHROPIC_API_KEY): no post")
            return None
        day = today.isoformat()
        tries = self.store.haiku_tries(day)
        if tries >= MAX_HAIKU_PER_DAY:
            self.say(
                f"social: Haiku was already asked to write {tries} times on {day}: no more"
                " tries today"
            )
            return None
        key = f"{day}#{tries + 1}"
        slot = f"haiku:{key}"
        if slot in taken:
            self.say(f"social: Haiku already posted for {key}")
            return None
        last = self.store.last_post()
        claimed = _when(last.get("claimed_at")) if last is not None else None
        if claimed is not None and self.now - claimed < QUIET:
            hours = QUIET.total_seconds() / 3600
            self.say(f"social: something was posted in the last {hours:g} hours: no Haiku post")
            return None
        # Haiku's two styles in turn, but no waitlist post once the facts have no waitlist
        # (the open site's facts, S6 round 2).
        style: Style = (
            "waitlist"
            if last is not None
            and last.get("style") == "dev_log"
            and self.content.facts.get("waitlist") is not None
            else "dev_log"
        )
        image = picture_for(self.content, self.fresh, style, None, None, say=self.say)
        if image is None:
            self.say("::warning::social: no fresh picture and an empty library: no Haiku post")
            return None
        if not self.store.begin_haiku_day(key, self.run_id, self.now):
            state = self.store.haiku_day(key) or "unknown"
            self.say(f"social: Haiku was already asked to write for {key} ({state}): no second try")
            return None
        since = (_when(last.get("posted_at")) or claimed) if last is not None else None
        writer = Writer(self.deps.haiku_client())
        commits = usable_commits(list(self.deps.commits(since)), self.content.facts)
        # The picture is the only one Haiku sees, and its description the only facts about it.
        content = replace(self.content, images=(image,))
        try:
            written = draft(
                writer,
                content,
                style=style,
                today=today,
                commits=commits[:MAX_COMMITS],
                say=self.say,
                turn=tries,
            )
        except FatalAnswerError as error:
            self.say(
                f"::error::social: {error}: no Haiku post from this try; check ANTHROPIC_API_KEY"
                " and the model id (docs/social.md)"
            )
            self.red = True
            written = None
        self.say(
            f"social: Haiku calls this run: {writer.calls} (output tokens each, of at most"
            f" {MAX_TOKENS}: {', '.join(map(str, writer.output_tokens)) or 'none'})"
        )
        if written is None and writer.cut_off >= ATTEMPTS:
            self.say(
                f"::warning::social: {writer.cut_off} of Haiku's answers ran out at {MAX_TOKENS}"
                " tokens (its thinking counts): this try's post was lost to the cap, so the lead"
                " may raise MAX_TOKENS in pipeline/snowlight/social/writer.py (docs/social.md)"
            )
            self.red = True
        mark = None if written is None else self.new_mark(written.text, key)
        try:
            self.store.end_haiku_day(
                key, self.run_id, "failed" if mark is None else f"drafted {mark}"
            )
        except StoreError:
            self.say(f"::warning::social: how Haiku's try for {key} went was not recorded")
        if written is None or mark is None:
            self.say(
                "::warning::social: no Haiku draft passed: no post from this try (a later run"
                f" today may try again, up to {MAX_HAIKU_PER_DAY} tries a day)"
            )
            return None
        return Pick(slot, "haiku", style, written.text, written.image)

    def storm(self, site: Site | None, told: Sequence[tuple[Story, Image]]) -> Pick | None:
        """The storm report of a dispatched ``kind=storm`` run (docs/social.md, "Storm
        reports"): the site open, the switch on, closings LIVE, and the first of the render's
        stories that nothing holds back (:meth:`storm_pick`)."""
        facts = self.content.facts
        if site != "live":
            self.say("social: the site is not open: no storm report (dormant until the unlock)")
            return None
        if not storm_on(facts):
            self.say("social: storm reports are off (STORM_POSTS in social/facts.md)")
            return None
        if not closings_shown(facts):
            self.say("social: closings are not LIVE in the facts: no storm report")
            return None
        # A state the part has not told goes before a bigger place around one it has.
        for story, image in sorted(told, key=lambda one: self.waits(one[0])):
            pick = self.storm_pick(story, image)
            if pick is not None:
                return pick
        return None

    def part_told(self, story: Story) -> dict[str, Gave | None]:
        """The storm reports of the story's part, with what each gave."""
        return self.store.storm_told(story.day.isoformat(), story.part)

    def waits(self, story: Story) -> bool:
        """Whether the run's other stories go before this one: the part has a report about a state
        of the story's, and the story does not say that a told place's status got worse (that one
        keeps its place in the run's order)."""
        told = self.part_told(story)
        states = {code for slot in told if (parsed := parse_slot(slot)) for code in parsed[3]}
        return bool(states & set(story.fips)) and not got_worse(story, told)

    def storm_pick(self, story: Story, image: Image) -> Pick | None:
        """The report of one closings story with its own card, or ``None`` (the reason said):
        the area's clock still in its window and the closings it counts still current
        (:func:`past`), the part rules, the caps and the gap (:meth:`storm_blocked`), a count
        that grew since the evening's report of the place, and a text whose mark no earlier post
        has. A story that says a told place's status got worse (:func:`got_worse`) is the second
        report of that place: it has its own slot, and last night's count does not hold it back.
        A text the check refuses (a bug) sends nothing, keeps the slot ``skipped``, which ends
        that UTC day's storm reports, and ends the run red."""
        worse = got_worse(story, self.part_told(story))
        if worse:
            story = story.model_copy(update={"slot": worse_slot(story.slot, story.lead)})
        why = past(story, self.now) or self.storm_blocked(story)
        if why is not None:
            self.say(f"social: {story.slot}: {why}: not posted")
            return None
        prev, exact = self.storm_prev(story)
        same = prev is not None and prev.lead == story.lead
        if prev is not None and same and story.lead_count <= prev.count and not worse:
            self.say(
                f"social: {story.slot}: the evening's report of this place said"
                f" {prev.count} {story.lead_word}, and the count has not grown: not posted"
            )
            return None
        if not exact:  # "up from" compares a place's count with its own, never a district's
            prev = None
        marks = (
            self.store.every_mark()
            | self.store.haiku_marks(EPOCH, "")
            | {draft_mark(item.text) for item in self.content.queue}
        )
        try:
            text = write(story, prev)
        except NoFitError as error:
            self.say(f"::warning::social: {story.slot}: {error}: not posted")
            return None
        problems = check_report(text, story, prev)
        if problems:
            self.say(
                f"::error::social: the storm report {story.slot} is refused: " + "; ".join(problems)
            )
            self.store.skip_storm(story.slot, self.run_id, self.now)
            self.red = True
            return None
        if draft_mark(text) in marks:
            self.say(
                f"social: an earlier post says the same as {story.slot} (X refuses a duplicate):"
                " not posted"
            )
            return None
        self.told = story
        return Pick(story.slot, STORM, "dev_log", text, image)

    def chance(self, site: Site | None, told: Sequence[tuple[ChanceStory, Image]]) -> Pick | None:
        """The chance post of a dispatched ``kind=chance`` run (docs/social.md, "Chance posts"):
        the site open, the switch on, chances and closings LIVE, and the first of the render's
        stories that nothing holds back (:meth:`chance_pick`)."""
        facts = self.content.facts
        if site != "live":
            self.say("social: the site is not open: no chance post")
            return None
        if not chance_on(facts):
            self.say("social: chance posts are off (CHANCE_POSTS in social/facts.md)")
            return None
        if not chances_shown(facts) or not closings_shown(facts):
            self.say("social: chances or closings are not LIVE in the facts: no chance post")
            return None
        for story, image in told:
            pick = self.chance_pick(story, image)
            if pick is not None:
                return pick
        return None

    def chance_pick(self, story: ChanceStory, image: Image) -> Pick | None:
        """The post of one chance story with its own card, or ``None`` (the reason said): the
        area's clock in its window, the day a likely school day and both files current
        (:func:`snowlight.social.chance.held`), nothing posted that holds it back
        (:meth:`chance_blocked`), and a text whose mark no earlier post has. A text the check
        refuses (a bug) sends nothing, keeps the slot ``skipped``, which ends that school day's
        chance posts, and ends the run red."""
        why = held(story, self.now) or self.chance_blocked(story)
        if why is not None:
            self.say(f"social: {story.slot}: {why}: not posted")
            return None
        marks = (
            self.store.every_mark()
            | self.store.haiku_marks(EPOCH, "")
            | {draft_mark(item.text) for item in self.content.queue}
        )
        try:
            text = outlook.write(story)
        except NoFitError as error:
            self.say(f"::warning::social: {story.slot}: {error}: not posted")
            return None
        problems = outlook.check(text, story)
        if problems:
            self.say(
                f"::error::social: the chance post {story.slot} is refused: " + "; ".join(problems)
            )
            self.store.skip_storm(story.slot, self.run_id, self.now, kind=CHANCE, day=story.day)
            self.red = True
            return None
        if draft_mark(text) in marks:
            self.say(
                f"social: an earlier post says the same as {story.slot} (X refuses a duplicate):"
                " not posted"
            )
            return None
        self.chance_told = story
        return Pick(story.slot, CHANCE, "dev_log", text, image, story.day)

    def chance_blocked(self, story: ChanceStory) -> str | None:
        """Why what was already posted holds a chance story back, or ``None``."""
        day = story.day.isoformat()
        if story.slot in self.store.taken_slots():
            return "its slot is taken"
        told = self.store.chance_on(day)
        why = day_rule(story, told, self.store.storm_part(day, "e"))
        if why is not None:
            return why
        if self.store.chance_ended_on(day):
            return "a chance post for that day was refused or never finished: no other follows it"
        if len(told) >= MAX_CHANCE_PER_DAY:
            return f"that day already has {MAX_CHANCE_PER_DAY} chance posts"
        last = self.store.last_story()
        claimed = _when(last.get("claimed_at")) if last is not None else None
        if claimed is not None and self.now - claimed < STORM_GAP:
            return f"a closings or chance post went out under {STORM_GAP.seconds // 60} minutes ago"
        return None

    def storm_prev(self, story: Story) -> tuple[Prev | None, bool]:
        """Our report of the same place the evening before that a morning story is compared with
        (:func:`evening_word`), or ``None``, and whether it was of exactly that place: a state's
        whether it was statewide then or is now, a metro's or a district's near its city either
        way round (:func:`same_news`), and a worse status told later that evening too. One the
        store cannot give back whole is left out."""
        if story.part != "m":
            return None, False
        place = place_of(story.slot.replace("-m-", "-e-", 1))
        found: list[Prev] = []
        exact: list[Prev] = []
        for slot in self.store.storm_part(story.day.isoformat(), "e"):
            row = self.store.storm_kept(slot) if same_news(story.slot, slot) else None
            if row is None:
                continue
            with contextlib.suppress(ValidationError):
                found.append(
                    Prev.model_validate(
                        {
                            "lead": row.get("lead"),
                            "count": row.get("count"),
                            "total": row.get("total"),
                            "at": row.get("closings_at"),
                        }
                    )
                )
                if place_of(slot) == place:
                    exact.append(found[-1])
        word = evening_word(found, story.lead)
        return word, any(one is word for one in exact)

    def keep_told(self, pick: Pick) -> None:
        """Keep the claimed storm report's numbers for the next part (a failure is a
        warning: the next part then posts as if this one had not)."""
        story = self.told
        if pick.kind != STORM or story is None or story.slot != pick.slot:
            return
        try:
            self.store.keep_storm(
                story.slot,
                lead=story.lead,
                count=story.lead_count,
                total=story.total,
                closings_at=story.closings_at,
            )
        except StoreError:
            self.say(f"::warning::social: the numbers of {pick.slot} could not be kept")

    def slot_served(self, env: Env, event: str, site: Site | None) -> bool:
        """Whether a scheduled run comes after its slot was served: only while the site is
        open, and only when the storm watch's own queue run (``kind=queue``, kept as
        ``by: watch`` in ``social_watch_slots``) claimed a post for this same slot (the
        watch starts the queue on time, and the schedule's own run comes hours late). A
        claim of a scheduled or push run, an old claim, another slot's claim, an unknown
        schedule or a locked site never serves it (LR-SR16 F4)."""
        if event != "schedule" or site != "live":
            return False
        found = SCHEDULE.match(str(env.get("SOCIAL_SCHEDULE") or "").strip())
        if found is None:
            return False
        minute, hour = int(found.group(1)), int(found.group(2))
        if minute > 59 or hour > 23:  # noqa: PLR2004 - a cron's minute and hour
            return False
        slot = self.now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if slot > self.now:
            slot -= timedelta(days=1)
        served = self.store.watch_served(slot)
        at = _when(served.get("at")) if served is not None else None
        if served is None or at is None:
            return False
        if served.get("state") == "posted":
            how = f"was posted by the watch's run claimed at {at:%H:%M} UTC"
        else:
            how = (
                f"was claimed by the watch's run at {at:%H:%M} UTC (that post may or may not"
                " be on X)"
            )
        self.say(f"social: the {slot:%H:%M} UTC slot {how}: this late scheduled run posts nothing")
        return True

    def watch_slot(self) -> datetime | None:
        """The schedule's slot a watch-dispatched queue run serves: the newest of
        :data:`WATCH_SLOTS` at or before now, no more than :data:`WATCH_LATE` ago."""
        for days in (0, 1):
            for hour, minute in WATCH_SLOTS:
                slot = self.now.replace(
                    hour=hour, minute=minute, second=0, microsecond=0
                ) - timedelta(days=days)
                if timedelta(0) <= self.now - slot <= WATCH_LATE:
                    return slot
        return None

    def keep_watch(self, pick: Pick, env: Env) -> None:
        """Keep that this watch-dispatched queue run claimed ``pick`` for its slot (a failure
        is a warning: a late scheduled run of the slot then posts as it did before). A queue
        run a person dispatched (:func:`by_watch`) is never kept as the watch's (LR-SR16 S1)."""
        if not by_watch(env):
            self.say(
                "social: this queue run was not started by the storm watch: it serves no"
                " schedule slot"
            )
            return
        slot = self.watch_slot()
        if slot is None:
            self.say("social: this queue run serves no schedule slot (started over 90 min late)")
            return
        try:
            self.store.watch_claimed(slot, pick.slot, self.run_id, self.now)
        except StoreError:
            self.say(
                f"::warning::social: the watch's claim of the {slot:%H:%M} UTC slot was not kept"
            )

    def storm_blocked(self, story: Story) -> str | None:
        """Why the part rules, the caps or the gap hold the story back, or ``None``."""
        if story.slot in self.store.taken_slots():
            return "its slot is taken"
        why = part_rule(story, self.part_told(story))
        if why is not None:
            return why
        if story.slot in self.refused_storms or self.store.storm_refused_on(
            self.now.date().isoformat()
        ):
            return "a storm report was refused earlier this UTC day: none posts until the next"
        if self.store.storm_today(self.now.date().isoformat()) >= MAX_STORM_PER_DAY:
            return f"the day's cap of {MAX_STORM_PER_DAY} storm reports is reached"
        last = self.store.last_storm()
        claimed = _when(last.get("claimed_at")) if last is not None else None
        if claimed is not None and self.now - claimed < STORM_GAP:
            return f"a storm report went out under {STORM_GAP.seconds // 60} minutes ago"
        return None

    def new_mark(self, text: str, key: str) -> str | None:
        """The draft's mark (:func:`draft_mark`), or ``None`` when it says the same as a post
        of any kind claimed in the last :data:`RECENT` (queued or Haiku), or a post still in
        the queue (X refuses a duplicate, and that refusal holds all posting), or when the
        recent posts could not be read."""
        mark = draft_mark(text)
        try:
            recent = self.store.haiku_marks(self.now - RECENT, key) | self.store.recent_marks(
                self.now - RECENT, f"haiku:{key}"
            )
        except StoreError:
            self.say("::warning::social: the recent posts could not be read: no Haiku post")
            return None
        queued = {draft_mark(item.text) for item in self.content.queue}
        if mark in recent or mark in queued:
            self.say(
                "::warning::social: Haiku's draft says the same as a recent or queued post (X"
                " refuses a duplicate): no post from this try"
            )
            return None
        return mark

    def issue(self, why: str, issue: Issue = TOKEN, *, version: int | None = None) -> int | None:
        """Open or update the owner's ``issue``; its number, or ``None`` when it could not be
        (the reason said)."""
        if self.github is None:
            self.say("::warning::social: no GITHUB_TOKEN: the owner's issue is not opened")
            return None
        try:
            number = self.github.report(
                self.deps.http, why, self.now, issue, version=version, seed=self.seed
            )
        except GITHUB_ERRORS as error:
            self.say(
                f"::warning::social: the owner's issue was not opened ({type(error).__name__})"
            )
            return None
        self.say(f"social: issue #{number} tells the owner what to do ({issue.title})")
        return number

    def uncertain(self, pick: Pick, why: str) -> None:
        """The post request went to X and its outcome is unknown: the claim stays, marked
        ``uncertain`` (never sent again by itself), the owner's issue says how to check the
        account, and the run ends red."""
        self.say(
            f"::error::social: {why}: it may be posted, so {pick.slot} is never sent again"
            f" (check @{ACCOUNT})"
        )
        try:
            self.store.uncertain(pick.slot, self.run_id)
        except StoreError:
            self.say(f"::warning::social: {pick.slot} stays claimed (never sent again)")
        self.issue(f"The post {pick.slot} went to X, and {why}", UNCERTAIN)
        self.red = True

    def drop(self, pick: Pick) -> None:
        if pick.slot in self.refused_storms | self.refused_chances:
            return  # X refused it: the claim stays, never sent again (LR-SR16 S-j)
        try:
            self.store.release(pick.slot, self.run_id)
        except StoreError:
            self.say(f"::warning::social: the claim on {pick.slot} could not be dropped")

    @property
    def seed(self) -> str:
        """The fingerprint of the secret the chain starts from (never the secret)."""
        return seal.fingerprint(self.secrets.start, self.secrets.client_secret)

    def release_chain(self) -> None:
        """Give the token chain's lease back (a failure is said: the lease expires by itself)."""
        try:
            self.store.release_chain(self.run_id)
        except StoreError as error:
            self.say(f"::warning::social: the token chain's lease was not given back ({error})")

    def halted(self) -> bool:
        """Whether posting is stopped for the current secret (see the module's docstring):
        said once, before any pick, Haiku call, claim or refresh."""
        refused = self.store.refused_seed()
        if (refused is not None and refused == self.seed) or self.stop_unrecorded():
            self.say(
                f"::warning::social: posting is stopped until a new {self.secrets.name} is"
                " pasted (the open issue says how): this run sends nothing"
            )
            return True
        return self.still_held()

    def stop_unrecorded(self) -> bool:
        """Whether the open token issue says the chain stopped at the stored chain's version
        and names the current secret (its fingerprint's first characters): the stop holds even
        when the database could not record it, whichever secret the stored chain started from
        (a newly pasted secret that X refused too is never sent again). A mark without the
        fingerprint holds only for the secret the stored chain started from. A GitHub error
        here leaves it to the database."""
        if self.github is None:
            return False
        try:
            marked = self.github.stopped_at(self.deps.http)
        except GITHUB_ERRORS as error:
            self.say(f"::warning::social: the token issue was not read ({type(error).__name__})")
            return False
        if marked is None:
            return False
        version, seed = marked
        stored = self.store.chain_seed()
        if seed is not None:
            return (stored[0] if stored is not None else 0) == version and self.seed.startswith(
                seed
            )
        return stored == (version, self.seed)

    def still_held(self) -> bool:
        """Whether the hold since X refused a post for good still stands: until a new
        secret is pasted, or the owner closes the issue that was opened for it. A hold whose
        issue could not be opened stays, and its issue is opened now."""
        held = self.store.held()
        if held is None:
            return False
        if held.seed != self.seed:
            self.say(f"social: {self.secrets.name} is new since X refused a post: trying again")
            self.store.unhold()
            return False
        if held.issue is None:
            self.say(
                "::warning::social: posting is held since X refused a post, and the owner's"
                " issue was not opened then: opening it now; this run sends nothing"
            )
            if (number := self.issue(held.why, REFUSED)) is not None:
                try:
                    self.store.held_issue(number)
                except StoreError:
                    self.say("::warning::social: the issue of the hold could not be recorded")
            self.red = True
            return True
        try:
            closed = self.github is not None and self.github.is_closed(self.deps.http, held.issue)
        except GITHUB_ERRORS:
            closed = False
        if closed:
            self.say(
                f"social: the owner closed issue #{held.issue} about X's refusal: trying again"
            )
            self.store.unhold()
            return False
        self.say(
            f"::warning::social: posting is stopped since X refused a post (issue #{held.issue}"
            " says what to do; close it once fixed): this run sends nothing"
        )
        return True

    def stopped(self, why: str, version: int) -> None:
        """The chain stopped at ``version``: open the owner's issue (marked with the version),
        and record which secret it was. When that record fails the run ends red, and the
        open issue stops the next runs (:meth:`stop_unrecorded`)."""
        self.issue(why, version=version)
        try:
            self.store.stopped(self.seed)
        except StoreError:
            self.say(
                "::error::social: the stopped chain could not be recorded; the open issue stops"
                " the next runs"
            )
            self.red = True

    def unknown(self, error: RefreshUnknownError) -> None:
        """The refresh got no usable answer: the lease goes back, and when X may have taken
        the refresh (:attr:`RefreshUnknownError.maybe_spent`) that is recorded, so a later
        refusal of the token names its likely cause. After a 429 or another 4xx X did not take
        it, so nothing is recorded."""
        self.say(f"::error::social: {error}; the next run tries again")
        if not error.maybe_spent:
            self.release_chain()
            return
        try:
            self.store.refresh_unknown(self.run_id, self.deps.now())
        except StoreError:
            self.release_chain()

    def refresh(self) -> Tokens | None:
        """The tokens, with the rotated refresh token stored; ``None`` when no token came
        (the reason said, and the owner's issue opened when they must act). When the rotated
        token could not be stored the tokens still come back (this run may post) and the
        issue is opened."""
        spent = self.deps.now() - self.begun
        if spent > REFRESH_BY:
            self.say(
                f"::warning::social: the run is {int(spent.total_seconds() // 60)} minutes in:"
                " too late to refresh the token before the step's timeout; nothing posts"
            )
            return None
        try:
            chain = self.store.take_chain(self.run_id, self.deps.now(), self.seed)
        except (ChainBusyError, StoreError) as error:
            self.say(f"::warning::social: the token chain is not free ({error}): nothing posts")
            return None
        seed = self.seed
        fresh = chain.version == 0 or not chain.sealed or chain.seed != seed
        if fresh and self.secrets.exchanges:
            tokens = self.exchange(chain.version)
            if tokens is None:
                return None
            source = "the X_ACCESS_TOKEN pair, exchanged once"
        else:
            refreshed = self.refreshed(chain, fresh=fresh)
            if refreshed is None:
                return None
            tokens, source = refreshed
        return self.keep(chain, tokens, source)

    def exchange(self, version: int) -> Tokens | None:
        """The token pair for the OAuth 1.0a pair, once, when the chain starts from it; ``None``
        when X refused it (the owner's issue opened) or gave no usable answer (the next run
        exchanges again, which X allows: a new exchange ends the pair before)."""
        try:
            return self.deps.x.exchange(
                self.secrets.client_id,
                self.secrets.client_secret,
                self.secrets.access_token,
                self.secrets.access_secret,
            )
        except RefreshRefusedError as error:
            self.say(f"::error::social: {error} (of the X_ACCESS_TOKEN pair)")
            self.release_chain()
            answer = str(error).removeprefix("X refused the token exchange: ")
            self.stopped(
                "X refused to exchange the X_ACCESS_TOKEN and X_ACCESS_TOKEN_SECRET pair for a"
                f" posting token ({answer})",
                version,
            )
            return None
        except RefreshUnknownError as error:
            self.say(f"::error::social: {error}; the next run tries again")
            self.release_chain()
            return None

    def refreshed(self, chain: Chain, *, fresh: bool) -> tuple[Tokens, str] | None:
        """The tokens from refreshing the stored token, or ``X_REFRESH_TOKEN`` when the chain
        starts from it, and where the token came from; ``None`` when no token came."""
        if fresh:
            token, source, stored = self.secrets.refresh_seed, "the X_REFRESH_TOKEN secret", False
        else:
            try:
                token = seal.unseal(chain.sealed, self.secrets.client_secret, version=chain.version)
            except seal.SealError as error:
                self.say(f"::error::social: {error}")
                self.release_chain()
                self.stopped(
                    "The refresh token stored for the posting workflow could not be opened"
                    " (it is sealed with X_CLIENT_SECRET for its version; was that secret"
                    " changed, or an older stored value written back?)",
                    chain.version,
                )
                return None
            self.deps.mask(token)
            source, stored = f"the stored token (version {chain.version})", True
        try:
            tokens = self.deps.x.refresh(self.secrets.client_id, self.secrets.client_secret, token)
        except RefreshRefusedError as error:
            self.say(f"::error::social: {error} (from {source})")
            self.release_chain()
            answer = str(error).removeprefix("X refused the refresh token: ")
            lost = (
                f"; an earlier run's refresh of this token at {chain.unknown} got no answer, so"
                " X most likely took that refresh and spent the token then"
                if chain.unknown is not None and stored
                else ""
            )
            self.stopped(
                f"X refused the refresh token the posting workflow uses ({answer}){lost}",
                chain.version,
            )
            return None
        except RefreshUnknownError as error:
            self.unknown(error)
            return None
        return tokens, source

    def keep(self, chain: Chain, tokens: Tokens, source: str) -> Tokens:
        """Store the new refresh token sealed, as the chain's next version (the issue opened
        when it cannot be stored: the tokens still come back, so this run may post)."""
        sealed = seal.seal(tokens.refresh, self.secrets.client_secret, version=chain.version + 1)
        try:
            version = self.store.store_chain(chain, self.run_id, sealed, self.seed, self.deps.now())
        except ChainBusyError as error:
            # The stored token is spent and its successor is not stored: the chain is lost.
            self.say(f"::error::social: the rotated token could not be stored ({error})")
            self.stopped(
                "X gave the posting workflow a new refresh token, but the stored token row"
                " changed under the run, so it was not stored and the next run has no token"
                " that works",
                chain.version,
            )
            self.chain_lost = True
            return tokens
        except StoreError as error:
            self.say(f"::error::social: the rotated token could not be stored ({error})")
            self.stopped(
                "X gave the posting workflow a new refresh token, but it could not be stored"
                " in the D1 database, so the next run has no token that works",
                chain.version,
            )
            self.chain_lost = True
            return tokens
        self.say(
            f"social: refreshed from {source}; the rotated token is stored sealed"
            f" (version {version})"
        )
        self.version = version
        return tokens

    def usable(self, tokens: Tokens) -> bool:
        """Whether the token has every scope a post needs: if not, the owner's issue says
        which are missing; if so, the chain works again and the issue is closed."""
        missing = sorted(NEEDED_SCOPES - tokens.scopes) if tokens.scopes else []
        if missing:
            names = ", ".join(missing)
            self.say(f"::error::social: the X token lacks the scopes {names}: nothing posts")
            self.stopped(f"The X token lacks the scopes {names}, which a post needs", self.version)
            return False
        if self.chain_lost:
            return True  # the token works for this run, but the chain stays stopped
        try:
            if self.store.refused_seed() is not None:
                self.store.working()
        except StoreError:
            self.say("::warning::social: the working chain could not be recorded")
        if self.github is not None:
            try:
                if (closed := self.github.resolve(self.deps.http)) is not None:
                    self.say(f"social: closed issue #{closed}")
            except GITHUB_ERRORS as error:
                self.say(f"::warning::social: the issue was not closed ({type(error).__name__})")
        return True

    def recover(self) -> int:
        """A scheduled run with nothing to post: refresh once when the chain stopped and the
        ``X_REFRESH_TOKEN`` secret is not the one that stopped; the exit code."""
        refused = self.store.refused_seed()
        if refused is None:
            return 0
        if refused == self.seed:
            self.say(
                f"::warning::social: posting is stopped until a new {self.secrets.name} is"
                " pasted (the open issue says how)"
            )
            return 0
        self.say(f"social: {self.secrets.name} is new since the chain stopped: checking it")
        tokens = self.refresh()
        return 0 if tokens is not None and self.usable(tokens) and not self.chain_lost else 1

    def held(self, why: str) -> None:
        """X refused a post for good: open the owner's issue and hold posting (with the
        issue's number, so a hold whose issue was not opened is never lifted as "closed")."""
        number = self.issue(why, REFUSED)
        try:
            self.store.hold(self.seed, number, why)
        except StoreError:
            self.say("::warning::social: the hold on posting could not be recorded")

    def refused(self, pick: Pick, error: RefusedError) -> None:
        """X refused ``pick`` with a 4xx that is not for good (nor 429): count it; at
        :data:`REFUSALS_TO_SKIP` in a row with that status the slot is skipped for good and
        the owner's issue says so, else the claim is dropped for one more try."""
        status = error.status or 0
        try:
            count = self.store.refused(pick.slot, status, self.deps.now(), self.run_id)
        except StoreError:
            self.say(f"::warning::social: the refusal of {pick.slot} could not be counted")
            count = 1
        if count < REFUSALS_TO_SKIP:
            self.say(
                f"social: X refused {pick.slot} (HTTP {status}); one more such refusal skips it"
            )
            self.drop(pick)
            return
        try:
            self.store.skip(pick.slot, self.run_id)
        except StoreError:
            self.say(f"::warning::social: {pick.slot} could not be marked skipped")
            self.drop(pick)
        self.say(
            f"::error::social: X refused {pick.slot} {count} times in a row (HTTP {status}):"
            " it is skipped for good"
        )
        self.issue(
            f"X refused the post {pick.slot} {count} times in a row ({str(error).strip()})",
            SKIPPED,
        )

    def story_refused(self, pick: Pick, error: RefusedError) -> None:
        """X answered a storm report or a chance post 403 (its duplicate answer, or a refusal of
        what it says): the slot is skipped for good and the owner's issue says so, and posting
        is not held (a 403 of the token itself holds the queue at its own next post)."""
        name = "chance post" if pick.kind == CHANCE else "storm report"
        refused = self.refused_chances if pick.kind == CHANCE else self.refused_storms
        first = pick.slot not in refused
        refused.add(pick.slot)
        try:
            self.store.skip(pick.slot, self.run_id)
        except StoreError:
            self.say(
                f"::warning::social: {pick.slot} could not be marked skipped: its claim stays"
                " (never sent again)"
            )
        self.say(f"::error::social: X refused the {name} {pick.slot} (HTTP 403): skipped")
        if first:
            self.issue(f"X refused the {name} {pick.slot} ({str(error).strip()})", SKIPPED)

    def late(self, pick: Pick) -> bool:
        """Whether a claimed chance post is past its hour by now, after the refresh and the
        upload ("tomorrow" may be over): its claim is dropped, and nothing is sent."""
        story = self.chance_told
        why = held(story, self.deps.now()) if story is not None else None
        if why is None:
            return False
        self.say(f"social: {pick.slot}: {why} by now: not posted")
        self.drop(pick)
        return True

    def send(self, pick: Pick) -> int:  # noqa: PLR0912 - one answer of X's a branch
        """Refresh, upload and post a claimed pick; the exit code."""
        tokens = self.refresh()
        if tokens is None or not self.usable(tokens):
            self.drop(pick)
            return 1
        x = self.deps.x
        try:
            image = pick.image
            media_id = x.upload_image(
                tokens.access, image.path.name, image.path.read_bytes(), image.content_type
            )
            if image.alt:
                try:
                    x.describe(tokens.access, media_id, image.alt)
                except RefusedError as error:
                    self.say(f"::warning::social: the alt text was not set ({error})")
            if self.late(pick):
                return 1 if self.chain_lost or self.red else 0
            self.sent = True
            post_id = x.post(tokens.access, pick.text, media_id)
        except RefusedError as error:
            status = error.status
            if self.sent and status is not None and httpx.codes.is_success(status):
                # A 2xx to the post request is never a refusal (the rule on ``sent``).
                self.uncertain(pick, str(error))
                return 1
            self.say(f"::error::social: {error}: nothing was posted")
            story = pick.kind in (STORM, CHANCE)
            if error.for_good and story and status == httpx.codes.FORBIDDEN:
                self.story_refused(pick, error)
            elif error.for_good:
                self.drop(pick)
                self.held(f"X refused a post of the posting workflow ({str(error).strip()})")
            elif status is not None and 400 <= status < 500 and status != 429:  # noqa: PLR2004
                self.refused(pick, error)
            else:
                self.drop(pick)
            return 1
        except UnknownOutcomeError as error:
            self.uncertain(pick, str(error))
            return 1
        self.say(
            f"social: posted {pick.slot} as {post_id}: https://x.com/{ACCOUNT}/status/{post_id}"
        )
        try:
            self.store.posted(pick.slot, self.run_id, post_id, self.deps.now())
        except StoreError:
            self.say(
                f"::warning::social: {pick.slot} is posted as {post_id}, but its record stays"
                " claimed: mark it posted with that id (docs/social.md); it is never sent again"
            )
            self.red = True
        self.say(f"social: text: {pick.text}")
        self.say(f"social: picture: {pick.image.describe()}")
        if self.github is not None:
            try:
                if (closed := self.github.resolve(self.deps.http, REFUSED)) is not None:
                    self.say(f"social: closed issue #{closed}")
            except GITHUB_ERRORS as error:
                self.say(f"::warning::social: the issue was not closed ({type(error).__name__})")
        return 1 if self.chain_lost or self.red else 0


def _start(  # noqa: PLR0913 - the run's parts
    env: Env, root: Path, deps: Deps, picture: Path | None, begun: datetime, *, cards: bool
) -> Run | int:
    """The run's state, or the exit code when it stops before the store. ``cards``: whether the
    render made the posts' cards (:func:`fresh_picture`); a storm or chance run's are read with
    their stories (:func:`fresh_storms`, :func:`fresh_chances`)."""
    say = deps.say
    try:
        content = load(root)
    except ContentError as error:
        say(f"::error::social: {error}")
        return 1
    if bool(env.get("X_ACCESS_TOKEN")) != bool(env.get("X_ACCESS_TOKEN_SECRET")):
        say(
            "::warning::social: only one of X_ACCESS_TOKEN and X_ACCESS_TOKEN_SECRET is set, so"
            " the pair is not used: set both (docs/social.md)"
        )
    secrets = XSecrets.from_env(env)
    if secrets is None:
        say(
            "::notice::social: no X_CLIENT_ID and X_CLIENT_SECRET with X_REFRESH_TOKEN or the"
            " X_ACCESS_TOKEN pair: nothing posts"
        )
        return 0
    cloudflare = CloudflareSecrets.from_env(env)
    if cloudflare is None:
        say(
            "::warning::social: the job sees no CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID"
            " (repository secrets, or environment secrets of x-posting): the rotated token"
            " cannot be stored, so nothing posts (docs/social.md)"
        )
        return 0
    github = (
        GitHub(token=env["GITHUB_TOKEN"], repository=env["GITHUB_REPOSITORY"])
        if env.get("GITHUB_TOKEN") and env.get("GITHUB_REPOSITORY")
        else None
    )
    run_id = f"{env.get('GITHUB_RUN_ID', 'local')}.{env.get('GITHUB_RUN_ATTEMPT', '1')}"
    try:
        store = Store(D1.find(deps.http, cloudflare, pause=deps.db_pause))
        store.prepare()
    except MissingDatabaseError as error:
        say(f"::warning::social: {error}: nothing posts")
        return 1
    except StoreError as error:
        say(f"::warning::social: the D1 store failed ({error}): nothing posts")
        return 1
    switched_on = haiku_on(content.facts)
    if not switched_on:
        say(
            "social: the Haiku writer is off (HAIKU_POSTS in social/facts.md): no run calls"
            " Anthropic"
        )
    now = deps.now()
    fresh = (
        fresh_picture(
            picture,
            now,
            say,
            chances=chances_shown(content.facts),
            closings=closings_shown(content.facts),
        )
        if cards
        else {}
    )
    return Run(env, deps, content, store, secrets, github, run_id, now, begun, fresh, switched_on)


def _facts_fit(content: Content, site: Site | None, say: Callable[[str], None]) -> bool:
    """Whether the facts are the site's: on an open site whose facts.md still holds the locked
    site's facts the run reads the open site's (:func:`content.load`) and says so; on a locked
    site whose facts say Snowlight is live (a re-lock that kept the launch facts) nothing posts,
    since a post true of the open site would be false of the locked one."""
    if content.facts_file != "facts.md":
        say(
            "::warning::social: the site is open but social/facts.md still holds the locked"
            f" site's facts: the posts are checked against social/{content.facts_file}"
            " (copy it over social/facts.md)"
        )
    for card in content.retired:
        say(
            f"::warning::social: social/images/{card} is a waitlist card and the facts have no"
            " waitlist: it is not used (delete it)"
        )
    if site == "locked" and launched(content.facts):
        say(
            "::error::social: the site is locked but social/facts.md says Snowlight is live"
            " (a re-lock puts the locked site's facts back in the same commit): nothing posts"
            " until they agree"
        )
        return False
    return True


def run(  # noqa: PLR0913, PLR0917, PLR0912 - the run's parts, one way a run goes a branch
    env: Env, root: Path, event: str, deps: Deps, picture: Path | None = None, kind: str = ""
) -> int:
    """One run; its exit code (1 when the owner or the lead should look). ``picture`` is the
    Render step's folder (:mod:`snowlight.social.render`). A ``workflow_dispatch`` run (the
    storm watch in live-read.yml) posts by its ``kind`` alone: ``storm`` a storm report or
    nothing, ``chance`` a chance post or nothing, ``queue`` the oldest queued post or nothing;
    never a Haiku post."""
    dispatched = event == "workflow_dispatch"
    started = _start(
        env, root, deps, picture, deps.now(), cards=not (dispatched and kind in (STORM, CHANCE))
    )
    if isinstance(started, int):
        return started
    one = started
    try:
        if one.halted():
            return 1 if one.red else 0
        for row in one.store.stale_claims(one.now):
            one.say(
                f"::warning::social: {row.get('slot')} was claimed by run {row.get('run')} at"
                f" {row.get('claimed_at')} and never finished: it may or may not be on"
                f" @{ACCOUNT}. It is never sent again by itself; check the account, then delete"
                " its social_posts row (docs/social.md)"
            )
        taken = one.store.taken_slots()
        site = site_of(root)
        one.say(
            "social: the site is "
            + {"locked": "locked", "live": "open", None: "not known: web/index.html is missing"}[
                site
            ]
        )
        if not _facts_fit(one.content, site, one.say):
            return 1
        if one.slot_served(env, event, site):
            pick, refused, waiting = None, False, False
            dispatched = True  # nothing else posts: not a Haiku post either
        elif dispatched and kind == STORM:
            pick, refused, waiting = _storm_pick(one, site, picture), False, False
        elif dispatched and kind == CHANCE:
            pick, refused, waiting = _chance_pick(one, site, picture), False, False
        elif dispatched and kind != "queue":
            one.say(f"social: a dispatched run of kind {kind or '(none)'} posts nothing")
            pick, refused, waiting = None, False, False
        else:
            pick, refused, waiting = _queued(one.content, taken, one.fresh, one.say, site)
        if waiting:
            refused = True  # red: the fresh card the queue waits for failed
        elif dispatched:
            pass  # a dispatched run never asks Haiku
        elif pick is None and one.store.posts_on(one.now.date().isoformat()) >= MAX_POSTS_PER_DAY:
            one.say(f"social: the day's cap of {MAX_POSTS_PER_DAY} posts is reached")
        elif pick is None:
            pick = one.haiku(event, taken)
        if pick is not None:
            # Kept before the claim, so a claimed post always has its mark (a later Haiku
            # draft that says the same is dropped); a failed write claims nothing.
            one.store.mark(pick.slot, draft_mark(pick.text), one.now)
        if pick is not None and not one.store.claim(
            pick.slot,
            kind=pick.kind,
            style=pick.style,
            image=pick.image.id,
            run=one.run_id,
            now=one.now,
            day=pick.day,
        ):
            one.say(f"social: {pick.slot} is taken or the day's cap is reached: nothing posts")
            pick = None
        if pick is not None:
            one.keep_told(pick)
            if dispatched and kind == "queue" and pick.kind == "queue":
                one.keep_watch(pick, env)
    except StoreError as error:
        one.say(f"::warning::social: the D1 store failed ({error}): nothing posts")
        return 1
    if pick is None:
        try:
            recovered = one.recover() if event == "schedule" else 0
        except StoreError as error:
            one.say(f"::warning::social: the D1 store failed ({error})")
            recovered = 1
        return 1 if refused or one.red else recovered
    one.say(f"social: claimed {pick.slot} ({pick.style}, image {pick.image.id})")
    return _send(one, pick) or (1 if refused or one.red else 0)


WATCH_ACTOR: Final = "github-actions[bot]"
"""The actor of a run the storm watch dispatches (it dispatches with the reader's
``GITHUB_TOKEN``); a person's dispatch from the Actions tab has the person's login."""


def by_watch(env: Env) -> bool:
    """Whether the storm watch started this run: its triggering actor (the actor when no
    triggering actor is given) is :data:`WATCH_ACTOR`, and so is its actor."""
    actor = str(env.get("GITHUB_ACTOR") or "")
    triggering = str(env.get("GITHUB_TRIGGERING_ACTOR") or actor)
    return actor == WATCH_ACTOR and triggering == WATCH_ACTOR


def _storm_pick(one: Run, site: Site | None, picture: Path | None) -> Pick | None:
    """The storm report, or ``None``; a fault before the claim (a bad file, a bug) is one
    line and no post, never a red run every dispatch (a store failure is the caller's)."""
    try:
        chances = chances_shown(one.content.facts)
        return one.storm(site, fresh_storms(picture, one.now, one.say, chances=chances))
    except (ValueError, OSError, KeyError, TypeError) as error:
        one.say(f"::warning::social: the storm report stopped ({type(error).__name__}): no post")
        return None


def _chance_pick(one: Run, site: Site | None, picture: Path | None) -> Pick | None:
    """The chance post, or ``None``; a fault before the claim is one line and no post, as for a
    storm report (:func:`_storm_pick`)."""
    try:
        return one.chance(site, fresh_chances(picture, one.now, one.say))
    except (ValueError, OSError, KeyError, TypeError) as error:
        one.say(f"::warning::social: the chance post stopped ({type(error).__name__}): no post")
        return None


def _send(one: Run, pick: Pick) -> int:
    """Send a claimed pick; an error nothing else caught drops the claim when nothing went to
    X, and marks it ``uncertain`` (never sent again, with the owner's issue) when the post
    request did."""
    try:
        return one.send(pick)
    except (StoreError, OSError) as error:
        one.say(f"::error::social: the post stopped ({type(error).__name__}: {error})")
        if one.sent:
            one.uncertain(pick, f"the run stopped after sending it ({type(error).__name__})")
        else:
            one.drop(pick)
        return 1
