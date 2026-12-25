"""Sinclair page checks: does each closings page still show the list this project reads?

A Sinclair station's list is a file its closings page frames, and the live reader reads that
file, not the page (``data_url``). When the station moves its list, the page frames the new
file and the old one stays where it was, unwritten: it reads as a list with nothing on it, so
no alert speaks. ``snowlight stations sinclair-check`` (run by hand; it changes nothing) asks
each page itself:

1. it reads every active station's closings page and takes the file the page frames
   (:func:`snowlight.sources.stations.sinclair.read_page`);
2. when that file is no list a source reads, it reads the file: a display page
   (:data:`~snowlight.sources.stations.sinclair.DISPLAY_TITLE`) names the list its script
   loads (:func:`display_loads`);
3. it reads the registered list, for the day it was last written (``Last-Modified``).

Each station then has one :class:`Verdict`:

``shown``
    the page shows the list this source reads;
``other``
    the page shows a list another source reads, named in the line (KRCG's page shows the one
    ``sinclair-krcg-ross`` reads, while the station still writes its older file too);
``moved``
    the page shows a list no source reads: the registry needs the new address. A site that
    changed its domain reads so too, though its old address may still serve the same file
    (KDNL's did on 2026-12-24);
``unread``
    the page, the frame or the list could not be read, or shows no list. A ``401`` or a
    ``403`` stays as it is: it is never tried another way.

A list the page shows but that has not been written for :data:`OLD` days is told too: a page
can go on framing a file its station stopped writing (WKEF's did). It says only "look": a
list no weather has touched may be as old. A page that holds its list's encoded address
(KATV's, WZTV's, WSTM's) is not the list, so no day is told for it.

Every request goes through :class:`~snowlight.sources.stations.http.PoliteClient`: the
project's User-Agent, one host at least five seconds apart, robots.txt recorded. The three
steps are three rounds over the stations, so no host waits long. A display page's data
address carries a key, so no line holds an address's query, but for the ``station`` that
tells two lists apart (:func:`shown_address`).
"""

import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import datetime
from enum import StrEnum
from typing import Final
from urllib.parse import quote, urljoin, urlsplit

from snowlight.sources.stations import sinclair
from snowlight.sources.stations.archive import url_key
from snowlight.sources.stations.fetch import last_modified
from snowlight.sources.stations.http import Fetched, FetchError, PoliteClient
from snowlight.sources.stations.model import ShapeError
from snowlight.sources.stations.regional import html_text
from snowlight.sources.stations.registry import Registry, RegistryError, Station

PLATFORM: Final = "sinclair"
OLD: Final = 30
"""Days without a write after which a list is told as old."""
_FETCHED = re.compile(r'\bfetch\(\s*"(?P<url>[^"?]+\.json)"')
_WRITTEN = re.compile(
    r'"(?P<head>[^"]*/closings-output\.php\?station=)"\s*\+\s*encodeURIComponent\(station\)'
    r'\s*\+\s*"(?P<tail>&file=[^"]*)"'
)


class Verdict(StrEnum):
    """What a station's page says of the list this project reads for it."""

    SHOWN = "shown"
    OTHER = "other"
    MOVED = "moved"
    UNREAD = "unread"


@dataclass(frozen=True, slots=True)
class Check:
    """One station's page, checked."""

    station_id: str
    registered: str
    verdict: Verdict = Verdict.UNREAD
    shows: str | None = field(default=None, repr=False)
    """The list the page shows, or the frame nothing here reads."""
    why: str = ""
    reader: str | None = None
    """The other source that reads the list the page shows."""
    written: datetime | None = None
    """When the registered list was last written, if its server says."""
    refused: str = ""
    """Why the registered list itself could not be read, if it could not."""

    def age(self, now: datetime) -> int | None:
        """Whole days since the registered list was written, or None."""
        return None if self.written is None else (now - self.written).days


def shown_address(url: str) -> str:
    """An address as a line may show it: its host and path, and no query but ``station``."""
    return url_key(url)


def display_loads(url: str, text: str) -> str | None:
    """The list a Sinclair display page's script loads, as an absolute address, or None.

    Three forms, each seen on 2026-12-24: the page loads a file beside it
    (``fetch("./cham-closings.json", ...)``: WCYB's, WLOS' and WTOV's); it loads the page
    ``closings-output.php`` makes for the station its own path names (WSTM's and KRCG's, on
    ``sbgcg.com``); or it is itself the page that holds the list's encoded address, which the
    reader follows, so it stands for its list.
    """
    if sinclair.DISPLAY_TITLE not in text:
        return None
    made = _WRITTEN.search(text)
    if made is not None:
        parts = [part for part in urlsplit(url).path.split("/") if part]
        station = quote(parts[-2], safe="") if len(parts) > 1 else ""
        return urljoin(url, f"{made.group('head')}{station}{made.group('tail')}")
    loaded = _FETCHED.search(text)
    if loaded is not None:
        return urljoin(url, str(loaded["url"]))
    try:
        sinclair.parse(text.encode("utf-8"))
    except ShapeError:
        return None
    return url


