"""``python -m snowlight.notify.phones``: iPhone alerts and the storm card (live-ingest.yml's
``phones`` job; docs/notify.md, "iPhones").

One pass reads the public files (closings, open statements, the forecast), decides with the
site's own rules (:mod:`snowlight.notify.rules`, each phone an account named ``phone:<id>``)
and with :mod:`snowlight.notify.card`, and sends through Apple. News of a status goes first,
then the cards, then chances.

* It reads only the phones that saved a school with something new. Every phone is read once
  for each new forecast file, at 9 PM, midnight, 4:30 and 5 AM of a time zone while the card is
  on, and within the hour.
* What Apple took is written down after every :data:`BATCH` sends, so a pass that dies sends at
  most that many again. What was not sent is due at the next pass.
* It stops sending early enough to end within 200 seconds (:data:`STATUS_UNTIL` and the rest).

It is a command of its own and not one of ``snowlight notify``: nothing here can stop the web
sender, not even a fault while it loads. It always exits 0. A problem is one warning line with
an error's type or Apple's own word for it, never a token, a name or a key.
"""

import asyncio
import hashlib
import math
import os
import sys
import time
from collections import Counter, defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Final
from zoneinfo import ZoneInfo

import httpx
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.notify import card, words
from snowlight.notify import cli as web
from snowlight.notify import phones_store as store
from snowlight.notify.apns import (
    STORED_MOST,
    Answer,
    ApnsKeyError,
    Apple,
    Key,
    Said,
    quiet_libraries,
)
from snowlight.notify.d1 import D1, RETRY_PAUSE, D1Error, NoTablesError, Secrets
from snowlight.notify.phones_store import Phone
from snowlight.notify.rules import (
    STATUS_WORD,
    Outlook,
    Push,
    Record,
    SentKey,
    Shown,
    chance_pushes,
    status_pushes,
)
from snowlight.notify.sources import (
    AHEAD,
    fresh,
    open_days,
    outlooks,
    status_days,
    status_facts,
    statuses,
)
from snowlight.schemas.live import ClosingsFile, OpensFile
from snowlight.schemas.predictions import PredictionsFile

if TYPE_CHECKING:
    from snowlight.live.cli import LiveConfig
    from snowlight.live.overrides import DeployedSchools

type Env = Mapping[str, str]
type Files = tuple[bytes | None, bytes | None, bytes | None]
type LiveRead = tuple[
    Mapping[str, Mapping[date, Shown]], frozenset[tuple[str, date]], Mapping[str, str]
]

CONFIG: Final = Path(__file__).resolve().parents[2] / "config" / "phones.yaml"
FORECAST: Final = f"{web.LIVE_ROOT}/predictions/latest.json"
FORECAST_FRESH: Final = timedelta(minutes=90)
"""How old a forecast may be and still be said (``PREDICTIONS_FRESH_MS`` in the web)."""

BATCH: Final = 200
STATUS_UNTIL: Final = 110.0
CARD_UNTIL: Final = 130.0
CHANCE_UNTIL: Final = 145.0
"""Seconds from the start after which no further batch of a kind goes out."""
TURN: Final = 220
"""Seconds a run holds its turn, so a run that died is not waited for."""
FULL_EVERY: Final = timedelta(hours=1)
GONE_FEW: Final = 20
"""From this many phones on, more than half of them "gone" is our mistake, not theirs."""
HOPELESS_FROM: Final = 200
"""From this many phones on, with 19 of 20 gone, the mistake is surely ours: no more is sent."""
HOLD: Final = timedelta(minutes=29)
"""After a wrong key, or phones that all look gone, no phone is read for this long: each try
reads every phone that is due, and D1's free rows are the whole site's. The cards that run are
still tried, and one push Apple takes ends the wait."""
HOLD_DOWN: Final = timedelta(minutes=14)
"""The same for a host that is down, from the second pass in a row on."""
CARDS_OFF: Final = timedelta(hours=5)
"""How long after noon a card may still be on a screen (Apple takes it off 12 hours after its
start at the latest)."""
SWEEP_FROM: Final = 20
"""The UTC hour from which it is past noon in every time zone we serve."""


def _say(line: str) -> None:
    sys.stdout.write(f"phones: {line}\n")
    sys.stdout.flush()


def _warn(line: str) -> None:
    sys.stdout.write(f"::warning::phones: {line}\n")
    sys.stdout.flush()


@dataclass(frozen=True, slots=True)
class Switches:
    """``config/phones.yaml``: only the text "on" is on."""

    alerts: bool = False
    card: bool = False

    @classmethod
    def load(cls, path: Path = CONFIG) -> "Switches":
        try:
            data = yaml.safe_load(path.read_text(encoding="utf-8"))
        except (OSError, yaml.YAMLError):
            return cls()
        if not isinstance(data, dict):
            return cls()
        return cls(alerts=data.get("alerts") == "on", card=data.get("card") == "on")


def read_files(
    config: "LiveConfig", env: Env, client: httpx.Client
) -> Files:  # pragma: no cover - GitHub's API
    repository = str(config.host.get("repository", ""))

    def one(path: str) -> bytes | None:
        return web.public_file(client, repository, path, env)

    closings, opens = one(web.CLOSINGS), one(web.OPENS)
    if not _pair(closings, opens):  # a pass of the reader came between the two reads
        closings, opens = one(web.CLOSINGS), one(web.OPENS)
    return closings, opens, one(FORECAST)


