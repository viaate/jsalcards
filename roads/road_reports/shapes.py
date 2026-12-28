"""Road lines: made small for storing, read back, measured."""

from __future__ import annotations

import math
from collections.abc import Iterable, Sequence

Point = tuple[float, float]  # longitude, latitude
Line = list[Point]
Shape = list[Line]
Box = tuple[float, float, float, float]  # west, south, east, north

STEP = 1e5  # stored to 5 decimals, about one meter
MILE = 1609.344
METERS_PER_DEGREE = 111_195.0


def _number(value: int) -> str:
    value = ~(value << 1) if value < 0 else value << 1
    out = ""
    while value >= 0x20:
        out += chr((0x20 | (value & 0x1F)) + 63)
        value >>= 5
    return out + chr(value + 63)


def encode(shape: Shape) -> str:
    """The shape as text: each line in the well-known "encoded polyline" form, joined by spaces."""
    lines = []
    for line in shape:
        x0 = y0 = 0
        out = []
        for lon, lat in line:
            x, y = round(lon * STEP), round(lat * STEP)
            out.append(_number(y - y0) + _number(x - x0))
            x0, y0 = x, y
        lines.append("".join(out))
    return " ".join(lines)


def decode(text: str) -> Shape:
    shape: Shape = []
    for part in text.split(" ") if text else []:
        numbers = []
        value = shift = 0
        for char in part:
            bits = ord(char) - 63
            value |= (bits & 0x1F) << shift
            shift += 5
            if bits < 0x20:
                numbers.append(~(value >> 1) if value & 1 else value >> 1)
                value = shift = 0
        x = y = 0
        line: Line = []
        for dy, dx in zip(numbers[::2], numbers[1::2]):
            y += dy
            x += dx
            line.append((x / STEP, y / STEP))
        shape.append(line)
    return shape


def simplify(line: Sequence[Point], meters: float = 12.0) -> Line:
    """Drops the points that lie within `meters` of the line without them (Douglas-Peucker)."""
    if len(line) < 3:
        return list(line)
    squeeze = math.cos(math.radians(line[0][1]))
    limit = meters / METERS_PER_DEGREE
    keep = {0, len(line) - 1}
    todo = [(0, len(line) - 1)]
    while todo:
        first, last = todo.pop()
        ax, ay = line[first][0] * squeeze, line[first][1]
        dx, dy = line[last][0] * squeeze - ax, line[last][1] - ay
        length = dx * dx + dy * dy
        worst, where = limit, 0
        for i in range(first + 1, last):
            px, py = line[i][0] * squeeze - ax, line[i][1] - ay
            t = min(1.0, max(0.0, (px * dx + py * dy) / length)) if length else 0.0
            off = math.hypot(px - t * dx, py - t * dy)
            if off > worst:
                worst, where = off, i
        if where:
            keep.add(where)
            todo += [(first, where), (where, last)]
    return [line[i] for i in sorted(keep)]


def miles(shape: Shape) -> float:
    total = 0.0
    for line in shape:
        for (lon, lat), (lon2, lat2) in zip(line, line[1:]):
            squeeze = math.cos(math.radians((lat + lat2) / 2))
            total += math.hypot((lon2 - lon) * squeeze, lat2 - lat)
    return total * METERS_PER_DEGREE / MILE


def inside(line: Line, box: Box) -> list[tuple[Point, Point]]:
    """The parts of the line's straight pieces that lie in the box."""
    west, south, east, north = box
    parts = []
    for (x0, y0), (x1, y1) in zip(line, line[1:]) if len(line) > 1 else [(line[0], line[0])]:
        dx, dy = x1 - x0, y1 - y0
        start, end = 0.0, 1.0
        for step, room in ((-dx, x0 - west), (dx, east - x0), (-dy, y0 - south), (dy, north - y0)):
            if step == 0:
                if room < 0:
                    break
            elif step < 0:
                start = max(start, room / step)
            else:
                end = min(end, room / step)
        else:
            if start <= end:
                parts.append(
                    ((x0 + start * dx, y0 + start * dy), (x0 + end * dx, y0 + end * dy)),
                )
    return parts


def clip(shape: Shape, box: Box) -> Shape:
    return [list(part) for line in shape if line for part in inside(line, box)]


def tidy(lines: Iterable[Sequence[Sequence[float]]]) -> Shape:
    """Lines as a source gives them, without heights and empty lines, simplified."""
    shape = []
    for raw in lines:
        line = [(float(point[0]), float(point[1])) for point in raw]
        if line:
            shape.append(simplify(line))
    return shape