class _Reader:
    """The polite reads of one check, each address asked once."""

    def __init__(self, client: PoliteClient) -> None:
        self._client = client
        self._kept: dict[str, Fetched | str] = {}

    def read(self, url: str) -> Fetched | str:
        """The answer, or why there is none (never the address: some carry a key)."""
        if url not in self._kept:
            try:
                self._kept[url] = self._client.fetch(url)
            except FetchError as error:
                status = "no answer" if error.status is None else f"HTTP {error.status}"
                self._kept[url] = status
        return self._kept[url]


def _framed(answer: Fetched) -> str:
    """The file a closings page frames (the page itself when it is a display page)."""
    text = html_text(answer.body)
    listing = sinclair.read_page(text)
    if listing is not None:
        return urljoin(answer.final_url, listing.follows[0])
    if sinclair.DISPLAY_TITLE in text:
        return answer.final_url
    raise ShapeError("the page is no Sinclair closings page")


def _judge(check: Check, shows: str, readers: Mapping[str, str]) -> Check | None:
    """The check once ``shows`` is a list some source reads, else None."""
    if url_key(shows) == url_key(check.registered):
        return replace(check, verdict=Verdict.SHOWN, shows=shows)
    reader = readers.get(url_key(shows))
    if reader is None:
        return None
    return replace(check, verdict=Verdict.OTHER, shows=shows, reader=reader)


def _page_check(
    station: Station, reader: _Reader, readers: Mapping[str, str]
) -> tuple[Check, str | None]:
    """A station's check after its page is read, and the frame still to be read."""
    check = Check(station.id, station.data_url or "")
    answer = reader.read(station.page_url or "")
    if isinstance(answer, str):
        return replace(check, why=f"the page: {answer}"), None
    try:
        frame = _framed(answer)
    except ShapeError as error:
        return replace(check, why=str(error)), None
    found = _judge(check, frame, readers)
    return (found, None) if found is not None else (replace(check, shows=frame), frame)


def _frame_check(check: Check, frame: str, reader: _Reader, readers: Mapping[str, str]) -> Check:
    """A station's check after the file its page frames is read."""
    answer = reader.read(frame)
    if isinstance(answer, str):
        return replace(check, why=f"the frame: {answer}")
    loads = display_loads(answer.final_url, html_text(answer.body))
    if loads is None:
        return replace(check, verdict=Verdict.MOVED)
    found = _judge(check, loads, readers)
    return found if found is not None else replace(check, verdict=Verdict.MOVED, shows=loads)


def run(registry: Registry, client: PoliteClient, only: Iterable[str] | None = None) -> list[Check]:
    """Check every active Sinclair station's page (or only those named), in id order.

    Raises:
        RegistryError: ``only`` names a source that is no active Sinclair station.
    """
    active = registry.active()
    readers = {url_key(s.data_url): s.id for s in active if s.data_url}
    mine = {s.id: s for s in active if s.platform == PLATFORM and s.page_url and s.data_url}
    wanted = sorted(mine) if only is None else sorted(set(only))
    unknown = [name for name in wanted if name not in mine]
    if unknown:
        raise RegistryError(f"no active Sinclair station with a page: {', '.join(unknown)}")
    reader = _Reader(client)
    first = {name: _page_check(mine[name], reader, readers) for name in wanted}
    checks = {
        name: check if frame is None else _frame_check(check, frame, reader, readers)
        for name, (check, frame) in first.items()
    }
    return [_list_read(checks[name], reader) for name in wanted]


def _list_read(check: Check, reader: _Reader) -> Check:
    """The check once its registered list is read: the day it was last written, if its server
    says, or why it could not be read. A list the page shows and nobody could read is
    ``unread``; one the page left stays as judged."""
    answer = reader.read(check.registered)
    if isinstance(answer, str):
        verdict = Verdict.UNREAD if check.verdict is Verdict.SHOWN else check.verdict
        return replace(check, verdict=verdict, refused=answer)
    if sinclair.DISPLAY_TITLE in html_text(answer.body):
        return check
    return replace(check, written=last_modified(answer))


def line(check: Check, now: datetime) -> str:
    """One station's line: its verdict, what its page shows, and how old its list is."""
    shows = "" if check.shows is None else f"the page shows {shown_address(check.shows)}"
    registered = f"registered {shown_address(check.registered)}"
    parts = {
        Verdict.SHOWN: [shows],
        Verdict.OTHER: [f"{shows}, read as {check.reader}", registered],
        Verdict.MOVED: [f"{shows}, which no source reads", registered],
        Verdict.UNREAD: [shows, check.why, registered],
    }[check.verdict]
    if check.refused:
        parts.append(f"the registered list: {check.refused}")
    age = check.age(now)
    if age is not None and age >= OLD:
        parts.append(f"not written for {age} days")
    return f"{check.verdict.value:<6} {check.station_id}: " + "; ".join(p for p in parts if p)


def report(checks: Iterable[Check], now: datetime, out: Callable[[str], None]) -> bool:
    """Write every line and the counts; True when no list moved and every page was read."""
    found = list(checks)
    for check in found:
        out(line(check, now))
    counts = {verdict: sum(c.verdict is verdict for c in found) for verdict in Verdict}
    old = sum((c.age(now) or 0) >= OLD for c in found)
    out(
        f"{len(found)} pages: "
        + ", ".join(f"{count} {verdict.value}" for verdict, count in counts.items())
        + f"; {old} registered lists not written for {OLD} days or more"
    )
    return counts[Verdict.MOVED] == counts[Verdict.UNREAD] == 0
