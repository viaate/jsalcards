"""The TEGNA adapter against the template of December 2026 (``old-closings``).

Every page here is SYNTHETIC: invented names in the markup the sites' pages had on
2026-12-22 (the grid cell, the closings module with its sponsor's ad, the "All Alerts"
box). The 46 pages read that day were in one of the two shapes built here, a list or the
no-closings sentence; none held a second closings module.
"""

import re
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from snowlight.sources.stations import fetch, tegna
from snowlight.sources.stations.http import USER_AGENT, ConditionalStore, PoliteClient, Timing
from snowlight.sources.stations.model import HealthStatus, ListingState, ShapeError
from snowlight.sources.stations.registry import load_registry

VARIANT = "tegna-old-closings-module"
ROWS = (
    ("Example Valley Schools", "Closed Wednesday, December 23"),
    ("St. Sample&#39;s Academy", "2 Hour Delay &amp; No Buses"),
    ("Placeholder Senior Center", "Closed"),
)
READ = (
    ("Example Valley Schools", "Closed Wednesday, December 23"),
    ("St. Sample's Academy", "2 Hour Delay & No Buses"),
    ("Placeholder Senior Center", "Closed"),
)
AD = """\
        <div class="old-closings__sponsor">
    <div data-module="old-ad" class="old-ad old-ad_position_alerts_closings_sponsorship"
         data-status="new"
         data-position="alerts_closings_sponsorship"
         data-page-type="subindex">
        <div class="old-ad__inner ad__inner" style="min-height: 34px; min-width: 156px;">
            <noscript>
                <iframe class="old-ad__nojs-iframe" src="https://ads.example/closings" width="156">
                </iframe>
            </noscript>
        </div>
    </div>
        </div>
"""
EMPTY = """\
            <p class="old-closings__error">No delays or closings.</p>
"""


def rows_markup(rows: tuple[tuple[str, str], ...] = ROWS) -> str:
    items = "".join(
        f"""\
                <li class="old-closings__item">
                    <span class="old-closings__title">{name}</span>
                    <span class="old-closings__body">{status}</span>
                </li>
"""
        for name, status in rows
    )
    return f"""\
            <a class="old-closings__weather-link" href="/weather/alerts">Weather Alerts  &raquo;</a>
            <div class="old-closings__search">
                <form class="old-closings__search-form">
                    <input class="old-closings__search-textbox" placeholder="Enter Search Terms" />
                </form>
            </div>
            <ul class="old-closings__list">
{items}            </ul>
        <p class="old-closings__no-results">No results found containing "".</p>
"""


def module(content: str) -> str:
    return f"""<div data-module="old-closings" class="old-closings">
{AD}{content}    </div>"""


