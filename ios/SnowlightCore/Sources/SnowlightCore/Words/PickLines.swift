// The words of a school the search found, as the site's own list shows it (web/src/app/
// search.ts `shownName`, `nameParts` and the row's second line), and the counts the drawings
// write beside a heading. A name is the site's shown name (WrittenName.swift), or the one the
// index holds where it has one; a run of spaces the directory left in a name is one space, as
// the site's page draws it. Held to the site by the golden family search.json (SearchTests).
//
// Not public: no code outside SnowlightCore can name this table.

enum PickLines {
    /// A found school's name, cut where the typed text matched it.
    static func name(_ hit: SearchHit) -> [NameRun] {
        if let shown = hit.record.shown {
            return runs(Array(shown.utf16), hit.shownHighlight)
        }
        let raw = Array(hit.record.name.utf16)
        let layout = WrittenName.layout(raw, hint(hit.record))
        return runs(layout.flatMap { $0.text }, WrittenName.shownRanges(layout, raw, hit.highlight))
    }

    /// Where the name is from: a public school's id says its state.
    private static func hint(_ record: SearchRecord) -> WrittenName.Hint {
        return WrittenName.Hint(state: WrittenName.state(ofID: record.id), district: record.kind == .district)
    }

    /// A text cut into runs that matched and runs that did not (`nameParts`), with every run
    /// of spaces one space and none at either end.
    static func runs(_ text: [UInt16], _ ranges: [Range<Int>]) -> [NameRun] {
        var kept: [(unit: UInt16, strong: Bool)] = []
        for (at, unit) in text.enumerated() {
            let strong = ranges.contains { $0.contains(at) }
            if isSiteSpace(unit), kept.last.map({ isSiteSpace($0.unit) }) ?? true {
                continue
            }
            kept.append((unit: unit, strong: strong))
        }
        while let last = kept.last, isSiteSpace(last.unit) {
            kept.removeLast()
        }
        var out: [NameRun] = []
        var from = 0
        for at in 0..<kept.count where at + 1 == kept.count || kept[at + 1].strong != kept[from].strong {
            let part = String(decoding: kept[from...at].map { $0.unit }, as: UTF16.self)
            out.append(NameRun(text: ShownText(part), strong: kept[from].strong))
            from = at + 1
        }
        return out
    }

    /// A name's runs as one text: VoiceOver's label, and what Settings lists.
    static func whole(_ runs: [NameRun]) -> ShownText {
        return ShownText(runs.map { $0.text.drawnString }.joined())
    }

    /// A row's second line, "Wrenwood, PA", in the site's case; nil where the index has none.
    static func place(_ record: SearchRecord) -> ShownText? {
        let shown = String(decoding: WrittenName.cased(Array(record.sub.utf16)), as: UTF16.self)
        return shown.isEmpty ? nil : ShownText(shown)
    }

    /// A school as a row the search would have found, from its record: for one tapped on the map
    /// (Screens/MapCard.swift). Nil where the record has no shown name, or no id the app keeps.
    static func row(_ record: SchoolRecord, at spot: MapPlace?) -> PickRow? {
        guard let shown = record.shown, let id = parseSchoolId(record.id), id == record.id else {
            return nil
        }
        return PickRow(school: HomeSchool(id: id), name: runs(Array(shown.utf16), []), place: SchoolLines.town(record), spot: spot)
    }

    /// "4 schools", "1 school".
    static func count(_ count: Int) -> ShownText {
        return joined([number(count), count == 1 ? AppWords.school : AppWords.schools])
    }

    /// "2 of 5": how many schools are saved, and how many can be.
    static func saved(_ count: Int) -> ShownText {
        return joined([number(count), AppWords.of, number(SavedSchools.most)])
    }

    /// "Clear Recently searched": what VoiceOver says of a button that is only "Clear" beside its heading.
    static func clears(_ heading: ShownText) -> ShownText {
        return joined([AppWords.clear, heading])
    }

    /// "3 left": how many more schools can be saved.
    static func left(_ count: Int) -> ShownText {
        return joined([number(count), AppWords.left])
    }

    /// A name or a place kept with a saved school (State/ChosenSchools.swift), which was a
    /// ShownText of this file when it was picked; nil for an empty one.
    static func kept(_ text: String) -> ShownText? {
        return text.isEmpty ? nil : ShownText(text)
    }

    /// "Synthetic Middle School B is no longer listed.", said over the school shown in its place; "Your
    /// school" where no name was kept with it.
    static func noLongerListed(_ name: ShownText?) -> ShownText {
        return joined([name ?? AppWords.yourSchool, AppWords.isNoLongerListed])
    }

    /// "You can save 5 schools, so Synthetic Middle School B was taken off.", said on My School once a
    /// sixth is made the home school; "one" where no name was kept with it.
    static func takenOff(_ name: ShownText?) -> ShownText {
        return joined([AppWords.canSaveFive, name ?? AppWords.one, AppWords.wasTakenOff])
    }

    /// A small whole number (at most two digits here, so no mark between thousands).
    private static func number(_ value: Int) -> ShownText {
        return ShownText(String(value))
    }

    /// "Synthetic Middle School, Tarnby, MO", a line of the widget's editor where another school has the same name.
    static func chosen(_ name: ShownText, _ place: ShownText) -> ShownText {
        return ShownText(name.drawnString + ", " + place.drawnString)
    }

    private static func joined(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }
}
