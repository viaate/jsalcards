"""The X accounts of school districts, each read from the district's own homepage.

``pipeline/config/x-accounts.json`` is the reviewed list behind the post page
(``web/src/post/``): the page shows the account of a district its words name, for the owner to
copy into a post they send by hand. X's developer rules say "No unsolicited @mentions", so no
automatic post ever names an account: nothing under :mod:`snowlight.social` reads this module or
its files (``tests/social/test_x_accounts_kept_out.py``).

A person runs this once a year, before the winter. Nothing schedules it::

    python -m snowlight.sources.xaccounts read --work DIR   # asks every homepage, about 25 minutes
    python -m snowlight.sources.xaccounts pick --work DIR   # rewrites the list, says what is unsure
    python -m snowlight.sources.xaccounts page              # writes the post page's own small file

``read`` asks as the pipeline does everywhere: its own User-Agent, robots.txt first and obeyed, one
request at a time for each host and at least :data:`HOST_INTERVAL` seconds between two, at most
:data:`HOSTS_AT_ONCE` hosts at once, https first, and no address twice. A ``401`` or ``403`` is a
refusal and is left alone. A host whose DNS is Finalsite's is written as a refusal without being
asked: nearly every one refuses us. X itself is never asked for anything.

``pick`` is sure of an account only by a narrow rule (:func:`sure`). A person looks at every other
page and writes the verdict into the list (``"checked": "hand"``), which later runs keep for as long
as the page still has that account.
"""

import argparse
import gzip
import json
import re
import socket
import sys
import threading
import time
from collections.abc import Callable, Iterable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from html import unescape
from pathlib import Path
from typing import Final, Literal, TypedDict
from urllib.parse import unquote, urljoin, urlsplit

import httpx
from selectolax.parser import HTMLParser, Node

from snowlight.output import write_bytes_atomic
from snowlight.sources.stations.http import USER_AGENT, make_client
from snowlight.sources.stations.robots import Robots, RobotsState

ROOT: Final = Path(__file__).resolve().parents[3]
LIST: Final = ROOT / "pipeline" / "config" / "x-accounts.json"
PAGE: Final = ROOT / "web" / "src" / "post" / "x-accounts.json"

HOST_INTERVAL: Final = 5.0
HOSTS_AT_ONCE: Final = 6
MAX_BODY: Final = 10 * 1024 * 1024
MAX_HOPS: Final = 5
_REDIRECTS: Final = frozenset({301, 302, 303, 307, 308})
_REFUSALS: Final = frozenset({401, 403})
_OK: Final = 200
_SENDS: Final = re.compile(
    rb"<meta[^>]{0,80}?refresh[^>]{0,80}?content\s*=\s*[\"']?\s*0?\s*;\s*url\s*=\s*[\"']?([^\"'\s>]+)",
    re.IGNORECASE,
)
"""A page that only sends the browser on to another address."""
SENDS_MAX: Final = 4096

type Found = Literal["one", "several", "none", "broken", "refused", "unreached"]


class Row(TypedDict, total=False):
    """One district of the list; ``x`` where the page names an account that can be its own."""

    name: str
    state: str
    page: str | None
    read: str
    found: Found
    x: str
    wikidata: str
    sure: bool
    checked: Literal["rule", "hand"]


class Left(TypedDict):
    """A district that said it stopped using X, and where it said so."""

    id: str
    x: str | None
    date: str
    proof: str


class Accounts(TypedDict):
    """The whole list: every district asked, by NCES id, and those that left X."""

    schema_version: int
    districts: dict[str, Row]
    left_x: list[Left]


# Asking the homepages -------------------------------------------------------------------------


class RefusedError(Exception):
    """The site, or its robots.txt, says no; or its DNS says it would."""


class UnreachedError(Exception):
    """No page came back."""


@dataclass(frozen=True, slots=True)
class Answer:
    """What one homepage said: ``page`` is the address it was read from."""

    outcome: Literal["page", "refused", "unreached"]
    page: str
    why: str = ""
    body: bytes = b""


def addresses(host: str) -> tuple[str, ...]:
    """Every name and address the DNS gives for ``host``; none when it knows no such host."""
    try:
        name, others, numbers = socket.gethostbyname_ex(host)
    except OSError:
        return ()
    return (name, *others, *numbers)


