"""Puts the pictures of the cells side by side into one sheet. usage: sheet.py <folder> <out.png>
The words on the sheet are in the pictures already (Apple's font), so nothing is lettered here."""
import json, os, sys
from PIL import Image, ImageDraw
folder, out = sys.argv[1:3]
K = 3
cols = [["cells-1-small-0"], ["cells-2-small-0"], ["cells-3-small-0"], ["cells-7-small-0"], ["cells-4-small-0"], ["cells-4-wide-0"], ["cells-4-wide-1"],
        ["cells-5-small-0"], ["cells-5-wide-0"], ["cells-5-wide-1"], ["cells-6-small-0"], ["cells-6-wide-0"], ["cells-6-wide-1"]]
shots = []
for (n,) in cols:
    im = Image.open(os.path.join(folder, n + ".png")).convert("RGB"); cells = json.load(open(os.path.join(folder, n + ".json")))["cells"]
    # From under the island on.
    bottom = max(c["y"] + c["h"] for c in cells) + 34
    shots.append(im.crop((0, 52 * K, im.width, min(im.height, int(bottom * K)))))
per, gap = 5, 48
rows = [shots[i:i + per] for i in range(0, len(shots), per)]
W = max(sum(s.width for s in r) + gap * (len(r) + 1) for r in rows); H = sum(max(s.height for s in r) for r in rows) + gap * (len(rows) + 1)
sheet = Image.new("RGB", (W, H), "white"); y = gap
for r in rows:
    x = gap
    for s in r:
        m = Image.new("L", s.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, s.width - 1, s.height - 1), 90, fill=255)
        sheet.paste(s, (x, y), m); x += s.width + gap
    y += max(s.height for s in r) + gap
sheet = sheet.resize((W * 2 // 3, H * 2 // 3), Image.LANCZOS); sheet.save(out); print(sheet.size)
