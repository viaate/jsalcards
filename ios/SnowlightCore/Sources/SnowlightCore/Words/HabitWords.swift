// The words of "How cooked are you": how easily a school closes next to the districts nearby (web/src/copy-habit.ts). They are
// final, every phrase stands once and only here, and none is the app's own: the golden family habits holds each to the site's.
//
// Not public: no code outside SnowlightCore can name this table.

enum HabitWords {
    /// The ladder (part % 5) across, the tier from 1 to 5 down.
    private static let phrases: [[String]] = [
        ["Actually cooked", "Final boss of snow days", "Super strict about snow days", "Allergic to snow days", "Would have school in an igloo"],
        ["Lowkey cooked", "Snow days on hard mode", "Kinda strict about snow days", "Hard to impress with snow", "The snow better lock in"],
        ["Not cooked, not cooking", "Snow days on normal mode", "Literally mid on snow days", "Painfully normal about snow", "The plain bagel of snow days"],
        ["Lowkey goated", "Snow days on easy mode", "Kinda generous with snow days", "Doesn’t need much convincing", "The pajama trick works here"],
        ["Actually goated", "Found the snow day glitch", "Super generous with snow days", "Closes if you ask nicely", "Would close for a snow globe"],
    ]
    /// A school that seldom closes, closed today: on the page alone, never on the picture.
    private static let closedToday = ["It actually closed", "Look who closed"]
    private static let scales = [
        "Closes clearly less than districts nearby.", "Closes a bit less than districts nearby.", "Closes about as much as districts nearby.",
        "Closes a bit more than districts nearby.", "Closes clearly more than districts nearby.",
    ]

    static let less = "Closes less"
    static let more = "Closes more"
    static let nearby = "Districts nearby"
    static let button = "Show a friend"
    static let story = "Story"
    static let chat = "Group chat"
    static let ask = "How cooked are you?"

    /// A sentence of the site's page "How Snowlight guesses", behind the row of the sum that is about the same.
    static let counts = "The more storms we know, the more it counts."

    /// The big phrase: by the row's own file, so two friends on one ladder read as one joke.
    static func phrase(_ tier: Int, part: Int, closedToday isClosed: Bool = false) -> String {
        if isClosed, let said = element(closedToday, tier - 1) {
            return said
        }
        return element(phrases, tier - 1).flatMap { element($0, part % 5) } ?? ""
    }

    /// Where it stands on the scale, for VoiceOver.
    static func scale(_ tier: Int) -> String {
        return element(scales, tier - 1) ?? ""
    }

    /// Whose count stands over the picture's first number.
    static func whose(_ owner: HabitOwner) -> String {
        switch owner {
        case .publicSchool:
            return "Its district"
        case .district:
            return "This district"
        case .privateSchool:
            return "This school"
        }
    }

    private static func own(_ who: HabitOwner, _ habit: Habit) -> String {
        let (none, days) = (habit.none, habit.days)
        if who == HabitOwner.privateSchool {
            let said = habit.home > 0 ? "No school in the building" : "No school here"
            if none == 0 {
                return "School was on for all \(days) storm days."
            }
            return none == days ? "\(said) on all \(days) storm days." : "\(said) on \(none) of \(days) storm days."
        }
        let place = habit.home > 0 ? "no school in the building" : "no school"
        let name = whose(who)
        if none == 0 {
            return "\(name) had school on all \(days) storm days."
        }
        return none == days ? "On all \(days) storm days, \(name.lowercased()) had \(place)." : "\(name) had \(place) on \(none) of \(days) storm days."
    }

    private static func near(_ habit: Habit) -> String {
        if habit.near == habit.none {
            return "Districts nearby: about the same."
        }
        if habit.near == 0 {
            return "Districts nearby: almost none."
        }
        return habit.near >= habit.days ? "Districts nearby: nearly all \(habit.days)." : "Districts nearby: about \(habit.near) of the same \(habit.days)."
    }

