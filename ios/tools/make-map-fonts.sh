#!/bin/bash
# make-map-fonts.sh: the map's letter shapes for place names (M3 part 1, SPEC r6 2.3), made
# from the site's own font files.
#
#   bash ios/tools/make-map-fonts.sh           write the fonts and their advances
#   bash ios/tools/make-map-fonts.sh --check   write nothing; make them again and compare
#
# The site's map draws its labels in Geist (web/src/map/basemap/fonts.ts): the variable files
# geist-latin-wght-normal.woff2 and geist-latin-ext-wght-normal.woff2 of
# @fontsource-variable/geist, at the version and integrity web/package-lock.json names. The
# style asks for two weights, "Geist Map Regular" and "Geist Map Medium", and the native
# engine cannot pick a weight inside a variable file, so this makes two static fonts, weight
# 400 and weight 500, each the Latin and Latin Extended files merged (the Latin file first:
# the site adds the Latin face last, so the browser looks in it first where the two overlap),
# with each font's family names (name IDs 1, 4, 6 and 16) rewritten to the style's names:
#
#   ios/SnowlightKit/Sources/SnowlightKit/Map/Fonts/GeistMap-Regular.ttf   weight 400
#   ios/SnowlightKit/Sources/SnowlightKit/Map/Fonts/GeistMap-Medium.ttf    weight 500
#   ios/SnowlightKit/Sources/SnowlightKit/Map/Fonts/OFL.txt                the license, byte
#                                                       for byte the site's web/public/fonts/geist-OFL.txt
#   ios/tools/map-font-advances.json   the font-faces ranges (the package's own unicode.json:
#                                      its latin-ext entry with U+0020 before it, then its
#                                      latin entry, as fonts.ts builds them, each single code
#                                      point written two-ended, U+0131-0131, since the
#                                      engine's parser keeps only entries with a '-'), and each
#                                      character's advance in Geist Map Medium over those
#                                      ranges, in font units, with the font's unitsPerEm
#                                      (export-style.mjs measures the home cut with them)
#
# It fetches the package tarball from the npm registry and refuses it unless its hash is the
# lock's integrity, and makes the fonts with fontTools 4.68.0 and brotli 1.2.1 from PyPI,
# pinned, in a virtual environment under /dev/shm (CI: under $RUNNER_TEMP), with
# SOURCE_DATE_EPOCH=0 so the bytes repeat. --check compares bytes with the committed files,
# so a new font release in the site's lock with no new fonts here fails. Both fonts together
# stay within 400,000 bytes.
#
# Exit codes: 0 everything matches (or was written); 1 a file differs, or the fonts are over
# their budget; 2 the tarball, the packages or the fonts could not be fetched or made;
# 3 the arguments are wrong. Run by ios/tools/map-check.sh on iOS core (a failure) and the
# iOS words watch (a warning).
set -euo pipefail

FONTTOOLS_VERSION=4.68.0
BROTLI_VERSION=1.2.1
PACKAGE=@fontsource-variable/geist
BUDGET=400000

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
FONTS="$REPO/ios/SnowlightKit/Sources/SnowlightKit/Map/Fonts"
ADVANCES="$HERE/map-font-advances.json"
LOCK="$REPO/web/package-lock.json"
SITE_OFL="$REPO/web/public/fonts/geist-OFL.txt"
PYTHON=${PYTHON:-python3}

checking=0
case "${1:-}" in
  "") ;;
  --check) checking=1 ;;
  *) echo "usage: bash ios/tools/make-map-fonts.sh [--check]"; exit 3 ;;
esac
[ "$#" -le 1 ] || { echo "usage: bash ios/tools/make-map-fonts.sh [--check]"; exit 3; }

