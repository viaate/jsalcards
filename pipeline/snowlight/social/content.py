"""What the posts are made of, read from the repository's ``social/`` folder.

* ``social/facts.md``: the facts a post may state (:func:`snowlight.social.rules.parse_facts`).
* ``social/images/<id>.json`` and the card it names: the library a post falls back to when
  the run's fresh card failed. Each is a finished card made from a real picture of the map,
  dated on its face ("From <date>", never a clock), with a description of exactly what it
  shows and the day it was taken, its alt text, and the kind of post it is labeled for.
* ``social/queue/<id>.json``: posts written ahead, sent oldest first. A queued post goes out
  with the run's fresh card for its style (:mod:`snowlight.social.cards`) when the picture
  is of a kind its ``pictures`` list allows (any, without the list); else with its own image
  when it names one, else with the library's newest card for its style. A post marked
  ``fresh_only`` (the first post) goes only with a fresh card taken for it, and waits (holding
  the queue) while none fits. A post's ``when`` says whether it is true while the site is
  locked (``"locked"``), once it is open (``"live"``) or either way (``"any"``, the default):
  the run reads which from the checked-out page (:func:`site_of`), and a post that does not
  fit waits (it is never skipped for good), so a launch that slips only delays the live posts.

Images are PNG or JPEG files under :data:`MAX_IMAGE_BYTES` (X's limit for a post image).
"""

import json
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from snowlight.social.rules import (
    Facts,
    QueueStyle,
    chances_shown,
    closings_shown,
    launched,
    mentions_chance,
    mentions_closings,
    parse_facts,
    still_true,
)

MAX_IMAGE_BYTES: Final = 5 * 1024 * 1024
PNG: Final = b"\x89PNG\r\n\x1a\n"
JPEG: Final = b"\xff\xd8\xff"
ID: Final = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")
PAGE: Final = Path("web") / "index.html"
"""The site's page, whose lock the unlock commit takes out."""
LOCK_MARK: Final = "lock-form"
"""What :func:`site_of` counts in :data:`PAGE`: 3 while the site is locked, 0 once it is open."""

FACTS_AT_LAUNCH: Final = "facts-at-launch.md"
"""The open site's facts (docs/social.md, "At the unlock"): the unlock commit copies them over
``facts.md``; a run on an open site whose ``facts.md`` still holds the locked site's facts
reads them from here (:func:`load`)."""

type Site = Literal["locked", "live"]
type When = Literal["locked", "live", "any"]


class ContentError(ValueError):
    """A file under ``social/`` is missing or malformed."""


class ImageEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(pattern=ID.pattern)
    file: str = Field(pattern=r"^[a-z0-9][a-z0-9.-]{0,60}\.(png|jpg)$")
    day: date
    shows: str = Field(min_length=20, max_length=800)
    alt: str | None = Field(default=None, min_length=20, max_length=1000)
    """The card's alt text (X's limit is 1,000 characters)."""
    style: Literal["dev_log", "waitlist"] | None = None
    """The kind of post the card is labeled for (any, when absent)."""
    tagline: str | None = Field(default=None, min_length=10, max_length=200)
    """The line from the facts file baked into the card, if any: it must still be words of a
    LIVE fact or the whole text of a COMING one, or the card is no longer true (re-render the
    library)."""


class QueueEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(pattern=r"^[0-9]{4}$")
    style: Literal["dev_log", "waitlist", "hook"]
    text: str = Field(min_length=1, max_length=600)
    when: Literal["locked", "live", "any"] = "any"
    """Whether the post is true while the site is locked, once it is open, or either way."""
    pictures: tuple[Literal["closings", "district", "national", "region"], ...] | None = Field(
        default=None, min_length=1
    )
    """The fresh picture kinds the text fits (any, when absent)."""
    fresh_only: bool = False
    """Go only with a fresh card taken by the run that posts it, never an older one."""
    image: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9.-]{0,60}\.(png|jpg)$")
    day: date | None = None
    shows: str | None = Field(default=None, min_length=20, max_length=600)

    @model_validator(mode="after")
    def _image_whole(self) -> "QueueEntry":
        if len({self.image is None, self.day is None, self.shows is None}) != 1:
            raise ValueError("a queued post names its image, day and shows together, or none")
        if self.fresh_only and self.image is not None:
            raise ValueError("a fresh_only post names no image of its own")
        return self


