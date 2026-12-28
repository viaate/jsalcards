// The one type a screen may draw.
//
// The chain that keeps the app from saying more than the site:
//   - what a view can draw is a `ShownText`;
//   - a `ShownText` is made only in this folder (`Words/`): its initializer is not
//     public, so no code outside SnowlightCore can make one, and a script keeps the
//     rest of this package from making one;
//   - this folder is the site's words, proven against the site's own code, plus the
//     short list of words only the app has.

import Foundation

/// A piece of text the app may show.
public struct ShownText: Equatable, Hashable, Sendable {
    /// The characters to draw.
    ///
    /// Named so that a script can keep every use of it to the one file of the app that
    /// turns a `ShownText` into drawn text. No other view reads it, so no view can hand
    /// these characters, or any others, to a control that takes a plain string.
    public let drawnString: String

    /// Not public: only SnowlightCore can make a `ShownText`.
    init(_ characters: String) {
        drawnString = characters
    }

    /// The same text cut at its spaces, each piece one word: for a text set in a line box
    /// smaller than its font, whose words a view stacks one under another where they do not fit
    /// on one line ("Early dismissal" as the big status, MySchool/StatusBlock.swift).
    public var words: [ShownText] {
        return drawnString.split(separator: " ").map { ShownText(String($0)) }
    }

    /// Each of its characters with all of the text up to and with it, by whose breadth a view sets that one alone: for a number
    /// whose figures turn one by one (Text/LiveCardView.swift).
    public var figures: [Figure] {
        return drawnString.indices.map { at in
            Figure(own: ShownText(String(drawnString[at])), upTo: ShownText(String(drawnString[...at])))
        }
    }

    public struct Figure: Equatable, Sendable {
        public let own: ShownText
        public let upTo: ShownText
    }

    /// Its parts between the site's dots, each to stand on a line of its own; one part where it has no dot.
    public var parts: [ShownText] {
        return drawnString.components(separatedBy: SiteFormat.dot).map { ShownText($0) }
    }

    /// The same text with a line break for each of the site's dots: a dot at the end of a line has nothing to part.
    public var stacked: ShownText {
        return ShownText(parts.map { $0.drawnString }.joined(separator: "\n"))
    }

    /// The same text with a no-break space at its end, which nobody sees: for a word drawn big with its letters
    /// set close, whose last letter iOS would else cut at the right by as much as they are ("Remote").
    public var whole: ShownText {
        return ShownText(drawnString + SiteFormat.noBreakSpace)
    }

    /// The same text with every space one that a line may break at: for the text sizes at which what no-break
    /// spaces hold together is wider than its room, where iOS would break inside a word.
    public var loose: ShownText {
        return ShownText(String(drawnString.map { String($0) == SiteFormat.noBreakSpace ? " " : $0 }))
    }

    /// The same text with every space a no-break one, but after the site's dot and at either end: a line of
    /// parts ("2 closed · 1 delayed · 1 remote ") then breaks between its parts, never inside one, and
    /// never starts with a dot.
    public var tight: ShownText {
        let characters: [Character] = Array(drawnString)
        let mark: String = SiteFormat.dot.filter { $0 != " " }
        var held = ""
        for (index, character) in characters.enumerated() {
            let isEnd: Bool = index == 0 || index == characters.count - 1
            let isAfterDot: Bool = index > 0 && String(characters[index - 1]) == mark
            if character == " ", isEnd == false, isAfterDot == false {
                held += SiteFormat.noBreakSpace
            } else {
                held.append(character)
            }
        }
        return ShownText(held)
    }

    /// The same text with each of its counts held together ("5 of 14", "8 of the same 14"): a line breaks before one or after it,
    /// never inside. For the text sizes at which a count has room on one line.
    public var counted: ShownText {
        let parts = HabitWords.parts(drawnString).enumerated().map { at, part in at % 2 == 1 ? ShownText(part).tight.drawnString : part }
        return ShownText(parts.joined())
    }
}

/// Every `ShownText` a model holds, in declaration order.
///
/// The words of a screen are read off its model with this, so nobody keeps that list by
/// hand and it cannot fall behind the model. It walks stored fields, optionals, arrays,
/// tuples and the payloads of enum cases. An absent optional and an empty array give
/// nothing. A plain string is not a `ShownText` and is never reported.
///
/// Screen models are values all the way down (structs and enums); a model that held a
/// reference type would not have that object's inherited fields walked.
public func shownTexts(in model: Any) -> [ShownText] {
    var found: [ShownText] = []
    collectShownTexts(in: model, into: &found)
    return found
}

private func collectShownTexts(in value: Any, into found: inout [ShownText]) {
    if let text = value as? ShownText {
        found.append(text)
        return
    }
    for child in Mirror(reflecting: value).children {
        collectShownTexts(in: child.value, into: &found)
    }
}
