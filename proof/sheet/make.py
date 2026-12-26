"""One sheet of the joined app: app-join-sheet.png, out of the pictures the other jobs of this branch kept (proof/README.md).

make.py <folder with every artifact in a folder of its own> <out.png>
"""
import glob
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT, OUT = sys.argv[1], sys.argv[2]
WIDE, EDGE, GAP = 4200, 70, 34
INK, GRAY, GROUND = (20, 26, 34), (92, 102, 116), (232, 236, 241)

# A row: its title, how high its pictures are, and each picture's label and where it is.
ROWS = eval(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "rows.txt"), encoding="utf-8").read())


def font(size, heavy=False):
    for path in (*glob.glob("/usr/share/fonts/**/Inter-%s.?tf" % ("Bold" if heavy else "Medium"), recursive=True),
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf" % ("-Bold" if heavy else "")):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    raise SystemExit("no font")


def picture(where, high):
    """The picture at a path, or a part of it: "path#left,top,right,bottom" in shares of its size, "path@90" turned."""
    path, _, part = where.partition("#")
    path, _, turn = path.partition("@")
    found = sorted(glob.glob(os.path.join(ROOT, "**", path), recursive=True))
    if not found:
        raise SystemExit("no picture: " + path)
    shown = Image.open(found[0]).convert("RGB")
    if turn:
        shown = shown.rotate(int(turn), expand=True)
    if part:
        at = [float(value) for value in part.split(",")]
        shown = shown.crop((round(at[0] * shown.width), round(at[1] * shown.height), round(at[2] * shown.width), round(at[3] * shown.height)))
    return shown.resize((round(shown.width * high / shown.height), high), Image.LANCZOS)


def lines(row):
    """The row's pictures, broken where the sheet ends."""
    held, left = [[]], EDGE
    for label, where in row["pictures"]:
        shown = picture(where, row["high"])
        if held[-1] and left + shown.width > WIDE - EDGE:
            held.append([])
            left = EDGE
        held[-1].append((left, label, shown))
        left += shown.width + GAP
    return held


top, placed = EDGE, []
for row in ROWS:
    placed.append((EDGE, top, row["title"], font(46, True), INK))
    top += 84
    for line in lines(row):
        for left, label, shown in line:
            small = font(25)
            while small.getlength(label) > shown.width and small.size > 15:
                small = font(small.size - 1)
            placed.append((left, top, label, small, GRAY))
            placed.append((left, top + 40, shown))
        top += row["high"] + 40 + GAP
    top += 30
sheet = Image.new("RGB", (WIDE, top + EDGE - 60), GROUND)
draw = ImageDraw.Draw(sheet)
for item in placed:
    if len(item) == 3:
        sheet.paste(item[2], item[:2])
    else:
        draw.text(item[:2], item[2], font=item[3], fill=item[4])
sheet.save(OUT, optimize=True)
print(OUT, sheet.size, os.path.getsize(OUT))