_FINALSITE: Final = re.compile(r"finalsite|^104\.17\.(?:16\d\.123|[67]\d\.73)$", re.IGNORECASE)


def is_finalsite(names: Iterable[str]) -> bool:
    """Whether a host's DNS (:func:`addresses`) is Finalsite's."""
    return any(_FINALSITE.search(name) is not None for name in names)


def _site(host: str) -> str:
    return host.lower().removeprefix("www.")


def is_x(host: str) -> bool:
    """Whether a host is X's own, which is never asked: X forbids reading it by machine."""
    return re.search(r"(?:^|\.)(?:x|twitter)\.com$|(?:^|\.)t\.co$", host.lower()) is not None


def is_homepage(body: bytes) -> bool:
    """Whether a page has a link at all: an empty one, a "one moment" page or a parked address has
    none, and says nothing about the district."""
    return re.search(rb"<a\s", body, re.IGNORECASE) is not None or bool(named(body))


@dataclass(slots=True)
class Homepages:
    """Asks homepages one at a time for each host, at least :data:`HOST_INTERVAL` apart."""

    client: httpx.Client
    resolve: Callable[[str], tuple[str, ...]] = addresses
    sleep: Callable[[float], None] = time.sleep
    monotonic: Callable[[], float] = time.monotonic
    _lock: threading.Lock = field(default_factory=threading.Lock)
    _turns: dict[str, threading.Lock] = field(default_factory=dict)
    _ended: dict[str, float] = field(default_factory=dict)
    _rules: dict[str, Robots] = field(default_factory=dict)

    @contextmanager
    def _turn(self, host: str, delay: float) -> Iterator[None]:
        site = _site(host)
        with self._lock:
            turn = self._turns.setdefault(site, threading.Lock())
        with turn:
            ended = self._ended.get(site)
            if ended is not None:
                self.sleep(max(0.0, ended + delay - self.monotonic()))
            try:
                yield
            finally:
                self._ended[site] = self.monotonic()

    def _get(self, url: str, delay: float) -> tuple[int, str | None, bytes]:
        """One request: its status, where it sends us, and its body."""
        host = urlsplit(url).hostname or ""
        if is_x(host):
            raise UnreachedError("it sends us to X")
        known = self.resolve(host)
        if not known:
            raise UnreachedError(f"no DNS for {host}")
        if is_finalsite(known):
            raise RefusedError("Finalsite")
        with (
            self._turn(host, delay),
            self.client.stream("GET", url, headers={"Accept": "text/html,*/*;q=0.5"}) as answer,
        ):
            body = bytearray()
            for part in answer.iter_bytes():
                body += part
                if len(body) >= MAX_BODY:
                    break
        to = answer.headers.get("location") if answer.status_code in _REDIRECTS else None
        if answer.status_code == _OK and len(body) < SENDS_MAX:
            sends = _SENDS.search(body)
            to = to if sends is None else unescape(sends.group(1).decode("utf-8", "replace"))
        return answer.status_code, to if to is None else urljoin(url, to), bytes(body)

    def _robots(self, url: str) -> Robots:
        """The site's robots.txt, wherever it redirects; read once for a site."""
        parts = urlsplit(url)
        site = _site(parts.hostname or "")
        rules = self._rules.get(site)
        if rules is not None:
            return rules
        at = f"{parts.scheme}://{parts.netloc}/robots.txt"
        ends = {site}
        rules = Robots(RobotsState.UNREACHABLE)
        for _ in range(MAX_HOPS + 1):
            status, to, body = self._get(at, HOST_INTERVAL)
            ends.add(_site(urlsplit(at).hostname or ""))
            if status in _REFUSALS:
                raise RefusedError(f"robots.txt answered {status}")
            if to is None:
                rules = Robots.from_bytes(body) if status == _OK else Robots.for_status(status)
                break
            at = to
        for each in ends:
            self._rules[each] = rules
        return rules

    def _read(self, url: str) -> tuple[str, bytes]:
        """The page at ``url`` or where it sends us, and the address it came from."""
        for _ in range(MAX_HOPS + 1):
            rules = self._robots(url)
            if rules.state is RobotsState.UNREACHABLE:
                raise UnreachedError("robots.txt did not answer")
            if not rules.allowed(url, USER_AGENT):
                raise RefusedError("robots.txt")
            delay = max(HOST_INTERVAL, rules.crawl_delay(USER_AGENT) or 0.0)
            status, to, body = self._get(url, delay)
            if status in _REFUSALS:
                raise RefusedError(f"answered {status}")
            if to is not None:
                if to.startswith("http:") and url.startswith("https:"):
                    raise UnreachedError("it sends us from https to http")
                url = to
            elif status != _OK:
                raise UnreachedError(f"answered {status}")
            elif not is_homepage(body):
                raise UnreachedError("a page with no links")
            else:
                return url, body
        raise UnreachedError("too many redirects")

    def ask(self, address: str) -> Answer:
        """What the homepage at ``address`` says, https first."""
        rest = re.sub(r"^https?://", "", address.strip(), flags=re.IGNORECASE)
        why = ""
        for scheme in ("https", "http"):
            url = f"{scheme}://{rest}"
            try:
                page, body = self._read(url)
            except RefusedError as error:
                return Answer("refused", f"https://{rest}", str(error))
            except UnreachedError as error:
                return Answer("unreached", f"https://{rest}", str(error))
            except httpx.ProxyError as error:  # this machine's own proxy, never the site
                return Answer("unreached", f"https://{rest}", f"proxy: {error}")
            except (httpx.ConnectError, httpx.ConnectTimeout) as error:
                why = f"{type(error).__name__}: {error}"
            except httpx.HTTPError as error:
                return Answer("unreached", f"https://{rest}", type(error).__name__)
            else:
                return Answer("page", page, body=body)
        return Answer("unreached", f"https://{rest}", why)


