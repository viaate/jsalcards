import Foundation

// By what name the others in a group know a person: the one they type, or a made-up one of two words, with which the field
// starts (Words/FriendNames.swift); and what the field does with each key (Screens/FriendsModel.swift, `FriendsForm`).
//
// Which name can be had is the server's to say (api/src/usernames/check.ts, `shownName` and `shownNameBlocked`). The phone
// has no list of words, and says of no name that it is all right. What it does before it asks is only what saves a round
// trip: the field takes no more than twenty letters, and the button waits for two.

/// What the others in a group read for a person, as the server keeps it.
public struct FriendName: Equatable, Hashable, Sendable {
    /// Two to twenty letters.
    let text: String

    /// How many made-up ones there are: forty first words, forty second ones.
    public static let count: Int = FriendNames.first.count * FriendNames.second.count

    /// The most letters of one, as the server counts them.
    static let most = 20
    /// The fewest letters of the alphabet in one.
    static let least = 2

    /// Nil for what is no line of a name's length, or has a sign in it that is not drawn or turns the line round.
    init?(_ text: String) {
        guard !text.isEmpty, text.utf16.count <= FriendName.most, text.unicodeScalars.allSatisfy(isDrawn) else {
            return nil
        }
        self.text = text
    }

    /// A made-up one, by its number: 0 to 1,599.
    public init?(number: Int) {
        guard number >= 0, number < FriendName.count else {
            return nil
        }
        text = FriendNames.whole(number)
    }
}

/// What a person is in a group: the name in the field, and a color by chance. The color is theirs and stays, whatever the
/// name: two people whose names begin alike still differ on the map.
public struct FriendFace: Equatable, Sendable {
    /// The field, as it stands. It is input, as a search is.
    public var field: SearchQuery
    /// 0 to 7.
    public let color: Int
    /// What the field was filled with, and has again where nothing is left in it.
    let given: FriendName
    /// Whether the phone made that name up; else the person has it already.
    private let isMadeUp: Bool
    /// How many made-up names were taken by themselves for one the server turned down.
    private let tries: Int

    /// The most of those, before the person is told.
    static let mostTries = 3

    private init(_ name: FriendName, color: Int, isMadeUp: Bool, tries: Int) {
        field = SearchQuery()
        field.typed = name.text
        self.color = min(max(color, 0), FriendColors.count - 1)
        given = name
        self.isMadeUp = isMadeUp
        self.tries = tries
    }

    /// Somebody who is in no group yet, with a made-up name.
    public init(name: FriendName, color: Int) {
        self.init(name, color: color, isMadeUp: true, tries: 0)
    }

    /// The person as their group knows them; nil without one.
    public init?(of book: FriendsBook) {
        guard let me = book.group?.me else {
            return nil
        }
        self.init(me.name, color: me.color, isMadeUp: false, tries: 0)
    }

    /// The same person with another made-up name.
    public func named(_ name: FriendName) -> FriendFace {
        return FriendFace(name: name, color: color)
    }

    /// Whether the field still has the made-up name it was given.
    public var isUntouched: Bool {
        return isMadeUp && field.typed == given.text
    }

    /// The same with the name it was given, where nothing is left in the field.
    public var settled: FriendFace {
        return field.isBlank ? FriendFace(given, color: color, isMadeUp: isMadeUp, tries: tries) : self
    }

    /// The person to ask for once more, without a word, after the server turned a made-up name down: with one it says is free,
    /// or with `other`. Nil where the person is told instead: they typed the name, or this was done three times.
    public func next(after problem: FriendsProblem, or other: FriendName?) -> FriendFace? {
        guard isUntouched, tries < FriendFace.mostTries else {
            return nil
        }
        switch problem {
        case .nameTaken(let free):
            return free.map { FriendFace($0, color: color, isMadeUp: true, tries: tries + 1) }
        case .nameBlocked:
            return other.map { FriendFace($0, color: color, isMadeUp: true, tries: tries + 1) }
        default:
            return nil
        }
    }

    /// The name as it is once its spaces are in order, which is all of it the server keeps.
    var name: String {
        return tidyName(field.typed)
    }

