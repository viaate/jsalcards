// "Text a live update": the button that starts one, on My School and on any school's page, and iOS's own sheet for
// writing a message, with the card in it (Text/CardMessage.swift). The person picks who gets it and taps Send there;
// the app never sees who, and sends nothing itself.
//
// The button stands under what leads the page. It is there only where a live card can be: in the form of the app
// that has its part in Messages inside it (project-widget.yml), on a phone that can send messages, for a school whose
// day is told. The app without that part has no such button, and nothing else of its pages is moved.

import MessageUI
import SnowlightCore
import SwiftUI

struct TextUpdateButton: View {
    let text: LiveText?

    @State private var isWriting = false
    @Environment(\.onGlass) private var onGlass

    /// Whether a page with this text has the button.
    static func isOffered(_ text: LiveText?) -> Bool {
        text != nil && ThisApp.hasCard && MFMessageComposeViewController.canSendText()
    }

    var body: some View {
        if let handed = text, TextUpdateButton.isOffered(handed) {
            Button {
                isWriting = true
            } label: {
                HStack(spacing: 7) {
                    SymbolName.message.image
                        .font(.system(.footnote, weight: .semibold))
                    ShownLabel(LiveText.button)
                        .typeStyle(.subStrong)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .foregroundStyle(Color.token(.ink))
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .frame(minHeight: 36)
                .background {
                    Capsule()
                        .fill(Color.panelFill(onGlass: onGlass))
                }
                // A finger's height around the drawn 36.
                .padding(.vertical, 4)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.vertical, -4)
            .sheet(isPresented: $isWriting) {
                WritesMessage(text: handed) {
                    isWriting = false
                }
                .ignoresSafeArea()
            }
        }
    }
}

/// iOS's own sheet for a message.
private struct WritesMessage: UIViewControllerRepresentable {
    let text: LiveText
    let done: () -> Void

    func makeCoordinator() -> Listener {
        Listener(done: done)
    }

    func makeUIViewController(context: Context) -> MFMessageComposeViewController {
        let sheet = MFMessageComposeViewController()
        sheet.message = cardMessage(text)
        sheet.messageComposeDelegate = context.coordinator
        return sheet
    }

    func updateUIViewController(_ sheet: MFMessageComposeViewController, context: Context) {}

    /// Closes the sheet once it is sent or put away; how it ended is not looked at.
    final class Listener: NSObject, MFMessageComposeViewControllerDelegate {
        private let done: () -> Void

        init(done: @escaping () -> Void) {
            self.done = done
        }

        func messageComposeViewController(_ controller: MFMessageComposeViewController, didFinishWith result: MessageComposeResult) {
            done()
        }
    }
}
