"""The sheet with the choices: for each one the evening before (41%) over the morning it is closed, both cut
from its full phone screens, and a plain number under it. usage: choices.py <out.png> <numbers.png> <evening.png> <morning.png> ... (two for each)"""
import sys
from PIL import Image, ImageDraw
out, numbers, *files = sys.argv[1:]
K, INK = 3, (0, 0, 0)
W, M, GAP, IN, NUM = 386, 26, 30, 12, 118  # points
pairs = [files[i:i + 2] for i in range(0, len(files), 2)]
nums = Image.open(numbers).convert("RGB")
def cut(f, box, r=34):
    im = Image.open(f).convert("RGB").crop([round(v * K) for v in box])
    m = Image.new("L", (im.width * 2, im.height * 2), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), r * K * 2, fill=255)
    return im, m.resize(im.size, Image.LANCZOS)
rows = [pairs[i:i + 2] for i in range(0, len(pairs), 2)]
BOX = {"lock": (8, 72, 394, 352), "home": (8, 74, 394, 484)}
def kind(row): return "lock" if "phone-1-" in row[0][0] or "phone-2-" in row[0][0] or "lock" in row[0][0] else "home"
hs = [BOX[kind(r)][3] - BOX[kind(r)][1] for r in rows]
size = (2 * W + GAP + 2 * M, M + sum(2 * h + IN + NUM for h in hs) + 6)
sheet = Image.new("RGB", (size[0] * K, size[1] * K), "white"); y = M; n = 0
for row, h in zip(rows, hs):
    for c, pair in enumerate(row):
        n += 1; x = M + c * (W + GAP)
        for i, f in enumerate(pair):
            im, m = cut(f, BOX[kind(row)]); sheet.paste(im, (x * K, (y + i * (h + IN)) * K), m)
        top = 70 + (n - 1) * 120
        d = nums.crop((141 * K, top * K, 261 * K, (top + 120) * K)).resize((112 * K, 112 * K), Image.LANCZOS)
        sheet.paste(d, (round((x + W / 2 - 56) * K), (y + 2 * h + IN + 2) * K))
    y += 2 * h + IN + NUM
sheet = sheet.resize((1600, round(1600 * sheet.height / sheet.width)), Image.LANCZOS); sheet.save(out); print(sheet.size)