def _pair(closings: bytes | None, opens: bytes | None) -> bool:
    try:
        return (
            closings is not None
            and opens is not None
            and ClosingsFile.from_json_bytes(closings).generated_at
            == OpensFile.from_json_bytes(opens).generated_at
        )
    except ValueError:
        return False


@dataclass(slots=True)
class World:
    """The parts that touch the world; tests replace them."""

    env: Callable[[], Env] = field(default=lambda: dict(os.environ))
    switches: Callable[[], Switches] = Switches.load
    client: Callable[[], httpx.Client] = web.make_client
    files: Callable[["LiveConfig", Env, httpx.Client], Files] = read_files
    schools: Callable[["LiveConfig", Env], "DeployedSchools"] = web.make_schools
    apple: Callable[[Key], Apple] = Apple
    clock: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    monotonic: Callable[[], float] = time.monotonic
    pause: float = RETRY_PAUSE


# --- the public files --------------------------------------------------------------------


@dataclass(slots=True)
class Public:
    """What the public files say, by school id and by unit."""

    schools: "DeployedSchools"
    now: datetime
    closings: ClosingsFile | None
    opens: OpensFile | None
    forecast: PredictionsFile | None
    index: dict[str, int] = field(init=False)
    sizes: Counter[int] = field(init=False)
    _posted: dict[date, frozenset[int]] = field(init=False, default_factory=dict)
    _calls: dict[tuple[str, date], card.Call] | None = field(init=False, default=None)
    _zones: dict[str, str | None] = field(init=False, default_factory=dict)
    _outlook: dict[str, Outlook] = field(init=False, default_factory=dict)
    _near: dict[str, tuple[int, ...]] | None = field(init=False, default=None)

    def __post_init__(self) -> None:
        self.index = {school: at for at, school in enumerate(self.schools.school_ids)}
        self.sizes = Counter(d for d in self.schools.district_of if d is not None)

    @property
    def current(self) -> bool:
        """Whether both live files are there, of one pass, and current."""
        return self.closings is not None and self.opens is not None

    def look_at(self, wanted: Collection[str]) -> None:
        """Reads the chances and time zones of ``wanted`` schools, all in one go."""
        new = {school for school in wanted if school in self.index and school not in self._zones}
        if self.forecast is not None and new:
            ids, of = self.schools.school_ids, self.schools.district_of
            self._outlook |= outlooks(self.forecast, ids, of, new)
        lost = set()
        for school in new:
            seen = self._outlook.get(school)
            self._zones[school] = (
                self.schools.zone_of(self.index[school]) if seen is None else seen.zone
            )
            if self._zones[school] is None:
                lost.add(self.index[school])
        for at, zone in self.schools.borrowed_zones(lost).items():
            self._zones[self.schools.school_ids[at]] = zone

    def zone(self, school: str) -> str | None:
        self.look_at((school,))
        return self._zones.get(school)

    def chance(self, school: str, day: date) -> int | None:
        self.look_at((school,))
        outlook = self._outlook.get(school)
        return None if outlook is None else outlook.percent.get(day)

    def outlook_of(self, wanted: Collection[str]) -> dict[str, Outlook]:
        self.look_at(wanted)
        return {school: self._outlook[school] for school in wanted if school in self._outlook}

    def unit_of(self, school: str) -> str | None:
        """The channel's unit a school belongs to (``None``: not in the directory)."""
        at = self.index.get(school)
        if at is None:
            return None
        district = self.schools.district_of[at]
        return f"s{school}" if district is None else f"d{self.schools.district_ids[district]}"

    def calls(self, schools: Iterable[str], day: date) -> dict[str, card.Call]:
        """What each of ``schools`` said about ``day``."""
        if self._calls is None:
            self._calls = {}
            ids = self.schools.school_ids
            if self.opens is not None:
                for item in self.opens.opens:
                    if item.school < len(ids):
                        self._calls[ids[item.school], item.day] = card.Call("open")
            for row in [] if self.closings is None else self.closings.closings():
                if row.school < len(ids):
                    at = row.announced_at
                    self._calls[ids[row.school], row.day] = card.Call(
                        call=STATUS_WORD[row.status],
                        posted=None if at is None else int(at.timestamp()),
                        shift=row.shift_minutes,
                        clock=row.clock_minute,
                    )
        found = {school: self._calls.get((school, day)) for school in schools}
        return {school: call for school, call in found.items() if call is not None}

    def near(self, unit: str, day: date) -> int | None:
        """How many districts next door have posted: half of their schools or more show a
        status (the forecast's own share, ``snowlight.predict.nowcast``)."""
        if self.closings is None or self.forecast is None:
            return None
        if day not in self._posted:
            rows = Counter(
                self.schools.district_of[school]
                for group in self.closings.days
                if group.day == day
                for school in group.schools()
                if school < len(self.schools.district_of)
            )
            self._posted[day] = frozenset(
                district
                for district, count in rows.items()
                if district is not None and count >= math.ceil(self.sizes[district] / 2)
            )
        if self._near is None:
            ids, districts = self.schools.school_ids, self.schools.district_ids
            self._near = {
                f"d{districts[one.district]}": one.neighbors
                for one in self.forecast.districts
                if one.district < len(districts)
            }
            self._near |= {
                f"s{ids[one.school]}": one.neighbors
                for one in self.forecast.schools
                if one.school < len(ids)
            }
        return len(self._posted[day].intersection(self._near.get(unit, ())))


