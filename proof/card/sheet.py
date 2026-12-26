"""The sheets of the live card: live-text-sheet.png, the same sent card at three moments, from Messages' own screen; and
live-text-states.png, every face at the size a bubble asks for and at the largest text; and live-text-movement.png, how the light
moves, from the film."""
import glob, io, os, sys
from PIL import Image, ImageChops, ImageCms, ImageDraw, ImageFont, ImageStat

OUT = sys.argv[1]


def font(size, heavy=False):
    for path in ("/System/Library/Fonts/SFNS.ttf", "/usr/share/fonts/opentype/inter/Inter-%s.otf" % ("SemiBold" if heavy else "Medium")):
        if os.path.exists(path):
            made = ImageFont.truetype(path, size)
            try:
                made.set_variation_by_axes([100, 28, 400, 650 if heavy else 500][: len(made.get_variation_axes())])
            except Exception:
                pass
            return made
    return ImageFont.load_default(size)


def plain(path):
    """In the colors of any screen: a phone's own pictures are in wider ones."""
    picture = Image.open(path)
    held = picture.info.get("icc_profile")
    if held:
        picture = ImageCms.profileToProfile(picture.convert("RGB"), ImageCms.ImageCmsProfile(io.BytesIO(held)), ImageCms.createProfile("sRGB"))
    return picture.convert("RGB")


def moves():
    """How the light moves, from the film: only the card, and only where something changes."""
    found = [Image.open(path).convert("RGB") for path in sorted(glob.glob(os.path.join(OUT, "gallery", "move-*.png")))]
    if not found:
        return
    wide, high = found[0].size
    cut = (round(wide * 0.168), round(high * 0.328), round(wide * 0.832), round(high * 0.672))
    kept, last = [], None
    for picture in found:
        card = picture.crop(cut).resize((360, round(360 * (cut[3] - cut[1]) / (cut[2] - cut[0]))), Image.LANCZOS)
        # Only pictures with the card in them: its hill is lighter than the sky over it, on a white screen.
        if sum(card.getpixel((180, 40))) > 600 or min(card.getpixel((3, 3))) < 250:
            continue
        if last is None or sum(ImageStat.Stat(ImageChops.difference(last, card)).mean) > 1.2:
            kept.append(card)
        last = card
    across = 8
    down = -(-len(kept) // across)
    sheet = Image.new("RGB", (across * 372 + 12, down * (kept[0].height + 12) + 12), (255, 255, 255))
    for at, card in enumerate(kept):
        sheet.paste(card, (12 + at % across * 372, 12 + at // across * (card.height + 12)))
    sheet.save(os.path.join(OUT, "live-text-movement.png"))


def rounded(picture, radius):
    mask = Image.new("L", (picture.width * 2, picture.height * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, mask.width - 1, mask.height - 1), radius * 2, fill=255)
    return mask.resize(picture.size, Image.LANCZOS)


def put(sheet, picture, at, radius):
    sheet.paste(picture, at, rounded(picture, radius))


def three():
    found = [os.path.join(OUT, "phone", name + ".png") for name in ("text-04-41", "text-13-later-that-night", "text-14-in-the-morning")]
    if not all(os.path.exists(path) for path in found):
        return
    pages = [Image.open(path).convert("RGB") for path in found]
    wide, high = pages[0].size
    # The chat from its first bubble to the word under the card, as it stands on the phone.
    cut = (0, round(high * 0.02), wide, round(high * 0.645))
    gap, head = 90, 150
    sheet = Image.new("RGB", (3 * wide + 4 * gap, cut[3] - cut[1] + head + gap), (28, 33, 54))
    draw = ImageDraw.Draw(sheet)
    for at, (page, words) in enumerate(zip(pages, ("Sent once", "Later that night", "In the morning"))):
        left = gap + at * (wide + gap)
        draw.text((left + wide / 2, head / 2 + 8), words, fill=(236, 242, 250), font=font(64, True), anchor="mm")
        put(sheet, page.crop(cut), (left, head), 96)
    sheet.save(os.path.join(OUT, "live-text-sheet.png"))


def states():
    faces = sorted(glob.glob(os.path.join(OUT, "gallery", "face-1-standard-*.png")))
    if not faces:
        return
    rows = [(faces[at:at + 6], 1.0) for at in range(0, len(faces), 6)]
    large = sorted(glob.glob(os.path.join(OUT, "gallery", "face-4-ax5-*.png")))
    rows += [(large[at:at + 6], 0.74) for at in range(0, len(large), 6)]
    low = sorted(glob.glob(os.path.join(OUT, "gallery", "low-*.png")))
    rows += [(low[at:at + 6], 1.0) for at in range(0, len(low), 6)]
    gap, head, wide = 48, 60, 720
    made = []
    for paths, scale in rows:
        pictures = [plain(path) for path in paths]
        pictures = [picture.resize((round(picture.width * wide / picture.width), round(picture.height * wide / picture.width)), Image.LANCZOS) for picture in pictures]
        made.append((paths, pictures, max(picture.height for picture in pictures)))
    sheet = Image.new("RGB", (6 * (wide + gap) + gap, sum(high + head + gap for _, _, high in made) + gap), (236, 239, 243))
    draw = ImageDraw.Draw(sheet)
    top = gap
    for paths, pictures, high in made:
        for at, (path, picture) in enumerate(zip(paths, pictures)):
            left = gap + at * (wide + gap)
            name = os.path.basename(path)[:-4].replace("face-1-standard-", "").replace("face-4-ax5-", "largest text ").replace("-", " ")
            draw.text((left + 8, top), name, fill=(40, 48, 60), font=font(34))
            put(sheet, picture, (left, top + head), 54)
        top += high + head + gap
    sheet.resize((sheet.width // 2, sheet.height // 2), Image.LANCZOS).save(os.path.join(OUT, "live-text-states.png"))


three()
states()
moves()
