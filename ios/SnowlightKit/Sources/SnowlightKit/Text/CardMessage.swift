// The message that starts a live update (SnowlightCore's LiveText): the card's address, and for a phone without the app
// a picture of what is so now with words under it (`MSMessageTemplateLayout`), which on an iPhone with
// the app gives way to the live card (`MSMessageLiveLayout`, the app's part in Messages, ios/Card).
//
// The picture (Text/SentCardView.swift) is at the standard text size, whosever phone it lands on, at three pixels a point: it is a
// picture, and follows nobody's setting. It has the date and when it was so, and no word that gets old. The words under it are given
// by Shell/Shown.swift.

import Messages
import SnowlightCore
import SwiftUI

@MainActor
func cardMessage(_ text: LiveText) -> MSMessage {
    let layout = MSMessageTemplateLayout()
    layout.image = cardPicture(text.picture)
    let message = MSMessage()
    message.url = text.link.address
    giveCardWords(to: message, layout, from: text)
    message.layout = MSMessageLiveLayout(alternateLayout: layout)
    return message
}

@MainActor
private func cardPicture(_ card: SentCard) -> UIImage? {
    let drawing = SentCardView(card: card)
        .environment(\.colorScheme, .light)
        .dynamicTypeSize(.large)
    let renderer = ImageRenderer(content: drawing)
    renderer.scale = 3
    renderer.isOpaque = true
    return renderer.uiImage
}
