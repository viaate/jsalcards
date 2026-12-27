// A share card laid out: the site's own arrangement (web/src/ui/share-card.ts `layoutCard`, share-card-art.ts), ported
// number for number, so that the app's card and the site's are one picture but for the letters' own shapes: the site
// draws in Geist, the app in iOS's own face. It measures with whatever face it is handed, says where every letter, tick
// and shape goes, and draws nothing. docs/live.md, "The share cards", says why each size is what it is.
//
// Held to the site by the golden family share-card, with one made-up face on both sides.

import Foundation

/// A flat color of a card, the same in light and dark: red, green and blue in one number.
public struct CardColor: Equatable, Sendable {
    public let red: Double
    public let green: Double
    public let blue: Double

    init(_ number: Int) {
        red = Double(number >> 16 & 0xFF) / 255
        green = Double(number >> 8 & 0xFF) / 255
        blue = Double(number & 0xFF) / 255
    }
}

/// One closed shape in one color, drawn in the order they come.
public struct CardFigure: Equatable, Sendable {
    public enum Step: Equatable, Sendable {
        case move(Double, Double)
        case line(Double, Double)
        /// Through its first point to its second.
        case curve(Double, Double, Double, Double)
    }

    public let color: CardColor
    public let steps: [Step]
}

/// The three weights a card is set in, as CSS counts them.
public enum CardWeight: Int, Sendable {
    case medium = 500
    case semibold = 600
    case bold = 700
}

/// One letter in its place, its baseline at `y`.
public struct CardLetter: Equatable, Sendable {
    public let letter: ShownText
    public let x: Double
    public let y: Double
    public let size: Int
    public let weight: CardWeight
    public let color: CardColor
}

/// What a text measures at 100 pixels: its advance, and its ink's reach each side of its origin.
public struct CardFaceBox: Equatable, Sendable {
    public let advance: Double
    public let left: Double
    public let right: Double

    public init(advance: Double, left: Double, right: Double) {
        self.advance = advance
        self.left = left
        self.right = right
    }
}

/// A card as drawn, in pixels from its top left corner: the field from edge to edge, the figures, then the letters.
public struct SharePlan: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let field: CardColor
    public let figures: [CardFigure]
    public let letters: [CardLetter]
    /// What it says, for VoiceOver and the tests: its lines from the top.
    let runs: [CardRun]
    let K: Double
    let bigSize: Int
    let bigLines: Int
    let ticks: CardTicks?
    let art: ShareArt
    let mark: CardMark
    let dropped: [CardPart]
}

/// One line of type as drawn.
struct CardRun: Equatable, Sendable {
    enum Role: String, Sendable {
        case place, name, campus, big, digits, sign, day, fact, reason, words, more, chance, meaning
        case chanceDay = "chance-day"
        case asOf = "as-of"
        case season, host
    }

    let role: Role
    let text: String
    let x: Double
    let y: Double
    let size: Int
    let weight: CardWeight
    let color: Int
    let width: Double
    let at: [Double]
}

struct CardTicks: Equatable, Sendable {
    let y: Double
    let bar: Double
    let height: Double
    let lit: Int
}

struct ShareArt: Equatable, Sendable {
    let r: Double
    let cy: Double
    let ceiling: Double
    var hasCrystal: Bool {
        return r >= ShareCardLayout.leastArm
    }
}

struct CardMark: Equatable, Sendable {
    let x: Double
    let y: Double
    let unit: Double
}

/// The lines a card leaves out, in this order, before its big line would go under its smallest size.
enum CardPart: String, CaseIterable, Sendable {
    case said, season, reason, more
}

extension SchoolShare {
    /// The card in one shape, laid out with the face it is to be drawn in; nil where the school's page offers none, or where
    /// the words do not stand on it even so, as on the site.
    public func plan(_ shape: ShareShape, face: @escaping (ShownText, CardWeight) -> CardFaceBox) -> SharePlan? {
        return card.flatMap { ShareCardLayout(model: $0, shape: shape, face: { face(ShownText($0), $1) }).plan() }
    }
}

extension SchoolShare {
    /// What the card says, line for line, whatever face it is laid out in: for the picture tour's words.
    public var cardWords: [ShownText] {
        guard let said = card else {
            return []
        }
        let lines = said.lines.flatMap { [$0.headline, $0.day, $0.detail, $0.reason, $0.said] }
        let chance = [said.chance?.number, said.chance?.meaning, said.chance?.day]
        return ([said.place, said.name, said.campus] + lines + chance + [said.asOf, said.season, said.host]).compactMap { $0 }.map { ShownText($0) }
    }
}

/// How a line of a picture's type is set: its weight, its size where that is its own, and what stands between its letters and
/// its words, as shares of the size.
struct CardRow {
    let w: CardWeight
    let s: Double
    let tr: Double
    var ws = 0.0
}

/// The site's tools for a picture's type (web/src/ui/share-card.ts `reader`, `ink`, `wrap`, `even`, `offsets`), over whatever face
/// they are handed: a school's card and the picture of how easily it closes (Words/HabitPicture.swift) are set with the same ones.
final class CardType {
    static let left = 84.0
    static let right = 996.0
    static let measure = right - left

