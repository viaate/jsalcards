"""The few lines of the app that the proof changes: the addresses, so that nothing is asked of the live host, and buttons in the extension's place in
the list of apps."""


def change(path, *changes):
    with open(path) as file:
        text = file.read()
    for old, new in changes:
        if text.count(old) != 1:
            raise SystemExit(f"{path}: {text.count(old)} times: {old!r}")
        text = text.replace(old, new)
    with open(path, "w") as file:
        file.write(text)


CORE = "ios/SnowlightCore/Sources/SnowlightCore/"
change(CORE + "Files/LiveAddress.swift",
       ('"https://viaate.github.io/snowlight-live/v1/"', '"http://127.0.0.1:8123/v1/"'),
       ('"https://status.snowlightmap.com/api/live/v1/"', '"http://127.0.0.1:8123/second/v1/"'))
change(CORE + "Files/SiteFiles.swift", ('siteDataFolder = "https://snowlightmap.com/data/"', 'siteDataFolder = "http://127.0.0.1:8123/data/"'))
CARD = "ios/Card/CardViewController.swift"
with open(CARD) as file:
    text = file.read()
how = text.index("/// What stands in Messages' own list of apps.\n")
text = text[:how]
with open(CARD, "w") as file:
    file.write(text)
change(CARD,
       ("show(UIHostingController(rootView: HowToText()))", "show(UIHostingController(rootView: HowToText { [weak self] message in self?.activeConversation?.insert(message) { error in print(error as Any) } }))"))