def _public(files: Files, schools: "DeployedSchools", now: datetime) -> tuple[Public, list[str]]:
    """The files as read, and why one of them is not used."""
    from snowlight.predict import host_files  # noqa: PLC0415 - it reads a file with a new key

    closings_bytes, opens_bytes, forecast_bytes = files
    why: list[str] = []
    closings: ClosingsFile | None = None
    opens: OpensFile | None = None
    forecast: PredictionsFile | None = None
    try:
        if closings_bytes is not None:
            closings = host_files.read(ClosingsFile, closings_bytes, where="closings")
    except ValueError:
        why.append("the closings file does not read")
    if closings is None:
        why = why or ["no closings file"]
    elif not fresh(closings.generated_at, now):
        why.append("the closings file is old")
        closings = None
    elif closings.directory != schools.stamp:
        why.append("the closings file is for another directory")
        closings = None
    try:
        if opens_bytes is not None and closings is not None:
            found = host_files.read(OpensFile, opens_bytes, where="opens")
            same = found.generated_at == closings.generated_at
            opens = found if same and found.directory == schools.stamp else None
    except ValueError:
        why.append("the opens file does not read")
    try:
        if forecast_bytes is not None:
            forecast = host_files.read(PredictionsFile, forecast_bytes, where="forecast")
    except ValueError:
        why.append("the forecast does not read")
    if forecast is not None and forecast.directory != schools.stamp:
        why.append("the forecast is for another directory")
        forecast = None
    if forecast is not None and not -AHEAD <= now - forecast.generated_at <= FORECAST_FRESH:
        why.append("the forecast is old")
        forecast = None
    return Public(schools, now, closings, opens, forecast), why


# --- one pass ----------------------------------------------------------------------------


@dataclass(slots=True)
class Tally:
    """What a pass did, in counts."""

    due: int = 0
    sent: int = 0
    later: int = 0
    started: int = 0
    updates: int = 0
    ends: int = 0
    channels: int = 0
    dropped: int = 0
    said: Counter[str] = field(default_factory=Counter)
    """Apple's words for what it did not take, and our own errors' types."""


@dataclass(slots=True)
class Gone:
    """The phones Apple answered for, and those it said are gone (their alerts' tokens, or
    their cards')."""

    tried: set[str] = field(default_factory=set)
    gone: dict[str, Phone] = field(default_factory=dict)

    def note(self, phone: Phone, answer: Answer) -> None:
        if answer.said not in {Said.SENT, Said.GONE}:
            return
        self.tried.add(phone.id)
        if answer.said is Said.GONE and not _back_since(phone, answer):
            self.gone[phone.id] = phone

    def odd(self) -> bool:
        """More than half of 20 or more: the mistake is ours, so nobody is deleted."""
        return len(self.tried) >= GONE_FEW and len(self.gone) * 2 > len(self.tried)

    def hopeless(self) -> bool:
        """Nearly all of many are gone. (With half of them, old installs may just be old: the
        others still get theirs.)"""
        return len(self.tried) >= HOPELESS_FROM and len(self.gone) * 20 >= len(self.tried) * 19


def _back_since(phone: Phone, answer: Answer) -> bool:
    """Whether the phone was seen on a later day than the one Apple gave its token up on."""
    if answer.gone_ms is None:
        return False
    try:
        given_up = datetime.fromtimestamp(answer.gone_ms / 1000, UTC).date()
        return date.fromisoformat(phone.seen_on) > given_up
    except (ValueError, OverflowError, OSError):
        return False


