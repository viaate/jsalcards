"""The few lines of the app that the proof changes: the server is the one on this Mac, a launch of the tour may send to it, and
it keeps its group from one launch to the next where the test asks for the server (-tour.friends.server yes)."""


def change(path, *changes):
    with open(path) as file:
        text = file.read()
    for old, new in changes:
        if text.count(old) != 1:
            raise SystemExit(f"{path}: {text.count(old)} times: {old!r}")
        text = text.replace(old, new)
    with open(path, "w") as file:
        file.write(text)


KIT = "ios/SnowlightKit/Sources/SnowlightKit/"
ASKED = 'UserDefaults.standard.bool(forKey: "tour.friends.server")'
change("ios/SnowlightCore/Sources/SnowlightCore/Files/ServerAddress.swift",
       ('"https://snowlight-api.claudette-speaking.workers.dev/v1/"', '"http://127.0.0.1:8787/v1/"'))
change(KIT + "Net/ServerFetcher.swift", ("guard TourPlan.ofThisLaunch == nil else {", f"guard TourPlan.ofThisLaunch == nil || {ASKED} else {{"))
change(KIT + "Tour/TourFriends.swift",
       ("        (group.flatMap", f"        if {ASKED} {{\n            return FriendsStore(store: kept)\n        }}\n        (group.flatMap"))
