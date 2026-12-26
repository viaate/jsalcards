// The words of the Home Screen's widget (Screens/Night.swift): one big word, and two short lines under it.
//
// Not public: no code outside SnowlightCore can name this table.

enum NightLines {
    /// "41", "%", "Chance of no school", "Tomorrow"; with the snow after the day where there is room for it.
    static func chance(_ chance: MySchoolModel.Chance, fraction: Double, when: ShownText) -> Night {
        let day = capital(when)
        let first = [SiteWords.chanceNoSchool]
        let amount = snow(chance.details)
        return Night(
            light: .chance(fraction), word: chance.number, sign: chance.percent,
            small: Night.Lines(first: first, second: [day]),
            wide: Night.Lines(first: first, second: [amount.flatMap { SiteFormat.dotted([day, $0]) }, day].compactMap { $0 })
        )
    }

    /// "5 to 8 in of snow", by the details' own row, "5 to 8 in by 8 AM"; nil where no amount is said.
    static func snow(_ details: ChanceDetails?) -> ShownText? {
        let row = details?.rows.first { $0.icon == .snow && $0.title.drawnString == ChanceWords.snow }
        guard let amount = row?.value?.drawnString.components(separatedBy: " by ").first else {
            return nil
        }
        return spaced(ShownText(amount), AppWords.ofSnow)
    }

    /// "Closed", "Today", "Posted 5:42 AM"; on the wide ones "Today · Posted 5:42 AM", "66 of 96 nearby schools": the day stands
    /// in the bright line right under the word, so that no closing of tomorrow is taken for today's. A late start and an early
    /// end say their time in the last line.
    static func posted(_ status: StatusKey, word: ShownText, when: ShownText, time: ShownText?, posted: ShownText?, isOld: Bool, count: ShownText?) -> Night {
        let day = capital(when)
        let last = [isOld ? posted : time ?? posted].compactMap { $0 }
        let plain = Night.Lines(first: [day], second: last)
        var wide = plain
        if let schools = count {
            wide = Night.Lines(first: last.isEmpty ? [day] : [SiteFormat.dotted([day] + last), day].compactMap { $0 }, second: [schools])
        }
        return Night(light: .posted(status, isNew: !isOld), word: word, sign: nil, small: plain, wide: wide, count: count)
    }

    /// "66 of 96 nearby schools"; nil where the school is the only one of them that is closed.
    static func count(_ posted: NightPosted?) -> ShownText? {
        guard let around = posted, around.nearClosed > 0,
              let closed = try? SiteFormat.number(Double(around.nearClosed + 1)), let all = try? SiteFormat.number(Double(around.near + 1)) else {
            return nil
        }
        return spaced(closed, AppWords.outOf, all, AppWords.nearbySchools)
    }

    /// "Not posted", "Today", "No closing or delay on file".
    static func nothing(_ when: ShownText) -> Night {
        let day = [capital(when)]
        return Night(
            light: .plain, word: AppWords.notPosted, sign: nil,
            small: Night.Lines(first: day, second: [AppWords.noClosingOnFile]),
            wide: Night.Lines(first: day, second: [AppWords.noClosingOrDelay, AppWords.noClosingOnFile])
        )
    }

    /// "No school", "Saturday", "Back Monday"; the weekend of a break too, whose next school day has its date, "Back Mon, Jan 4".
    /// On the other days of a break, which is most schools' and maybe not this one's: "Winter break", "Most schools off".
    static func off(day: String, isWeekend: Bool) -> Night? {
        guard let next = nextChance(day), let weekday = try? SiteFormat.weekday(day), let back = try? isWeekend && next.after == nil ? SiteFormat.weekday(next.day) : SiteFormat.day(next.day) else {
            return nil
        }
        let word = isWeekend ? AppWords.noSchool : next.after == .winter ? AppWords.winterBreak : next.after == .summer ? AppWords.summerBreak : AppWords.thanksgiving
        let lines = Night.Lines(first: [isWeekend ? weekday : AppWords.mostSchoolsOff], second: [spaced(AppWords.back, back)])
        return Night(light: .plain, word: word, sign: nil, small: lines, wide: lines)
    }

    /// "No update", "Since 6:12 PM", and that the phone is offline; "No data", "Tap to open", where nothing was ever had.
    static func old(since: ShownText?, isOffline: Bool) -> Night {
        let offline = isOffline ? [SiteWords.liveOffline] : []
        let lines = since.map { Night.Lines(first: [capital($0)], second: offline) } ?? Night.Lines(first: [AppWords.tapToOpen], second: offline)
        return Night(light: .out, word: since == nil ? AppWords.noData : AppWords.noUpdate, sign: nil, small: lines, wide: lines)
    }

    /// "Pick a school", "Tap to pick".
    static var pick: Night {
        let lines = Night.Lines(first: [AppWords.tapToPick], second: [])
        return Night(light: .pick, word: AppWords.pickASchool, sign: nil, small: lines, wide: lines)
    }

    /// "The chance of no school, and the closing when it is posted. Map © OpenStreetMap contributors."
    static var about: ShownText {
        return ShownText(spaced(AppWords.nightAbout, AppWords.map, MapWords.credit.openStreetMap).drawnString + AppWords.callItStop.drawnString)
    }

    /// "41%", "Chance of no school", "Tomorrow", made up, for the gallery.
    static var example: Night {
        let lines = Night.Lines(first: [SiteWords.chanceNoSchool], second: [capital(AppWords.tomorrow)])
        return Night(light: .chance(0.41), word: (try? SiteFormat.number(41)) ?? AppWords.nightSchool, sign: AppWords.percent, small: lines, wide: lines)
    }

    /// The same, said.
    static var exampleSpoken: ShownText {
        let chance = SiteWords.chanceNoSchool.drawnString
        let number = GlanceLines.percent(example.word)
        return GlanceLines.spoken([spaced(number, ShownText(chance.prefix(1).lowercased() + chance.dropFirst())), example.small.second.first])
    }

    /// Shapes: the system draws them in the place of these.
    static var loading: Night {
        let lines = Night.Lines(first: [SiteWords.chanceNoSchool], second: [capital(AppWords.tomorrow)])
        return Night(light: .plain, word: SiteWords.appName, sign: nil, small: lines, wide: lines)
    }

    /// "No u" of "No update"; nil for "Closed".
    static func beforeTail(_ word: ShownText) -> ShownText? {
        let letters = word.drawnString
        return letters.firstIndex { "gjpqy".contains($0) }.map { ShownText(String(letters[..<$0])) }
    }

    static func names(_ name: ShownText) -> [[ShownText]] {
        let space = AppWords.space.drawnString
        let words = name.drawnString.components(separatedBy: space)
        let cuts = words.indices.dropFirst().map { at in
            [words[..<at], words[at...]].map { ShownText($0.joined(separator: space)) }
        }
        return [[name]] + cuts
    }

    private static func capital(_ word: ShownText) -> ShownText {
        return ShownText(word.drawnString.prefix(1).uppercased() + word.drawnString.dropFirst())
    }

    private static func spaced(_ words: ShownText...) -> ShownText {
        return ShownText(words.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }
}