@dataclass(slots=True)
class Pass:
    """One run's work, with the database, Apple and what is remembered."""

    db: D1
    apple: Apple
    public: Public
    switches: Switches
    seen: store.Seen
    units: dict[str, card.Unit]
    now: datetime
    lease: int
    spent: Callable[[], float]
    """Seconds since the run began."""
    tally: Tally = field(default_factory=Tally)
    alerts_gone: Gone = field(default_factory=Gone)
    cards_gone: Gone = field(default_factory=Gone)
    refused: dict[str, Phone] = field(default_factory=dict)
    better: dict[str, Phone] = field(default_factory=dict)
    """Took an alert after refusals."""
    left: set[str] = field(default_factory=set)
    """The schools with an alert still to send."""
    resting: bool = False
    """Apple took nothing at the last passes: no phone is read yet."""
    cards_left: bool = False
    kept_card: str = ""
    """The ``card`` row as it is stored."""
    _live: LiveRead | None = field(init=False, default=None)

    @property
    def today(self) -> date:
        return self.now.date()

    def save_card(self) -> None:
        text = card.pack(self.units)
        if text != self.kept_card:
            store.write_state(self.db, store.CARD_ROW, text)
            self.kept_card = text

    def save_seen(self, *, done: bool) -> None:
        store.write_state(self.db, store.SEEN_ROW, self.seen.pack(0 if done else self.lease))

    # --- alerts ---

    def status_due(self, phones: Sequence[Phone]) -> list[Push]:
        shown, opened, zones = self._status_files()
        return status_pushes(
            [phone.account for phone in phones], shown, opened, zones, _log(phones), self.now
        )

    def _status_files(self) -> LiveRead:
        """Each school's statuses, the open statements and the time zones, read once."""
        if self._live is None:
            self._live = self._read_live()
        return self._live

    def _read_live(self) -> LiveRead:
        public = self.public
        if public.closings is None:
            return {}, frozenset(), {}
        ids = public.schools.school_ids
        shown = statuses(public.closings, ids, public.index)
        opened = open_days(public.opens, ids, public.index)
        named = {*shown, *(school for school, _day in opened)}
        public.look_at(named)
        zones = {school: zone for school in named if (zone := public.zone(school)) is not None}
        return shown, opened, zones

    def facts(self) -> frozenset[str] | None:
        """What the live files show now (``None``: they are not current)."""
        if self.public.closings is None:
            return None
        shown, opened, zones = self._status_files()
        return status_facts(shown, opened, zones, self.now)

    def chance_due(self, phones: Sequence[Phone]) -> list[Push]:
        if self.public.forecast is None:
            return []
        accounts = [phone.account for phone in phones]
        wanted = {school.id for account in accounts for school in account.schools}
        schools = self.public.schools
        return chance_pushes(
            accounts,
            self.public.outlook_of(wanted),
            status_days(self.public.closings, schools.stamp, schools.school_ids, wanted, self.now),
            _log(phones),
            self.now,
        )

    async def send_alerts(
        self, pushes: Sequence[Push], phones: Mapping[str, Phone], until: float
    ) -> None:
        """Sends alerts in batches; what each batch sent is written before the next."""
        self.tally.due += len(pushes)
        for some in _batches(pushes, int(self.now.timestamp())):
            if self.spent() > until or self.alerts_gone.hopeless():
                self.tally.later += len(some)
                self.left.update(push.school.id for push in some)
                continue
            await self._alert_batch(some, phones)

    async def _alert_batch(self, some: Sequence[Push], phones: Mapping[str, Phone]) -> None:
        async def one(push: Push) -> Answer | str:
            phone = phones[push.user_id]
            if phone.id in self.alerts_gone.gone:
                return Answer(Said.GONE)
            try:
                body = words.alert(push, self.now)
            except Exception as error:  # one school's odd data never stops the others
                return type(error).__name__
            return await self.apple.alert(
                phone.token,
                body,
                env=phone.env,
                expiration=int(self.now.timestamp()) + push.ttl,
                collapse=push.topic,
            )

        changed: dict[str, Phone] = {}
        for push, answer in zip(some, await asyncio.gather(*map(one, some)), strict=True):
            phone = phones[push.user_id]
            if isinstance(answer, str):
                self.tally.said[answer] += 1
                continue
            self.alerts_gone.note(phone, answer)
            if answer.said is Said.SENT:
                self.tally.sent += 1
                phone.note(_records(push))
                changed[phone.id] = phone
                if phone.failures:
                    self.better[phone.id] = phone
                continue
            if answer.reason:
                self.tally.said[answer.reason] += 1
            if answer.said is Said.REFUSED:
                self.refused[phone.id] = phone
            elif answer.said is not Said.GONE:
                self.tally.later += 1
                self.left.add(push.school.id)
        if changed:
            store.write_sent(self.db, list(changed.values()), self.today)

    # --- the storm card ---

    def _view(self, name: str, unit: card.Unit, school: str, zone: str) -> card.View:
        memory = self.seen.units.get(name)
        public = self.public
        return card.View(
            zone=zone,
            chance=public.chance(school, unit.day),
            near=public.near(name, unit.day),
            calls=public.calls(memory.calls if memory else (), unit.day),
            current=public.current,
        )

    def _place(self, name: str, homes: Mapping[str, str]) -> tuple[str, str] | None:
        """A school of the unit, and its time zone (``None``: it left the directory)."""
        memory = self.seen.units.get(name)
        school = homes.get(name) or (name[1:] if name[0] == "s" else None)
        if school is None and memory and memory.calls:
            school = next(iter(memory.calls))
        if school is None:
            school = self._any_school(name[1:])
        zone = None if school is None else self.public.zone(school)
        return None if school is None or zone is None else (school, zone)

    def _any_school(self, district: str) -> str | None:
        schools = self.public.schools
        try:
            at = schools.district_of.index(schools.district_ids.index(district))
        except ValueError:
            return None
        return schools.school_ids[at]

    async def cards(self, phones: Sequence[Phone]) -> None:
        """Every unit's card. ``phones``: every phone at a full read, else none."""
        homes: dict[str, str] = {}
        with_card: dict[str, list[Phone]] = defaultdict(list)
        for phone in phones if self.switches.card else ():
            if phone.card and phone.home is not None and phone.env == "production":
                name = self.public.unit_of(phone.home.id)
                if name is not None:
                    homes.setdefault(name, phone.home.id)
                    with_card[name].append(phone)
        self.public.look_at(homes.values())
        places = {
            name: place
            for name in {*homes, *self.units}
            if (place := self._place(name, homes)) is not None
        }
        await self._clear(places)
        if not self.switches.card:
            return
        self._remember(places, homes)
        views = self._views(places, with_card)
        waiting = await self._make_channels(views, with_card)
        await self._change(views)
        await self._start(views, waiting)
        if self.now.hour >= SWEEP_FROM and self.seen.swept != self.today.isoformat():
            await self._sweep()

    def _remember(self, places: Mapping[str, tuple[str, str]], homes: Collection[str]) -> None:
        """Keeps the evening's and the midnight's chance of the units that have a phone."""
        new: list[tuple[int, str, date]] = []
        idle: list[tuple[int, str]] = []
        for name, (school, zone) in places.items():
            unit, day = self.units.get(name), card.day_of(self.now, zone)
            if day is None:
                continue
            chance = self.public.chance(school, day)
            if unit is not None and unit.day == day:
                card.remember(unit, self.now, zone, chance)
                if unit.channel is None:
                    idle.append((chance or 0, name))
            elif name in homes and chance is not None:
                new.append((-chance, name, day))
        idle.sort(reverse=True)
        for minus, name, day in sorted(new):
            if name not in self.units and len(self.units) >= card.UNITS_MOST:
                # Full: the lowest chance without a channel makes room for a higher one.
                if not idle or idle[-1][0] >= -minus:
                    break
                del self.units[idle.pop()[1]]
            unit = self.units[name] = card.Unit(day)
            self.seen.units.pop(name, None)
            school, zone = places[name]
            card.remember(unit, self.now, zone, self.public.chance(school, day))
        for name in self.seen.units.keys() - self.units.keys():
            del self.seen.units[name]

    def _views(
        self, places: Mapping[str, tuple[str, str]], with_card: Mapping[str, Sequence[Phone]]
    ) -> dict[str, card.View]:
        """The units with a card to think of, each with what the files say of it now."""
        views: dict[str, card.View] = {}
        for name, unit in self.units.items():
            if name not in places:
                continue
            school, zone = places[name]
            view = self._view(name, unit, school, zone)
            if unit.channel is None and not card.channel_due(self.now, unit, view):
                continue
            memory = self.seen.units.setdefault(name, card.Memory())
            for phone in with_card.get(name, ()):
                had = phone.had_card(unit.day)
                if had is not None:
                    if self.public.unit_of(had) == name:  # else it has another unit's card
                        memory.calls.setdefault(had, None)
                        memory.cards.add(had)
                elif phone.start_token is not None and phone.home is not None:
                    memory.calls.setdefault(phone.home.id, None)
            view = self._view(name, unit, school, zone)
            card.take_in(memory, view, self.now)
            views[name] = view
        return views

    async def _make_channels(
        self, views: Mapping[str, card.View], with_card: Mapping[str, Sequence[Phone]]
    ) -> dict[str, list[Phone]]:
        """Makes the channels cards are about to need; gives the phones a card may start on."""
        waiting: dict[str, list[Phone]] = {}
        for name, phones in with_card.items():
            unit, memory = self.units.get(name), self.seen.units.get(name)
            if name not in views or unit is None or memory is None or unit.ended:
                continue
            some = [
                phone
                for phone in phones
                if phone.start_token is not None
                and phone.home is not None
                and memory.calls.get(phone.home.id) is None
                and phone.had_card(unit.day) is None
            ]
            if some:
                waiting[name] = some
                if not views[name].current and card.may_start(self.now, unit, views[name].zone):
                    self.cards_left = True  # the live files may be there at the next pass
        due = [
            name
            for name in sorted(waiting, key=lambda one: (-(views[one].chance or 0), one))
            if views[name].current and card.channel_due(self.now, self.units[name], views[name])
        ]
        for start in range(0, len(due), BATCH):
            some_names = due[start : start + BATCH]
            if self.spent() > CARD_UNTIL:
                self.cards_left = True
                break
            answers = await asyncio.gather(*(self.apple.make_channel() for _ in some_names))
            for name, answer in zip(some_names, answers, strict=True):
                if answer.said is Said.SENT and answer.channel:
                    self.units[name].channel = answer.channel
                    self.tally.channels += 1
                else:
                    self._card_failed(answer)
            self.save_card()
        return waiting

    def _card_failed(self, answer: Answer) -> None:
        self.tally.said[answer.reason or "NoChannel"] += 1
        if answer.said is not Said.REFUSED:
            self.cards_left = True

    async def _broadcast(self, name: str, step: card.Step, zone: str) -> None:
        """One update or end to one channel, and what it showed."""
        unit, memory = self.units[name], self.seen.units.setdefault(name, card.Memory())
        answer = await self.apple.broadcast(
            unit.channel or "",
            words.packed(card.change_body(self.now, step)),
            priority=10 if step.loud else 5,
            expiration=card.change_expires(self.now, unit, zone, STORED_MOST),
        )
        if answer.said is Said.SENT:
            unit.last = card.content_hash(step.content)
            memory.told = card.calls_hash(step.content)
            memory.pushed = int(self.now.timestamp())
            if step.does == "end":
                unit.ended = True
                self.tally.ends += 1
            else:
                self.tally.updates += 1
            return
        self.tally.said[answer.reason] += 1
        if answer.reason in {"ChannelNotRegistered", "BadChannelId"}:
            unit.ended = True  # nothing can reach its cards any more

    async def _change(self, views: Mapping[str, card.View]) -> None:
        going = []
        for name, view in views.items():
            step = card.decide(self.now, self.units[name], view, self.seen.units[name])
            if step.left_out:
                self.tally.said["NotShown"] += step.left_out
            if step.does in {"update", "end"}:
                going.append((not step.loud, name, step, view.zone))
        going.sort(key=lambda one: one[:2])
        for start in range(0, len(going), BATCH):
            if self.spent() > CARD_UNTIL:
                break
            await asyncio.gather(
                *(
                    self._broadcast(name, step, zone)
                    for _q, name, step, zone in going[start:][:BATCH]
                )
            )

    async def _start(
        self, views: Mapping[str, card.View], waiting: Mapping[str, Sequence[Phone]]
    ) -> None:
        """Starts cards. The unit counts as running before the first push goes out, so cards
        a dying run started are updated and ended by the next."""
        going: list[tuple[str, Phone, dict[str, object]]] = []
        for name, phones in waiting.items():
            unit, memory = self.units[name], self.seen.units[name]
            step = card.decide(self.now, unit, views[name], memory)
            starting = [p for p in phones if p.home is not None and p.home.id in step.starts]
            if not starting:
                continue
            going += [(name, phone, step.content) for phone in starting]
            memory.cards |= {phone.home.id for phone in starting if phone.home is not None}
            if unit.last is None:
                unit.last = card.content_hash(step.content)
                memory.told = card.calls_hash(step.content)
                memory.pushed = int(self.now.timestamp())
        if not going:
            return
        self.seen.cards_again = True
        self.save_card()
        self.save_seen(done=False)
        for at in range(0, len(going), BATCH):
            if self.spent() > CARD_UNTIL or self.cards_gone.hopeless():
                self.cards_left = True
                break
            some = going[at : at + BATCH]
            answers = await asyncio.gather(
                *(self._start_one(views[name].zone, name, phone, now) for name, phone, now in some)
            )
            changed = [
                phone
                for (name, phone, _now), answer in zip(some, answers, strict=True)
                if self._started(name, phone, answer)
            ]
            if changed:
                store.write_sent(self.db, changed, self.today)

    def _started(self, name: str, phone: Phone, answer: Answer) -> bool:
        """Notes one start's answer; whether the phone counts as having its card."""
        self.cards_gone.note(phone, answer)
        if answer.said is Said.GONE:
            self.tally.said[answer.reason] += 1
            return False
        if answer.said not in {Said.SENT, Said.UNSURE} or phone.home is None:
            self._card_failed(answer)
            return False
        # A start that got no answer counts too: no card is better than two.
        if answer.said is Said.SENT:
            self.tally.started += 1
        else:
            self.tally.said["NotSure"] += 1
        phone.sent[store.key_text(phone.home.id, store.CARD, self.units[name].day)] = "started"
        return True

    async def _start_one(
        self, zone: str, name: str, phone: Phone, content: Mapping[str, object]
    ) -> Answer:
        unit, home = self.units[name], phone.home
        if home is None or phone.start_token is None:
            return Answer(Said.REFUSED, "NoStartToken")
        body = card.start_body(
            self.now,
            unit,
            content,
            school=home.id,
            name=home.name[: words.NAME_MOST],
            zone=zone,
        )
        return await self.apple.start_card(
            phone.start_token,
            words.packed(body),
            expiration=card.start_expires(self.now, unit, zone),
        )

    async def _clear(self, places: Mapping[str, tuple[str, str]]) -> None:
        """Ends and deletes what is over: from noon on, or all of it with the card off."""
        gone: list[str] = []
        ending: list[tuple[str, card.Step, str]] = []
        for name, unit in self.units.items():
            zone = places[name][1] if name in places else None
            if zone is None and (self.today - unit.day).days < 1:
                continue
            past = zone is None or card.over(self.now, unit, zone)
            if self.switches.card and not past:
                continue
            if unit.channel is None:
                gone.append(name)
                continue
            running = unit.last is not None and not unit.ended
            # The end is tried until it is taken, or no card can still be on a screen.
            late = zone is None or card.over(self.now - CARDS_OFF, unit, zone)
            if running and not late and zone is not None:
                memory = self.seen.units.setdefault(name, card.Memory())
                view = self._view(name, unit, places[name][0], zone)
                card.take_in(memory, view, self.now)
                value, _ = card.content(self.now, unit, view, memory, none=False)
                ending.append((name, card.Step("end", value, loud=True), zone))
            else:
                gone.append(name)
        for start in range(0, len(ending), BATCH):
            await asyncio.gather(*(self._broadcast(*one) for one in ending[start : start + BATCH]))
        for start in range(0, len(gone), BATCH):
            if self.spent() > CARD_UNTIL:
                break
            await asyncio.gather(*(self._drop(name) for name in gone[start : start + BATCH]))
        if ending or gone:
            self.save_card()

    async def _drop(self, name: str) -> None:
        channel = self.units[name].channel
        if channel is not None:
            answer = await self.apple.drop_channel(channel)
            if answer.said is not Said.SENT:
                self.tally.said[answer.reason] += 1
                return
            self.tally.dropped += 1
        del self.units[name]
        self.seen.units.pop(name, None)

    async def _sweep(self) -> None:
        """Once a day, deletes the channels of runs that died before they wrote them down."""
        listed = await self.apple.channels()
        if listed is None:
            return
        ours = {unit.channel for unit in self.units.values()}
        lost = [channel for channel in listed if channel not in ours]
        done = True
        for start in range(0, len(lost), BATCH):
            if self.spent() > CARD_UNTIL:
                done = False
                break
            some = lost[start : start + BATCH]
            for answer in await asyncio.gather(*map(self.apple.drop_channel, some)):
                done = done and answer.said is Said.SENT
                self.tally.dropped += answer.said is Said.SENT
        if done:
            self.seen.swept = self.today.isoformat()

    # --- the end of a pass ---

    def look_back(self) -> None:
        """Says when the phones are worth their rows again, after Apple took nothing."""
        seen, unix = self.seen, int(self.now.timestamp())
        refused = self.apple.refuses() or self.alerts_gone.hopeless()
        if not refused and not self.apple.left_alone():
            if self.apple.taken or not self.resting:
                seen.trouble = seen.hold = 0
            return
        seen.trouble += 1
        if refused:
            seen.hold = unix + int(HOLD.total_seconds())
        elif seen.trouble > 1:
            seen.hold = unix + int(HOLD_DOWN.total_seconds())

    def tidy(self) -> None:
        """Writes what Apple said of the phones themselves."""
        if faults := self.apple.faults():
            _warn(f"Apple finds our requests wrong ({', '.join(faults)}): it was left alone")
        if self.alerts_gone.odd() or self.cards_gone.odd():
            _warn(
                "more than half of the phones look gone, which is our mistake and not theirs: "
                "nobody is deleted"
            )
        if self.alerts_gone.gone and not self.alerts_gone.odd():
            back = store.delete_gone(self.db, list(self.alerts_gone.gone.values()))
            # One with a new token since it was read is told at the next pass.
            self.seen.again |= {school.id for one in back for school in one.account.schools}
        if self.cards_gone.gone and not self.cards_gone.odd():
            store.drop_start_tokens(self.db, list(self.cards_gone.gone.values()))
        refused = [phone for key, phone in self.refused.items() if key not in self.better]
        if refused and len(refused) * 2 <= len(self.alerts_gone.tried) + len(refused):
            store.note_refusals(self.db, refused, int(self.now.timestamp() * 1000))
        if better := [phone for key, phone in self.better.items() if key not in self.refused]:
            store.clear_refusals(self.db, better)

    def line(self) -> str:
        one = self.tally
        parts = [f"{one.due} alerts due, {one.sent} sent, {one.later} for the next pass"]
        if self.switches.card or one.ends or one.dropped:
            parts.append(
                f"{one.started} cards started, {one.updates} updates, {one.ends} ends, "
                f"{one.channels} channels made, {one.dropped} deleted"
            )
        gone = len(self.alerts_gone.gone)
        parts.append(f"{gone} phones gone, {len(self.cards_gone.gone)} card tokens gone")
        if one.said:
            parts.append(", ".join(f"{word} {count}" for word, count in sorted(one.said.items())))
        parts.append(f"{self.apple.requests} requests to Apple")
        parts.append(f"{self.db.rows_read} database rows read, {self.spent():.0f} s")
        if self.resting:
            parts.insert(0, "Apple took nothing at the last passes, so no phone is read yet")
        return "; ".join(parts)


