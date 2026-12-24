"""An alert upgraded to a stronger one and later put back in force: the message that upgraded it
stays in the active feed until the alert's first end, and takes nothing from the newer one.
SYNTHETIC alerts only, shaped on an advisory of December 2026: new, upgraded to a warning, the
warning called off, the advisory back in force (``EXA``)."""

from datetime import datetime
from typing import Any

import pytest

from predict import world
from predict.test_memory_gap import JAN7, Setup, history_of, looped, update
from snowlight.predict.alerts_live import LiveEvent, Memory
from snowlight.predict.situations import Event
from snowlight.schemas.predictions import Forecast, PredictionsFile

U = world.utc
NEW = "2026-01-05T18:21"
UPGRADED = "2026-01-06T06:25"
BACK = "2026-01-07T01:47"
BEGAN = "2026-01-06T12:00"
OLD_END = "2026-01-07T12:00"
"""6 AM Chicago on the school day."""
KEY = "KEAX.WW.Y.0009"


def product(vtec: str, sent: str, start: str, end: str, kind: str = "Alert") -> dict[str, Any]:
    """One message for the Missouri zone; ``vtec``: its action, code and event number."""
    action, code, number = vtec.split()
    began = start <= sent
    first = "000000T0000" if began else start[2:].replace("-", "").replace(":", "")
    last = end[2:].replace("-", "").replace(":", "")
    found = world.feature(
        f"/O.{action}.KEAX.{code}.{number}.{first}Z-{last}Z/",
        ("MOZ028",),
        sent=f"{sent}:00+00:00",
        onset=f"{sent if began else start}:00+00:00",
        ends=f"{end}:00+00:00",
        event="Winter Weather Advisory" if code == "WW.Y" else "Winter Storm Warning",
        message_type=kind,
    )
    return update(found, f"{action}-{code}")


def messages(end: str, expired: str | None) -> list[tuple[dict[str, Any], str]]:
    """Every message and when it leaves the feed; the advisory comes back until ``end``, and
    ``expired`` is when the message that it will run out is sent (``None``: none is)."""
    found = [
        (product("NEW WW.Y 0009", NEW, BEGAN, OLD_END), UPGRADED),
        (product("UPG WW.Y 0009", UPGRADED, BEGAN, OLD_END), OLD_END),
        (product("NEW WS.W 0004", UPGRADED, BEGAN, OLD_END), BACK),
        # a message of the type Cancel is never in the feed
        (product("CAN WS.W 0004", BACK, BACK, OLD_END, "Cancel"), BACK),
        (product("EXA WW.Y 0009", BACK, BACK, end), expired or end),
    ]
    if expired is not None:
        found.append((product("EXP WW.Y 0009", expired, expired, end, "Update"), end))
    return found


@pytest.mark.parametrize(
    ("end", "expired"),
    [
        pytest.param(OLD_END, "2026-01-07T11:31", id="the same end, and a word that it runs out"),
        pytest.param("2026-01-07T10:00", "2026-01-07T09:35", id="an earlier end, and that word"),
        pytest.param("2026-01-07T10:00", None, id="an earlier end"),
        pytest.param(OLD_END, None, id="the same end"),
    ],
)
def test_an_alert_put_back_in_force_still_counts_once_it_has_run_out(
    capsys: Any, monkeypatch: Any, end: str, expired: str | None
) -> None:
    """The day's chance fell to the one of a day with no alert (1%) at the first pass after the
    advisory left the feed, and stayed there as long as the old upgrade was in it."""
    told = messages(end, expired)

    def features(at: datetime, _n: int) -> list[dict[str, Any]]:
        now = at.strftime("%Y-%m-%dT%H:%M")
        return [m for m, until in told if m["properties"]["sent"][:16] <= now < until]

    ran = looped(
        capsys,
        monkeypatch,
        Setup(
            start=U("2026-01-07T02:07"),
            until=U("2026-01-07T14:58"),
            features=features,
            history=history_of(*[message for message, _until in told]),
        ),
    )
    assert ran.dark == 0
    over = {}
    for when, data in ran.uploads:
        made = PredictionsFile.from_json_bytes(data)
        day = made.districts[1].days[made.days.index(JAN7)]
        assert isinstance(day, Forecast)
        assert day.why.base.kind != "similar_days", when
        assert round(day.p_no_school, 2) == 0.57, when
        over[when] = day.why.alert_over
    ended = U(end)
    assert not any(said for when, said in over.items() if when < ended)
    assert all(said for when, said in over.items() if when >= ended)
    assert any(over.values())


def _event(zones: str, sent: str) -> LiveEvent:
    return LiveEvent(
        KEY,
        frozenset(zones.split()),
        Event(code="WW.Y", issued=U(sent), start=U(sent), end=U(OLD_END)),
        "EXA",
    )


def _zones(memory: Memory) -> set[frozenset[str]]:
    return {zones for _key, zones in memory.seen}


def test_a_take_back_drops_only_what_was_sent_by_then() -> None:
    old, back = _event("MOZ028 MOZ029", NEW), _event("MOZ028", BACK)
    memory = Memory(30)
    memory.update([old, back], U(BACK))
    # The upgrade took the zone from the older message, and says nothing of the newer one.
    memory.withdraw([(KEY, frozenset({"MOZ028"}), U(UPGRADED))])
    assert _zones(memory) == {frozenset({"MOZ029"}), frozenset({"MOZ028"})}
    # One sent with the message or after it takes it back, as ever.
    for sent in (BACK, "2026-01-07T03:00"):
        memory.update([back], U(BACK))
        memory.withdraw([(KEY, frozenset({"MOZ028"}), U(sent))])
        assert _zones(memory) == {frozenset({"MOZ029"})}
