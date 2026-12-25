"""Makes the delivered pictures from one run. usage: sheets.py <run folder> <out folder>
<design>-<size>-<state>.png: that widget and what stands beside it, cut from the real Home Screen (41% in the evening on
the dark wallpaper, Closed in the morning on the light one). sheet.png: the three designs, numbered. states.png: every
state. final.png: evening and closed morning, numbered; final-<n>.png: one of each. tinted-clear.png: the two looks in which the system takes the color away. more/: the whole screens."""
import os, shutil, sys
from PIL import Image, ImageDraw, ImageFilter
run, out = sys.argv[1:3]; real = os.path.join(run, "real"); K = 3
os.makedirs(os.path.join(out, "more"), exist_ok=True)
WAYS = ["night", "hill", "beams"]
BOX = {"small": (26.17, 290.67, 164.33, 164.33), "medium": (26.17, 90, 349.67, 164.33)}
load = lambda n: Image.open(os.path.join(real, n + ".png")).convert("RGB")
def cut(im, box): return im.crop([round(v * K) for v in box])
def rounded(im, r):
    m = Image.new("L", (im.width * 2, im.height * 2), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), r * K * 2, fill=255)
    return m.resize(im.size, Image.LANCZOS)
def corner(size, r=27.5):
    """The system's own corner, a little inside, so that no wallpaper shows."""
    import numpy as np
    w, h = size; e = r * K * 1.2; y, x = np.mgrid[0:h * 2, 0:w * 2] / 2 + .25
    i = 1.2; dx = np.clip(np.maximum(e - x, x - (w - e)), 0, None) / (e - i); dy = np.clip(np.maximum(e - y, y - (h - e)), 0, None) / (e - i)
    return Image.fromarray((((dx ** 2.6 + dy ** 2.6) <= 1) * 255).astype("uint8")).resize(size, Image.BOX)
def widget(name, size):
    x, y, w, h = BOX[size]; im = cut(load(name), (x, y, x + w, y + h)); return im, corner(im.size)
def clean(name):
    """The whole screen, with the wallpaper from the empty page over the test tool's own icon (row 5, column 4)."""
    im, empty = load(name), load("empty-" + name.rsplit("-", 1)[1])
    box = [round(v * K) for v in (283, 484, 402, 590)]; m = Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
    ImageDraw.Draw(m).rectangle([12, 12, m.width, m.height - 12], fill=255); im.paste(empty.crop(box), box[:2], m.filter(ImageFilter.GaussianBlur(4))); return im
words = Image.open(os.path.join(run, "labels.png")).convert("RGB"); numbers = Image.open(os.path.join(run, "numbers.png")).convert("RGB")
ROWS = ["s41", "s82", "closed-today", "delayed", "no-school", "old", "waiting", "s9", "s2", "closed-tomorrow", "long-name", "tinted", "clear", "dark", "light", "small", "medium", "large"]
def say(key, white=False):
    i = ROWS.index(key); im = words.crop((0, (60 + 36 * i) * K, 402 * K, (96 + 36 * i) * K)); g = im.convert("L"); b = Image.eval(g, lambda v: 255 - v).getbbox(); g = g.crop(b)
    return Image.composite(Image.new("RGB", g.size, "white" if white else "black"), Image.new("RGB", g.size, "black"), Image.eval(g, lambda v: 255 - v)), Image.eval(g, lambda v: 255 - v)

def digit(c):
    d = numbers.crop((141 * K, (70 + c * 120) * K, 261 * K, (190 + c * 120) * K)); return d.crop(Image.eval(d.convert("L"), lambda v: 255 - v).getbbox())

# One widget and its neighbors.
for way in WAYS:
    for state, short, look in (("s41", "41", "dark"), ("closed-today", "closed", "light")):
        for size, box in (("medium", (8, 74, 394, 282)), ("small", (8, 274, 394, 484))):
            cut(load(f"{way}-{state}-{look}"), box).save(os.path.join(out, f"{way}-{size}-{short}.png"))
        for other in ("dark", "light"):
            if os.path.exists(os.path.join(real, f"{way}-{state}-{other}.png")): clean(f"{way}-{state}-{other}").save(os.path.join(out, "more", f"phone-{way}-{short}-{other}.png"))