# The links of a page ----------------------------------------------------------------------------

ACCOUNT: Final = re.compile(r"[A-Za-z0-9_]{1,15}")
_NO_ACCOUNT: Final = re.compile(
    r"about|account|download|en|explore|hashtag|home|i|login|oauth|privacy|search|settings|signup"
    r"|status|tos|twitter|widgets|x",
    re.IGNORECASE,
)
_SHARES: Final = re.compile(r"intent|share", re.IGNORECASE)
"""A button to share the page: no link to an account, nor a broken one."""
_LINK: Final = re.compile(
    r"(?:^|//|\s|[\"'=(])(?:(?:www|mobile|m)\.)?(?:twitter|x)\.com(?=[/\"'?#\s<)]|$)"
    r"([^\"'\s<>)]*)",
    re.IGNORECASE,
)
_BLOCK: Final = re.compile(
    r"footer|header|social|(?:^|[\s_-])(?:sm|soc)(?:$|[\s_-])", re.IGNORECASE
)
_FIELD: Final = re.compile(
    r"\"(?:twitter|x|twitter_?(?:url|link)|x_?(?:url|link))\":\"([^\"]+)\"", re.I
)


@dataclass(frozen=True, slots=True)
class Link:
    """A link to X on a page. ``account`` is None where it leads to no account."""

    account: str | None
    plain: bool
    """It opens the account itself, not one of its posts."""
    block: bool
    """It is in the header, the footer, a social block or the site builder's own X field."""
    words: str
    """What it says, and the classes of what holds it, for a person to read."""


def account_of(address: str) -> tuple[str | None, bool] | None:
    """The account a link names and whether it opens the account itself; None where the address is
    not X's, or only shares a page there."""
    found = _LINK.search(unescape(unquote(address.strip())))
    if found is None:
        return None
    path = re.sub(r"^/+(?:#!/*)?@?", "", found.group(1))
    name, _, rest = re.split(r"[?#]", path, maxsplit=1)[0].partition("/")
    if _SHARES.fullmatch(name):
        return None
    if _NO_ACCOUNT.fullmatch(name) or ACCOUNT.fullmatch(name) is None:
        return None, False
    return name, rest.strip("/") == ""


def _holders(node: Node) -> list[str]:
    """The tag, id and classes of a link and of everything round it, the nearest first."""
    held: list[str] = []
    at: Node | None = node
    while at is not None and at.tag not in {"html", "-undef"}:
        marks = [at.attributes.get(each) or "" for each in ("id", "class", "data-testid")]
        # A page's own body often has every feature's name in its classes.
        held.append(" ".join([at.tag or "", *marks]).strip() if at.tag != "body" else "body")
        at = at.parent
    return held