    struct Box {
        let advance: Double
        let left: Double
        let right: Double
        let n: Int
        let sp: Int
    }

    private struct Key: Hashable {
        let text: String
        let weight: CardWeight
    }

    private let face: (String, CardWeight) -> CardFaceBox
    private var memo: [Key: Box] = [:]

    init(face: @escaping (String, CardWeight) -> CardFaceBox) {
        self.face = face
    }

    static func isSpace(_ letter: Character) -> Bool {
        return letter == " " || String(letter) == SiteFormat.noBreakSpace
    }

    func read(_ text: String, _ weight: CardWeight) -> Box {
        let key = Key(text: text, weight: weight)
        if let known = memo[key] {
            return known
        }
        let own = face(text, weight)
        let box = Box(advance: own.advance, left: own.left, right: own.right, n: text.count, sp: text.filter(CardType.isSpace).count)
        memo[key] = box
        return box
    }

    func ink(_ text: String, _ r: CardRow) -> Double {
        let box = read(text, r.w)
        return box.left + box.right + Double(box.n - 1) * r.tr * 100 + Double(box.sp) * r.ws * 100
    }

    /// At spaces, and a word wider than the line on its own broken where it must (`wrap`).
    func wrap(_ text: String, _ r: CardRow, _ size: Double) -> [String] {
        func wide(_ line: String) -> Bool {
            return (ink(line, r) * size) / 100 > CardType.measure
        }
        var lines: [String] = []
        var line = ""
        func push(_ word: String) {
            var rest = word
            while wide(rest), rest.count > 1 {
                let letters = Array(rest)
                var fit = 1
                while fit < letters.count, !wide(String(letters[...fit])) {
                    fit += 1
                }
                lines.append(String(letters[..<fit]))
                rest = String(letters[fit...])
            }
            line = rest
        }
        for part in text.split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == "\n" }) {
            let word = String(part)
            if line.isEmpty {
                push(word)
                continue
            }
            let joined = "\(line) \(word)"
            if !wide(joined) {
                line = joined
            } else {
                lines.append(line)
                push(word)
            }
        }
        if !line.isEmpty {
            lines.append(line)
        }
        return lines
    }

    /// On the fewest lines up to `most`, then the most even of those; nil where it does not fit (`even`).
    func even(_ text: String, _ r: CardRow, _ size: Double, _ most: Int) -> [String]? {
        let words = text.split(separator: " ").map { String($0) }
        for count in 1...most where words.count >= count {
            var best: (widest: Double, lines: [String])?
            func search(_ start: Int, _ left: Int, _ lines: [String], _ widest: Double) {
                if left == 1 {
                    let line = words[start...].joined(separator: " ")
                    let all = max(widest, (ink(line, r) * size) / 100)
                    if all <= CardType.measure, best.map({ all < $0.widest }) ?? true {
                        best = (all, lines + [line])
                    }
                    return
                }
                var end = start + 1
                while end <= words.count - (left - 1) {
                    let line = words[start..<end].joined(separator: " ")
                    let wide = (ink(line, r) * size) / 100
                    if wide > CardType.measure {
                        break
                    }
                    search(end, left - 1, lines + [line], max(widest, wide))
                    end += 1
                }
            }
            search(0, count, [], 0)
            if let found = best {
                return found.lines
            }
        }
        return nil
    }

    /// Where each letter of a line starts, at 100 pixels, from the line's origin (`offsets`).
    func offsets(_ text: String, _ r: CardRow) -> [Double] {
        var out: [Double] = []
        var spaces = 0.0
        var before = ""
        for (at, letter) in text.enumerated() {
            before.append(letter)
            out.append(read(before, r.w).advance - read(String(letter), r.w).advance + Double(at) * r.tr * 100 + spaces * r.ws * 100)
            if CardType.isSpace(letter) {
                spaces += 1
            }
        }
        return out
    }
}

/// The laying out of one card.
final class ShareCardLayout {
    static let left = CardType.left
    static let right = CardType.right
    static let measure = CardType.measure
    static let minType = 40.0
    static let cap = 0.71
    static let desc = 0.17
    static let leastArm = 150.0
    static let mostArm = 550.0
    static let armReach = 456.0
    static let centerLift = 112.0
    static let breath = 50.0
    static let width = 1080.0

    struct Colors {
        let field: Int
        let type: Int
        let big: Int
        let small: Int
        let flake: Int
        let hill: Int
    }

