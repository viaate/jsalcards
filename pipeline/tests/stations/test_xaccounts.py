"""The reader of districts' X accounts (snowlight/sources/xaccounts.py), on made-up homepages: how
it asks, which links it takes, and when it is sure. No request leaves the machine."""

import itertools
import json
import threading
from pathlib import Path

import httpx
import pytest

from snowlight.sources import xaccounts
from snowlight.sources.stations.http import USER_AGENT
from snowlight.sources.xaccounts import Accounts, Homepages, Left, Row, account_of, links, sure

ELM = "https://www.elmford.example/"
NAME = "Elmford Community Schools"
HOME = '<p>Elmford</p><a href="/news">News</a>'


class Web:
    """Made-up sites: what each address answers, every request in order, and a clock."""

    def __init__(self, sites: dict[str, httpx.Response | Exception]) -> None:
        self.sites = sites
        self.asked: list[tuple[str, float]] = []
        self.agents: set[str] = set()
        self.now = 100.0
        self.dns: dict[str, tuple[str, ...]] = {}

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.asked.append((str(request.url), self.now))
        self.agents.add(request.headers["User-Agent"])
        self.now += 1.0
        found = self.sites.get(str(request.url), httpx.Response(404))
        if isinstance(found, Exception):
            raise found
        return found

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def homepages(self) -> Homepages:
        client = httpx.Client(
            transport=httpx.MockTransport(self.answer), headers={"User-Agent": USER_AGENT}
        )
        return Homepages(
            client,
            resolve=lambda host: self.dns.get(host, ("192.0.2.1",)),
            sleep=self.sleep,
            monotonic=lambda: self.now,
        )

    def urls(self) -> list[str]:
        return [url for url, _ in self.asked]


def page(text: str) -> httpx.Response:
    return httpx.Response(200, text=text)


def sent(to: str) -> httpx.Response:
    return httpx.Response(301, headers={"Location": to})


def test_robots_come_first_then_the_page_with_five_seconds_between() -> None:
    web = Web({ELM: page(HOME)})
    answer = web.homepages().ask(ELM)
    assert (answer.outcome, answer.page, answer.body) == ("page", ELM, HOME.encode())
    assert web.urls() == [f"{ELM}robots.txt", ELM]
    assert web.asked[1][1] - web.asked[0][1] >= xaccounts.HOST_INTERVAL
    assert web.agents == {USER_AGENT}


def test_a_crawl_delay_is_waited_and_every_hop_of_a_host_is_paced() -> None:
    robots = page("User-agent: *\nCrawl-delay: 20\nDisallow: /private")
    web = Web(
        {
            f"{ELM}robots.txt": robots,
            ELM: sent("/home"),
            f"{ELM}home": page(HOME),
        }
    )
    assert web.homepages().ask(ELM).page == f"{ELM}home"
    starts = [at for _, at in web.asked]
    assert len(starts) == 3
    assert all(b - a >= 20 for a, b in itertools.pairwise(starts))


@pytest.mark.parametrize(
    ("robots", "asked"),
    [
        (page("User-agent: *\nDisallow: /"), 1),
        (page("User-agent: snowlight-pipeline\nDisallow: /"), 1),
        (httpx.Response(403), 1),
        (httpx.Response(401), 1),
    ],
)
def test_a_robots_txt_that_says_no_is_a_refusal_and_the_page_is_not_asked(
    robots: httpx.Response, asked: int
) -> None:
    web = Web({f"{ELM}robots.txt": robots, ELM: page("never")})
    assert web.homepages().ask(ELM).outcome == "refused"
    assert len(web.asked) == asked


def test_a_robots_txt_that_fails_leaves_the_page_unasked() -> None:
    web = Web({f"{ELM}robots.txt": httpx.Response(503), ELM: page("never")})
    assert web.homepages().ask(ELM).outcome == "unreached"
    assert web.urls() == [f"{ELM}robots.txt"]


@pytest.mark.parametrize("status", [401, 403])
def test_a_refusal_is_left_alone(status: int) -> None:
    web = Web({ELM: httpx.Response(status)})
    assert web.homepages().ask(ELM).outcome == "refused"
    assert web.urls() == [f"{ELM}robots.txt", ELM]