def _plain_text(page: bytes) -> str:
    text = page.decode("utf-8", errors="replace")
    return (
        re.sub(r"\\u002f", "/", text, flags=re.IGNORECASE).replace("\\/", "/").replace('\\"', '"')
    )


def links(page: bytes) -> list[Link]:
    """Every link to X on a page, and every X address in its site builder's settings."""
    text = page.decode("utf-8", errors="replace")
    found: list[Link] = []
    for node in HTMLParser(text).css("a[href]"):
        read = account_of(node.attributes.get("href") or "")
        if read is None:
            continue
        held = _holders(node)
        says = " ".join((node.text() or "").split())
        label = node.attributes.get("aria-label") or node.attributes.get("title") or ""
        found.append(
            Link(
                *read,
                block=any(_BLOCK.search(each) is not None for each in held),
                words=" | ".join([says[:80], label[:80], *(each[:60] for each in held[:6])]),
            )
        )
    for field_ in _FIELD.finditer(_plain_text(page)):
        read = account_of(field_.group(1))
        if read is not None:
            found.append(Link(*read, block=True, words=field_.group(0)[:80]))
    return found


def named(page: bytes) -> dict[str, str]:
    """Every account an address anywhere in the page names, scripts too, by its small letters."""
    found: dict[str, str] = {}
    for each in _LINK.finditer(unescape(_plain_text(page))):
        read = account_of(each.group(0).strip(" \"'=("))
        if read is not None and read[0] is not None:
            found.setdefault(read[0].lower(), read[0])
    return found


# The rule ---------------------------------------------------------------------------------------

ROLE: Final = re.compile(
    r"super|supt|sup(?:$|[_\d])|principal|senior_?high|coach|athl|athact|sport|football|soccer|hoops"
    r"|basketball|baseball|softball|volleyball|wrestl|band|music|theat|police|cops|sheriff|safety"
    r"|security|fire|board|boe"
    r"|trustee|weather|transport|bus(?:es)?(?:$|[_\d])|librar|foundation|alumni|jobs|career|hiring"
    r"|recruit|human_?res|nutrition|food|cafe|lunch|teacher|staff|counsel|nurse|mayor|council"
    r"|gov(?:$|[_\d])|commission|chancellor|president|director|ceo|union|pto|pta(?:$|[_\d])|tech"
    r"|curric|special_?ed|sped|earlychild|preschool|adulted|esports|robot",
    re.IGNORECASE,
)
_TITLE: Final = re.compile(r"^(?:Dr|DR|dr|Mr|Mrs|Ms)_?(?=[A-Z])")
_COMMON: Final = re.compile(
    r"schools?|districts?|public|sd|city|county|comm(?:unity)?|unified|c?usd|ccsd|c?hsd|cud|central"
    r"|union|free|of|the|and|area|township|twp|town|consolidated|independent|comsch|com|corp|sch"
    r"|local|exempted|village|reorganized|regional|joint|no|dist|high|elementary|metropolitan|msd"
    r"|(?:uf)?sd|csd|parish|system|board|education|geographic|ed|isd|c?ps|new|north|south|east|west"
)


def _words(name: str) -> list[str]:
    return [w for w in re.split(r"[^a-z]+", name.lower()) if w and not _COMMON.fullmatch(w)]


def matches(account: str, name: str, page: str) -> str | None:
    """What an account shares with a district: its name, web address, initials or number."""
    letters = re.sub(r"[^a-z]", "", account.lower())
    if any(len(w) >= 4 and (w in letters or w[:6] in letters) for w in _words(name)):  # noqa: PLR2004
        return "name"
    labels = (urlsplit(page).hostname or "").lower().removeprefix("www.").split(".")
    bare = [re.sub(r"[^a-z]", "", label) for label in labels[:-1]]
    if any(len(b) >= 3 and b not in {"schools", "k12", "com"} and b in letters for b in bare):  # noqa: PLR2004
        return "address"
    numbers = set(re.findall(r"\d+", name)) & set(re.findall(r"\d+", account))
    if numbers:
        return "number"
    initials = "".join(w[0] for w in re.split(r"[^A-Za-z]+", name) if w).lower()
    if any(initials[i : i + 3] in letters for i in range(len(initials) - 2)):
        return "initials"
    return None


