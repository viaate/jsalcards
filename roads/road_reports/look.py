"""Reading the history: the short table of `show`, and what may be shown for each piece."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass

from road_reports import scale
from road_reports.collector import gap_after, pace_of
from road_reports.shapes import Box, clip, miles
from road_reports.sources.base import DAY, HOUR, Piece, Source
from road_reports.store import OK, Store, Stored

AREAS: dict[str, Box] = {"kansas-city": (-95.1, 38.6, -94.0, 39.6)}

RANKS = {
    "interstate": "interstates",
    "us": "US highways",
    "state": "state highways",
    "street": "streets",
    "station": "stations",
    "area": "areas",
}


@dataclass(frozen=True)
class Seen:
    """One piece at one moment."""

    source: Source
    piece: Piece
    stored: Stored
    value: int  # what may be shown: 0 "no report" to 5
    why: str
    miles: float  # inside the area


def ago(seconds: float | None) -> str:
    if seconds is None:
        return "-"
    minutes = max(0, round(seconds / 60))
    if minutes < 120:
        return f"{minutes} min"
    return f"{minutes / 60:.0f} h" if minutes < 2880 else f"{minutes / 1440:.0f} days"


def seen(
    store: Store, sources: Iterable[Source], moment: int, area: str | None = None
) -> Iterator[Seen]:
    """Every piece in the area (a name of AREAS, a state's two letters, or None for all)."""
    box = AREAS.get(area or "")
    for source in sources:
        held = store.at(source.name, moment)
        gap = gap_after(OK, pace_of(source, held.values()))
        last = store.last_read(source.name, moment)
        pieces = store.pieces(source.name)
        for number, stored in held.items():
            piece = pieces[number]
            if box is None and area and piece.state != area.upper():
                continue
            shape = clip(piece.shape, box) if box else piece.shape
            if box and not shape:
                continue
            value, why = scale.shown(
                stored.value,
                stored.kind,
                stored.made if source.counts_time else None,
                at=moment,
                last_read=last,
                max_gap=gap,
                max_age=source.age_limit(piece.state),
                dated=source.is_dated(piece.state),
            )
            yield Seen(source, piece, stored, value, why, miles(shape))


def _row(cells: Sequence[object], widths: Sequence[int]) -> str:
    first = str(cells[0]).ljust(widths[0])
    return (first + "".join(str(c).rjust(w) for c, w in zip(cells[1:], widths[1:]))).rstrip()


def table(store: Store, sources: Sequence[Source], moment: int, area: str) -> str:
    groups: dict[tuple[str, str, str], list[Seen]] = {}
    plows: dict[str, list[Seen]] = {}
    for one in seen(store, sources, moment, None if area == "all" else area):
        if one.stored.kind == scale.GONE:
            continue
        if one.stored.kind == scale.PLOW:
            plows.setdefault(one.source.name, []).append(one)
            continue
        rank = one.piece.rank if one.piece.rank in RANKS else ""
        groups.setdefault((one.source.name, one.piece.state, rank), []).append(one)
    when = dt.datetime.fromtimestamp(moment, dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines = [f"Winter road reports, {area}, {when}", ""]
    if not groups and not plows:
        return "\n".join([*lines, "Nothing is stored for this place and time."])
    widths = (24, 7, 8, 9, 19, 11, 14, 12)
    heads = (
        "roads",
        "clear",
        "partly",
        "covered",
        "shut, not advised",
        "no report",
        "oldest shown",
        "middle age",
    )
    lines.append(_row(heads, widths))
    for (_, state, rank), found in sorted(groups.items(), key=lambda item: (item[0][1], item[0])):
        count = [sum(1 for one in found if one.value == value) for value in range(6)]
        ages = sorted(
            moment - one.stored.made
            for one in found
            if one.value and one.stored.made and one.source.tells_age(state)
        )
        cells = (
            f"{state} {RANKS.get(rank, 'roads')}",
            count[1],
            count[2],
            count[3],
            count[4] + count[5],
            count[0],
            ago(ages[-1]) if ages else "not given",
            ago(ages[len(ages) // 2]) if ages else "not given",
        )
        lines.append(_row(cells, widths))
    if not plows:
        lines += [f"No plow reports from {s.title.split(':')[0]}." for s in _plow_sources(sources)]
    for name, found in plows.items():
        ages = sorted(moment - one.stored.made for one in found if one.stored.made)
        fresh = ago(ages[0]) if ages else "not given"
        lines.append(f"Plow reports ({name}): {len(found)} streets, the newest {fresh} old.")
    lines += ["", *_notes(store, sources, moment, groups)]
    return "\n".join(lines)


def _plow_sources(sources: Sequence[Source]) -> list[Source]:
    return [source for source in sources if source.name == "lees-summit"]


def _notes(
    store: Store,
    sources: Sequence[Source],
    moment: int,
    groups: dict[tuple[str, str, str], list[Seen]],
) -> list[str]:
    used = {name for name, _, _ in groups}
    lines = ["We read the sources:"]
    for source in sources:
        if source.name in used:
            last = store.last_read(source.name, moment)
            told = f"{ago(moment - last)} ago" if last is not None else "never"
            lines.append(f"  {source.name}: {told}")
    reasons: dict[str, int] = {}
    for found in groups.values():
        for one in found:
            if not one.value:
                reasons[one.why] = reasons.get(one.why, 0) + 1
    if reasons:
        told = ", ".join(f"{why}: {count}" for why, count in sorted(reasons.items()))
        lines.append(f"Why no report: {told}.")
    lines.append(
        'The age is the time the source itself gives. "Not given": it does not say when anybody '
        "looked at the road."
    )
    return lines


def health(store: Store, sources: Sequence[Source], moment: int) -> list[str]:
    """One line per source: how the last readings went."""
    lines = []
    for source in sources:
        spans = store.spans(source.name)
        if not spans:
            lines.append(f"{source.name:<20} never asked")
            continue
        last = spans[-1]
        good = [span for span in spans if span.outcome == OK and span.last_at > moment - 7 * DAY]
        state = "ok" if last.outcome == OK else f"{last.outcome}: {last.note} (time {last.times})"
        read = store.last_read(source.name, moment)
        told = f"read {ago(moment - read)} ago" if read is not None else "never read"
        times = sum(span.times for span in good)
        pace = pace_of(source, store.now(source.name).values())
        late = read is None or moment - read > gap_after(OK, pace)
        mark = " LATE" if late and moment - spans[0].first_at > HOUR else ""
        lines.append(f"{source.name:<20} {told}, {times} times in a week, now {state}{mark}")
    return lines