    static func colors(_ tone: ShareCardModel.Tone) -> Colors {
        switch tone {
        case .closed:
            return Colors(field: 0x1791DC, type: 0xFFFFFF, big: 0xFFFFFF, small: 0xFFFFFF, flake: 0x0D80CA, hill: 0xFFFFFF)
        case .delayed:
            return Colors(field: 0xF0A020, type: 0x241500, big: 0x241500, small: 0x3D2A04, flake: 0xE6930D, hill: 0xFFFFFF)
        case .remote:
            return Colors(field: 0x8F72F7, type: 0xFFFFFF, big: 0xFFFFFF, small: 0xFFFFFF, flake: 0x7F60EC, hill: 0xFFFFFF)
        case .earlyDismissal:
            return Colors(field: 0x22B46D, type: 0x03200F, big: 0x03200F, small: 0x03200F, flake: 0x1AA560, hill: 0xFFFFFF)
        case .open:
            return Colors(field: 0x4B5563, type: 0xFFFFFF, big: 0xFFFFFF, small: 0xFFFFFF, flake: 0x414A57, hill: 0xFFFFFF)
        case .chance:
            return Colors(field: 0x143F3C, type: 0xF4F5F7, big: 0x5FE3CC, small: 0xB4D6D1, flake: 0x1C524D, hill: 0xF4F5F7)
        }
    }

    static let litTick = 0x36C9B3
    static let unlitTick = 0x2C6B64

    private static let place = CardRow(w: .medium, s: 40, tr: -0.012)
    private static let name = CardRow(w: .bold, s: 68, tr: -0.022)
    private static let big = CardRow(w: .bold, s: 100, tr: -0.038, ws: 0.07)
    private static let number = CardRow(w: .bold, s: 100, tr: -0.045)
    private static let day = CardRow(w: .bold, s: 68, tr: -0.022)
    private static let fact = CardRow(w: .semibold, s: 60, tr: -0.016)
    private static let reason = CardRow(w: .medium, s: 50, tr: -0.016)
    private static let words = CardRow(w: .medium, s: 44, tr: -0.014)
    private static let more = CardRow(w: .semibold, s: 46, tr: -0.015)
    private static let meaning = CardRow(w: .bold, s: 72, tr: -0.022)
    private static let chanceDay = CardRow(w: .medium, s: 50, tr: -0.016)
    private static let season = CardRow(w: .medium, s: 38, tr: -0.012)
    private static let host = CardRow(w: .bold, s: 48, tr: -0.022)

    private struct Lines {
        var size = 0.0
        var lines: [String] = []
    }

    private struct Draft {
        let role: CardRun.Role
        let text: String
        let r: CardRow
        let size: Double
        let color: Int
        let x: Double
        let y: Double
    }

    private struct Fact {
        let role: CardRun.Role
        let text: String
        let r: CardRow
        let color: Int
        let gap: Double
        let size: Double
    }

    private struct Plan {
        let isRoomy: Bool
        let K: Double
        let raw: Double
        let slack: Double
        let nameCut: Bool
        let tone: ShareCardModel.Tone
        let bigSize: Double
        let bigLines: Int
        let drafts: [Draft]
        let ticks: CardTicks?
        let art: ShareArt
        let mark: CardMark
    }

    private let model: ShareCardModel
    private let shape: ShareShape
    private let type: CardType

    init(model: ShareCardModel, shape: ShareShape, face: @escaping (String, CardWeight) -> CardFaceBox) {
        self.model = model
        self.shape = shape
        type = CardType(face: face)
    }

    // Measures ---------------------------------------------------------------------------

    /// JavaScript's Math.round.
    private static func round(_ value: Double) -> Double {
        return (value + 0.5).rounded(.down)
    }

    private static func isSpace(_ letter: Character) -> Bool {
        return CardType.isSpace(letter)
    }

    private func ink(_ text: String, _ r: CardRow) -> Double {
        return type.ink(text, r)
    }

    private func wrap(_ text: String, _ r: CardRow, _ size: Double) -> [String] {
        return type.wrap(text, r, size)
    }

    private func even(_ text: String, _ r: CardRow, _ size: Double, _ most: Int) -> [String]? {
        return type.even(text, r, size, most)
    }

    private func fit(_ text: String, _ r: CardRow, _ most: Double, _ room: Double = measure) -> Double {
        return min(most, ((100 * room) / ink(text, r)).rounded(.down))
    }

    private func cut(_ text: String, _ r: CardRow, _ size: Double, _ room: Double) -> String {
        if (ink(text, r) * size) / 100 <= room {
            return text
        }
        var letters = Array(text)
        repeat {
            letters.removeLast()
            while letters.count > 1, letters.last.map(ShareCardLayout.isSpace) == true {
                letters.removeLast()
            }
        } while letters.count > 1 && (ink(String(letters) + CardWords.cut, r) * size) / 100 > room
        return String(letters) + CardWords.cut
    }

    private func fits(_ text: String, _ r: CardRow, _ most: Double, _ room: Double = measure) -> (text: String, size: Double) {
        let size = max(ShareCardLayout.minType, fit(text, r, most, room))
        return (cut(text, r, size, room), size)
    }

    // Lines ------------------------------------------------------------------------------

    /// The lines filled in order, the last one cut (`fill`).
    private func fill(_ text: String, _ r: CardRow, _ size: Double, _ most: Int) -> [String] {
        let lines = wrap(text, r, size)
        if lines.count <= most {
            return lines
        }
        let kept = Array(lines[..<(most - 1)])
        var used = kept.joined().filter { !ShareCardLayout.isSpace($0) }.count
        var from = text.startIndex
        while used > 0, from < text.endIndex {
            if !ShareCardLayout.isSpace(text[from]) {
                used -= 1
            }
            from = text.index(after: from)
        }
        let rest = text[from...].drop(while: ShareCardLayout.isSpace).reversed().drop(while: ShareCardLayout.isSpace).reversed()
        return kept + [cut(String(rest), r, size, ShareCardLayout.measure)]
    }