def _log(phones: Iterable[Phone]) -> dict[SentKey, str]:
    log: dict[SentKey, str] = {}
    for phone in phones:
        log |= phone.log()
    return log


def _records(push: Push) -> list[Record]:
    return [
        Record(SentKey(push.user_id, push.school.id, kind, push.day), value)
        for kind, value in ((push.kind, push.value), *push.also)
    ]


def _batches(pushes: Iterable[Push], unix: int) -> list[list[Push]]:
    """Batches of about :data:`BATCH`: today's news before tomorrow's; a phone's alerts of one
    day together, so its row is written once for all of them; the phones in another order at
    each pass, so nobody is always last."""
    groups: dict[tuple[date, bytes, str], list[Push]] = {}
    for push in pushes:
        place = hashlib.sha256(f"{unix}:{push.user_id}".encode()).digest()
        groups.setdefault((push.day, place, push.user_id), []).append(push)
    batches: list[list[Push]] = []
    for _key, some in sorted(groups.items(), key=lambda one: one[0]):
        if not batches or len(batches[-1]) + len(some) > BATCH:
            batches.append([])
        batches[-1] += some
    return batches


MARKS: Final = (card.EVENING_FROM, datetime.min.time(), card.MAKE_FROM, card.START_FROM)


def _crossed(before: int, now: datetime, zones: Iterable[str | None]) -> bool:
    """Whether 9 PM, midnight, 4:30 or 5 AM came in any time zone since ``before``."""
    last = datetime.fromtimestamp(before, UTC)
    for zone in {zone for zone in zones if zone is not None}:
        local = now.astimezone(ZoneInfo(zone))
        for mark in MARKS:
            at = datetime.combine(local.date(), mark, local.tzinfo)
            if last < at <= now:
                return True
    return False


