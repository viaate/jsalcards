// How well the tabs can be told from the bar's glass, read off the screen itself: no element says what color it is drawn in.

import CoreGraphics
import UIKit
import XCTest

/// One tab's icon as the eye has to find it.
struct TabOnGlass {
    let name: String
    /// How far the icon stands out from the glass beside it, 1 to 21, as the web's own rule counts it (WCAG 1.4.11).
    let contrast: Double
    /// The icon is lighter than the glass: the glass is dark.
    let isLight: Bool

    var told: String {
        "\(name) \(isLight ? "light" : "dark") \((contrast * 100).rounded() / 100) to 1"
    }
}

extension XCUIApplication {
    /// Each tab's icon, 24 points wide and high from 8 under its button's top, against the middle shade of the glass on both sides of
    /// it. The contrast nine tenths of the icon's box stay under: an icon of thin lines fills little of it.
    @MainActor
    func tabsOnGlass(_ names: [String]) -> [TabOnGlass] {
        let window: CGRect = windows.firstMatch.frame
        let places: [CGRect] = names.map { tabBars.buttons[$0].firstMatch.frame }
        let picture: UIImage = XCUIScreen.main.screenshot().image
        guard let screen = Lights(picture, across: window.width) else {
            return []
        }
        return zip(names, places).map { name, place in
            let icon = CGRect(x: place.midX - 12, y: place.minY + 8, width: 24, height: 24)
            let sides = screen.lights(in: CGRect(x: icon.minX - 12, y: icon.minY, width: 9, height: 24))
                + screen.lights(in: CGRect(x: icon.maxX + 3, y: icon.minY, width: 9, height: 24))
            let glass: Double = sides.sorted().dropFirst(sides.count / 2).first ?? 0
            let inks: [Double] = screen.lights(in: icon).sorted { Lights.contrast($0, glass) < Lights.contrast($1, glass) }
            let ink: Double = inks.dropFirst(inks.count * 9 / 10).first ?? glass
            return TabOnGlass(name: name, contrast: Lights.contrast(ink, glass), isLight: ink > glass)
        }
    }
}

/// How much light every point of a picture of the screen gives, 0 to 1 (WCAG's relative luminance).
private struct Lights {
    private let bytes: Data
    private let width: Int
    private let height: Int
    private let row: Int
    private let scale: CGFloat

    init?(_ picture: UIImage, across points: CGFloat) {
        guard let taken = picture.cgImage, points > 0, let space = CGColorSpace(name: CGColorSpace.sRGB) else {
            return nil
        }
        // Drawn once more, so that the four bytes of a point are red, green, blue and alpha whatever the screenshot had.
        let context = CGContext(
            data: nil,
            width: taken.width,
            height: taken.height,
            bitsPerComponent: 8,
            bytesPerRow: taken.width * 4,
            space: space,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
        context?.draw(taken, in: CGRect(x: 0, y: 0, width: taken.width, height: taken.height))
        guard let drawn = context?.makeImage(), let data = drawn.dataProvider?.data as Data? else {
            return nil
        }
        bytes = data
        width = drawn.width
        height = drawn.height
        row = drawn.bytesPerRow
        scale = CGFloat(drawn.width) / points
    }

    func lights(in box: CGRect) -> [Double] {
        let left = min(width, max(0, Int(box.minX * scale)))
        let top = min(height, max(0, Int(box.minY * scale)))
        let across = left..<max(left, min(width, Int(box.maxX * scale)))
        let down = top..<max(top, min(height, Int(box.maxY * scale)))
        return down.flatMap { y in
            across.map { x in
                let first = bytes.startIndex + y * row + x * 4
                return 0.2126 * Lights.part(bytes[first]) + 0.7152 * Lights.part(bytes[first + 1]) + 0.0722 * Lights.part(bytes[first + 2])
            }
        }
    }

    static func contrast(_ one: Double, _ other: Double) -> Double {
        (max(one, other) + 0.05) / (min(one, other) + 0.05)
    }

    private static func part(_ channel: UInt8) -> Double {
        let share = Double(channel) / 255
        return share <= 0.04045 ? share / 12.92 : pow((share + 0.055) / 1.055, 2.4)
    }
}