@dataclass(frozen=True, slots=True)
class Image:
    id: str
    path: Path
    day: date
    shows: str
    fresh: str | None = None
    """The fresh picture's kind; ``None`` for a stored image (library or queue)."""
    current: bool = False
    """Whether a post may call what it shows current: only a fresh picture of live files."""
    alt: str | None = None
    """The alt text X shows for the image."""
    style: str | None = None
    """The kind of post a library card is labeled for (any, when ``None``)."""
    slot: str | None = None
    """A storm card's story slot (its ``picture.json`` names it); ``None`` for any other."""

    @property
    def content_type(self) -> str:
        return "image/png" if self.path.suffix == ".png" else "image/jpeg"

    def describe(self) -> str:
        if self.fresh is not None:
            return f"{self.shows} (taken for this post)"
        return (
            f"{self.shows} (an older picture, taken {self.day.isoformat()}, not a picture of now)"
        )


@dataclass(frozen=True, slots=True)
class Queued:
    id: str
    style: QueueStyle
    text: str
    image: Image | None
    pictures: tuple[str, ...] | None = None
    fresh_only: bool = False
    when: When = "any"

    def fits(self, site: Site | None) -> bool:
        """Whether the post may go while the site is ``site`` (``None``: not known, so only
        a post true either way may)."""
        return self.when in ("any", site)

    @property
    def slot(self) -> str:
        return f"queue:{self.id}"


@dataclass(frozen=True, slots=True)
class Content:
    facts: Facts
    images: tuple[Image, ...]
    queue: tuple[Queued, ...]
    facts_file: str = "facts.md"
    """The file under ``social/`` the facts were read from (:func:`load`)."""
    retired: tuple[str, ...] = ()
    """The library's waitlist cards left out since the facts have no waitlist (the launch
    retired them; the unlock deletes them, docs/social.md "At the unlock")."""

    def image(self, image_id: str) -> Image | None:
        return next((image for image in self.images if image.id == image_id), None)

    def newest(self, style: str | None = None) -> Image | None:
        """The library's newest card for ``style`` (the latest day, then the last id), else
        its newest of any kind: the fallback."""
        fitting = [image for image in self.images if image.style in (None, style)]
        return max(fitting or self.images, key=lambda image: (image.day, image.id), default=None)


def check_image(path: Path) -> None:
    """Raises :class:`ContentError` unless ``path`` is a PNG or JPEG X takes."""
    if not path.is_file():
        raise ContentError(f"social image {path.name} is missing")
    data = path.read_bytes()
    if len(data) > MAX_IMAGE_BYTES:
        raise ContentError(f"social image {path.name} is over 5 MB")
    if not data.startswith(PNG if path.suffix == ".png" else JPEG):
        raise ContentError(f"social image {path.name} is not the image its name says")


def _json(path: Path) -> object:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise ContentError(f"{path.name} is not readable JSON") from error


def _library_image(path: Path, facts: Facts) -> Image | None:
    """One library card from its JSON, still true per the facts file; ``None`` for a waitlist
    card once the facts have no waitlist (the launch retired it, and the run says so).

    Raises:
        ContentError: the file is malformed, or its card no longer fits the facts file.
    """
    try:
        entry = ImageEntry.model_validate(_json(path))
    except ValidationError as error:
        raise ContentError(f"social/images/{path.name} is malformed") from error
    if path.stem != entry.id:
        raise ContentError(f"social/images/{path.name} names another id")
    if entry.style == "waitlist" and facts.get("waitlist") is None:
        return None
    if entry.tagline is not None and not still_true(entry.tagline, facts):
        raise ContentError(
            f"social/images/{path.name}: its card's line is no longer in the facts file;"
            " re-render the library (docs/social.md)"
        )
    if not chances_shown(facts) and (
        mentions_chance(entry.shows) or mentions_chance(entry.alt or "")
    ):
        raise ContentError(
            f"social/images/{path.name} gives a chance while chances are TESTING;"
            " re-render the library (docs/social.md)"
        )
    if not closings_shown(facts) and (
        mentions_closings(entry.shows) or mentions_closings(entry.alt or "")
    ):
        raise ContentError(
            f"social/images/{path.name} shows closings while closings are not LIVE;"
            " re-render the library (docs/social.md)"
        )
    check_image(path.parent / entry.file)
    return Image(
        id=entry.id,
        path=path.parent / entry.file,
        day=entry.day,
        shows=entry.shows,
        alt=entry.alt,
        style=entry.style,
    )