@pytest.mark.parametrize("status", [404, 500, 429])
def test_no_answer_is_asked_for_twice(status: int) -> None:
    web = Web({ELM: httpx.Response(status)})
    assert web.homepages().ask(ELM).outcome == "unreached"
    assert web.urls() == [f"{ELM}robots.txt", ELM]


@pytest.mark.parametrize(
    "names",
    [
        ("clients.finalsitecdn.com", "www.elmford.example", "192.0.2.9"),
        ("www.elmford.example", "104.17.163.123"),
        ("www.elmford.example", "104.17.71.73"),
    ],
)
def test_a_finalsite_host_is_never_asked(names: tuple[str, ...]) -> None:
    web = Web({ELM: page("never")})
    web.dns["www.elmford.example"] = names
    answer = web.homepages().ask(ELM)
    assert (answer.outcome, answer.why, web.asked) == ("refused", "Finalsite", [])


def test_other_hosts_of_the_same_network_are_asked() -> None:
    assert not xaccounts.is_finalsite(("www.elmford.example", "104.17.10.5", "104.18.163.123"))


def test_a_redirect_to_a_finalsite_host_or_to_x_is_not_followed() -> None:
    for to in ("https://elmford-new.example/", "https://x.com/elmford", "https://twitter.com/a"):
        web = Web({ELM: sent(to), to: page("never")})
        web.dns["elmford-new.example"] = ("elmford.finalsite.com",)
        assert web.homepages().ask(ELM).outcome in {"refused", "unreached"}
        assert web.urls() == [f"{ELM}robots.txt", ELM]


def test_https_comes_first_and_http_only_when_nothing_answers_there() -> None:
    plain = "http://www.elmford.example/"
    web = Web(
        {
            f"{ELM}robots.txt": httpx.ConnectError("no https here"),
            plain: page(HOME),
        }
    )
    answer = web.homepages().ask(plain)
    assert (answer.outcome, answer.page) == ("page", plain)
    assert web.urls() == [f"{ELM}robots.txt", f"{plain}robots.txt", plain]
    late = Web({f"{ELM}robots.txt": httpx.ReadTimeout("slow")})
    assert late.homepages().ask(ELM).outcome == "unreached"
    assert len(late.asked) == 1


def test_a_page_that_only_sends_us_on_is_followed_like_a_redirect() -> None:
    new = "https://district.elmford.example/"
    sends = f'<HTML><HEAD><META HTTP-EQUIV="Refresh" CONTENT="0; URL={new[:-1]}"></HEAD></HTML>'
    web = Web({ELM: page(sends), new[:-1]: page(HOME), new: page(HOME)})
    assert web.homepages().ask(ELM).page.rstrip("/") == new[:-1]
    # One that loads itself again every ten minutes is a page.
    news = page('<meta http-equiv="refresh" content="600">' + HOME)
    assert Web({ELM: news}).homepages().ask(ELM).page == ELM


@pytest.mark.parametrize(
    "text",
    ["", "NGINX Proxy - Ready\n", "<title>One moment, please...</title>", "<script>go()</script>"],
)
def test_a_page_with_no_links_says_nothing_of_the_district(text: str) -> None:
    answer = Web({ELM: page(text)}).homepages().ask(ELM)
    assert (answer.outcome, answer.body) == ("unreached", b"")


def test_nothing_goes_from_https_down_to_http() -> None:
    web = Web({ELM: sent("http://www.elmford.example/home")})
    assert web.homepages().ask(ELM).outcome == "unreached"
    assert len(web.asked) == 2


def test_a_host_without_dns_is_not_asked() -> None:
    web = Web({})
    web.dns["www.elmford.example"] = ()
    assert web.homepages().ask(ELM).outcome == "unreached"
    assert web.asked == []


def test_two_at_once_take_turns_on_one_host() -> None:
    web = Web({ELM: page("a"), f"{ELM}b": page("b")})
    homepages = web.homepages()
    both = [threading.Thread(target=homepages.ask, args=(url,)) for url in (ELM, f"{ELM}b")]
    for each in both:
        each.start()
    for each in both:
        each.join()
    starts = sorted(at for _, at in web.asked)
    assert all(b - a >= xaccounts.HOST_INTERVAL for a, b in itertools.pairwise(starts))