# The three side by side.
def grid(rows, to, wide=3000, nums=False, labels=None):
    W, H, M, GAP, IN, NUM, L = 386, 410, 26, 26, 14, 84 if nums else 0, 0 if not labels else 110
    sheet = Image.new("RGB", ((2 * M + L + len(rows[0]) * W + (len(rows[0]) - 1) * GAP) * K, (2 * M + len(rows) * H + (len(rows) - 1) * IN + NUM) * K), "white")
    for r, row in enumerate(rows):
        y = M + r * (H + IN)
        for c, n in enumerate(row):
            im = cut(load(n), (8, 74, 394, 484)); sheet.paste(im, ((M + L + c * (W + GAP)) * K, y * K), rounded(im, 34))
        if labels: t, m = say(labels[r]); sheet.paste(t, (M * K, round((y + H / 2) * K - t.height / 2)), m)
    if nums:
        for c in range(len(rows[0])):
            d = digit(c); sheet.paste(d, (round((M + c * (W + GAP) + W / 2) * K - d.width / 2), round((M + len(rows) * (H + IN) - IN + 20) * K)))
    sheet = sheet.resize((wide, round(wide * sheet.height / sheet.width)), Image.LANCZOS); sheet.save(os.path.join(out, to)); print(to, sheet.size)
grid([[f"{w}-s41-dark" for w in WAYS], [f"{w}-closed-today-light" for w in WAYS]], "sheet.png", nums=True)
grid([[f"{w}-{s}-{look}" for w in WAYS] for look in ("tinted", "clear") for s in ("s41", "closed-today")], "tinted-clear.png", labels=["tinted", "tinted", "clear", "clear"])

# The picture to send: evening above, the closed morning below, a number under each; and one large picture for each.
CUT = (13, 78, 389, 480)
def pair(names, box=CUT, gap=10):
    parts = [cut(load(n), box) for n in names]; w, h = parts[0].size; im = Image.new("RGB", (w * len(parts) + gap * K * (len(parts) - 1), h), "white")
    for i, p in enumerate(parts): im.paste(p, (i * (w + gap * K), 0), rounded(p, 30))
    return im
if os.path.exists(os.path.join(run, "numbers.png")):
    W, H, M, G, N = (CUT[2] - CUT[0]) * K, (CUT[3] - CUT[1]) * K, 14 * K, 10 * K, 92 * K
    sheet = Image.new("RGB", (2 * M + 3 * W + 2 * G, 2 * M + 2 * H + G + N - M), "white")
    for c, w in enumerate(WAYS):
        x = M + c * (W + G)
        for r, n in enumerate((f"{w}-s41-dark", f"{w}-closed-today-light")): p = cut(load(n), CUT); sheet.paste(p, (x, M + r * (H + G)), rounded(p, 30))
        d = digit(c); sheet.paste(d, (x + (W - d.width) // 2, M + 2 * H + G + (N - d.height) // 2))
        pair([f"{w}-s41-dark", f"{w}-closed-today-light"]).save(os.path.join(out, f"final-{c + 1}.png"))
    sheet = sheet.resize((2700, round(2700 * sheet.height / sheet.width)), Image.LANCZOS); sheet.save(os.path.join(out, "final.png")); print("final.png", sheet.size)
    big = [f"large-{s}-light" for s in ("s41", "closed-today")]
    if all(os.path.exists(os.path.join(real, n + ".png")) for n in big): pair(big, (13, 78, 389, 484)).save(os.path.join(out, "final-1-large.png"))

# Every state.
have = [s for s in ROWS[:11] if all(os.path.exists(os.path.join(real, f"{w}-{s}-light.png")) for w in WAYS)]
sw, mw, h, gap, big, top, left = 164.33, 349.67, 164.33, 14, 46, 60, 40
W = left * 2 + 3 * (sw + gap + mw) + 2 * big; step = h + 42; H = top + len(have) * step + 72
sheet = Image.new("RGB", (round(W * K), round(H * K)), (58, 84, 128))
for r, s in enumerate(have):
    y = top + r * step; t, m = say(s, True); sheet.paste(t, (round(left * K), round((y - 9) * K - t.height)), m)
    for c, w in enumerate(WAYS):
        x = left + c * (sw + gap + mw + big)
        for size, dx in (("small", 0), ("medium", sw + gap)): im, m = widget(f"{w}-{s}-light", size); sheet.paste(im, (round((x + dx) * K), round(y * K)), m)
for c in range(3):
    d = Image.eval(digit(c).convert("L"), lambda v: 255 - v)
    sheet.paste(Image.new("RGB", d.size, "white"), (round((left + c * (sw + gap + mw + big) + (sw + gap + mw) / 2) * K - d.width / 2), round((top + len(have) * step - 22) * K)), d)
sheet = sheet.resize((2600, round(2600 * sheet.height / sheet.width)), Image.LANCZOS); sheet.save(os.path.join(out, "states.png")); print("states.png", sheet.size)
for s in ("s41", "closed-today", "s82"):
    n = f"large-{s}-light"
    if os.path.exists(os.path.join(real, n + ".png")): shutil.copy(os.path.join(real, n + ".png"), os.path.join(out, "more", f"phone-night-large-{s}.png"))
