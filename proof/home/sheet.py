"""One sheet of every state: the page with the small one, and the page with the large and the medium one beside it."""
import glob, os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
names = sorted(os.path.basename(path)[:-4] for path in glob.glob(os.path.join(OUT, "[0-9][0-9]-*.png")) if not path.endswith("-large.png"))
if not names:
    sys.exit("no pictures")
WIDE, HIGH, GAP, HEAD, ACROSS = 402, 620, 16, 34, 3
rows = -(-len(names) // ACROSS)
sheet = Image.new("RGB", (ACROSS * (2 * WIDE + 2 * GAP) + GAP, rows * (HIGH + HEAD + GAP) + GAP), "white")
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(22)
for at, name in enumerate(names):
    left, top = GAP + (at % ACROSS) * (2 * WIDE + 2 * GAP), GAP + (at // ACROSS) * (HIGH + HEAD + GAP)
    draw.text((left, top), name, fill="black", font=font)
    for beside, one in enumerate((name, name + "-large")):
        path = os.path.join(OUT, one + ".png")
        if os.path.exists(path):
            page = Image.open(path).convert("RGB")
            page = page.resize((WIDE, round(page.height * WIDE / page.width)), Image.LANCZOS)
            sheet.paste(page.crop((0, 74, WIDE, 74 + HIGH)), (left + beside * WIDE, top + HEAD))
sheet.save(os.path.join(OUT, "home-screen-sheet.png"))
