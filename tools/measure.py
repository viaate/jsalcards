"""Measures the measuring pictures: how far every letter, symbol and bar (magenta) stands from the edge
of its shape, and from its ring (green). Points, not pixels. usage: measure.py <folder with measure-*.png/json>"""
import glob, json, sys, os
import numpy as np
from PIL import Image

folder = sys.argv[1]
K = 3
worst, sizes, bad = {}, set(), 0
NAMES = {"1": "ring", "2": "three lines", "4": "ad ring", "5": "color"}

def corner_gap(x, y, w, h, r):
    """distance from points inside a w x h rounded box to its edge"""
    dx, dy = np.minimum(x, w - x), np.minimum(y, h - y)
    d = np.minimum(dx, dy)
    c = (dx < r) & (dy < r)
    d = np.where(c, r - np.hypot(r - dx, r - dy), d)
    return d

for f in sorted(glob.glob(os.path.join(folder, "measure-*.png"))):
    way, fam, page = os.path.basename(f)[8:-4].split("-")
    facts = json.load(open(f[:-4] + ".json")); sizes |= set(facts["text sizes"])
    a = np.asarray(Image.open(f).convert("RGB")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    ink = (r - g > 70) & (b - g > 70); ring = (g - r > 50) & (g - b > 50)
    a[:62 * K] = 0; stray = ink.copy(); stray[:40 * K] = False
    print(f"\n{way} {NAMES[way]}, {fam} {page}")
    for c in facts["cells"]:
        x0, y0, w, h = (c[k] for k in "xywh")
        X, Y, X2, Y2 = (int(round(v * K)) for v in (x0, y0, x0 + w, y0 + h))
        stray[Y:Y2, X:X2] = False
        ii, rr = ink[Y:Y2, X:X2], ring[Y:Y2, X:X2]
        yy, xx = np.nonzero(ii); px, py = (xx + .5) / K, (yy + .5) / K
        parts = [(0, w)]
        out = []
        for p, (lo, hi) in enumerate(parts):
            m = (px >= lo) & (px < hi); qx, qy, W = px[m] - lo, py[m], hi - lo
            if not len(qx): continue
            if way == "1":
                d = np.hypot(qx - 29, qy - 29).max(); ry, rx = np.nonzero(rr[:, int(lo * K):int(hi * K)])
                inner = np.hypot((rx + .5) / K - 29, (ry + .5) / K - 29).min() if len(rx) else None
                edge = inner if inner is not None else 29
                gap = edge - d; out.append(f"circle: ink to {'ring' if inner else 'edge'} {gap:.1f}" + (f" (ring inner radius {inner:.1f}, outer {np.hypot((rx+.5)/K-29,(ry+.5)/K-29).max():.1f})" if inner else ""))
                r0 = inner if inner is not None else 29
                out[-1] += f", air above {qy.min() - 29 + r0:.1f} below {29 + r0 - qy.max():.1f}"; need = 4 if inner is not None else 5
            elif way == "2":
                gap = min(W - qx.max(), qy.min(), h - qy.max()); out.append(f"text: right {W-qx.max():.1f} top {qy.min():.1f} bottom {h-qy.max():.1f} left {qx.min():.1f}"); need = 0
            else:
                gap = corner_gap(qx, qy, w, h, 28).min(); need = 11
                s = f"ink to the edge {gap:.1f} (left {qx.min():.1f} right {w-qx.max():.1f} top {qy.min():.1f} bottom {h-qy.max():.1f})"
                if rr.any():
                    ry, rx = np.nonzero(rr); rx, ry = (rx + .5) / K, (ry + .5) / K
                    side = ry.max() - ry.min(); cx, cy = rx.min() + side / 2, (ry.max() + ry.min()) / 2
                    ro = np.hypot(rx - cx, ry - cy); inner = np.percentile(ro, 0.5); io = np.hypot(qx - cx, qy - cy)
                    inside = io < inner
                    room = inner - io[inside].max() if inside.any() else 99
                    s += f"; in the ring {room:.1f}; outside it {(io[~inside].min() - ro.max()) if (~inside).any() else 99:.1f}; ring to the edge {corner_gap(rx, ry, w, h, 28).min():.1f}"
                    gap = min(gap, room + 5)
                out.append(s)
            key = (way, fam, p); worst[key] = min(worst.get(key, 99), gap)
            if gap < need - 0.01: bad += 1; out[-1] += "   <<< TOO CLOSE"
        print(f"  {c['state']:16s}", " | ".join(out))
    if stray.any():
        bad += 1; sy, sx = np.nonzero(stray); print(f"  INK OUTSIDE A WIDGET: {stray.sum()} px, x {sx.min()/K:.0f}-{sx.max()/K:.0f} y {sy.min()/K:.0f}-{sy.max()/K:.0f}")
print("\nsmallest text:", min(sizes), "pt; sizes used", sorted(sizes)); bad += min(sizes) < 11
print("worst gaps:", {f"{NAMES[k[0]]} {k[1]}{'' if not k[2] else ' wide part'}": round(float(v), 1) for k, v in worst.items()})
print("ALL GOOD" if not bad else f"{bad} PROBLEMS"); sys.exit(bool(bad))