started=$(date +%s)
WORK=$(mktemp -d "${RUNNER_TEMP:-/dev/shm}/map-fonts.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
# The downloads, the scripts and what is made each in their own folder.
mkdir -p "$WORK/download" "$WORK/package" "$WORK/script" "$WORK/made"

cannot() {
  echo "make-map-fonts: $1"
  exit 2
}

# The package's tarball and integrity, as the site's lock names them.
read -r resolved integrity version < <("$PYTHON" -I -c '
import json, sys
entry = json.load(open(sys.argv[1], encoding="utf-8"))["packages"].get("node_modules/" + sys.argv[2], {})
print(entry.get("resolved", ""), entry.get("integrity", ""), entry.get("version", ""))
' "$LOCK" "$PACKAGE") || true
[ -n "${resolved:-}" ] && [ -n "${integrity:-}" ] || cannot "web/package-lock.json names no $PACKAGE with a tarball and an integrity"

curl -sSfL --retry 3 -o "$WORK/download/package.tgz" "$resolved" || cannot "could not fetch $resolved"
actual=$("$PYTHON" -I -c '
import base64, hashlib, sys
algorithm = sys.argv[2].split("-", 1)[0]
print(algorithm + "-" + base64.b64encode(hashlib.new(algorithm, open(sys.argv[1], "rb").read()).digest()).decode())
' "$WORK/download/package.tgz" "$integrity")
if [ "$actual" != "$integrity" ]; then
  cannot "the $PACKAGE tarball's hash is $actual, not the lock's $integrity"
fi
tar -xzf "$WORK/download/package.tgz" -C "$WORK/package" \
  package/unicode.json package/files/geist-latin-wght-normal.woff2 package/files/geist-latin-ext-wght-normal.woff2 \
  || cannot "the $PACKAGE tarball does not hold unicode.json and the two Latin files"
echo "the site's fonts: $PACKAGE $version (the lock's integrity checked):" \
  "geist-latin-wght-normal.woff2 $(wc -c < "$WORK/package/package/files/geist-latin-wght-normal.woff2") bytes," \
  "geist-latin-ext-wght-normal.woff2 $(wc -c < "$WORK/package/package/files/geist-latin-ext-wght-normal.woff2") bytes"

"$PYTHON" -m venv "$WORK/venv" || cannot "could not make a virtual environment with $PYTHON"
"$WORK/venv/bin/python" -I -m pip install --quiet --disable-pip-version-check --no-deps --only-binary :all: \
  "fonttools==$FONTTOOLS_VERSION" "brotli==$BROTLI_VERSION" || cannot "could not install fonttools $FONTTOOLS_VERSION and brotli $BROTLI_VERSION"

cat > "$WORK/script/make.py" <<'PY'
# The two static fonts and their advances (make-map-fonts.sh). Arguments: the unpacked
# package, the folder to write into.
import json
import re
import sys

import fontTools
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

package, made = sys.argv[1], sys.argv[2]
print(f"fontTools {fontTools.version}, Python {sys.version.split()[0]}")

# The font-faces ranges: fonts.ts's two lists, in its order, each single code point two-ended.
with open(f"{package}/unicode.json", encoding="utf-8") as file:
    unicode = json.load(file)
entries = ",".join([f"U+0020,{unicode['latin-ext']}", unicode["latin"]]).split(",")
ranges = []
for entry in entries:
    if re.fullmatch(r"U\+[0-9A-F]{4,6}(-[0-9A-F]{4,6})?", entry) is None:
        sys.exit(f"unicode.json holds an entry that is not a code point or a range: {entry!r}")
    ranges.append(entry if "-" in entry else f"{entry}-{entry[2:]}")
singles = [entry for entry in entries if "-" not in entry]
print(f"font-faces ranges: {len(ranges)} entries, {len(singles)} single code points written two-ended")

FAMILY_NAME_IDS = (1, 4, 6, 16)
for weight, family, name in ((400, "Geist Map Regular", "GeistMap-Regular.ttf"), (500, "Geist Map Medium", "GeistMap-Medium.ttf")):
    parts = []
    for source in ("geist-latin-wght-normal.woff2", "geist-latin-ext-wght-normal.woff2"):
        font = TTFont(f"{package}/files/{source}")
        font.flavor = None
        static = instantiateVariableFont(font, {"wght": weight})
        part = f"{made}/{source}-{weight}.ttf"
        static.save(part)
        parts.append(part)
    merged = Merger().merge(parts)
    names = merged["name"]
    for name_id in FAMILY_NAME_IDS:
        records = [record for record in names.names if record.nameID == name_id]
        if records:
            for record in records:
                record.string = family
        else:
            names.setName(family, name_id, 3, 1, 0x409)
    merged.save(f"{made}/{name}")
    print(f"{name}: weight {weight}, family {family!r}, {len(merged.getGlyphOrder())} glyphs")

medium = TTFont(f"{made}/GeistMap-Medium.ttf")
cmap = medium.getBestCmap()
metrics = medium["hmtx"]
points = set()
for entry in ranges:
    low, high = (int(end, 16) for end in entry[2:].split("-"))
    points.update(range(low, high + 1))
advances = [[point, metrics[cmap[point]][0]] for point in sorted(points) if point in cmap]
table = {
    "font": "GeistMap-Medium.ttf",
    "unitsPerEm": medium["head"].unitsPerEm,
    "ranges": ranges,
    "advances": advances,
}
with open(f"{made}/map-font-advances.json", "w", encoding="utf-8", newline="\n") as file:
    file.write(json.dumps(table, separators=(",", ":")) + "\n")
print(f"advances: {len(advances)} characters of Geist Map Medium over the ranges, unitsPerEm {table['unitsPerEm']}")
PY

(cd "$WORK/script" && SOURCE_DATE_EPOCH=0 "$WORK/venv/bin/python" -I make.py "$WORK/package/package" "$WORK/made") \
  || cannot "the fonts could not be made"
cp "$SITE_OFL" "$WORK/made/OFL.txt"

regular=$(wc -c < "$WORK/made/GeistMap-Regular.ttf")
medium=$(wc -c < "$WORK/made/GeistMap-Medium.ttf")
total=$((regular + medium))
for file in GeistMap-Regular.ttf GeistMap-Medium.ttf; do
  echo "$file: $(wc -c < "$WORK/made/$file") bytes, sha256 $(sha256sum "$WORK/made/$file" | cut -d' ' -f1)"
done
if [ "$total" -gt "$BUDGET" ]; then
  echo "make-map-fonts: the two fonts are $total bytes together, over the budget of $BUDGET"
  exit 1
fi
echo "the two fonts: $total bytes together (budget $BUDGET)"

if [ "$checking" -eq 0 ]; then
  mkdir -p "$FONTS"
  for file in GeistMap-Regular.ttf GeistMap-Medium.ttf OFL.txt; do
    cp "$WORK/made/$file" "$FONTS/$file"
    echo "wrote ios/SnowlightKit/Sources/SnowlightKit/Map/Fonts/$file"
  done
  cp "$WORK/made/map-font-advances.json" "$ADVANCES"
  echo "wrote ios/tools/map-font-advances.json"
  echo "make-map-fonts: wrote 4 files ($(( $(date +%s) - started )) s)"
  exit 0
fi

differ=0
for pair in "GeistMap-Regular.ttf:$FONTS/GeistMap-Regular.ttf" "GeistMap-Medium.ttf:$FONTS/GeistMap-Medium.ttf" \
  "OFL.txt:$FONTS/OFL.txt" "map-font-advances.json:$ADVANCES"; do
  made="$WORK/made/${pair%%:*}"
  committed="${pair#*:}"
  if [ -f "$committed" ] && cmp -s "$made" "$committed"; then
    echo "same: ${committed#"$REPO"/} ($(wc -c < "$committed") bytes)"
  else
    echo "differs: ${committed#"$REPO"/} is not what the site's font files make now"
    differ=1
  fi
done
if [ "$differ" -ne 0 ]; then
  echo "make-map-fonts: the map's fonts differ from the site's. Make them again (bash ios/tools/make-map-fonts.sh)"
  exit 1
fi
echo "make-map-fonts: 4 files match the site's fonts ($(( $(date +%s) - started )) s)"