    /// A text parted in two at a space, never before a middle dot; and whether a sentence or a clause ends there (`breaks`).
    private func breaks(_ text: String) -> [(a: String, b: String, clause: Bool)] {
        let words = text.components(separatedBy: " ")
        let mark = SiteFormat.dot.filter { $0 != " " }
        let ends = [".", "!", "?", ":", ";", mark]
        return words.indices.dropFirst().filter { words[$0] != mark }.map { at in
            (words[..<at].joined(separator: " "), words[at...].joined(separator: " "), ends.contains { words[at - 1].hasSuffix($0) })
        }
    }

    private func fitBoth(_ a: String, _ b: String, _ r: CardRow, _ most: Double) -> Double {
        let size = min(fit(a, r, most), fit(b, r, most))
        return size >= ShareCardLayout.minType ? size : 0
    }

    /// A paragraph, never cut, on one line or two; nil where it does not stand on two (`paragraph`).
    private func paragraph(_ text: String, _ r: CardRow, _ most: Double) -> Lines? {
        if (ink(text, r) * ShareCardLayout.minType) / 100 > 2 * ShareCardLayout.measure + ShareCardLayout.minType {
            return nil
        }
        let one = fit(text, r, most)
        var best: (size: Double, clause: Bool, widest: Double, lines: [String])?
        for (a, b, clause) in breaks(text) {
            let size = fitBoth(a, b, r, most)
            if size == 0 {
                continue
            }
            let widest = max(ink(a, r), ink(b, r))
            let wins = best.map { held in
                size > held.size || (size == held.size && ((clause && !held.clause) || (clause == held.clause && widest < held.widest)))
            } ?? true
            if wins {
                best = (size, clause, widest, [a, b])
            }
        }
        if one >= ShareCardLayout.minType, best.map({ one >= $0.size }) ?? true {
            return Lines(size: one, lines: [text])
        }
        return best.map { Lines(size: $0.size, lines: $0.lines) }
    }

    /// The school-year line on two lines, never cut: after the colon, else after a comma, else at any space (`seasonLines`).
    private func seasonLines(_ text: String, _ most: Double) -> Lines? {
        var best: [(size: Double, widest: Double, lines: [String])?] = [nil, nil, nil]
        for (a, b, _) in breaks(text) {
            let size = fitBoth(a, b, ShareCardLayout.season, most)
            if size == 0 {
                continue
            }
            let widest = max(ink(a, ShareCardLayout.season), ink(b, ShareCardLayout.season))
            for (n, kind) in [a.hasSuffix(":"), a.hasSuffix(","), true].enumerated() where kind {
                if best[n].map({ size > $0.size || (size == $0.size && widest < $0.widest) }) ?? true {
                    best[n] = (size, widest, [a, b])
                }
            }
        }
        return best.compactMap { $0 }.first.map { Lines(size: $0.size, lines: $0.lines) }
    }

    // The card at one K ------------------------------------------------------------------

    private var isStory: Bool {
        return shape == .story
    }

    private var height: Double {
        return isStory ? 1920 : 1350
    }

    private var crest: Double {
        return isStory ? 1785 : 1284
    }