@dataclass(frozen=True, slots=True)
class _Look:
    """What a pass looks at."""

    phones: list[Phone]
    full: bool
    """Every phone was read."""
    facts: frozenset[str] | None
    schools: frozenset[str]
    """The schools with something new, or with an alert still to send."""
    file: str
    """The forecast file (its time)."""


def _look(run: Pass) -> _Look:
    """Reads the phones this pass is about: all of them, those of some schools, or none."""
    seen, public, unix = run.seen, run.public, int(run.now.timestamp())
    file = seen.file
    if public.forecast is not None:
        file = public.forecast.generated_at.isoformat()
    alerts, cards = run.switches.alerts, run.switches.card
    facts = run.facts() if alerts else None
    full = not run.resting and (
        (alerts and seen.facts is None and facts is not None)
        or file != seen.file
        or not 0 <= unix - seen.full_at < FULL_EVERY.total_seconds()
        or (cards and (seen.cards_again or _crossed(seen.full_at, run.now, public.schools.zones)))
    )
    new = {fact.split(" ", 1)[0] for fact in (facts or frozenset()) - (seen.facts or frozenset())}
    schools = seen.again | new
    phones: list[Phone] = []
    if full:
        phones = store.read_all(run.db)
    elif alerts and schools and not run.resting:
        phones = store.read_of_schools(run.db, schools)
    return _Look(phones, full, facts, schools, file)


