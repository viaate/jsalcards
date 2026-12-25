import Foundation

// Call it's record (lane callit2): what a person has got right, which no storm sets back to nothing. In most
// places nearly every evening stands at 1%, so a pick is free and brings no flakes, and one wrong pick ends the streak.
//
// Two things are kept, both the person's, over all their schools, as the flakes are:
//   - the best streak there has been;
//   - for one school year, July 1 to June 30 by the pick's day, how many picks were told, how many of them the
//     person got right, and how many the forecast would have. The app knows the chance each pick was made at, so
//     it knows what the forecast called: Closed from 50% up, Open below. Beside them, not shown, how many picks
//     the person set aside in it ("My school was closed"), which has an end (`CallIt.asideMost`).
//
// A day given back counts for neither side. The first pick told of a new school year starts the counts again;
// the best streak stays. They are counted as picks settle, not from the rows kept, which are the last 40: only
// a game kept before there was a record is filled from its rows, once.
//
// Held by CallItRecordTests.

extension CallIt {
    /// The chance of no school from which the forecast's own call is Closed, in the whole percent shown.
    static let forecastCallsClosedFrom = 50
}

extension CallItPast {
    /// Whether the forecast had the day right, at the chance the pick was made at; nil for a day given back.
    var isForecastRight: Bool? {
        guard end != CallItEnd.returned else {
            return nil
        }
        let wasNoSchool = (side == CallSide.closed) == (end == CallItEnd.won)
        return wasNoSchool == (percent >= CallIt.forecastCallsClosedFrom)
    }
}

/// The calendar year a day's school year begins in: 2026 for July 1, 2026 to June 30, 2027; nil for a text that
/// names no day.
func schoolYear(of day: String) -> Int? {
    guard let start = siteDayStart(day) else {
        return nil
    }
    let civil = civilFromDays(floorDivide(start, dayMs))
    return Int(civil.month >= 7 ? civil.year : civil.year - 1)
}

/// The picks told in one school year, and who had them right.
struct CallItYear: Equatable {
    /// The calendar year it begins in (`schoolYear`).
    let from: Int
    /// The picks told; one given back is none.
    var told: Int
    /// Those the person had right, and those the forecast had.
    var yours: Int
    var forecasts: Int
    /// The picks the person set aside.
    var aside: Int

    /// The counts with one more settled pick. A pick of a later school year starts them again; one of an earlier
    /// year, told late, and one given back change nothing.
    static func counting(_ pick: CallItPast, in held: CallItYear?) -> CallItYear? {
        guard let forecast = pick.isForecastRight, let from = schoolYear(of: pick.day), from >= held?.from ?? from else {
            return held
        }
        var year = CallItYear(from: from, told: 0, yours: 0, forecasts: 0, aside: 0)
        if let same = held, same.from == from {
            year = same
        }
        year.told += 1
        year.yours += pick.end == CallItEnd.won ? 1 : 0
        year.forecasts += forecast ? 1 : 0
        return year
    }

    /// The counts without a wrong pick that was in them, once the person has set its day aside, and that one more
    /// was.
    func settingAside(_ pick: CallItPast) -> CallItYear {
        guard schoolYear(of: pick.day) == from, let forecast = pick.isForecastRight, told > yours else {
            return self
        }
        var year = self
        year.told -= 1
        year.forecasts = min(max(0, forecasts - (forecast ? 1 : 0)), year.told)
        year.aside += 1
        return year
    }
}

/// The record as the screen tells it at a moment.
struct CallItRecord: Equatable {
    /// This school year's counts; nil with no pick told in it.
    let year: CallItYear?
    /// The best streak; nil where it is the one there is, or none.
    let best: Int?
    /// When this may read another way by the clock alone: the reader's July 1.
    let turnsAt: Int64?
}

/// The most right picks in a row in settled picks, latest first. A day given back ends no run.
func longestRun(_ past: [CallItPast]) -> Int {
    var run = 0
    var longest = 0
    for pick in past.reversed() {
        switch pick.end {
        case .won:
            run += 1
        case .lost:
            // The streak kept with the last wrong pick can have begun before the rows do.
            longest = max(longest, pick.ended ?? 0)
            run = 0
        case .returned:
            break
        }
        longest = max(longest, run)
    }
    return longest
}
