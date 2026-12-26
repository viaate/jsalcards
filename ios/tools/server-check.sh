#!/bin/bash
# What the app sends, seen from the other end. The kit's one file that sends anything (Net/ServerFetcher.swift) is built
# here as it is, over SnowlightCore, but for one line: the address of each call is moved to a server of this machine
# (tools/server-check.mjs), which writes down every request and answers as the real one does. So the methods, the paths,
# the headers, the bodies, a refused redirect and an answer that never comes are seen without the network, and nothing is
# sent to the app's server. It runs on Linux and on a Mac, and needs SnowlightCore built (swift test builds it).
set -euo pipefail
cd "$(dirname "$0")/.."
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
swift build --package-path SnowlightCore >/dev/null
BUILT=$(swift build --package-path SnowlightCore --show-bin-path)

# The fetcher, with the one line changed and, on Linux, the module that holds URLSession there.
FETCHER=SnowlightKit/Sources/SnowlightKit/Net/ServerFetcher.swift
[ "$(grep -c '^        let address = call.address$' "$FETCHER")" = 1 ] || { echo "::error::$FETCHER no longer takes the address of a call in the line this script moves."; exit 1; }
{
  printf '#if canImport(FoundationNetworking)\nimport FoundationNetworking\n#endif\n'
  sed 's|^        let address = call.address$|        let address = moved(call.address)|' "$FETCHER"
} > "$WORK/ServerFetcher.swift"
cp tools/server-check.swift "$WORK/main.swift"
MODULES="$BUILT/Modules"
[ -d "$MODULES" ] || MODULES=$BUILT
swiftc -swift-version 6 -Onone -I "$MODULES" "$WORK/ServerFetcher.swift" "$WORK/main.swift" "$BUILT"/SnowlightCore.build/*.o -o "$WORK/check"
node tools/server-check.mjs "$WORK/check"
