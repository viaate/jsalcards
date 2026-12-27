"""A try, on one branch only. numbers.py <file of the probe>: how far the marker was from the school's place, frame by frame."""
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
rows = [[float(x) for x in line.split()] for line in path.read_text().splitlines() if line.strip()]
rows = [r for r in rows if r[9] >= 1 and r[6] > -9000]
if len(rows) < 5:
    print(path.name, "has", len(rows), "frames")
    sys.exit()
# At rest the marker is where the page has it: how the two then stand is the measure.
rx, ry = rows[0][6] - rows[0][4], rows[0][7] - rows[0][5]


def at(values, share):
    values = sorted(values)
    return values[min(len(values) - 1, int(share * len(values)))]


moving, gaps, work, passes = [], [], [], []
for a, b in zip(rows, rows[1:]):
    step = ((b[4] - a[4]) ** 2 + (b[5] - a[5]) ** 2) ** 0.5
    if step > 0.01 and b[1] - a[1] < 0.25:
        off = ((b[6] - b[4] - rx) ** 2 + (b[7] - b[5] - ry) ** 2) ** 0.5
        moving.append((off, step))
        gaps.append((b[1] - a[1]) * 1000)
        work.append((b[3] - a[3]) / 1e6)
        passes.append((b[2] - b[1]) * 1000)
offs = [m[0] for m in moving]
print(f"{path.name}: {len(moving)} frames that moved the map, by {at([m[1] for m in moving], .5):.1f} pt (middle), {max([m[1] for m in moving]):.1f} (most)")
print(f"  marker to school, pt: middle {at(offs, .5):.2f}, 95% {at(offs, .95):.2f}, most {max(offs):.2f}; frames over half a point: {sum(o > .5 for o in offs)}")
print(f"  ms between frames: middle {at(gaps, .5):.1f}, 95% {at(gaps, .95):.1f}; the main thread's own work a frame: middle {at(work, .5):.2f}, 95% {at(work, .95):.2f}; from the engine's start of a frame to the commit's end: middle {at(passes, .5):.2f}, 95% {at(passes, .95):.2f}")
last = rows[-1]
print(f"  at rest: {rx:.3f}, {ry:.3f} at the start; {last[6] - last[4]:.3f}, {last[7] - last[5]:.3f} at the end")
