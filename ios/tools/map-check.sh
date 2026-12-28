#!/bin/bash
# The map's checks (M3): the app's map files, made from the site's own, against what the
# site would make now, and the picture tour's town, schools and archive. Run on Linux by iOS core (a failure) and by the iOS words watch (a
# warning until testers hold the app). Each check runs under two odd zones (none reads a
# clock; the zones prove it), and its time is printed, so a check that grows toward the
# watch's five minutes is seen.
#
#   export-style.mjs --check   the two styles and the bundled geography (M3 part 1, step 2),
#                              and both styles checked against the map engine's support
#                              table (the style spec fetched from the npm registry at the
#                              site's lock's integrity); and every snowlight-resource:/ URL
#                              in them names a committed file (from step 2b)
#   export-mask.mjs --check    the native mask archive (M3 part 1, step 2b): the site's kind
#                              on every tile in reach, every stored tile byte for byte, the
#                              header's bounds and zooms, the metadata's keys, the cap
#   make-map-fonts.sh --check  the map's two fonts, their license and their advances (M3 part
#                              1, step 3b1): made again from the site's font package (fetched
#                              from the npm registry at the site's lock's integrity) with the
#                              pinned fontTools and brotli from PyPI, and compared byte for
#                              byte; the font-faces ranges are the package's own unicode.json's
#                              (the export's home cut, measured with those advances, is part
#                              of export-style.mjs --check)
#   export-glow.mjs --check    the numbers of the site's own light, which the app draws its lights
#                              with; that the site's shaders are the ones the app's were written
#                              from; and that the core hands them what they read
#   make-tour-town.mjs --check the four street tiles of the picture tour's made-up town (the
#                              map behind My School on <look>-myschool-map), as that tool
#                              draws them; once, since no zone could change it
#   make-tour-schools.mjs --check  the made-up schools of its pictures with every school's dot
#   archive-server.mjs --check the school archive of dark-map-archive, and that its server answers a piece as
#                              the real host does: of the zipped file, to whoever takes that
#
# Bash 3.2 too: no associative arrays, no mapfile.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)

failed=0
for zone in America/St_Johns Pacific/Kiritimati; do
  started=$(date +%s)
  if TZ="$zone" node "$HERE/export-style.mjs" --check; then
    echo "The map's styles match the site's ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's styles differ from the site's, or fail the engine's support check ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
  started=$(date +%s)
  if TZ="$zone" node "$HERE/export-mask.mjs" --check; then
    echo "The map's mask archive matches the site's mask ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's mask archive differs from the site's mask, or fails its checks ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
  started=$(date +%s)
  if TZ="$zone" node "$HERE/export-glow.mjs" --check; then
    echo "The map's light has the site's numbers ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's light differs from the site's ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
  started=$(date +%s)
  if TZ="$zone" bash "$HERE/make-map-fonts.sh" --check; then
    echo "The map's fonts match the site's font files ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's fonts differ from the site's font files, or could not be made ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
done
if node "$HERE/make-tour-town.mjs" --check; then
  echo "The picture tour's town is as its tool draws it."
else
  echo "::error::A street tile of the picture tour's town is not what ios/tools/make-tour-town.mjs draws: see above."
  failed=1
fi
if node "$HERE/make-tour-schools.mjs" --check; then
  echo "The picture tour's schools are as their tool makes them."
else
  echo "::error::The picture tour's schools are not what ios/tools/make-tour-schools.mjs makes: see above."
  failed=1
fi
if node "$HERE/archive-server.mjs" --check; then
  echo "The picture tour's school archive reads, and its server answers as the real host does."
else
  echo "::error::The school archive of the picture tour does not read, or its server does not answer as the real host does: see above."
  failed=1
fi
exit "$failed"
