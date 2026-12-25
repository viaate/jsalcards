// The chance section's headline (web/src/app/chance.ts `chanceView`, :1492-1621), ported for
// the app's My School: of everything the site's chance section says, the four answers the app
// reads (route-to-phone section 2, step 1a): the day the chance is for, the number, its line
// ("Chance of no school Tuesday") and the chance of a late start instead. Held to the site,
// string for string, by the golden family chance-view.json (ChanceHeroTests).
//
// What moved it, the night's chart and the why are the chance's details
// (Words/ChanceDetailLines.swift); the site's timeline is not drawn. None of it reaches these
// four answers. Where the site
// gives no section at all (no outlook, no day that is not decided or under way, a number or
// a day its formatters refuse), there is no headline.
//
// And the line in its place while the next chance is still to come (`waitLine`), held to the site
// by the golden family next-chance.json (NextChanceTests).
//
// Not public: no code outside SnowlightCore can name this table.

/// The chance section's headline (chance.ts `ChanceView`'s `day`, `number`, `meaning` and
/// `delay`).
struct ChanceHeadline: Equatable {
    /// The day the chance is for, YYYY-MM-DD, on the school's clock (`headlineDay`).
    let day: String
    /// "62", or "<1" and ">99" at the ends (`chanceFormat.chanceNumber`).
    let number: ShownText
    /// "Chance of no school Tuesday" (`chanceFormat.chanceOn`).
    let meaning: ShownText
    /// "21% chance of a late start instead" (`chanceFormat.delayInstead`), or nil where the
    /// chance of a delay is under 1% or its formatter refuses it.
    let delay: ShownText?
    /// "62%" (`format.chance`): what the site reads out in place of the drawn number and its
    /// sign (ui/ChanceSection.svelte:129-133, `<span class="sr-only">{chance.number}%</span>`,
    /// which is `format.chance` since `chanceNumber` is `format.chance` with its "%" cut,
    /// copy-chance.ts:491-494), and the word of the chance's chip over the map (route step 6,
    /// sheet D's D1: `format.chance`, copy-format.ts:274-283).
    let spoken: ShownText
    /// The chance of no school, 0 to 1, as the predictions file gives it: drawn as an amount
    /// (the marker's ring and the chip's pie), never as words.
    let noSchool: Double
}

enum ChanceLines {
    /// The headline of the site's chance section (chance.ts `chanceView`, :1492-1513 and
    /// :1587-1600): nil where it gives no section (no outlook, no day that is not decided or
    /// under way, or a number or a day its formatters refuse, `catch { return null; }`).
    /// `decidedToday` and `decidedTomorrow` are the school panel's `decided`
    /// (SchoolLines.decided).
    static func headline(_ outlook: Outlook?, decidedToday: Bool, decidedTomorrow: Bool, now: Int64) -> ChanceHeadline? {
        guard let forecast = headlineDay(outlook, decidedToday: decidedToday, decidedTomorrow: decidedTomorrow, now: now) else {
            return nil
        }
        guard let number = try? SiteFormat.chanceNumber(forecast.noSchool),
              let meaning = try? SiteFormat.chanceOn(forecast.day),
              let spoken = try? SiteFormat.chance(forecast.noSchool) else {
            return nil
        }
        var delay: ShownText?
        // `Math.round(forecast.delay * 100) >= 1`: for a number of 0 or more, Math.round's tie
        // goes up, as here; a chance below 0 is never 1 or more either way.
        if (forecast.delay * 100).rounded(.toNearestOrAwayFromZero) >= 1 {
            // A delay its formatter refuses is no line (`catch { delay = null; }`).
            delay = try? SiteFormat.delayInstead(forecast.delay)
        }
        return ChanceHeadline(day: forecast.day, number: number, meaning: meaning, delay: delay, spoken: spoken, noSchool: forecast.noSchool)
    }

    /// The same line for the card beside a posted status (`waitsBeside`), only where it names a day.
    static func namedWait(_ outlook: Outlook?, now: Int64) -> ShownText? {
        let line = waitLine(outlook, now: now)
        return line == SiteWords.chanceWaitLine ? nil : line
    }

    /// The line in the chance's place while the outlook waits (`waitsForNextDay`): when the next
    /// chance shows, and for which day, by the calendar the chances are made by (chance.ts
    /// `waitLine` for one outlook; the site asks it for several only in its area panel, which the
    /// app has not). Where the file and that calendar differ on tomorrow (a day off in the file
    /// alone), no day is named. The day is the school's own, so the line turns at its midnight.
    static func waitLine(_ outlook: Outlook?, now: Int64) -> ShownText {
        guard let found = outlook, let today = localDay(now, found.timeZone), let next = nextChance(today) else {
            return SiteWords.chanceWaitLine
        }
        if found.tomorrow == DayOutlook.noThreat, next.shows == today {
            return SiteWords.chanceWaitLine
        }
        return (try? SiteFormat.waiting(today: today, schoolToday: isSchoolDay(today), next: next)) ?? SiteWords.chanceWaitLine
    }
}
