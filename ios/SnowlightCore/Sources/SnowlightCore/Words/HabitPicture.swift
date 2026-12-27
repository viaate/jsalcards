// The picture a student sends of how easily a school closes: the site's own arrangement (web/src/ui/habit-card.ts `drawHabit`),
// ported number for number, as a story (1080 x 1920) or for a group chat (1080 x 1350). The phrase as large as it goes in the
// night sky, the snowflake on its place along the hill, and in the snow the two counts under the days and winters they come from,
// then the question and the site's name. No word is under 42 pixels, none stands in a story's top 250 or bottom 260, and no day
// is on it: a habit does not go stale overnight. It measures with whatever face it is handed and draws nothing.
//
// Held to the site by the golden family habits, with one made-up face on both sides.

import Foundation

/// The two shapes.
public enum HabitKind: CaseIterable, Sendable {
    case story
    case chat
}

/// The picture as drawn, in pixels from its top left corner.
public struct HabitPicture: Equatable, Sendable {
    public static let width: Double = 1080

    public let height: Double
    /// The night from the top to the hill's own top, and the snowflake and its light.
    public let sky: [TokenColor]
    public let flake: TokenColor
    public let glow: TokenColor
    public let falling: [HabitFlake]
    /// The hill's top in the middle, how much lower it is at both sides, and how far over it the snowflake is cut.
    public let crest: Double
    let drop: Double
    public let gap: Double
    /// The snowflake's middle and arm.
    public let x: Double
    public let y: Double
    public let arm: Double
    /// The five places along the hill, the school's own among them.
    public let marks: [HabitMark]
    public let letters: [CardLetter]
    /// Its lines, for the tests.
    let runs: [Run]

    struct Run: Equatable, Sendable {
        let text: String
        let size: Int
        let weight: CardWeight
        let color: Int
        let y: Double
        let at: [Double]
    }

    /// All it says, from its top down, whatever the lines it is broken into.
    public var words: ShownText {
        return ShownText(runs.map { $0.text }.joined(separator: AppWords.space.drawnString))
    }

    /// The hill's edge, `lift` higher: where it starts and ends at both sides, and the point its curve bends to.
    public func edge(lift: Double = 0) -> (side: Double, bend: Double) {
        return (side: crest + drop - lift, bend: crest - drop - lift)
    }

    public var arms: [[NightSpot]] {
        return HabitLook.arms(arm, x: x, y: y)
    }
}

/// The laying out of one picture.
struct HabitPictureLayout {
    private struct Plan {
        let height: Double
        /// The first line's cap top, and the last line's baseline.
        let top: Double
        let bottom: Double
        let drop: Double
        /// The phrase's largest size, the largest snowflake's arm, and the counts' largest size.
        let big: Double
        let arm: Double
        let count: Double
        /// From the hill's edge down to the places' marks, and between the parts in the snow.
        let below: Double
        let gap: Double
    }

    private static let story = Plan(height: 1920, top: 262, bottom: 1650, drop: 40, big: 240, arm: 178, count: 124, below: 42, gap: 66)
    private static let chat = Plan(height: 1350, top: 84, bottom: 1270, drop: 34, big: 230, arm: 172, count: 116, below: 40, gap: 62)
    private static let nameSize = 58.0
    private static let askSize = 52.0
    private static let hostSize = 42.0

    private static let big = CardRow(w: .bold, s: 100, tr: -0.045)
    private static let name = CardRow(w: .semibold, s: 100, tr: -0.02)
    private static let title = CardRow(w: .semibold, s: 100, tr: -0.02)
    private static let count = CardRow(w: .bold, s: 100, tr: -0.045)
    private static let ends = CardRow(w: .semibold, s: 40, tr: -0.014)
    private static let ask = CardRow(w: .bold, s: 100, tr: -0.035)
    private static let cap = 0.71
    private static let line = 0.95
    /// The smallest words, and where the second count starts.
    private static let least = 44.0
    private static let second = 540.0

    private static let white = 0xFFFFFF
    private static let quiet = 0xC3D0DC
    private static let inkBig = 0x0B1B2A
    private static let inkSmall = 0x3D566B
    private static let inkOwn = 0x0B84CC

    let name: String
    let owner: HabitOwner
    let habit: Habit
    let host: String
    let kind: HabitKind
    private let type: CardType

