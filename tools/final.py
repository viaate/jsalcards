"""Makes the delivered pictures. usage: final.py <run folder> <out folder> <earlier run folder>
The earlier run has the only picture of the real Lock Screen, and of the color look small alone in clear and tinted.
The simulator's Home Screen holds the test tool's own icon (Probe-Runner): its place is filled with the same
wallpaper from the picture taken before any widget stood there. Nothing else is touched."""
import os, shutil, subprocess, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter
run, out, before = sys.argv[1:4]; real = os.path.join(run, "real"); K = 3
os.makedirs(os.path.join(out, "more"), exist_ok=True)
empty = Image.open(os.path.join(real, "empty.png")).convert("RGB")
def clean(name, row, to):
    """row: the row of icons the tool's icon stands in, counted from 0"""
    im = Image.open(os.path.join(real, name)).convert("RGB")
    box = [round(v * K) for v in (287, 88 + row * 100.33 - 3, 392, 88 + row * 100.33 + 96)]
    # The wallpaper has to be the same all round the patch, or it would show.
    ring = [box[0] - 4, box[1] - 4, box[2] + 4, box[3] + 4]
    d = ImageChops.difference(im.crop(ring), empty.crop(ring)).convert("L"); w, h = d.size
    edge = max(d.crop(b).getextrema()[1] for b in ((0, 0, w, 4), (0, h - 4, w, h), (0, 0, 4, h), (w - 4, 0, w, h)))
    print(name, "seam", edge); 
    # A soft edge, so that a difference of a few steps of 255 draws no line.
    wide = [box[0] - 9, box[1] - 9, im.width, box[3] + 60]
    mask = Image.new("L", (wide[2] - wide[0], wide[3] - wide[1]), 0)
    ImageDraw.Draw(mask).rectangle([9, 9, mask.width, mask.height - 30], fill=255)
    big = Image.new("L", (mask.width + 60, mask.height), 0); big.paste(mask, (0, 0)); big.paste(mask.crop((mask.width - 1, 0, mask.width, mask.height)).resize((60, mask.height)), (mask.width, 0))
    im.paste(empty.crop(wide), wide[:2], big.filter(ImageFilter.GaussianBlur(5)).crop((0, 0, mask.width, mask.height))); im.save(os.path.join(out, to))
clean("ring-s41.png", 4, "home-1.png"); clean("ring-closed.png", 4, "more/home-1-closed.png")
clean("color-s41.png", 2, "home-2.png"); clean("color-closed.png", 2, "more/home-2-closed.png"); clean("color-delayed.png", 2, "more/home-2-delayed.png")
for a, b in {"phone-1-s41-dark": "lock-1", "phone-2-s41-dark": "lock-2", "phone-1-closed-today-dark": "more/lock-1-closed", "phone-2-closed-today-dark": "more/lock-2-closed",
             "phone-1-s41-light": "more/lock-1-light", "phone-2-s41-light": "more/lock-2-light", "phone-4-s41-dark": "more/home-1-dark-mode-drawn", "real/lock-real": "more/real-lock-screen", "real/lock-dimmed": "more/real-lock-screen-dimmed",
             "real/looks-ring-Clear": "more/home-1-clear", "real/looks-ring-Tinted": "more/home-1-tinted", "real/looks-color-Clear": "more/home-2-clear", "real/looks-color-Tinted": "more/home-2-tinted"}.items():
    shutil.copy(os.path.join(before if "lock" in b and a.startswith("real") or "looks-color" in a else run, a + ".png"), os.path.join(out, b + ".png"))
o = lambda n: os.path.join(out, n + ".png")
here = os.path.dirname(os.path.abspath(__file__))
subprocess.run([sys.executable, os.path.join(here, "choices.py"), o("choices"), os.path.join(run, "numbers.png"), o("lock-1"), o("more/lock-1-closed"), o("lock-2"), o("more/lock-2-closed"),
                o("home-1"), o("more/home-1-closed"), o("home-2"), o("more/home-2-closed")], check=True)
subprocess.run([sys.executable, os.path.join(here, "sheet.py"), run, o("more/states")], check=True)