    private func planAt(_ K: Double, _ want: Set<CardPart>, oneLine: Bool) -> Plan {
        let cap = ShareCardLayout.cap
        let least40 = ShareCardLayout.minType
        let top: Double = isStory ? 256 : 90
        let bottom: Double = isStory ? 1650 : 1266
        func k(_ value: Double) -> Double {
            return ShareCardLayout.round(value * K)
        }
        let leadAt = model.lead
        let lead = leadAt.map { model.lines[$0] }
        let chance = model.chance
        let tone = lead?.tone ?? ShareCardModel.Tone.chance
        let colors = ShareCardLayout.colors(tone)
        var drafts: [Draft] = []
        func put(_ role: CardRun.Role, _ text: String, _ r: CardRow, _ size: Double, _ color: Int, _ y: Double, _ x: Double = ShareCardLayout.left) {
            drafts.append(Draft(role: role, text: text, r: r, size: size, color: color, x: x, y: y))
        }

        // The bottom group, built upwards: the sign-off, and over it the school-year line.
        let address = k(ShareCardLayout.host.s)
        let markHeight = ShareCardLayout.round(address * 1.3)
        let u = markHeight / 19
        let signTop = bottom - markHeight
        var season = Lines()
        if let line = model.season, !line.isEmpty, want.contains(.season) {
            let most = max(least40, k(ShareCardLayout.season.s))
            let one = fit(line, ShareCardLayout.season, most)
            if one >= (oneLine ? least40 : max(least40, most - 6)) {
                season = Lines(size: one, lines: [line])
            } else {
                season = seasonLines(line, most) ?? season
            }
        }
        let seasonStep = ShareCardLayout.round(season.size * 1.24)
        let seasonLast = signTop - k(40)
        let groupTop = season.lines.isEmpty ? signTop : seasonLast - Double(season.lines.count - 1) * seasonStep - cap * season.size

        // The top group: the place, the school's name, its campus.
        var nameTop = top
        if let line = model.place, !line.isEmpty {
            let place = fits(line, ShareCardLayout.place, k(ShareCardLayout.place.s))
            let y = top + cap * place.size
            put(.place, place.text, ShareCardLayout.place, place.size, colors.small, y)
            nameTop = y + k(30) + 2
        }
        var nameSize = k(ShareCardLayout.name.s)
        var held = even(model.name, ShareCardLayout.name, nameSize, 2)
        if held == nil {
            var sizes = Array(stride(from: k(60), to: k(48), by: -2))
            sizes.append(k(48))
            for size in sizes {
                nameSize = size
                held = even(model.name, ShareCardLayout.name, size, 3)
                if held != nil {
                    break
                }
            }
        }
        if held == nil {
            nameSize = k(48)
        }
        let nameLines = held ?? fill(model.name, ShareCardLayout.name, nameSize, 3)
        let nameCut = nameLines.last?.hasSuffix(CardWords.cut) == true
        let nameStep = ShareCardLayout.round(nameSize * (nameLines.count > 2 ? 1.13 : 1.08))
        var last = nameTop + cap * nameSize
        for (at, text) in nameLines.enumerated() {
            put(.name, text, ShareCardLayout.name, nameSize, colors.type, last + Double(at) * nameStep)
        }
        last += Double(nameLines.count - 1) * nameStep
        if let line = model.campus, !line.isEmpty {
            let campus = fits(line, ShareCardLayout.place, k(ShareCardLayout.place.s))
            last += k(22) + cap * campus.size
            put(.campus, campus.text, ShareCardLayout.place, campus.size, colors.small, last)
        }

        // The facts under the big line.
        var facts: [Fact] = []
        func add(_ role: CardRun.Role, _ line: (text: String, size: Double), _ r: CardRow, _ color: Int, _ gap: Double) {
            facts.append(Fact(role: role, text: line.text, r: r, color: color, gap: facts.isEmpty ? 0 : gap, size: line.size))
        }
        func second(_ line: ShareCardModel.Line) {
            let same = line.tone == lead?.tone
            let text = CardWords.secondDay(line.headline, same: same, day: line.day)
            let size = fit(text, ShareCardLayout.more, k(ShareCardLayout.more.s))
            let bare = CardWords.secondDay(line.headline, same: same, day: nil)
            add(.more, size >= least40 ? (text, size) : fits(bare, ShareCardLayout.more, k(ShareCardLayout.more.s)), ShareCardLayout.more, colors.type, k(42))
        }
        if let line = lead {
            if let day = line.day {
                add(.day, fits(day, ShareCardLayout.day, k(ShareCardLayout.day.s)), ShareCardLayout.day, colors.type, 0)
            }
            if let detail = line.detail {
                let size = fit(detail, ShareCardLayout.fact, k(ShareCardLayout.fact.s))
                if size >= 44 {
                    add(.fact, (detail, size), ShareCardLayout.fact, colors.type, k(34))
                } else {
                    for (at, part) in CardWords.facts(detail).enumerated() {
                        add(.fact, fits(part, ShareCardLayout.fact, k(50)), ShareCardLayout.fact, colors.type, k(at > 0 ? 22 : 34))
                    }
                }
            }
            let reason = want.contains(.reason) ? line.reason : nil
            var words: Lines?
            if want.contains(.said), let said = line.said {
                let sentences = CardWords.sentences(said)
                for count in stride(from: sentences.count, to: 0, by: -1) where words == nil {
                    words = paragraph(CardWords.paragraph(reason, Array(sentences[..<count])), ShareCardLayout.words, k(ShareCardLayout.words.s))
                }
            }
            if let told = words {
                for (at, text) in told.lines.enumerated() {
                    add(.words, (text, told.size), ShareCardLayout.words, colors.type, at > 0 ? ShareCardLayout.round(told.size * 1.26 - cap * told.size) : k(32))
                }
            } else if let why = reason {
                add(.reason, fits(why, ShareCardLayout.reason, k(ShareCardLayout.reason.s)), ShareCardLayout.reason, colors.type, k(32))
            }
            if want.contains(.more) {
                for (at, other) in model.lines.enumerated() where at != leadAt {
                    second(other)
                }
                if let next = chance {
                    add(.chance, fits(CardWords.chanceLine(next), ShareCardLayout.more, k(ShareCardLayout.more.s)), ShareCardLayout.more, colors.type, k(42))
                }
            }
        } else if let next = chance {
            let size = fit(next.meaning, ShareCardLayout.meaning, k(ShareCardLayout.meaning.s))
            if size >= 52 {
                add(.meaning, (next.meaning, size), ShareCardLayout.meaning, colors.type, 0)
            } else {
                for text in even(next.meaning, ShareCardLayout.meaning, 56, 2) ?? fill(next.meaning, ShareCardLayout.meaning, 56, 2) {
                    add(.meaning, (text, 56), ShareCardLayout.meaning, colors.type, 22)
                }
            }
            add(.chanceDay, fits(next.day, ShareCardLayout.chanceDay, k(ShareCardLayout.chanceDay.s)), ShareCardLayout.chanceDay, colors.small, k(34))
            if want.contains(.more) {
                model.lines.forEach(second)
            }
        }
        if !model.asOf.isEmpty {
            add(.asOf, fits(model.asOf, ShareCardLayout.place, k(ShareCardLayout.place.s)), ShareCardLayout.place, colors.small, k(38))
        }
        let factsHeight = facts.reduce(0) { $0 + $1.gap + cap * $1.size } + k(10)

        let bigTop = last + k(66)
        let room = groupTop - bigTop
        let keep: Double = isStory ? 56 : 40
        var isRoomy = true
        let raw: Double
        var size: Double
        var bigLines: [String] = []
        var digits = ""
        var sign = ""
        var tick = 0.0
        var tickTop = 0.0
        var bigBase: Double
        var factsTop: Double
        if let line = lead {
            let least = 150.0
            let under = k(46)
            func sizeOf(_ lines: [String]) -> Double {
                let widest = lines.map { ink($0, ShareCardLayout.big) }.max() ?? 1
                return min(330, (100 * ShareCardLayout.measure) / widest, (room - keep - under - factsHeight) / (cap + Double(lines.count - 1) * 0.9 + ShareCardLayout.desc))
            }
            let best = bigBreak(line.headline, sizeOf)
            raw = best.size
            bigLines = best.lines
            size = raw.rounded(.down)
            if size < least {
                isRoomy = false
                size = least
            }
            bigBase = bigTop + cap * size
            factsTop = bigBase + Double(bigLines.count - 1) * 0.9 * size + ShareCardLayout.desc * size + under
        } else {
            let least = 260.0
            let number = chance?.number ?? ""
            digits = String(number.dropLast())
            sign = String(number.suffix(1))
            let bar = k(104)
            let over = k(50)
            let under = k(54)
            let left = room - keep - over - bar - under - factsHeight
            raw = min(600, (100 * ShareCardLayout.measure) / (ink(digits, ShareCardLayout.number) + 6 + ink(sign, ShareCardLayout.number) * 0.42), left / cap)
            size = raw.rounded(.down)
            if size < least {
                isRoomy = false
                size = least
            }
            tick = ShareCardLayout.round(min(isStory ? 240 : 170, bar + max(0, left - cap * size)))
            bigBase = bigTop + cap * size
            tickTop = bigBase + over
            factsTop = tickTop + tick + under
        }
        var slack = groupTop - (factsTop + factsHeight)
        // A sparse Story breathes.
        let shift = isStory ? ShareCardLayout.round(min(64, max(0, slack - 200) * 0.3)) : 0
        bigBase += shift
        tickTop += shift
        factsTop += 2 * shift
        slack -= 2 * shift

        var ticks: CardTicks?
        let ceiling: Double
        if lead != nil {
            for (at, text) in bigLines.enumerated() {
                put(.big, text, ShareCardLayout.big, size, colors.big, bigBase + Double(at) * 0.9 * size)
            }
            ceiling = bigBase + Double(bigLines.count - 1) * 0.9 * size + 28
        } else {
            let signSize = (size * 0.42).rounded(.down)
            put(.digits, digits, ShareCardLayout.number, size, colors.big, bigBase)
            put(.sign, sign, ShareCardLayout.number, signSize, colors.big, bigBase - cap * size + cap * signSize,
                ShareCardLayout.left + (ink(digits, ShareCardLayout.number) * size) / 100 + size * 0.06)
            let value = Double(digits.filter { $0 != "<" && $0 != ">" }) ?? 0
            let lit = digits.hasPrefix("<") ? 0 : digits.hasPrefix(">") ? 50 : Int(ShareCardLayout.round(value / 2))
            ticks = CardTicks(y: tickTop, bar: (ShareCardLayout.measure - 49 * ShareCardLayout.tickGap) / 50, height: tick, lit: lit)
            ceiling = tickTop + tick + 28
        }
        var base = factsTop
        for fact in facts {
            base += fact.gap + cap * fact.size
            put(fact.role, fact.text, fact.r, fact.size, fact.color, base)
        }
        for (at, text) in season.lines.enumerated() {
            put(.season, text, ShareCardLayout.season, season.size, colors.small, seasonLast - Double(season.lines.count - 1 - at) * seasonStep)
        }
        // The sign-off: the mark stands on the bottom line, the address beside it.
        let from = ShareCardLayout.left + 23 * u + address * 0.36
        let host = fits(model.host, ShareCardLayout.host, address, ShareCardLayout.right - from)
        put(.host, host.text, ShareCardLayout.host, host.size, colors.type, bottom - ShareCardLayout.round(address * 0.35), from)

        let r = min(ShareCardLayout.mostArm, (crest - ceiling) / (1 + ShareCardLayout.centerLift / ShareCardLayout.armReach))
        let s = r / ShareCardLayout.armReach
        return Plan(
            isRoomy: isRoomy, K: K, raw: raw, slack: slack, nameCut: nameCut, tone: tone, bigSize: size, bigLines: max(1, bigLines.count),
            drafts: drafts, ticks: ticks,
            art: ShareArt(r: r, cy: crest - ShareCardLayout.centerLift * s, ceiling: ceiling),
            mark: CardMark(x: ShareCardLayout.left - 0.5 * u, y: bottom - 21 * u, unit: u)
        )
    }