def page(modules: str, count: int | None = 3) -> str:
    alerts = (
        ""
        if count is None
        else f"""\
<div data-module="old-all-alerts" class="old-all-alerts">
    <ul class="old-all-alerts__list">
        <li class="old-all-alerts__item">
            <a class="old-all-alerts__link" href="/weather/alerts">Weather Alerts (45)</a>
        </li>
        <li class="old-all-alerts__item">
            <a class="old-all-alerts__link" href="/closings">Closures/Delays ({count})</a>
        </li>
    </ul>
</div>
"""
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <title>Closings and Delays | Sampletown | example.com</title>
    <script>var files = {{"old-closings":"/modules/old-closings.js","header":"/h.js"}};</script>
</head>
<body>
<div data-module="page" data-state="ready" class="page">
<div data-module="old-grid" class="old-grid old-grid_version_2-1">
<h1 class="old-grid__page-heading_visible_false">Closings and Delays | Sampletown</h1>
<div class="old-grid__cell old-grid__cell_columns_2" data-columns="2">
<div class="old-grid__module old-grid__module_loaded_true" data-analytics-name="Closings-1">
<div class="old-grid__module-sizer" data-module-sizer="closings" data-count="1">
    {modules}
</div>
</div>
</div>
{alerts}</div>
</div>
</body>
</html>
"""


def test_a_list_reads_with_its_count() -> None:
    markup = page(module(rows_markup()))
    listing = tegna.parse(markup.encode())
    assert (listing.variant, listing.state) == (VARIANT, ListingState.POPULATED)
    assert tuple((row.name, row.status) for row in listing.rows) == READ
    assert all(row.extra == {} and row.updated_text is None for row in listing.rows)
    assert (listing.declared_count, listing.skipped_rows) == (3, 0)
    assert len(re.findall(r"<li class=\"old-closings__item\">", markup)) == len(listing.rows)


def test_the_pages_own_sentence_is_the_empty_state() -> None:
    listing = tegna.parse(page(module(EMPTY), count=0).encode())
    assert (listing.variant, listing.state) == (VARIANT, ListingState.EMPTY)
    assert (listing.rows, listing.declared_count) == ((), 0)


def test_a_count_that_differs_or_is_missing_does_not_stop_the_read() -> None:
    # As with the earlier module: the box and the module may be cached apart.
    differs = tegna.parse(page(module(rows_markup()), count=0).encode())
    assert (len(differs.rows), differs.declared_count) == (3, 0)
    without = tegna.parse(page(module(rows_markup()), count=None).encode())
    assert (len(without.rows), without.declared_count) == (3, None)


def test_the_count_of_the_earlier_template_is_not_this_ones() -> None:
    markup = page(module(rows_markup())).replace("old-all-alerts__link", "all-alerts__link")
    assert tegna.parse(markup.encode()).declared_count is None


def test_more_fields_nameless_items_and_headings() -> None:
    odd = rows_markup().replace(
        '<span class="old-closings__body">Closed</span>',
        '<span class="old-closings__body">Closed</span>'
        '<span class="old-closings__time">6:00 AM</span>',
    )
    odd = odd.replace(
        "            </ul>",
        '<li class="old-closings__item"><span class="old-closings__title"> </span>'
        '<span class="old-closings__body">Closed</span></li></ul>',
    )
    listing = tegna.parse(page(module(odd)).encode())
    assert [row.extra for row in listing.rows] == [{}, {}, {"time": "6:00 AM"}]
    assert listing.skipped_rows == 1
    headed = '<div class="old-closings__heading">SCHOOLS</div>' + rows_markup()
    assert {row.extra["heading"] for row in tegna.parse(page(module(headed)).encode()).rows} == {
        "SCHOOLS"
    }


@pytest.mark.parametrize(
    ("markup", "error"),
    [
        (rows_markup().replace("old-closings__body", "old-closings__status"), "__body status"),
        (rows_markup().replace("old-closings__body", "closings__body"), "__body status"),
        (rows_markup().replace("old-closings__title", "old-closings__name"), "missing its name"),
        (rows_markup().replace('"old-closings__list"', '"old-list"'), "outside a closings list"),
        (rows_markup() + EMPTY, "says there are none"),
        (rows_markup(()), "no no-closings sentence"),
        (EMPTY.replace("No delays or closings.", "Nothing today."), "no no-closings sentence"),
        (EMPTY.replace("old-closings__error", "closings__error"), "no no-closings sentence"),
        ("", "no no-closings sentence"),
    ],
    ids=[
        "no-status",
        "status-in-the-earlier-class",
        "no-names",
        "item-outside-the-list",
        "rows-and-the-sentence",
        "list-with-no-rows",
        "other-words",
        "sentence-in-the-earlier-class",
        "shell",
    ],
)
def test_a_module_in_another_shape_is_refused(markup: str, error: str) -> None:
    with pytest.raises(ShapeError, match=error):
        tegna.parse(page(module(markup)).encode())


@pytest.mark.parametrize(
    "cut",
    ['<ul class="old-closings__list">', "St. Sample", '<p class="old-closings__no-results">'],
)
def test_a_page_cut_off_inside_the_module_is_refused(cut: str) -> None:
    markup = page(module(rows_markup()))
    with pytest.raises(ShapeError, match="not closed"):
        tegna.parse(markup[: markup.index(cut) + 5].encode())


def test_a_page_cut_off_before_the_module_is_refused() -> None:
    markup = page(module(rows_markup()))
    with pytest.raises(ShapeError, match="not a TEGNA closings body"):
        tegna.parse(markup[: markup.index('<div data-module="old-closings"')].encode())


def test_a_page_that_repeats_the_module_is_read_from_the_first() -> None:
    twice = module(rows_markup()) + module(rows_markup(ROWS[:1]))
    assert len(tegna.parse(page(twice).encode()).rows) == 3


def _earlier(markup: str) -> str:
    """The same module as the template before December 2026 wrote it."""
    return markup.replace("old-closings", "closings")


@pytest.mark.parametrize("content", [rows_markup(), EMPTY], ids=["rows", "empty"])
@pytest.mark.parametrize("old_first", [True, False])
def test_a_page_with_both_modules_reads_when_they_say_the_same(
    content: str, old_first: bool
) -> None:
    both = [module(content), _earlier(module(content))]
    listing = tegna.parse(page("\n".join(both if old_first else both[::-1])).encode())
    assert listing.variant == VARIANT
    assert len(listing.rows) == (3 if content != EMPTY else 0)


@pytest.mark.parametrize(
    ("old", "new", "error"),
    [
        (rows_markup(), _earlier(module(rows_markup(ROWS[:2]))), "modules differ"),
        (rows_markup(), _earlier(module(EMPTY)), "modules differ"),
        (
            rows_markup(),
            _earlier(module(rows_markup().replace(">Closed<", ">Open<"))),
            "modules differ",
        ),
        (EMPTY, _earlier(module(rows_markup())), "modules differ"),
        (rows_markup(), _earlier(module("")), "no no-closings sentence"),
        (rows_markup(), '<section data-module="closings"></section>', "no closings module"),
        (EMPTY, '<div class="closings" data-module="closings"></div>', "no closings module"),
    ],
    ids=["fewer", "rows-empty", "same-count", "empty-rows", "shell", "other-tag", "other-order"],
)
def test_a_page_whose_two_modules_do_not_agree_is_refused(old: str, new: str, error: str) -> None:
    for modules in (module(old) + new, new + module(old)):
        with pytest.raises(ShapeError, match=error):
            tegna.parse(page(modules).encode())


def _grid(content: str) -> str:
    """The same module in the template of 2018 to 2020, inside its grid cell."""
    return (
        '<div class="grid__module grid__module_closings" data-module="closings">'
        f'<div class="closings">{_earlier(content)}</div></div>'
    )


def test_a_grid_module_beside_the_old_one_must_say_the_same() -> None:
    same = page(module(rows_markup()) + _grid(rows_markup()))
    listing = tegna.parse(same.encode())
    assert (listing.variant, len(listing.rows)) == (VARIANT, 3)
    with pytest.raises(ShapeError, match="modules differ"):
        tegna.parse(page(module(EMPTY) + _grid(rows_markup())).encode())


@pytest.mark.parametrize("known", [rows_markup(), EMPTY], ids=["rows", "empty"])
def test_a_repeat_of_the_module_in_no_known_shape_is_refused(known: str) -> None:
    attributes = ('data-module="old-closings"', 'class="old-closings"')
    odd = module(rows_markup()).replace(" ".join(attributes), " ".join(attributes[::-1]))
    assert odd != module(rows_markup())
    for modules in (odd + module(known), module(known) + odd):
        with pytest.raises(ShapeError, match="in no known shape"):
            tegna.parse(page(modules).encode())


def test_an_unknown_old_module_is_never_passed_over_for_another() -> None:
    markup = '<section data-module="old-closings"></section>' + _earlier(module(rows_markup()))
    with pytest.raises(ShapeError, match="no old-closings module"):
        tegna.parse(page(markup).encode())


def test_a_name_in_a_script_is_not_a_second_module() -> None:
    script = "<script>q('[data-module=\"closings\"]');</script>"
    assert len(tegna.parse(page(script + module(rows_markup())).encode()).rows) == 3


@pytest.mark.parametrize("tail", ["", module(EMPTY)], ids=["no-module", "module"])
def test_a_page_of_tags_that_never_close_is_judged_in_time_linear_in_its_length_speed(
    tail: str,
) -> None:
    body = ("<html>" + "<a " * 32_000 + ">" + tail).encode()
    began = time.process_time()
    if tail:
        assert tegna.parse(body).state is ListingState.EMPTY
    else:
        with pytest.raises(ShapeError, match="not a TEGNA closings body"):
            tegna.parse(body)
    assert time.process_time() - began < 2.0


@pytest.mark.parametrize(
    ("body", "status", "rows"),
    [
        (page(module(rows_markup())), HealthStatus.OK, 3),
        (page(module(EMPTY), count=0), HealthStatus.EMPTY, 0),
        (page(module("")), HealthStatus.ERROR, 0),
    ],
    ids=["rows", "empty", "shell"],
)
def test_a_registered_station_reads_through_the_client(
    tmp_path: Path, body: str, status: HealthStatus, rows: int
) -> None:
    def serve(request: httpx.Request) -> httpx.Response:
        robots = request.url.path == "/robots.txt"
        return httpx.Response(200, content=b"User-agent: *\nDisallow:\n" if robots else body)

    now = datetime(2026, 12, 22, 23, 0, tzinfo=UTC)
    client = PoliteClient(
        httpx.Client(transport=httpx.MockTransport(serve), headers={"User-Agent": USER_AGENT}),
        ConditionalStore(tmp_path / "cache"),
        timing=Timing(clock=lambda: now, monotonic=lambda: 0.0, sleep=lambda _seconds: None),
    )
    registry = load_registry()
    result = fetch.read_station(registry, registry.stations["tegna-wtic"], client, now)
    (health,) = result.health
    assert (health.status, health.rows, len(result.rows)) == (status, rows, rows)
    assert health.variant == (None if status is HealthStatus.ERROR else VARIANT)