# The links ------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("href", "read"),
    [
        ("https://twitter.com/ElmfordSchools", ("ElmfordSchools", True)),
        ("https://www.x.com/ElmfordSchools/", ("ElmfordSchools", True)),
        ("//mobile.twitter.com/@ElmfordSchools?lang=en", ("ElmfordSchools", True)),
        ("https://twitter.com/#!/ElmfordSchools", ("ElmfordSchools", True)),
        ("http://twitter.com/%40ElmfordSchools", ("ElmfordSchools", True)),
        ("https://x.com/ElmfordSchools/status/123", ("ElmfordSchools", False)),
        ("https://twitter.com/home", (None, False)),
        ("https://twitter.com/", (None, False)),
        ("https://twitter.com", (None, False)),
        ("https://x.com/intent/post?text=Elmford", None),
        ("https://twitter.com/share?url=a", None),
        ("https://x.com/i/lists/1", (None, False)),
        ("https://x.com/search?q=Elmford", (None, False)),
        ("https://twitter.com/hashtag/Elmford", (None, False)),
        ("https://twitter.com/ANameLongerThanFifteen", (None, False)),
        ("https://www.linux.com/elmford", None),
        ("https://netflix.com/elmford", None),
        ("https://facebook.com/elmford", None),
    ],
)
def test_what_a_link_names(href: str, read: tuple[str | None, bool] | None) -> None:
    assert account_of(href) == read


FOOTER = '<footer><a href="https://x.com/{}">X</a></footer>'


def test_a_link_knows_whether_it_is_in_a_social_block() -> None:
    body = (
        b'<body class="has-social-menu"><div class="news"><a href="https://x.com/ElmfordNews">a</a>'
        b'</div><ul class="SocialLinks"><li><a href="https://x.com/Elmford" aria-label="Go to X">'
        b"</a></li></ul></body>"
    )
    first, second = links(body)
    assert (first.account, first.block) == ("ElmfordNews", False)
    assert (second.account, second.block) == ("Elmford", True)
    assert "Go to X" in second.words


@pytest.mark.parametrize(
    "script",
    [
        '{"facebook":"","twitter":"https://x.com/Elmford"}',
        '{\\"facebook\\":\\"\\",\\"twitter\\":\\"https://x.com/Elmford\\"}',
        '{"twitter":"https:\\/\\/x.com\\/Elmford"}',
        '{"twitter":"https:\\u002F\\u002Fx.com\\u002FElmford"}',
    ],
)
def test_the_site_builders_own_field_counts_as_the_block(script: str) -> None:
    found = sure(f"<script>{script}</script>".encode(), NAME, ELM)
    assert found == ("one", "Elmford", True)


@pytest.mark.parametrize(
    ("account", "name", "address"),
    [
        ("ElmfordSchools", NAME, "https://www.ecs.example/"),
        ("EHSDnews", "Oak Hill 12", "https://www.ehsd.example/"),
        ("GoECSC", "Elmford Community School Corporation", "https://a.example/"),
        ("d312news", "Oak Hill CUSD 312", "https://a.example/"),
    ],
)
def test_the_rule_is_sure_of_the_only_account_that_is_the_districts(
    account: str, name: str, address: str
) -> None:
    assert sure(FOOTER.format(account).encode(), name, address) == ("one", account, True)


@pytest.mark.parametrize(
    ("body", "read"),
    [
        ("<p>Elmford</p>", ("none", None, False)),
        (FOOTER.format("home"), ("broken", None, False)),
        (FOOTER.format("intent/post?a=b"), ("none", None, False)),
        # Two accounts, one of them only in a script.
        (FOOTER.format("Elmford") + FOOTER.format("ElmfordHigh"), ("several", None, False)),
        (
            FOOTER.format("Elmford") + '<script>"https://x.com/ElmfordHigh"</script>',
            ("several", None, False),
        ),
        # Not in a block; only one of its posts; nothing of the district in its name.
        ('<p><a href="https://x.com/Elmford">us</a></p>', ("one", "Elmford", False)),
        (FOOTER.format("Elmford/status/1"), ("one", "Elmford", False)),
        (FOOTER.format("GoTigers"), ("one", "GoTigers", False)),
        # A role, a team, a person.
        (FOOTER.format("ElmfordSupt"), ("one", "ElmfordSupt", False)),
        (FOOTER.format("ElmfordAthletic"), ("one", "ElmfordAthletic", False)),
        (FOOTER.format("ElmfordPolice"), ("one", "ElmfordPolice", False)),
        (FOOTER.format("DrElmford"), ("one", "DrElmford", False)),
    ],
)
def test_everything_else_is_left_to_a_person(body: str, read: tuple[str, str | None, bool]) -> None:
    assert sure(body.encode(), NAME, ELM) == read