    static let tickGap = 6.0

    /// The big line's break into one to three lines: another line wins only where the type grows by more than 15 percent.
    private func bigBreak(_ headline: String, _ sizeOf: ([String]) -> Double) -> (size: Double, lines: [String]) {
        let words = headline.split(separator: " ").map { String($0) }
        guard words.count <= 6 else {
            let lines = wrap(headline, ShareCardLayout.big, 150)
            return (sizeOf(lines), lines)
        }
        var best: (size: Double, lines: [String])?
        for mask in 0..<(1 << max(0, words.count - 1)) {
            var lines: [String] = []
            var line = words.first ?? ""
            for at in words.indices.dropFirst() {
                if mask & (1 << (at - 1)) != 0 {
                    lines.append(line)
                    line = words[at]
                } else {
                    line += " \(words[at])"
                }
            }
            lines.append(line)
            if lines.count > 3 {
                continue
            }
            let at = sizeOf(lines)
            let wins = best.map { held in
                lines.count > held.lines.count ? at > held.size * 1.15 : lines.count < held.lines.count ? at * 1.15 >= held.size : at > held.size
            } ?? true
            if wins {
                best = (at, lines)
            }
        }
        return best ?? (0, [])
    }

    // The card ---------------------------------------------------------------------------

    /// Of its Ks the one with the largest big line and, among equals, the largest K; nil where the words do not fit even
    /// with every part left out that may be (`layoutCard`, which throws there).
    func plan() -> SharePlan? {
        let lead = model.lead.map { model.lines[$0] }
        guard lead != nil || model.chance != nil else {
            return nil
        }
        let most: Double = lead == nil ? (isStory ? 1.3 : 1) : (isStory ? 1.5 : 1.3)
        let steps = stride(from: Int(ShareCardLayout.round(most * 20)), through: 20, by: -1).map { Double($0) / 20 }
        func has(_ part: CardPart) -> Bool {
            switch part {
            case .said:
                return lead?.said != nil
            case .season:
                return model.season != nil
            case .reason:
                return lead?.reason != nil
            case .more:
                return model.lines.indices.contains { $0 != model.lead } || (lead != nil && model.chance != nil)
            }
        }
        var want = Set(CardPart.allCases)
        var dropped: [CardPart] = []
        while true {
            let plans = steps.map { planAt($0, want, oneLine: false) }.filter { !$0.nameCut || $0.K == 1 }
            let top = plans.map { $0.raw }.max() ?? 0
            guard var plan = plans.first(where: { $0.raw >= top - 0.5 }) else {
                return nil
            }
            // More than 120 pixels still open: the larger Ks again, the school-year line held to one line.
            if plan.slack > 120, has(.season), want.contains(.season) {
                let from = plan.K
                for K in steps where K > from {
                    let made = planAt(K, want, oneLine: true)
                    if !made.nameCut, made.raw >= top - 0.5 {
                        plan = made
                        break
                    }
                }
            }
            if plan.isRoomy {
                return finish(plan, dropped)
            }
            guard let next = CardPart.allCases.first(where: { has($0) && want.contains($0) }) else {
                return nil
            }
            want.remove(next)
            dropped.append(next)
        }
    }

