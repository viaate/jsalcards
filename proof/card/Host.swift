// For the proof alone: the app that brings the part in Messages to the phone. It writes down each picture the app would send, with
// its words, as files, and draws nothing.

import Contacts
import Messages
import SwiftUI

@main
struct Host: App {
    var body: some Scene {
        WindowGroup {
            Color.white
                .onAppear {
                    meet()
                    keep()
                }
        }
    }

    /// The two people of the simulator's chat, with made-up names: from somebody in nobody's contacts Messages shows no picture.
    private func meet() {
        let store = CNContactStore()
        var told = "contacts: \(CNContactStore.authorizationStatus(for: .contacts).rawValue)"
        for (name, number) in [("Sam", "+18885551212"), ("Alex", "+15555648583")] {
            let one = CNMutableContact()
            one.givenName = name
            one.phoneNumbers = [CNLabeledValue(label: CNLabelPhoneNumberMobile, value: CNPhoneNumber(stringValue: number))]
            let save = CNSaveRequest()
            save.add(one, toContainerWithIdentifier: nil)
            do {
                try store.execute(save)
                told += ", \(name) is in"
            } catch {
                told += ", \(name): \(error)"
            }
        }
        NSLog("%@", "PROOFTRACE \(told)")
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
