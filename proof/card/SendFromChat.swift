// For the proof alone, not in the app: the simulator cannot send a message from an app (MFMessageComposeViewController
// says it cannot), but its own Messages can send one an extension puts in the field. So here the extension's place in
// the list of apps has a button that puts the very message there that the app's button hands to iOS (`cardMessage`).

import Messages
import SnowlightCore
import SwiftUI

/// Whether the message comes through the coding that Messages puts it through on its way to the bubble.
private func tried(_ message: MSMessage) -> MSMessage {
    do {
        let data = try NSKeyedArchiver.archivedData(withRootObject: message, requiringSecureCoding: true)
        let read = try NSKeyedUnarchiver.unarchivedObject(ofClass: MSMessage.self, from: data)
        NSLog("%@", "PROOFTRACE coded \(data.count) bytes read \(String(describing: read)) layout \(String(describing: read?.layout)) url \(String(describing: read?.url))")
    } catch {
        NSLog("%@", "PROOFTRACE not coded \(error)")
    }
    return message
}

struct HowToText: View {
    let insert: (MSMessage) -> Void
    @StateObject private var live = LiveSchool(site: SiteFetcher())

    var body: some View {
        VStack(spacing: 16) {
            ShownLabel(LiveTextHelp.line)
                .multilineTextAlignment(.center)
            if let text = live.model?.text {
                Button {
                    insert(tried(cardMessage(text)))
                } label: {
                    ShownLabel(LiveText.button)
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("insert-live")
                Button {
                    let message = cardMessage(text)
                    message.summaryText = "NOPICTURE " + (message.summaryText ?? "")
                    if let layout = (message.layout as? MSMessageLiveLayout)?.alternateLayout {
                        layout.image = nil
                        message.layout = MSMessageLiveLayout(alternateLayout: layout)
                    }
                    insert(tried(message))
                } label: {
                    Text(verbatim: "without the picture")
                }
                .accessibilityIdentifier("insert-nopicture")
                Button {
                    let message = MSMessage()
                    message.url = text.link.address
                    let layout = MSMessageTemplateLayout()
                    layout.caption = "Bare"
                    message.layout = MSMessageLiveLayout(alternateLayout: layout)
                    insert(tried(message))
                } label: {
                    Text(verbatim: "bare")
                }
                .accessibilityIdentifier("insert-bare")
                Button {
                    let message = cardMessage(text)
                    if let layout = message.layout as? MSMessageLiveLayout {
                        message.layout = layout.alternateLayout
                    }
                    insert(message)
                } label: {
                    Text(verbatim: "picture alone")
                }
                .accessibilityIdentifier("insert-still")
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onAppear {
            live.front(true)
            live.show(HomeSchool.from(Data("000000000002".utf8)))
        }
        .onDisappear {
            live.show(nil)
            live.front(false)
        }
    }
}