    /// Whether the server can be asked: there are two letters.
    var isEnough: Bool {
        return field.typed.unicodeScalars.filter(isNameLetter).count >= FriendName.least
    }
}

/// What becomes of a key, or of a text put in, in the field of a name.
public enum NameKey: Equatable, Sendable {
    /// iOS's own field writes it, as it is.
    case taken
    /// There is no room for it.
    case refused
    /// The keyboard's Done, which a field that can be of two lines gets as a line's end.
    case done
    /// As much of it as there is room for, on one line: the field with it, and where in its text it ends.
    case part(SearchQuery, end: Int)
}

extension SearchQuery {
    /// What a text, in units of UTF-16, does in the place of some of the field's, as iOS counts them. A name is one line of
    /// twenty letters at most: a letter too many is not taken, and of a longer text that is put in the start stays.
    public func key(_ units: [UInt16], at place: Range<Int>) -> NameKey {
        return key(String(decoding: units, as: UTF16.self), at: place)
    }

    func key(_ letters: String, at place: Range<Int>) -> NameKey {
        let units = typed.utf16
        guard place.upperBound <= units.count, let before = String(units.prefix(place.lowerBound)), let after = String(units.dropFirst(place.upperBound)) else {
            return NameKey.taken
        }
        guard letters.isEmpty || !letters.unicodeScalars.allSatisfy(isLineEnd) else {
            return NameKey.done
        }
        let line = String(String.UnicodeScalarView(letters.unicodeScalars.map { isLineEnd($0) ? " " : $0 }))
        if line == letters, letters.isEmpty || nameLength(before + letters + after) <= FriendName.most {
            return NameKey.taken
        }
        var part = String()
        for letter in before.isEmpty ? line.drop(while: { $0 == " " }) : line[...] {
            guard nameLength(before + part + String(letter) + after) <= FriendName.most else {
                break
            }
            part.append(letter)
        }
        guard !part.isEmpty else {
            return NameKey.refused
        }
        var field = self
        field.typed = before + part + after
        return NameKey.part(field, end: before.utf16.count + part.utf16.count)
    }

    /// The same for what is in the field already, should something come into it past the keys.
    public var asName: SearchQuery {
        let empty = SearchQuery()
        switch empty.key(typed, at: 0..<0) {
        case .taken:
            return self
        case .part(let field, _):
            return field
        case .refused, .done:
            return empty
        }
    }
}

/// A name with its spaces in order, as `shownName` of the server makes it: accents joined to their letters, a straight
/// apostrophe, one space between words, and no space or mark at the ends.
func tidyName(_ typed: String) -> String {
    let letters = typed.precomposedStringWithCanonicalMapping.unicodeScalars.map { letter -> Unicode.Scalar in
        switch letter.value {
        case 0x2018, 0x2019, 0x02BB, 0x02BC:
            return "'"
        case 0x09, 0x0A, 0x0D, 0xA0:
            return " "
        default:
            return letter
        }
    }
    let words = String(String.UnicodeScalarView(letters)).split(separator: " ").joined(separator: " ")
    let marks: Set<Character> = [" ", "-", "'", ".", "_"]
    let start = words.drop { marks.contains($0) }
    let ends = start.reversed().prefix { marks.contains($0) }.count
    return String(start.dropLast(ends))
}

/// How long a text is by the server's count, with its accents joined to their letters.
private func nameLength(_ text: String) -> Int {
    return text.precomposedStringWithCanonicalMapping.utf16.count
}

private func isLineEnd(_ letter: Unicode.Scalar) -> Bool {
    return [0x0A, 0x0B, 0x0C, 0x0D, 0x85, 0x2028, 0x2029].contains(letter.value)
}

private func isNameLetter(_ letter: Unicode.Scalar) -> Bool {
    switch letter.properties.generalCategory {
    case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter:
        return true
    default:
        return false
    }
}

/// Whether a sign stands on a line as itself.
private func isDrawn(_ letter: Unicode.Scalar) -> Bool {
    switch letter.properties.generalCategory {
    case .control, .format, .surrogate, .privateUse, .unassigned, .lineSeparator, .paragraphSeparator:
        return false
    default:
        return true
    }
}
