"""One file per day, for tests on another computer: packed lines of JSON."""

from __future__ import annotations

import gzip
import json
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from road_reports import scale
from road_reports.shapes import encode
from road_reports.sources.base import DAY, Source
from road_reports.store import Store, Stored, day_of


def _line(name: str, key: str, stored: Stored) -> dict[str, Any]:
    out: dict[str, Any] = {
        "source": name,
        "piece": key,
        "kind": scale.KIND_NAMES[stored.kind],
        "value": stored.value,
        "read": stored.since,
        "made": stored.made,
    }
    if stored.status:
        out["status"] = stored.status
    if stored.words:
        out["words"] = stored.words
    return out


def _write(path: Path, lines: Iterator[dict[str, Any]]) -> None:
    """Written beside the old file first, so a stop in between leaves no half file."""
    part = path.with_name(path.name + ".part")
    # mtime=0: the same content gives the same file.
    with part.open("wb") as raw, gzip.GzipFile("", "wb", 9, raw, mtime=0) as packed:
        for line in lines:
            packed.write((json.dumps(line, ensure_ascii=False) + "\n").encode())
    part.replace(path)


def first_day(store: Store) -> int | None:
    row = store.db.execute("SELECT min(first_at) FROM reading").fetchone()
    return int(row[0]) if row and row[0] is not None else None


def day_lines(store: Store, sources: Sequence[Source], start: int) -> Iterator[dict[str, Any]]:
    """What stood there when the day began, what changed in it, and when we read each source."""
    end = start + DAY
    yield {
        "what": "winter road reports",
        "day": day_of(start),
        "from": start,
        "to": end,
        "scale": scale.NAMES,
        "sources": {
            source.name: {"credit": source.credit, "licence": source.licence} for source in sources
        },
    }
    for source in sources:
        keys = dict(
            store.db.execute("SELECT id, key FROM piece WHERE source=?", (source.name,)).fetchall()
        )
        for number, stored in sorted(store.at(source.name, start - 1).items()):
            yield {"at": "start", **_line(source.name, keys[number], stored)}
        rows = store.db.execute(
            "SELECT c.piece, s.kind, c.value, s.status, s.words, c.made, c.read_at FROM change c"
            " JOIN said s ON s.id = c.said JOIN piece p ON p.id = c.piece"
            " WHERE p.source=? AND c.read_at>=? AND c.read_at<? ORDER BY c.id",
            (source.name, start, end),
        )
        for row in rows:
            yield {"at": "change", **_line(source.name, keys[row[0]], Stored(*row))}
        for span in store.spans(source.name):
            if span.last_at >= start and span.first_at < end:
                yield {
                    "at": "reading",
                    "source": source.name,
                    "outcome": span.outcome,
                    "note": span.note,
                    "first": span.first_at,
                    "last": span.last_at,
                    "times": span.times,
                }


def piece_lines(store: Store, sources: Sequence[Source]) -> Iterator[dict[str, Any]]:
    for source in sources:
        for piece in store.pieces(source.name).values():
            yield {
                "source": source.name,
                "piece": piece.key,
                "state": piece.state,
                "road": piece.road,
                "where": piece.where,
                "rank": piece.rank,
                "line": encode(piece.shape),
            }


def count_lines(store: Store, sources: Sequence[Source]) -> Iterator[dict[str, Any]]:
    for source in sources:
        for day, area, calls in store.db.execute(
            "SELECT day, area, calls FROM counts WHERE source=? ORDER BY day, area", (source.name,)
        ):
            yield {"source": source.name, "day": day, "district": area, "calls": calls}


def export(
    store: Store, sources: Sequence[Source], out: Path, now: int, day: str | None = None
) -> list[Path]:
    """Writes the days that are not written yet, and today again. Returns the files."""
    out.mkdir(parents=True, exist_ok=True)
    first = first_day(store)
    if first is None:
        return []
    made = []
    for start in range(first - first % DAY, now + 1, DAY):
        name = day_of(start)
        path = out / f"roads-{name}.jsonl.gz"
        if day == name or (day is None and (not path.exists() or start + DAY > now - DAY)):
            _write(path, day_lines(store, sources, start))
            made.append(path)
    for name, lines in (
        ("pieces", piece_lines(store, sources)),
        ("calls", count_lines(store, sources)),
    ):
        path = out / f"roads-{name}.jsonl.gz"
        _write(path, lines)
        made.append(path)
    return made
