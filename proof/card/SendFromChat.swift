// For the proof alone, not in the app: the simulator cannot send a message from an app (MFMessageComposeViewController
// says it cannot), but its own Messages can send one an extension puts in the field. So here the extension's place in
// the list of apps has buttons that put there the very message the app's button hands to iOS (`cardMessage`), the same with the
// stand-in alone, which is what a phone without the app shows, and the rulers.

import Messages
import SwiftUI

struct HowToText: View {
    let insert: (MSMessage) -> Void

    private let columns = [GridItem(.adaptive(minimum: 40), spacing: 4)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 4) {
            ForEach(keys) { one in
                key(one.id, one.name, one.message)
            }
        }
        .padding(8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .dynamicTypeSize(.large)
    }

    private struct Key: Identifiable {
        let id: String
        let name: String
        let message: () -> MSMessage?
    }

    private var keys: [Key] {
        var all: [Key] = []
        for ruler in Ruler.all.prefix(1) {
            all.append(Key(id: "ruler-\(ruler.id)", name: "\(ruler.id)", message: { ruler.message }))
        }
        for made in Made.all {
            all.append(Key(id: "still-\(made.id)", name: String(made.id.prefix(5)), message: { message(made, isLive: false) }))
        }
        for made in Made.all where ["chance", "delayed", "closed"].contains(made.id) {
            all.append(Key(id: "live-\(made.id)", name: "L " + made.id.prefix(3), message: { message(made, isLive: true) }))
        }
        return all
    }

    private func key(_ id: String, _ name: String, _ message: @escaping () -> MSMessage?) -> some View {
        Button {
            if let one = message() {
                insert(one)
            }
        } label: {
            Text(verbatim: name)
                .font(.system(size: 11))
                .frame(width: 40, height: 34)
                .background(Color.gray.opacity(0.2))
        }
        .accessibilityIdentifier(id)
    }

    private func message(_ made: Made, isLive: Bool) -> MSMessage? {
        guard let text = made.text else {
            NSLog("%@", "PROOFTRACE no text \(made.id)")
            return nil
        }
        let message = cardMessage(text)
        guard let layout = (message.layout as? MSMessageLiveLayout)?.alternateLayout else {
            return message
        }
        NSLog("%@", "PROOFTRACE \(made.id) picture \(String(describing: layout.image?.size)) caption \(layout.caption ?? "-") under \(layout.subcaption ?? "-") list \(message.summaryText ?? "-") spoken \(message.accessibilityLabel ?? "-")")
        if !isLive {
            message.layout = layout
        }
        return message
    }
}