@pytest.mark.parametrize(
    "account",
    [
        "ElmSuper",
        "elm_sup",
        "Coach_Elm",
        "ElmPrincipal",
        "ElmCops",
        "ElmSafety",
        "ElmBoard",
        "ElmBOE",
        "ElmWeather",
        "ElmSports",
        "ElmHoops",
        "elmathact1",
        "ElmSeniorHigh",
        "Dr_Elm",
        "DrElm",
        "MrElm",
        "ElmJobs",
        "ElmLibrary",
    ],
)
def test_words_of_a_role(account: str) -> None:
    assert xaccounts.has_role(account)


@pytest.mark.parametrize("account", ["DrydenSchools", "Dresden207", "Elmford", "busseyschools"])
def test_no_words_of_a_role(account: str) -> None:
    assert not xaccounts.has_role(account)


# The commands -----------------------------------------------------------------------------------


def listed(**rows: Row) -> Accounts:
    left: list[Left] = []
    return Accounts(schema_version=1, districts={k[1:]: v for k, v in rows.items()}, left_x=left)


def district(name: str, address: str | None, **more: object) -> Row:
    row = Row(name=name, state="IN", page=address)
    row.update(more)  # type: ignore[typeddict-item]
    return row


def read_then_pick(web: Web, accounts: Accounts, work: Path) -> tuple[Accounts, list[str]]:
    xaccounts.read_all(accounts, work, web.homepages(), "2026-12-24")
    return xaccounts.pick(accounts, work)


def test_a_run_writes_each_district_once_and_says_what_to_look_at(tmp_path: Path) -> None:
    oak, ash = "https://oakhill.example/", "https://ashby.example/"
    web = Web(
        {
            ELM: page(FOOTER.format("ElmfordSchools")),
            oak: page(FOOTER.format("GoTigers")),
            ash: httpx.Response(403),
        }
    )
    accounts = listed(
        _1800001=district("ELMFORD #1", ELM),
        _1800002=district("ELMFORD #2", ELM, wikidata="elmford"),
        _1800003=district("Oak Hill", oak),
        _1800004=district("Ashby", ash, wikidata="ashby"),
        _1800005=district("Birch", None),
    )
    found, look = read_then_pick(web, accounts, tmp_path)
    rows = found["districts"]
    assert web.urls().count(ELM) == 1
    assert rows["1800001"] == {
        "name": "ELMFORD #1",
        "state": "IN",
        "page": ELM,
        "read": "2026-12-24",
        "found": "one",
        "x": "ElmfordSchools",
        "sure": True,
        "checked": "rule",
    }
    assert (rows["1800002"]["x"], rows["1800002"]["wikidata"]) == ("ElmfordSchools", "elmford")
    assert (rows["1800003"]["x"], rows["1800003"]["sure"]) == ("GoTigers", False)
    # Wikidata alone is never enough.
    assert (rows["1800004"]["found"], rows["1800004"]["sure"]) == ("refused", False)
    assert "x" not in rows["1800004"]
    assert (rows["1800005"]["found"], rows["1800005"]["page"]) == ("unreached", None)
    assert [line for line in look if not line.startswith(" ")] == [
        f"1800003 Oak Hill, IN {oak} (one)"
    ]
    # Asked again in the same folder, nothing is asked twice.
    before = len(web.asked)
    assert read_then_pick(web, found, tmp_path)[0] == found
    assert len(web.asked) == before