    /// The two sentences: what it did, and what those nearby did on the same days.
    static func proof(_ who: HabitOwner, _ habit: Habit) -> [String] {
        return [own(who, habit), near(habit)]
    }

    /// A sentence in parts, words and counts by turns, so the counts can stand out (`proofParts`): "6 of 8" and "3 of the same 8" are
    /// one count each.
    static func parts(_ sentence: String) -> [String] {
        let tokens = sentence.split(separator: " ", omittingEmptySubsequences: false).map { String($0) }
        func isCount(_ at: Int) -> Bool {
            return element(tokens, at)?.utf8.first.map { (0x30 ... 0x39).contains($0) } == true
        }
        var parts = [""]
        var at = 0
        while at < tokens.count {
            let space = at == 0 ? "" : " "
            guard isCount(at) else {
                parts[parts.count - 1] += space + tokens[at]
                at += 1
                continue
            }
            parts[parts.count - 1] += space
            var end = at
            if element(tokens, at + 1) == "of" {
                if isCount(at + 2) {
                    end = at + 2
                } else if element(tokens, at + 2) == "the", element(tokens, at + 3) == "same", isCount(at + 4) {
                    end = at + 4
                }
            }
            let count = tokens[at ... end].joined(separator: " ")
            let digits = count.hasSuffix(".") ? String(count.dropLast()) : count
            parts.append(digits)
            parts.append(String(count.dropFirst(digits.count)))
            at = end + 1
        }
        return parts
    }

    /// The same counts as the picture says them (`pictureProof`): a title, then two counts, each over its name.
    static func picture(_ who: HabitOwner, _ habit: Habit) -> (title: String, counts: [(count: String, name: String)]) {
        let place = habit.home > 0 ? "no school in the building" : "no school"
        let near = habit.near == 0 ? "almost none" : habit.near >= habit.days ? "nearly all" : "about \(habit.near)"
        return (
            title: "Storm days with \(place), from \(habit.winters) \(habit.winters == 1 ? "winter" : "winters")",
            counts: [(count: "\(habit.none) of \(habit.days)", name: whose(who)), (count: near, name: nearby)]
        )
    }

    /// What goes with the picture (`message`).
    static func message(_ tier: Int, _ who: HabitOwner, _ fullName: String) -> String {
        let at = fullName.hasSuffix(".") ? String(fullName.dropLast()) : fullName
        let mine = who == HabitOwner.district ? "My district" : "My school"
        let said: String
        switch tier {
        case 1:
            said = "Look how cooked I am at \(at). \(mine) is super strict about snow days."
        case 2:
            said = "Lowkey cooked at \(at). \(mine) is kinda strict about snow days."
        case 3:
            said = "Zero drama at \(at). \(mine) is right in the middle on snow days."
        case 4:
            said = "Lowkey winning at \(at). \(mine) is kinda generous with snow days."
        default:
            said = "Look how not cooked I am at \(at). \(mine) is super generous with snow days."
        }
        return "\(said) \(ask)"
    }

    /// Words that read as one stay on one line of the picture (`together`): "snow days", "no school".
    static func together(_ text: String) -> String {
        let pairs: [(String, [String])] = [
            ("snow", ["day", "days", "globe"]), ("not", ["cook"]), ("super", ["strict"]), ("kinda", ["strict"]), ("an", ["igloo"]),
            ("on", ["easy", "hard", "normal"]), ("no", ["school"]), ("have", ["school"]),
        ]
        let words = text.split(separator: " ").map { String($0) }
        var said = words.first ?? ""
        for (before, word) in zip(words, words.dropFirst()) {
            let joins = pairs.contains { first, seconds in
                before.lowercased().hasSuffix(first) && seconds.contains { word.lowercased().hasPrefix($0) }
            }
            said += (joins ? SiteFormat.noBreakSpace : " ") + word
        }
        return said
    }
}