    private func finish(_ plan: Plan, _ dropped: [CardPart]) -> SharePlan {
        let colors = ShareCardLayout.colors(plan.tone)
        let runs = plan.drafts.map { draft -> CardRun in
            let origin = draft.x + (type.read(draft.text, draft.r.w).left * draft.size) / 100
            return CardRun(
                role: draft.role, text: draft.text, x: draft.x, y: draft.y, size: Int(draft.size), weight: draft.r.w, color: draft.color,
                width: (ink(draft.text, draft.r) * draft.size) / 100, at: type.offsets(draft.text, draft.r).map { origin + ($0 * draft.size) / 100 }
            )
        }
        let letters = runs.flatMap { run in
            zip(run.text, run.at).filter { !ShareCardLayout.isSpace($0.0) }.map { letter, x in
                CardLetter(letter: ShownText(String(letter)), x: x, y: run.y, size: run.size, weight: run.weight, color: CardColor(run.color))
            }
        }
        return SharePlan(
            width: Int(ShareCardLayout.width), height: Int(height), field: CardColor(colors.field),
            figures: sunrise(plan.art, colors) + bars(plan.ticks) + CardMarkShapes.figures(plan.mark, CardColor(colors.type)),
            letters: letters, runs: runs, K: plan.K, bigSize: Int(plan.bigSize), bigLines: plan.bigLines, ticks: plan.ticks, art: plan.art,
            mark: plan.mark, dropped: dropped
        )
    }

