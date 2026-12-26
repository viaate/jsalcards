"""One sheet of every moment of a job, each look in each size, cut from the Home Screen's pages: looks-states.png."""
import glob, json, os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
FRAMES = {name: frames for path in glob.glob(os.path.join(OUT, "frames-*.json")) for name, frames in json.load(open(path)).items()}


def font(size, heavy=False):
    for path in ("/System/Library/Fonts/SFNS.ttf", *glob.glob("/usr/share/fonts/**/Inter%s.?tf" % ("-Bold" if heavy else "-Medium"), recursive=True), "/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf" % ("-Bold" if heavy else "")):
        if os.path.exists(path):
            made = ImageFont.truetype(path, size)
            try:
                made.set_variation_by_axes([100, 28, 400, 700 if heavy else 500][: len(made.get_variation_axes())])
            except Exception:
                pass
            return made
    return ImageFont.load_default(size)


def page(name):
    path = os.path.join(OUT, name + ".png")
    return Image.open(path).convert("RGB") if os.path.exists(path) else None


def kind(frame):
    return "small" if frame["w"] < 250 else "medium" if frame["h"] < 250 else "large"


def states():
    """Each state's widgets, cut from the pages they stood on: {state: {(look, size): picture}}."""
    all_states = {}
    for name, frames in sorted(FRAMES.items()):
        state = name.rsplit("-p", 1)[0]
        shown = page(name)
        if shown is None:
            continue
        dots = 3
        for frame in frames:
            box = [round(value * dots) for value in (frame["x"] - 8, frame["y"] - 8, frame["x"] + frame["w"] + 8, frame["y"] + frame["h"] + 8)]
            all_states.setdefault(state, {})[(frame["look"], kind(frame))] = shown.crop(box)
    return all_states


def every(all_states):
    wide = {"small": 180, "medium": 380, "large": 380}
    names = [name for name in all_states if "changed" not in name]
    gap, head = 18, 40
    columns = [(look, size) for look in ("night", "hill", "beams") for size in ("small", "medium", "large")]
    width = sum(wide[size] + gap for _, size in columns) + gap
    rows = [(name, 400) for name in names]
    sheet = Image.new("RGB", (width * 2, sum(high + head + gap for _, high in rows) * 2 + gap * 2), (236, 239, 243))
    draw = ImageDraw.Draw(sheet)
    top = gap
    for name, high in rows:
        draw.text((gap * 2, top * 2), name, fill=(20, 26, 34), font=font(44, True))
        left = gap
        for column in columns:
            shown = all_states[name].get(column)
            if shown is not None:
                size = (wide[column[1]] * 2, round(shown.height * wide[column[1]] * 2 / shown.width))
                sheet.paste(shown.resize(size, Image.LANCZOS), (left * 2, (top + head) * 2))
            left += wide[column[1]] + gap
        top += high + head + gap
    sheet.resize((sheet.width * 3 // 5, sheet.height * 3 // 5), Image.LANCZOS).save(os.path.join(OUT, "looks-states.png"), optimize=True)


made = states()
if made:
    every(made)
