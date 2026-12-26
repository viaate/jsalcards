#!/bin/bash
# What the app sends, seen from the other end. The kit's one file that sends anything (Net/ServerFetcher.swift) is built
# here as it is, over SnowlightCore, but for one line: the address of each call is moved to a server of this machine
# (tools/server-check.mjs), which writes down every request and answers as the real one does. So the methods, the paths,
# the headers, the bodies, a refused redirect and an answer that never comes are seen without the network, and nothing is
# sent to the app's server. It runs on Linux and on a Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
# SnowlightCore as a library of this script's own: where swift build puts its parts is another place in Swift 6.4 than before.
find SnowlightCore/Sources/SnowlightCore -name '*.swift' | sort > "$WORK/core.txt"
swiftc -swift-version 5 -Onone -enable-testing -wmo -parse-as-library -module-name SnowlightCore -emit-module -emit-module-path "$WORK/SnowlightCore.swiftmodule" \
  -emit-library -static -o "$WORK/libSnowlightCore.a" "@$WORK/core.txt"

# The fetcher, with the one line changed and, on Linux, the module that holds URLSession there.
FETCHER=SnowlightKit/Sources/SnowlightKit/Net/ServerFetcher.swift
[ "$(grep -c '^        let address = call.address$' "$FETCHER")" = 1 ] || { echo "::error::$FETCHER no longer takes the address of a call in the line this script moves."; exit 1; }
{
  printf '#if canImport(FoundationNetworking)\nimport FoundationNetworking\n#endif\n'
  sed 's|^        let address = call.address$|        let address = moved(call.address)|' "$FETCHER"
} > "$WORK/ServerFetcher.swift"
cp tools/server-check.swift "$WORK/main.swift"
swiftc -swift-version 6 -Onone -I "$WORK" "$WORK/ServerFetcher.swift" "$WORK/main.swift" "$WORK/libSnowlightCore.a" -o "$WORK/check"
node tools/server-check.mjs "$WORK/check"
