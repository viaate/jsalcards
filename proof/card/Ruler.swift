// For the proof alone: a picture that says of each of its points where it is, so that what Messages cuts off and how large it
// draws the rest can be read off a picture of the screen. Red is how far across, green how far down, blue which ruler it is.

import Messages
import UIKit

struct Ruler: Identifiable {
    let id: Int
    let wide: Int
    let high: Int
    var hasWords = true

    /// The first has the size of the picture as it was.
    static let all: [Ruler] = [
        Ruler(id: 0, wide: 240, high: 284), Ruler(id: 1, wide: 300, high: 300), Ruler(id: 2, wide: 300, high: 225), Ruler(id: 3, wide: 300, high: 150),
        Ruler(id: 4, wide: 300, high: 400), Ruler(id: 5, wide: 150, high: 112), Ruler(id: 6, wide: 400, high: 300), Ruler(id: 7, wide: 300, high: 225, hasWords: false),
        Ruler(id: 8, wide: 300, high: 200),
    ]

    var blue: UInt8 {
        UInt8(56 + 22 * id)
    }

    var picture: UIImage? {
        let (across, down) = (wide * 3, high * 3)
        var points = [UInt8](repeating: 255, count: across * down * 4)
        for y in 0 ..< down {
            for x in 0 ..< across {
                let at = (y * across + x) * 4
                points[at] = UInt8(x * 255 / (across - 1))
                points[at + 1] = UInt8(y * 255 / (down - 1))
                points[at + 2] = blue
            }
        }
        guard let data = CGDataProvider(data: Data(points) as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB),
              let drawn = CGImage(
                  width: across, height: down, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: across * 4, space: space,
                  bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: data, decode: nil, shouldInterpolate: false, intent: .defaultIntent
              ) else {
            return nil
        }
        return UIImage(cgImage: drawn, scale: 3, orientation: .up)
    }

    var message: MSMessage {
        let layout = MSMessageTemplateLayout()
        layout.image = picture
        if hasWords {
            layout.caption = "Ruler \(id): \(wide) by \(high)"
            layout.subcaption = "The second line"
        }
        let message = MSMessage()
        message.url = URL(string: "https://snowlightmap.com/?ruler=\(id)")
        message.summaryText = "Ruler \(id)"
        message.accessibilityLabel = "Ruler \(id) for VoiceOver"
        message.layout = layout
        return message
    }
}
