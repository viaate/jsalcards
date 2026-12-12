# shellcheck shell=bash
# The map engine's pin (M3 2.1), in one place: sourced by tools/build.sh and tools/ui-test.sh
# in CI, and by tools/phone.sh on the owner's Mac (M6), so the one build that goes onto a
# real phone is held to the same bytes as every build CI makes. It defines and runs nothing
# else.
#
# Xcode checks the downloaded framework against the checksum in the package's own
# Package.swift at the resolved tag, and no Package.resolved is committed, so a tag moved
# upstream would move the manifest and its checksum together. So after the resolve, the
# resolved checkout of maplibre-gl-native-distribution must be the commit tag 7.1.0 names
# (never the tag object), and its Package.swift must name the pinned checksum: then the
# commit and the checksum pin the bytes together. The commit is read from the checkout's git
# data, or, on an image whose checkout holds none, from the revision SwiftPM records for the
# package in workspace-state.json; the log says which.
PIN_COMMIT=51a47dd173ffa4218826e1631b560bb1143f528a
PIN_CHECKSUM=a1b648c78f3a226fbf3c615da67a1abcafa793f7f66cf9835c51808499647e6b
pin_check() {  # pin_check <the SourcePackages folder of the resolve>
  local packages=$1 checkout="$1/checkouts/maplibre-gl-native-distribution" commit="" source=""
  if [ ! -f "$checkout/Package.swift" ]; then
    echo "::error::The map package was not resolved: there is no $checkout/Package.swift."
    ls -la "$packages" "$packages/checkouts" 2>&1 | head -20 || true
    return 1
  fi
  if [ -e "$checkout/.git" ]; then
    commit=$(git -C "$checkout" rev-parse HEAD 2>/dev/null || true)
    source="the checkout's git data (git rev-parse HEAD)"
  fi
  if [ -z "$commit" ]; then
    commit=$(jq -r '[.object.dependencies[]? | select(.packageRef.identity == "maplibre-gl-native-distribution") | .state.checkoutState.revision // empty] | first // empty' "$packages/workspace-state.json" 2>/dev/null || true)
    source="the revision in $packages/workspace-state.json"
  fi
  echo "The map package's resolved commit, read from $source: ${commit:-none}"
  if [ "$commit" != "$PIN_COMMIT" ]; then
    echo "::error::The map package resolved to the commit '${commit:-none}', not $PIN_COMMIT (tag 7.1.0)."
    return 1
  fi
  if ! grep -qF "$PIN_CHECKSUM" "$checkout/Package.swift"; then
    echo "::error::The map package's Package.swift does not name the pinned checksum $PIN_CHECKSUM."
    grep -n 'checksum' "$checkout/Package.swift" || true
    return 1
  fi
  echo "The map package is pinned: commit $PIN_COMMIT, checksum $PIN_CHECKSUM."
}
