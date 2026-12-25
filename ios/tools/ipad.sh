# shellcheck shell=bash
# Which iPad the Macs use, shared by the scripts that make one: tools/tour.sh (TOUR_SET=ipad) and
# tools/ui-test.sh (its group ipad). The app is an iPhone app that an iPad can install too, and iPadOS
# then runs it in a window of a phone's size. Sourced, never run by itself.
#
# ipad_name: prints the first of these names that this image has a device type of. An image that has
# none is told by whoever asks, so that a new image is a line to change here and not a quiet skip.
ipad_name() {
  local types name
  types=$(xcrun simctl list devicetypes -j | jq -r '.devicetypes[].name')
  for name in "iPad Pro 11-inch (M5)" "iPad Air 11-inch (M3)" "iPad (A16)"; do
    if printf '%s\n' "$types" | grep -xF "$name" >/dev/null; then
      printf '%s\n' "$name"
      return 0
    fi
  done
  return 1
}