async def _work(run: Pass) -> None:
    """The pass itself, from the files as read to the memory of the next one."""
    seen, look = run.seen, _look(run)
    phones, alerts = look.phones, run.switches.alerts
    by_user = {phone.user: phone for phone in phones}
    if alerts:
        due = run.status_due(phones)
        if due:
            # If this run dies, the next one looks at them again.
            seen.again |= {push.school.id for push in due}
            run.save_seen(done=False)
            await run.send_alerts(due, by_user, STATUS_UNTIL)
    try:
        await run.cards(phones if look.full else ())
    except D1Error:
        raise
    except Exception as error:  # the card never holds an alert back
        run.tally.said[type(error).__name__] += 1
        run.cards_left = True
        _warn(f"the storm card stopped: {type(error).__name__}")
    if alerts:
        await run.send_alerts(run.chance_due(phones), by_user, CHANCE_UNTIL)
        seen.again = frozenset(run.left)
        if look.facts is not None:
            seen.facts = look.facts
        if look.facts is None or run.resting:  # not looked at yet
            seen.again |= look.schools
    if look.full:
        seen.full_at, seen.file = int(run.now.timestamp()), look.file
    seen.cards_again = run.cards_left or (run.resting and seen.cards_again)
    run.look_back()
    run.save_card()
    try:
        run.tidy()
    except D1Error as error:
        _warn(f"what Apple said of the phones was not written: {error}")
    run.save_seen(done=True)