def has_role(account: str) -> bool:
    """Whether an account's name has a word of a role, a team or a person's title."""
    return ROLE.search(account) is not None or _TITLE.match(account) is not None


def sure(page: bytes, name: str, address: str) -> tuple[Found, str | None, bool]:
    """What a page says: how many accounts, the only one, and whether the rule is sure of it.

    The rule is sure of the page's only account when a plain link to it is in the header, the
    footer, a social block or the site builder's own X field, when it shares its name, web address,
    initials or number with the district, and when it has no word of a role or a person.
    """
    found = links(page)
    accounts = named(page)
    for link in found:
        if link.account is not None:
            accounts.setdefault(link.account.lower(), link.account)
    if not accounts:
        return ("broken" if found else "none"), None, False
    if len(accounts) > 1:
        return "several", None, False
    account = next((link.account for link in found if link.account), None)
    account = account or next(iter(accounts.values()))
    own = any(link.plain and link.block for link in found if link.account)
    certain = own and matches(account, name, address) is not None and not has_role(account)
    return "one", account, certain


# The commands -----------------------------------------------------------------------------------


def load(path: Path) -> Accounts:
    """The reviewed list."""
    accounts: Accounts = json.loads(path.read_text(encoding="utf-8"))
    return accounts


def written(accounts: Accounts) -> bytes:
    """The list as the file has it: a line a district, by id, so a change reads as one line."""
    rows = [
        f"  {json.dumps(key)}: {json.dumps(row, ensure_ascii=False)}"
        for key, row in sorted(accounts["districts"].items())
    ]
    left = [f"  {json.dumps(each, ensure_ascii=False)}" for each in accounts["left_x"]]
    text = (
        f'{{\n "schema_version": {accounts["schema_version"]},\n "districts": {{\n'
        + ",\n".join(rows)
        + '\n },\n "left_x": [\n'
        + ",\n".join(left)
        + "\n ]\n}\n"
    )
    return text.encode("utf-8")


class Read(TypedDict):
    """One homepage's answer, as ``read`` leaves it in its folder for ``pick``."""

    outcome: Literal["page", "refused", "unreached"]
    page: str
    why: str
    read: str
    file: str | None


def _answers(work: Path) -> dict[str, Read]:
    kept = work / "read.json"
    if not kept.exists():
        return {}
    answers: dict[str, Read] = json.loads(kept.read_text(encoding="utf-8"))
    return answers


def read_all(accounts: Accounts, work: Path, homepages: Homepages, today: str) -> dict[str, Read]:
    """Ask every address of the list once; one asked before in this folder is not asked again."""
    answers = _answers(work)
    pages = {row["page"]: key for key, row in accounts["districts"].items() if row.get("page")}
    lock = threading.Lock()
    (work / "pages").mkdir(parents=True, exist_ok=True)

    def one(address: str, key: str) -> None:
        answer = homepages.ask(address)
        file = None
        if answer.outcome == "page":
            file = f"pages/{key}.html.gz"
            write_bytes_atomic(work / file, gzip.compress(answer.body, mtime=0))
        with lock:
            answers[address] = Read(
                outcome=answer.outcome, page=answer.page, why=answer.why, read=today, file=file
            )
            text = json.dumps(answers, indent=1, ensure_ascii=False)
            write_bytes_atomic(work / "read.json", text.encode("utf-8"))

    todo = [(address, key) for address, key in pages.items() if address and address not in answers]
    with ThreadPoolExecutor(HOSTS_AT_ONCE) as pool:
        for done in [pool.submit(one, address, key) for address, key in todo]:
            done.result()
    return answers


def _pages(answers: dict[str, Read]) -> dict[str, Read]:
    """Every answer by the address asked and by the one it came from (the list keeps the second)."""
    return {**{answer["page"]: answer for answer in answers.values()}, **answers}


