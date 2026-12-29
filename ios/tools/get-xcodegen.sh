#!/bin/bash
# Fetch the pinned XcodeGen release and refuse it unless its checksum is the one the
# workflow names. This and Xcode's resolve of the pinned map package are the only downloads
# the iPhone app's Mac jobs make.
set -euo pipefail
url="https://github.com/yonaskolb/XcodeGen/releases/download/${XCODEGEN_VERSION}/xcodegen.zip"
# Asked again for about four minutes, whatever is wrong: a Mac's own curl gives a refused download (503) as "56", which `--retry` alone does
# not count among the errors that pass.
curl -fsSL --retry 7 --retry-all-errors --connect-timeout 20 -o "$RUNNER_TEMP/xcodegen.zip" "$url"
echo "${XCODEGEN_SHA256}  $RUNNER_TEMP/xcodegen.zip" | shasum -a 256 -c -
unzip -q -o "$RUNNER_TEMP/xcodegen.zip" -d "$RUNNER_TEMP"
"$RUNNER_TEMP/xcodegen/bin/xcodegen" --version
