"""Reading a layer of an ArcGIS map server, page by page."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from road_reports.net import ChangedError, DownError, Web
from road_reports.shapes import Shape, tidy

PAGE = 2000
MOST_PAGES = 30


def _answer(web: Web, layer: str, params: dict[str, Any]) -> dict[str, Any]:
    data = web.json(layer + "/query", {**params, "f": "json"})
    if not isinstance(data, dict):
        raise ChangedError("the map server's answer has another form")
    if "error" in data:
        error = data["error"] if isinstance(data["error"], dict) else {}
        code, message = error.get("code"), str(error.get("message", ""))[:120]
        # The server answers 200 and puts its own trouble inside.
        if isinstance(code, int) and code >= 500:
            raise DownError(f"map server error {code}: {message}")
        raise ChangedError(f"map server error {code}: {message}")
    return data


def rows(  # noqa: PLR0913 - the parts of one question to the server
    web: Web,
    layer: str,
    fields: Sequence[str],
    *,
    where: str = "1=1",
    order: str = "OBJECTID",
    geometry: bool = False,
    paged: bool = True,
) -> list[dict[str, Any]]:
    """All rows of a layer. Each is {"attributes": ..., "geometry": ...}."""
    base: dict[str, Any] = {
        "outFields": ",".join(fields),
        "returnGeometry": "true" if geometry else "false",
    }
    if geometry:
        base.update(outSR=4326, geometryPrecision=5, maxAllowableOffset=0.0001)
    if not paged:
        return _unpaged(web, layer, base, where, order)
    out: list[dict[str, Any]] = []
    for _ in range(MOST_PAGES):
        data = _answer(
            web,
            layer,
            {
                **base,
                "where": where,
                "orderByFields": order,
                "resultOffset": len(out),
                "resultRecordCount": PAGE,
            },
        )
        page = _features(data)
        out += page
        if not page or not data.get("exceededTransferLimit"):
            return out
    raise ChangedError(f"over {MOST_PAGES} pages, far more rows than it ever had")


def _features(data: dict[str, Any]) -> list[dict[str, Any]]:
    features = data.get("features")
    if not isinstance(features, list):
        raise ChangedError("no list of rows in the answer")
    if any(not isinstance(row, dict) or "attributes" not in row for row in features):
        raise ChangedError("a row without its fields")
    return features


def _unpaged(
    web: Web, layer: str, base: dict[str, Any], where: str, number: str
) -> list[dict[str, Any]]:
    """For old servers that can't turn pages: ask in one go, and by row number when it is cut."""
    data = _answer(web, layer, {**base, "where": where})
    if not data.get("exceededTransferLimit"):
        return _features(data)
    found = _answer(web, layer, {"where": where, "returnIdsOnly": "true"}).get("objectIds")
    if not isinstance(found, list):
        raise ChangedError("no list of row numbers in the answer")
    numbers = sorted(found)
    out: list[dict[str, Any]] = []
    for start in range(0, len(numbers), 1000):
        part = numbers[start : start + 1000]
        span = f"({where}) AND {number}>={part[0]} AND {number}<={part[-1]}"
        out += _features(_answer(web, layer, {**base, "where": span}))
    return out


def shape_of(geometry: dict[str, Any] | None) -> Shape:
    if not geometry:
        return []
    if "x" in geometry:
        return [[(float(geometry["x"]), float(geometry["y"]))]]
    lines = geometry.get("paths") or geometry.get("rings")
    if lines is None:
        raise ChangedError("a shape of an unknown kind (curves?)")
    return tidy(lines)
