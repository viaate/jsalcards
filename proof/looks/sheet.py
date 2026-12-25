"""The two sheets: every state of the two new looks (looks-states.png), and the one picture of all three looks on the Home Screen,
a chance in the evening and a closing in the morning, with the editor that changes the look (looks-screen-sheet.png)."""
import glob, json, os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
FRAMES = {name: frames for path in glob.glob(os.path.join(OUT, "frames-*.json")) for name, frames in json.load(open(path)).items()}
WORDS = {"hill": "Snow hill", "beams": "Light beams", "night": "Night map"}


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
        if shown is None or state.startswith("ipad") or state.startswith("after"):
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
    columns = [(look, size) for look in ("hill", "beams") for size in ("small", "medium", "large")]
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
    sheet.save(os.path.join(OUT, "looks-states.png"), optimize=True)


def rounded(shown, radius):
    mask = Image.new("L", (shown.width * 2, shown.height * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, mask.width - 1, mask.height - 1), radius * 2, fill=255)
    made = shown.convert("RGBA")
    made.putalpha(mask.resize(shown.size, Image.LANCZOS))
    return made


def owner():
    screens = [("A chance, in the evening", "03-chance-41-p2"), ("Closed, in the morning", "09-closed-today-p2"), ("Pick a look", "editor-beams-to-night-look")]
    shown = [(words, page(name)) for words, name in screens]
    if any(one is None for _, one in shown):
        print("not every picture for the one sheet is there:", [name for (_, name), (_, one) in zip(screens, shown) if one is None])
    shown = [(words, one) for words, one in shown if one is not None]
    if not shown:
        return
    wide, gap, head = 700, 90, 190
    high = round(shown[0][1].height * wide / shown[0][1].width)
    sheet = Image.new("RGB", (len(shown) * (wide + gap) + gap, high + head + gap), (9, 13, 19))
    draw = ImageDraw.Draw(sheet)
    for at, (words, one) in enumerate(shown):
        left = gap + at * (wide + gap)
        draw.text((left + wide / 2, head / 2 + 14), words, fill=(236, 241, 247), font=font(50, True), anchor="mm")
        screen = rounded(one.resize((wide, high), Image.LANCZOS), 100)
        draw.rounded_rectangle((left - 10, head - 10, left + wide + 9, head + high + 9), 110, fill=(43, 49, 58))
        sheet.paste(screen, (left, head), screen)
    sheet.save(os.path.join(OUT, "looks-screen-sheet.png"), optimize=True)


made = states()
if made:
    every(made)
owner()
