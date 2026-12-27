"""A try, on one branch only. numbers.py <file of the probe> ...: how far the marker was from the school's place, and what a frame took."""
import pathlib
import sys


def at(values, share):
    values = sorted(values)
    return values[min(len(values) - 1, int(share * len(values)))] if values else float("nan")


for name in sys.argv[1:]:
    path = pathlib.Path(name)
    rows = [[float(x) for x in line.split()] for line in path.read_text().splitlines() if line.strip()]
    beside = pathlib.Path(name + ".moved")
    if beside.exists():
        said = beside.read_text().splitlines()
        print(path.name, "|", pathlib.Path(name + ".still").read_text().strip() if pathlib.Path(name + ".still").exists() else "", "|", said[0], "|", said[2])
        words = said[1].split()
        began, ended = float(words[1]), float(words[5])
        ticks = [float(x) for x in said[3].split()[1:]]
        steps = [b - a for a, b in zip(ticks, ticks[1:])]
        print(f"  screen turns {len(steps)}, ms: middle {at(steps, .5):.1f}, 95% {at(steps, .95):.1f}, 99% {at(steps, .99):.1f}, most {max(steps):.1f}; over 20 ms: {sum(s > 20 for s in steps)}")
        rows = [r for r in rows if began <= r[1] <= ended]
    if len(rows) < 5:
        print(path.name, "has", len(rows), "frames")
        continue
    still, moving, gaps, work, passes = [], [], [], [], []
    for a, b in zip(rows, rows[1:]):
        step = ((b[4] - a[4]) ** 2 + (b[5] - a[5]) ** 2) ** 0.5 + abs(b[8] - a[8]) * 10
        seen = b[9] >= 1 and b[6] > -9000
        if step <= 0.01 and seen:
            still.append((b[6] - b[4], b[7] - b[5]))
        if step > 0.01 and b[1] - a[1] < 0.25:
            if seen:
                moving.append((b[6] - b[4], b[7] - b[5], step))
            gaps.append((b[1] - a[1]) * 1000)
            work.append((b[3] - a[3]) / 1e6)
            passes.append((b[2] - b[1]) * 1000)
    print(f"{path.name}: {len(gaps)} frames that moved the map, {len(moving)} with a marker of the page's")
    if still and moving:
        rx, ry = at([s[0] for s in still], .5), at([s[1] for s in still], .5)
        offs = [((x - rx) ** 2 + (y - ry) ** 2) ** 0.5 for x, y, _ in moving]
        print(f"  marker to school, pt: middle {at(offs, .5):.2f}, 95% {at(offs, .95):.2f}, most {max(offs):.2f}; over half a point: {sum(o > .5 for o in offs)}")
    print(f"  ms between frames: middle {at(gaps, .5):.1f}, 95% {at(gaps, .95):.1f}, most {max(gaps):.1f}; the main thread's own work a frame: middle {at(work, .5):.2f}, 95% {at(work, .95):.2f}; from a frame's start to the commit's end: middle {at(passes, .5):.2f}, 95% {at(passes, .95):.2f}, most {max(passes):.1f}")