def test_an_account_no_reader_sees_is_said_too(tmp_path: Path) -> None:
    hidden = '<a href="/news">News</a><!-- <a href="https://x.com/DrElm">X</a> -->'
    kept, look = read_then_pick(
        Web({ELM: page(hidden)}), listed(_1800001=district("Elm", ELM)), tmp_path
    )
    assert kept["districts"]["1800001"]["sure"] is False
    assert look == [f"1800001 Elm, IN {ELM} (one)", "    @DrElm only in a script"]


def test_a_persons_verdict_stays_while_the_page_has_the_account(tmp_path: Path) -> None:
    said = district("Oak Hill", ELM, found="one", x="GoTigers", sure=True, checked="hand")
    web = Web({ELM: page(FOOTER.format("gotigers"))})
    kept, look = read_then_pick(web, listed(_1800003=said), tmp_path / "a")
    row = kept["districts"]["1800003"]
    assert (row["x"], row["sure"], row["checked"], look) == ("GoTigers", True, "hand", [])

    web = Web({ELM: page(FOOTER.format("OakHillNew"))})
    new, _ = read_then_pick(web, listed(_1800003=said), tmp_path / "b")
    row = new["districts"]["1800003"]
    assert (row["x"], row["checked"]) == ("OakHillNew", "rule")

    # Said to be nobody's: the account stays out of the list.
    no = district("Oak Hill", ELM, found="one", sure=False, checked="hand")
    web = Web({ELM: page(FOOTER.format("GoTigers"))})
    row = read_then_pick(web, listed(_1800003=no), tmp_path / "c")[0]["districts"]["1800003"]
    assert ("x" in row, row["sure"], row["checked"]) == (False, False, "hand")


def test_a_sure_account_whose_page_is_not_read_stays_and_is_said(tmp_path: Path) -> None:
    said = district("Oak Hill", ELM, found="one", x="OakHill", sure=True, checked="rule")
    said["read"] = "2025-12-24"
    web = Web({ELM: httpx.Response(500)})
    kept, look = read_then_pick(web, listed(_1800003=said), tmp_path)
    assert kept["districts"]["1800003"] == said
    assert look == ["1800003 Oak Hill, IN: not read, @OakHill stays"]


def test_the_pages_file_has_only_sure_accounts_of_districts_still_on_x() -> None:
    accounts = listed(
        _1800003=district("Oak", ELM, x="OakHill", sure=True),
        _1800001=district("Elm", ELM, x="Elmford", sure=True),
        _1800002=district("Ash", ELM, x="Ashby", sure=False),
        _1800004=district("Birch", ELM, sure=False),
        _1800005=district("Fir", ELM, x="FirSchools", sure=True),
        _1800006=district("Fir North", ELM, x="FIRschools", sure=True),
    )
    accounts["left_x"] = [Left(id="1800005", x="FirSchools", date="2025-02-21", proof=ELM)]
    assert xaccounts.for_page(accounts) == {"1800001": "Elmford", "1800003": "OakHill"}


def test_the_commands_run_by_hand(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    web = Web({ELM: page(FOOTER.format("ElmfordSchools"))})
    listing, small = tmp_path / "x-accounts.json", tmp_path / "page.json"
    listing.write_bytes(xaccounts.written(listed(_1800001=district("Elmford", ELM))))
    monkeypatch.setattr(xaccounts, "Homepages", lambda _client: web.homepages())
    monkeypatch.setattr(xaccounts, "LIST", listing)
    monkeypatch.setattr(xaccounts, "PAGE", small)
    work = ["--work", str(tmp_path / "work")]
    for command in (["read", *work], ["pick", *work], ["page"]):
        assert xaccounts.main(command) == 0
    assert json.loads(small.read_text()) == {"1800001": "ElmfordSchools"}
    assert capsys.readouterr().out == "1 homepages asked\n\n1 accounts\n"


def test_dns_of_an_unknown_host_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    def unknown(host: str) -> tuple[str, list[str], list[str]]:
        if host == "elmford.example":
            return "sites.example", [host], ["192.0.2.1"]
        raise OSError(host)

    monkeypatch.setattr("socket.gethostbyname_ex", unknown)
    assert xaccounts.addresses("elmford.example") == (
        "sites.example",
        "elmford.example",
        "192.0.2.1",
    )
    assert xaccounts.addresses("nowhere.example") == ()