def _library(social: Path, facts: Facts) -> tuple[list[Image], list[str]]:
    """The library's cards, and the ids of the waitlist cards the launch retired."""
    images: list[Image] = []
    retired: list[str] = []
    for path in sorted((social / "images").glob("*.json")):
        if (image := _library_image(path, facts)) is None:
            retired.append(path.stem)
        else:
            images.append(image)
    return images, retired


def load(root: Path) -> Content:
    """The ``social/`` folder under the repository root.

    Raises:
        ContentError: a file is missing or malformed (the error names the file).
    """
    social = root / "social"
    try:
        facts = parse_facts((social / "facts.md").read_text(encoding="utf-8"))
    except OSError as error:
        raise ContentError("social/facts.md is missing") from error
    except ValueError as error:
        raise ContentError(f"social/facts.md: {error}") from error
    facts_file = "facts.md"
    at_launch = social / FACTS_AT_LAUNCH
    if site_of(root) == "live" and not launched(facts) and at_launch.is_file():
        # The site is open but the unlock left the locked site's facts in place: the open
        # site's facts are the true ones, so the live posts still go (S1, round 2).
        try:
            facts = parse_facts(at_launch.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            raise ContentError(f"social/{FACTS_AT_LAUNCH}: {error}") from error
        facts_file = FACTS_AT_LAUNCH
    images, retired = _library(social, facts)
    queue: list[Queued] = []
    for path in sorted((social / "queue").glob("*.json")):
        try:
            item = QueueEntry.model_validate(_json(path))
        except ValidationError as error:
            raise ContentError(f"social/queue/{path.name} is malformed") from error
        if path.stem != item.id:
            raise ContentError(f"social/queue/{path.name} names another id")
        image = None
        if item.shows is not None and not chances_shown(facts) and mentions_chance(item.shows):
            raise ContentError(
                f"social/queue/{path.name}: its picture gives a chance while chances are TESTING"
            )
        if item.shows is not None and not closings_shown(facts) and mentions_closings(item.shows):
            raise ContentError(
                f"social/queue/{path.name}: its picture shows closings while they are not LIVE"
            )
        if item.image is not None and item.day is not None and item.shows is not None:
            check_image(social / "queue" / item.image)
            image = Image(
                id=f"queue-{item.id}",
                path=social / "queue" / item.image,
                day=item.day,
                shows=item.shows,
            )
        queue.append(
            Queued(
                id=item.id,
                style=item.style,
                text=item.text,
                image=image,
                pictures=item.pictures,
                fresh_only=item.fresh_only,
                when=item.when,
            )
        )
    return Content(
        facts=facts,
        images=tuple(images),
        queue=tuple(queue),
        facts_file=facts_file,
        retired=tuple(retired),
    )


def site_of(root: Path) -> Site | None:
    """Whether the site is locked or open, from the checked-out page the way the unlock
    changes it: ``"locked"`` while :data:`PAGE` holds :data:`LOCK_MARK`, ``"live"`` once it
    holds none, ``None`` when the page is missing or unreadable. It counts only: nothing of
    the page is ever kept, printed or logged."""
    try:
        count = (root / PAGE).read_text(encoding="utf-8").count(LOCK_MARK)
    except (OSError, UnicodeDecodeError):
        return None
    return "locked" if count else "live"