def _picked(row: Row, answer: Read, body: bytes) -> Row:
    """A district's row from its page. A person's verdict stays while the page still has it."""
    found, account, certain = sure(body, row["name"], answer["page"])
    new = Row(name=row["name"], state=row["state"], page=answer["page"], read=answer["read"])
    new["found"] = found
    if account is not None:
        new["x"] = account
    if "wikidata" in row:
        new["wikidata"] = row["wikidata"]
    new["sure"] = certain
    new["checked"] = "rule"
    if row.get("checked") == "hand":
        before = row.get("x")
        still = found == row.get("found") if before is None else before.lower() in named(body)
        if still:
            new.pop("x", None)
            if before is not None:
                new["x"] = before
            new["sure"] = row.get("sure", False)
            new["checked"] = "hand"
    return new


def _seen(key: str, row: Row, body: bytes) -> list[str]:
    """What a person needs to judge a page the rule is not sure of."""
    lines = [f"{key} {row['name']}, {row['state']} {row['page']} ({row['found']})"]
    for link in dict.fromkeys(links(body)):
        lines.append(f"    @{link.account} {'block' if link.block else '-----'} {link.words}")
    others = {link.account.lower() for link in links(body) if link.account}
    lines += [
        f"    @{name} only in a script" for low, name in named(body).items() if low not in others
    ]
    return lines


def pick(accounts: Accounts, work: Path) -> tuple[Accounts, list[str]]:
    """The list from the pages in ``work``, and what a person looks at: every page with a link to
    X the rule is not sure of, and every sure account whose page could not be read this time."""
    pages = _pages(_answers(work))
    look: list[str] = []
    rows: dict[str, Row] = {}
    for key, row in accounts["districts"].items():
        answer = pages.get(row.get("page") or "")
        file = None if answer is None else answer["file"]
        if answer is not None and file is not None:
            body = gzip.decompress((work / file).read_bytes())
            rows[key] = picked = _picked(row, answer, body)
            if picked["checked"] == "rule" and not picked["sure"] and picked["found"] != "none":
                look += _seen(key, picked, body)
        elif row.get("sure"):
            rows[key] = row
            look.append(f"{key} {row['name']}, {row['state']}: not read, @{row.get('x')} stays")
        else:
            new = Row(name=row["name"], state=row["state"], page=row.get("page"))
            if answer is not None:
                new["page"], new["read"] = answer["page"], answer["read"]
            new["found"] = "refused" if answer and answer["outcome"] == "refused" else "unreached"
            if "wikidata" in row:
                new["wikidata"] = row["wikidata"]
            new["sure"], new["checked"] = False, "rule"
            rows[key] = new
    left = accounts["left_x"]
    return Accounts(schema_version=accounts["schema_version"], districts=rows, left_x=left), look


def for_page(accounts: Accounts) -> dict[str, str]:
    """What the post page gets: each sure account by its district's id, but those that left X."""
    left = {each["id"] for each in accounts["left_x"]}
    gone = {each["x"].lower() for each in accounts["left_x"] if each["x"] is not None}
    return {
        key: row["x"]
        for key, row in sorted(accounts["districts"].items())
        if row["sure"] and key not in left and row["x"].lower() not in gone
    }


def page_bytes(accounts: Accounts) -> bytes:
    """The post page's own file (:data:`PAGE`)."""
    return (json.dumps(for_page(accounts), indent=2) + "\n").encode("utf-8")


def main(argv: Sequence[str] | None = None) -> int:
    """``read``, ``pick`` and ``page``, each run by hand (see the module's own words)."""
    parser = argparse.ArgumentParser(prog="python -m snowlight.sources.xaccounts")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("read", "pick"):
        commands.add_parser(name).add_argument("--work", type=Path, required=True)
    commands.add_parser("page")
    args = parser.parse_args(argv)
    accounts = load(LIST)
    if args.command == "read":
        homepages = Homepages(make_client())
        answers = read_all(accounts, args.work, homepages, datetime.now(UTC).date().isoformat())
        sys.stdout.write(f"{len(answers)} homepages asked\n")
    elif args.command == "pick":
        accounts, look = pick(accounts, args.work)
        write_bytes_atomic(LIST, written(accounts))
        sys.stdout.write("\n".join(look) + "\n")
    else:
        write_bytes_atomic(PAGE, page_bytes(accounts))
        sys.stdout.write(f"{len(for_page(accounts))} accounts\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