def run(world: World | None = None) -> int:
    """One pass. Always exit 0: a problem is one warning line."""
    world = world or World()
    quiet_libraries()
    try:
        _run(world)
    except Exception as error:
        what = str(error) if isinstance(error, D1Error) else type(error).__name__
        _warn(f"the pass stopped: {what}")
    return 0


def _signed(env: Env, switches: Switches) -> tuple[Secrets, Key] | str:
    """The secrets to work with, or the line that says why nothing is sent.

    Raises:
        ApnsKeyError: Apple's key is there and does not read.
    """
    if not (switches.alerts or switches.card):
        return "both switches are off"
    secrets = Secrets.from_env(env)
    if secrets is None:
        return "no Cloudflare secrets"
    key = Key.from_env(env)
    return "no key for Apple's push service" if key is None else (secrets, key)


def _run(world: World) -> None:
    began = world.monotonic()
    env, switches = world.env(), world.switches()
    try:
        signed = _signed(env, switches)
    except ApnsKeyError as error:
        return _warn(f"{error}: nothing is sent")
    if isinstance(signed, str):
        return _say(f"{signed}: nothing to send")
    secrets, key = signed
    with world.client() as client:
        now = world.clock()
        unix = int(now.timestamp())
        try:
            db = D1.find(client, secrets, pause=world.pause)
            seen = store.take(db, unix, unix + TURN)
        except NoTablesError:
            return _say("the tables for phones are not there yet: nothing to send")
        if seen is None:
            return _say("another run is sending: nothing to do")
        done = False
        try:
            done = _with_turn(world, env, client, db, key, switches, seen, now, began)
        finally:
            if not done:
                # Gives the turn back; what this run did not finish is still in the row.
                db.query(
                    "UPDATE phone_state SET value = json_set(value, '$.lease', 0)"
                    " WHERE name = 'seen' AND json_valid(value)"
                )
    return None


def _with_turn(  # noqa: PLR0913, PLR0917 - the pass's parts
    world: World,
    env: Env,
    client: httpx.Client,
    db: D1,
    key: Key,
    switches: Switches,
    seen: store.Seen,
    now: datetime,
    began: float,
) -> bool:
    """Reads the files and does the pass (``False``: it did not get to its end)."""
    from snowlight.live.cli import DEFAULT_CONFIG, LiveConfig  # noqa: PLC0415

    config = LiveConfig.load(DEFAULT_CONFIG)
    try:
        files = world.files(config, env, client)
        schools = world.schools(config, env)
    except Exception as error:
        _say(f"the public files could not be read ({type(error).__name__}): nothing is sent")
        return False
    public, why = _public(files, schools, now)
    if why:
        _say("; ".join(why))
    kept = store.read_card(db)

    async def work() -> Pass:
        async with world.apple(key) as apple:
            one = Pass(
                db=db,
                apple=apple,
                public=public,
                switches=switches,
                seen=seen,
                units=card.unpack(kept),
                now=now,
                lease=int(now.timestamp()) + TURN,
                spent=lambda: world.monotonic() - began,
                kept_card=kept or "",
                resting=0 < seen.hold - int(now.timestamp()) <= HOLD.total_seconds(),
            )
            await _work(one)
            return one

    one = asyncio.run(work())
    for reason in one.apple.wrong_keys():
        _warn(f"Apple does not take our key ({reason}): nothing more was sent, nobody is deleted")
    _say(one.line())
    return True


if __name__ == "__main__":
    raise SystemExit(run())
