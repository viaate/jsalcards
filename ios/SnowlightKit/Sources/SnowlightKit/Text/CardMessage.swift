// The message that starts a live update (SnowlightCore's LiveText): the card's address, and for a phone without the app
// the picture of the card as it is now with its words under it (`MSMessageTemplateLayout`), which on an iPhone with
// the app gives way to the live card (`MSMessageLiveLayout`, the app's part in Messages, ios/Card).
//
// The picture is the card at the standard text size, whosever phone it lands on, at three pixels a point: it is a picture, and
// follows nobody's setting. It has the date and when it was so, and no word that gets old. Its words are given it by Shell/Shown.swift.

import Messages
import SnowlightCore
import SwiftUI

@MainActor
func cardMessage(_ text: LiveText) -> MSMessage {
    let layout = MSMessageTemplateLayout()
    layout.image = cardPicture(text.card)
    let message = MSMessage()
    message.url = text.link.address
    giveCardWords(to: message, layout, from: text)
    message.layout = MSMessageLiveLayout(alternateLayout: layout)
    return message
}

@MainActor
private func cardPicture(_ card: LiveCard) -> UIImage? {
    let size: CGSize = LiveCardView.size(in: CGFloat(CardPlan.usualWidth), grown: 1, hasRows: card.hill.isTwoRows)
    let drawing = LiveCardView(card: card, isPicture: true)
        .frame(width: size.width, height: size.height)
        .environment(\.colorScheme, .light)
        .dynamicTypeSize(.large)
    let renderer = ImageRenderer(content: drawing)
    renderer.scale = 3
    renderer.isOpaque = true
    return renderer.uiImage
}