    // The picture ------------------------------------------------------------------------

    /// The chance's ticks: one per two percent, lit up to the number.
    private func bars(_ ticks: CardTicks?) -> [CardFigure] {
        guard let row = ticks else {
            return []
        }
        return (0..<50).map { at in
            let x = ShareCardLayout.left + Double(at) * (row.bar + ShareCardLayout.tickGap)
            return CardFigure(color: CardColor(at < row.lit ? ShareCardLayout.litTick : ShareCardLayout.unlitTick), steps: [
                .move(x, row.y), .line(x + row.bar, row.y), .line(x + row.bar, row.y + row.height), .line(x, row.y + row.height),
            ])
        }
    }

    /// The crystal, a breath of the field under it, then the hill (share-card-art.ts `drawSunrise`).
    private func sunrise(_ art: ShareArt, _ colors: Colors) -> [CardFigure] {
        let s = art.r / ShareCardLayout.armReach
        let foot = height + 2
        func under(_ lift: Double, _ color: Int) -> CardFigure {
            CardFigure(color: CardColor(color), steps: [
                .move(0, height - lift), .curve(ShareCardLayout.width / 2, 2 * crest - height - lift, ShareCardLayout.width, height - lift),
                .line(ShareCardLayout.width, foot), .line(0, foot),
            ])
        }
        var figures: [CardFigure] = []
        if art.hasCrystal {
            for degrees in [0.0, 60, -60, 120, -120, 180] {
                let outline = abs(degrees) > 90 ? CardMarkShapes.shortArm : CardMarkShapes.longArm
                figures.append(CardFigure(color: CardColor(colors.flake), steps: CardMarkShapes.turned(outline, degrees, about: (ShareCardLayout.width / 2, art.cy), by: s)))
            }
            figures.append(under(ShareCardLayout.breath * s, colors.field))
        }
        figures.append(under(0, colors.hill))
        return figures
    }
}

/// The logo's numbers (share-card-art.ts): the one-color mark on its grid of 24, and the crystal's arms in the icon's units.
enum CardMarkShapes {
    typealias Outline = [(Double, Double)]

    private static let arm: Outline = [
        (-1, 0), (-1, -7.2), (-4, -8.93), (-4, -11.33), (-1, -9.6), (-1, -11.92), (0, -12.5), (1, -11.92), (1, -9.6), (4, -11.33),
        (4, -8.93), (1, -7.2), (1, 0),
    ]
    private static let sideArm: Outline = [
        (-1.15, 0), (-1.15, -7.2), (-4, -8.85), (-4, -11.25), (-1.15, -9.6), (-1.15, -11.84), (0, -12.5), (1.15, -11.84), (1.15, -9.6),
        (4, -11.25), (4, -8.85), (1.15, -7.2), (1.15, 0),
    ]
    static let longArm: Outline = [
        (-40, 0), (-40, -262), (-134, -316.3), (-134, -396.3), (-40, -342), (-40, -432.9), (0, -456), (40, -432.9), (40, -342),
        (134, -396.3), (134, -316.3), (40, -262), (40, 0),
    ]
    static let shortArm: Outline = [(-40, 0), (-40, -146.9), (0, -170), (40, -146.9), (40, 0)]

    /// An outline turned clockwise about a point.
    static func turned(_ outline: Outline, _ degrees: Double, about center: (Double, Double), by scale: Double) -> [CardFigure.Step] {
        let turn = degrees * Double.pi / 180
        let across = cos(turn) * scale
        let down = sin(turn) * scale
        return outline.enumerated().map { at, point in
            let x = center.0 + point.0 * across - point.1 * down
            let y = center.1 + point.0 * down + point.1 * across
            return at == 0 ? .move(x, y) : .line(x, y)
        }
    }

    /// The mark: three arms, the foot, the mound.
    static func figures(_ mark: CardMark, _ color: CardColor) -> [CardFigure] {
        let shapes: [[CardFigure.Step]] = [
            turned(arm, 0, about: (12, 14.5), by: 1),
            turned(sideArm, 60, about: (12, 14.5), by: 1),
            turned(sideArm, -60, about: (12, 14.5), by: 1),
            [.move(9.7, 14.5), .line(14.3, 14.5), .line(16, 15.48), .line(16, 16.36), .curve(12, 15.64, 8, 16.36), .line(8, 15.48)],
            [.move(0.5, 21), .curve(12, 15, 23.5, 21)],
        ]
        func x(_ value: Double) -> Double {
            return mark.x + value * mark.unit
        }
        func y(_ value: Double) -> Double {
            return mark.y + value * mark.unit
        }
        return shapes.map { shape in
            CardFigure(color: color, steps: shape.map { step in
                switch step {
                case .move(let a, let b):
                    return .move(x(a), y(b))
                case .line(let a, let b):
                    return .line(x(a), y(b))
                case .curve(let a, let b, let c, let d):
                    return .curve(x(a), y(b), x(c), y(d))
                }
            })
        }
    }
}
