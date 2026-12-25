// For the proof alone, not in the app: the simulator cannot send a message from an app (MFMessageComposeViewController
// says it cannot), but its own Messages can send one an extension puts in the field. So here the extension's place in
// the list of apps has a button that puts the very message there that the app's button hands to iOS (`cardMessage`).

import Messages
import SnowlightCore
import SwiftUI

struct HowToText: View {
    let insert: (MSMessage) -> Void
    @StateObject private var live = LiveSchool(site: SiteFetcher())

    var body: some View {
        VStack(spacing: 16) {
            ShownLabel(LiveTextHelp.line)
                .multilineTextAlignment(.center)
            if let text = live.model?.text {
                Button {
                    insert(cardMessage(text))
                } label: {
                    ShownLabel(LiveText.button)
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("insert-live")
                Button {
                    let plain = cardMessage(text)
                    let message = MSMessage(session: MSSession())
                    message.url = plain.url
                    message.layout = plain.layout
                    insert(message)
                } label: {
                    Text(verbatim: "with a session")
                }
                .accessibilityIdentifier("insert-session")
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
