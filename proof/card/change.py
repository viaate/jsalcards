"""The few lines of the app that the proof changes: three addresses, a quicker pace, a log of what iOS calls, the test's
own word of a message where iOS gives none, and a button in the extension's place in the list of apps."""
import re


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
change(CORE + "State/LiveSchedule.swift", ("chancesEvery: Int64 = 300_000", "chancesEvery: Int64 = 12_000"), ("closingsEvery: Int64 = 60_000", "closingsEvery: Int64 = 12_000"))
change("ios/SnowlightKit/Sources/SnowlightKit/Text/TextUpdate.swift", ("MFMessageComposeViewController.canSendText()", "true"))
change("ios/Card/Info.plist", ("<dict>\n\t<key>NSExtension</key>", "<dict>\n\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n\t<key>NSExtension</key>"))

CARD = "ios/Card/CardViewController.swift"
with open(CARD) as file:
    text = file.read()
# Each call of iOS writes itself down.
calls = re.compile(r"(    override func (\w+)\([^\n]*\{\n)")
text, count = calls.subn(lambda found: found.group(1) + f'        trace("{found.group(2)}")\n', text)
if count < 9:
    raise SystemExit(f"{count} calls of iOS found")
how = text.index("/// What stands in Messages' own list of apps.\n")
text = text[:how]
with open(CARD, "w") as file:
    file.write(text)
change(CARD,
       ('        trace("viewDidLoad")\n', '        Watch.start(self)\n        defer { waitToBeTold() }\n        trace("viewDidLoad")\n'),
       ("show(UIHostingController(rootView: HowToText()))", "show(UIHostingController(rootView: HowToText { [weak self] message in self?.activeConversation?.insert(message) { error in print(error as Any) } }))"),
       ("    private func ask() {\n", '    private func ask() {\n        trace("asks for the card over the chat")\n'),
       ("        extensionContext?.open(page) { @Sendable [weak self] isOpen in\n            Task { @MainActor in\n",
        '        trace("opens \\(page.absoluteString)")\n        extensionContext?.open(page) { @Sendable [weak self] isOpen in\n            Task { @MainActor in\n                self?.trace("opened \\(isOpen)")\n'),
       ("    private func draw(_ conversation: MSConversation) {\n        let message: URL? = conversation.selectedMessage?.url\n",
        """    private func waitToBeTold() {
        Task { [weak self] in
            while self?.hasDrawn == false {
                try? await Task.sleep(for: .seconds(1))
                let told = try? await URLSession.shared.data(from: URL(string: "http://127.0.0.1:8123/told")!)
                if let told, (told.1 as? HTTPURLResponse)?.statusCode == 200, self?.presentationStyle == .transcript, self?.hasDrawn == false {
                    self?.trace("told by the test")
                    self?.draw(URL(string: String(decoding: told.0, as: UTF8.self)))
                }
            }
        }
    }

    private func trace(_ what: String) {
        let c = activeConversation
        NSLog("%@", "PROOFTRACE \\(ObjectIdentifier(self).hashValue % 9973) \\(what) style \\(presentationStyle.rawValue) chat \\(c != nil) message \\(c?.selectedMessage != nil) url \\(c?.selectedMessage?.url?.absoluteString ?? "-") view \\(viewIfLoaded?.frame ?? .zero) window \\(viewIfLoaded?.window != nil) drawn \\(hasDrawn) words \\(shown != nil) says \\(store.map { String(describing: $0.card.says) } ?? "-")")
    }

    private func draw(_ conversation: MSConversation) {
        draw(conversation.selectedMessage?.url, hasMessage: conversation.selectedMessage != nil)
    }

    private func draw(_ message: URL?, hasMessage: Bool = true) {
"""))
# What was the conversation's is said to it now: no other line of it may still ask the conversation, which it no longer has.
with open(CARD) as file:
    before, drawing = file.read().split("    private func draw(_ message: URL?, hasMessage: Bool = true) {\n")
end = drawing.index("\n    }\n")
inside = drawing[:end].replace("conversation.selectedMessage != nil", "hasMessage")
if re.search(r"\bconversation\b", inside):
    raise SystemExit(f"{CARD}: the drawing still asks the conversation:\n{inside}")
with open(CARD, "w") as file:
    file.write(before + "    private func draw(_ message: URL?, hasMessage: Bool = true) {\n" + inside + drawing[end:])
