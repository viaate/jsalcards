"""The reviewed list of districts' X accounts (config/x-accounts.json) and the post page's own file
made from it: what each row must hold (docs/social.md, "Accounts of districts")."""

import re
from collections import defaultdict
from datetime import date

from snowlight.sources import xaccounts

ACCOUNTS = xaccounts.load(xaccounts.LIST)
ROWS = ACCOUNTS["districts"]
NYC = re.compile(r"^NEW YORK CITY GEOGRAPHIC DISTRICT #")
KEYS = {"name", "state", "page", "read", "found", "x", "wikidata", "sure", "checked"}
FOUND = {"one", "several", "none", "broken", "refused", "unreached"}


def test_every_district_is_there_once_by_its_nces_id() -> None:
    assert len(ROWS) == 1500
    assert [key for key in ROWS if re.fullmatch(r"\d{7}", key) is None] == []
    assert xaccounts.LIST.read_bytes() == xaccounts.written(ACCOUNTS)


def test_every_row_is_whole() -> None:
    for key, row in ROWS.items():
        assert set(row) <= KEYS, key
        assert row["name"], key
        assert re.fullmatch(r"[A-Z]{2}", row["state"]), key
        assert row["found"] in FOUND, key
        assert row["checked"] in {"rule", "hand"}, key
        page = row["page"]
        assert page is None or re.match(r"https?://[^/\s]+", page), key
        # A page that was read has its day; an account comes from such a page alone.
        assert (page is None) == ("read" not in row), key
        if "read" in row:
            date.fromisoformat(row["read"])
        for account in (row.get("x"), row.get("wikidata")):
            assert account is None or xaccounts.ACCOUNT.fullmatch(account), key
        if "x" in row:
            assert row["found"] in {"one", "several"}, key


def test_a_sure_account_has_the_page_and_the_day_it_was_read() -> None:
    sure = {key: row for key, row in ROWS.items() if row["sure"]}
    assert len(sure) > 200
    for key, row in sure.items():
        assert row["page"], key
        assert row["read"], key
        assert row["x"], key
        # Of several accounts only a person can say which is the district's.
        assert row["found"] == "one" or row["checked"] == "hand", key


def test_no_account_has_a_word_of_a_role_unless_a_person_looked() -> None:
    """Never a person, a team or the police: Wikidata has a few of those for a district too."""
    for key, row in ROWS.items():
        for account in (row.get("x"), row.get("wikidata")):
            if account is None or row["checked"] == "hand":
                continue
            own = re.sub(
                "|".join(re.findall(r"[a-z]{4,}", row["name"].lower())), "", account.lower()
            )
            assert not xaccounts.has_role(own), (key, account)


def test_no_two_districts_share_an_account_but_new_york_citys() -> None:
    owners = defaultdict(set)
    for key, row in ROWS.items():
        if "x" in row:
            owners[row["x"].lower()].add("nyc" if NYC.match(row["name"]) else key)
    assert {account: keys for account, keys in owners.items() if len(keys) > 1} == {}
    assert len([row for row in ROWS.values() if NYC.match(row["name"])]) == 32


def test_no_account_of_wikidatas_is_another_districts() -> None:
    """Wikidata has the account of a district of the same name in another state for one."""
    owners = {row["x"].lower(): key for key, row in ROWS.items() if "x" in row}
    wrong = {
        key: row["wikidata"]
        for key, row in ROWS.items()
        if "wikidata" in row
        and owners.get(row["wikidata"].lower(), key) != key
        and not NYC.match(row["name"])
    }
    assert wrong == {}


def test_those_that_left_x_say_when_and_where() -> None:
    assert len(ACCOUNTS["left_x"]) >= 4
    for each in ACCOUNTS["left_x"]:
        assert each["id"] in ROWS
        assert each["x"] is None or xaccounts.ACCOUNT.fullmatch(each["x"])
        date.fromisoformat(each["date"])
        assert each["proof"].startswith("https://")


def test_nobody_who_left_x_reaches_the_page() -> None:
    page = xaccounts.for_page(ACCOUNTS)
    left = ACCOUNTS["left_x"]
    assert len(page) > 200
    assert not page.keys() & {each["id"] for each in left}
    assert not {account.lower() for account in page.values()} & {
        each["x"].lower() for each in left if each["x"]
    }


def test_the_pages_file_is_made_from_the_list() -> None:
    assert xaccounts.PAGE.read_bytes() == xaccounts.page_bytes(ACCOUNTS)
    assert xaccounts.PAGE.stat().st_size < 20_000