    init(name: String, owner: HabitOwner, habit: Habit, host: String, kind: HabitKind, face: @escaping (String, CardWeight) -> CardFaceBox) {
        self.name = name
        self.owner = owner
        self.habit = habit
        self.host = host
        self.kind = kind
        type = CardType(face: face)
    }

    private func wide(_ text: String, _ r: CardRow, _ size: Double) -> Double {
        return type.ink(text, r) * size / 100
    }

    /// The largest size, stepping down, at which the text stands on `most` lines and `fine` holds.
    private func lines(
        _ text: String, _ r: CardRow, _ largest: Double, _ least: Double, _ most: Int, fine: (Double, [String]) -> Bool = { _, _ in true }
    ) -> (size: Double, lines: [String]) {
        for size in stride(from: largest, to: least, by: -2) {
            if let found = type.even(text, r, size, most), fine(size, found) {
                return (size: size, lines: found)
            }
        }
        // A word longer than the picture is broken, never run off it.
        return (size: least, lines: type.even(text, r, least, most + 1) ?? type.wrap(text, r, least))
    }

    func picture() -> HabitPicture {
        let plan = kind == HabitKind.story ? HabitPictureLayout.story : HabitPictureLayout.chat
        let look = HabitLook.of(habit.tier)
        let (width, cap, least) = (HabitPicture.width, HabitPictureLayout.cap, HabitPictureLayout.least)
        let (left, right, second) = (CardType.left, CardType.right, HabitPictureLayout.second)

        // The snow's words from the bottom up: what they need says where the hill stands.
        let proof = HabitWords.picture(owner, habit)
        let said = HabitWords.together(proof.title)
        let oneLine = lines(said, HabitPictureLayout.title, 48, least, 1)
        let title = oneLine.lines.count == 1 ? oneLine : lines(said, HabitPictureLayout.title, 48, least, 2)
        // One size for both counts, the largest at which each stays in its half.
        let count = proof.counts.enumerated().map { at, one in
            lines(one.count, HabitPictureLayout.count, plan.count, 60, 1) { size, _ in
                let end = wide(one.count, HabitPictureLayout.count, size)
                return at == 0 ? left + end + 40 < second : second + end < right
            }.size
        }.min() ?? 60
        let namesAt = plan.bottom - cap * HabitPictureLayout.askSize - plan.gap
        let countsAt = namesAt - cap * least - 26
        let titleEnd = countsAt - cap * count - 0.62 * plan.gap
        let titleAt = titleEnd - Double(title.lines.count - 1) * title.size * 1.18
        let endsAt = titleAt - cap * title.size - plan.gap
        let crest = endsAt - cap * least - 34 - plan.below - plan.drop

        // The words in the sky, laid out before the snowflake: it takes the room they leave.
        let named = lines(name, HabitPictureLayout.name, HabitPictureLayout.nameSize, least, 2)
        let nameAt = plan.top + cap * named.size
        let nameEnd = nameAt + Double(named.lines.count - 1) * named.size * 1.14
        let x = width * look.at
        let ground = HabitLook.hill(x, width: width, crest: crest, drop: plan.drop)
        let arm = plan.arm * look.size
        let bigTop = nameEnd + 0.92 * HabitPictureLayout.nameSize
        func end(_ size: Double, _ count: Int) -> Double {
            return bigTop + cap * size + Double(count - 1) * size * HabitPictureLayout.line
        }
        func stands(_ r: Double, _ size: Double, _ found: [String]) -> Bool {
            // No small word alone on a line, nor "with", which leans on the next.
            if found.contains(where: { $0.utf16.count < 4 || $0 == "with" }) {
                return false
            }
            let last = end(size, found.count)
            // The last line may end before the snowflake: then it stands up beside it.
            let clear = left + wide(found.last ?? "", HabitPictureLayout.big, size) + 40
            let tip = ground - r * HabitLook.stands
            return tip > last + 0.17 * size + 28 || (x - r * HabitLook.reach > clear && tip > last - 0.6 * size)
        }
        let phrase = HabitWords.together(HabitWords.phrase(habit.tier, part: habit.part))
        let big = lines(phrase, HabitPictureLayout.big, plan.big, 90, 4) { stands(0.86 * arm, $0, $1) }
        let bigAt = bigTop + cap * big.size
        let bigEnd = end(big.size, big.lines.count)
        var r = arm
        while r > 60, !stands(r, big.size, big.lines) {
            r -= 2
        }
        let y = ground - r * (HabitLook.stands - 1)

        let widest = big.lines.map { wide($0, HabitPictureLayout.big, big.size) }.max() ?? 0
        let falling = HabitLook.snowfall(look.falling).compactMap { flake -> HabitFlake? in
            // None among the letters, where it would read as dirt, nor on the snowflake.
            let (across, down) = (flake.x * width, flake.y * (crest + plan.drop))
            let inWords = across < left + widest + 24 && down > plan.top - 24 && down < bigEnd + 0.2 * big.size + 24
            if inWords || hypot(across - x, down - y) < r * 1.15 {
                return nil
            }
            return HabitFlake(x: across, y: down, r: 2 + 4.5 * flake.size, opacity: 0.18 + 0.42 * flake.size)
        }
        let marks = HabitLook.all.enumerated().map { at, one in
            let across = one.at * width
            let isOwn = at + 1 == habit.tier
            return HabitMark(x: across, y: HabitLook.hill(across, width: width, crest: crest, drop: plan.drop) + plan.below, r: isOwn ? 18 : 10, isOwn: isOwn)
        }

        // The name first, then the phrase, then the words in the snow.
        var runs: [HabitPicture.Run] = []
        func say(_ text: String, _ r: CardRow, _ size: Double, _ x: Double, _ y: Double, _ color: Int) {
            let from = x + type.read(text, r.w).left * size / 100
            runs.append(HabitPicture.Run(text: text, size: Int(size), weight: r.w, color: color, y: y, at: type.offsets(text, r).map { from + $0 * size / 100 }))
        }
        for (at, text) in named.lines.enumerated() {
            say(text, HabitPictureLayout.name, named.size, left, nameAt + Double(at) * named.size * 1.14, habit.tier == 5 ? HabitPictureLayout.white : HabitPictureLayout.quiet)
        }
        for (at, text) in big.lines.enumerated() {
            say(text, HabitPictureLayout.big, big.size, left, bigAt + Double(at) * big.size * HabitPictureLayout.line, HabitPictureLayout.white)
        }
        say(HabitWords.less, HabitPictureLayout.ends, least, left, endsAt, HabitPictureLayout.inkSmall)
        say(HabitWords.more, HabitPictureLayout.ends, least, right - wide(HabitWords.more, HabitPictureLayout.ends, least), endsAt, HabitPictureLayout.inkSmall)
        for (at, text) in title.lines.enumerated() {
            say(text, HabitPictureLayout.title, title.size, left, titleAt + Double(at) * title.size * 1.18, HabitPictureLayout.inkBig)
        }
        for (at, one) in proof.counts.enumerated() {
            let from = at == 0 ? left : second
            say(one.count, HabitPictureLayout.count, count, from, countsAt, at == 0 ? HabitPictureLayout.inkOwn : HabitPictureLayout.inkBig)
            say(one.name, HabitPictureLayout.ends, least, from, namesAt, HabitPictureLayout.inkSmall)
        }
        let site = right - wide(host, HabitPictureLayout.name, HabitPictureLayout.hostSize)
        let asked = lines(HabitWords.ask, HabitPictureLayout.ask, HabitPictureLayout.askSize, HabitPictureLayout.hostSize, 1) { size, _ in
            left + wide(HabitWords.ask, HabitPictureLayout.ask, size) + 28 < site
        }
        say(HabitWords.ask, HabitPictureLayout.ask, asked.size, left, plan.bottom, HabitPictureLayout.inkBig)
        say(host, HabitPictureLayout.name, HabitPictureLayout.hostSize, site, plan.bottom, HabitPictureLayout.inkBig)

        let letters = runs.flatMap { run in
            zip(run.text, run.at).filter { !CardType.isSpace($0.0) }.map { letter, x in
                CardLetter(letter: ShownText(String(letter)), x: x, y: run.y, size: run.size, weight: run.weight, color: CardColor(run.color))
            }
        }
        return HabitPicture(
            height: plan.height, sky: look.sky, flake: look.flake, glow: look.glow, falling: falling, crest: crest, drop: plan.drop, gap: HabitLook.gap * r,
            x: x, y: y, arm: r, marks: marks, letters: letters, runs: runs
        )
    }
}
