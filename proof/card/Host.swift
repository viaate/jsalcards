// For the proof alone: the app that brings the part in Messages to the phone. It writes down each picture the app would send, with
// its words, as files, and draws nothing.

import Messages
import SwiftUI

@main
struct Host: App {
    var body: some Scene {
        WindowGroup {
            Color.white
                .onAppear {
                    keep()
                }
        }
    }

    private func keep() {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        var lines: [String] = []
        for made in Made.all {
            guard let text = made.text, let message = Optional(cardMessage(text)), let layout = (message.layout as? MSMessageLiveLayout)?.alternateLayout else {
                lines.append("\(made.id): NO TEXT")
                continue
            }
            try? layout.image?.pngData()?.write(to: folder.appending(component: "sent-\(made.id).png"))
            lines.append("\(made.id): \(String(describing: layout.image?.size))\n  caption    \(layout.caption ?? "-")\n  subcaption \(layout.subcaption ?? "-")\n  list       \(message.summaryText ?? "-")\n  VoiceOver  \(message.accessibilityLabel ?? "-")\n  address    \(message.url?.absoluteString ?? "-")")
        }
        try? (lines + ["DONE"]).joined(separator: "\n").write(to: folder.appending(component: "told.txt"), atomically: true, encoding: .utf8)
    }
}
