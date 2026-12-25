#!/bin/bash
# Double-click this on the Mac (Finder opens it in Terminal): it makes the Xcode project and
# opens it, set up for the owner's iPhone with the free personal team Xcode holds and the
# separate identifier (tools/phone.sh --open; plain words in ON-YOUR-IPHONE.md). Then, in
# Xcode, choose the iPhone at the top of the window and press Run.
here=${0%/*}
[ "$here" = "$0" ] && here=.
exec /bin/bash "$here/tools/phone.sh" --open "$@"
