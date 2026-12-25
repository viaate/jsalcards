// The colors of the app (its token table's own values), one line of text, and the measuring look.
import SwiftUI

/// In the measuring look every letter, symbol and bar is pure magenta, every ring pure green and
/// every ground black, so that a program can find the ink in the picture.
enum Look {
    static var measuring = false
    static var inWidget = false
    static var sizes: Set<CGFloat> = []
    static func ink(_ c: Color) -> Color { measuring ? Color(red: 1, green: 0, blue: 1) : c }
    static func ring(_ c: Color) -> Color { measuring ? Color(red: 0, green: 1, blue: 0) : c }
}

func hex(_ v: UInt32) -> Color {
    Color(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
}
func pair(_ light: UInt32, _ dark: UInt32) -> Color {
    Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex(dark)) : UIColor(hex(light)) })
}

enum Ink {
    static let main = pair(0x0D0E12, 0xF4F5F7)
    static let quiet = pair(0x5B5E67, 0xA8ABB5)
    static let sheet = pair(0xFFFFFF, 0x1B1C21)
    static let rail = pair(0xE2E4E9, 0x3A3B43)
    static let chance = pair(0x12A594, 0x36C9B3)
    static let closed = pair(0x0B84CC, 0x7FD4FF)
    static let delayed = pair(0xF0A020, 0xF6B84A)
    static let delayedText = pair(0x9A6200, 0xF6B84A)
    /// On the wallpaper: the system decides how strong it is from how bright it is.
    static let lock = Color.white
    /// Opaque, as Apple asks for: a see-through white fades out on a light wallpaper.
    static let lockQuiet = Color(white: 0.93)
}

/// One line of text, never cut and never wrapped: it takes the room it needs, so where it did not
/// fit it would stand outside its widget, and the measuring picture would show it.
struct T: View {
    let text: String
    let size: CGFloat
    var weight: Font.Weight = .regular
    var color: Color = Ink.main
    var tight: CGFloat = 0
    /// Apple's own condensed cut, for a word inside a small circle.
    var narrow = false
    init(_ text: String, _ size: CGFloat, _ weight: Font.Weight = .regular, _ color: Color = Ink.main, tight: CGFloat = 0, narrow: Bool = false) {
        self.text = text; self.size = size; self.weight = weight; self.color = color; self.tight = tight; self.narrow = narrow
        Look.sizes.insert(size)
    }
    var body: some View {
        Text(verbatim: text).font(.system(size: size, weight: weight).width(narrow ? .condensed : .standard)).tracking(tight)
            .foregroundStyle(Look.ink(color)).lineLimit(1).fixedSize()
    }
}

struct Sym: View {
    let name: String
    let size: CGFloat
    var weight: Font.Weight = .semibold
    var color: Color = Ink.main
    init(_ name: String, _ size: CGFloat, _ weight: Font.Weight = .semibold, _ color: Color = Ink.main) {
        self.name = name; self.size = size; self.weight = weight; self.color = color
    }
    var body: some View {
        Image(systemName: name).font(.system(size: size, weight: weight)).foregroundStyle(Look.ink(color)).fixedSize()
    }
}

/// The number with its small raised sign, as in the app.
struct Percent: View {
    let n: Int
    let size: CGFloat
    var weight: Font.Weight = .bold
    var color: Color = Ink.main
    var body: some View {
        HStack(alignment: .top, spacing: size * 0.03) {
            T("\(n)", size, weight, color, tight: -size * 0.03)
            T("%", (size * 0.46).rounded(), weight == .heavy ? .bold : weight, color).padding(.top, size * 0.09)
        }
    }
}
