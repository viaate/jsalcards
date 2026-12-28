import Foundation

// The days Call it has no pick for though the site gives them a chance: school days of the one
// calendar the chances are made by (Days/SchoolCalendar.swift) that many districts take off. On
// such a day nothing is posted by a school that was never going to open, so a pick of Closed would
// read as lost, and a planned day off that is posted would read as a snow day.
//
// A port of the pipeline's own list (pipeline/snowlight/predict/calendar.py `likely_break`), which
// keeps these days out of what the chances learn from for the same reason: the Monday to Wednesday
// of Thanksgiving week, December 18 to January 3, the third Mondays of January and February, the
// general Election Day, Veterans Day as observed, Columbus Day and Good Friday. No school's own
// calendar is read, so a school may well be open then: it has no pick that evening. Held to the
// pipeline over ten school years by CallItDaysTests.

/// Whether many districts take a day (YYYY-MM-DD) off (`likely_break`); false for a text that names
/// no day.
func isOffForMany(_ day: String) -> Bool {
    guard let start = siteDayStart(day) else {
        return false
    }
    let days = floorDivide(start, dayMs)
    let civil = civilFromDays(days)
    // December 18 is 1218, January 3 is 103.
    let monthDay = civil.month * 100 + civil.day
    if monthDay >= 1218 || monthDay <= 103 {
        return true
    }
    switch civil.month {
    case 1, 2:
        return days == monday(3, civil.year, civil.month)
    case 10:
        return days == monday(2, civil.year, 10)
    case 11:
        let feast = thanksgiving(civil.year)
        let isElection = days == monday(1, civil.year, 11) + 1
        return (days >= feast - 3 && days < feast) || isElection || days == veteransDay(civil.year)
    default:
        return days == goodFriday(civil.year)
    }
}

/// The first, second or third Monday of a month, by its count of days since 1970.
private func monday(_ which: Int64, _ year: Int64, _ month: Int64) -> Int64 {
    let first = daysFromCivil(year, month, 1)
    return first + Int64((8 - weekdayIndex(first)) % 7) + 7 * (which - 1)
}

/// The fourth Thursday of November.
private func thanksgiving(_ year: Int64) -> Int64 {
    let first = daysFromCivil(year, 11, 1)
    return first + Int64((11 - weekdayIndex(first)) % 7) + 21
}

/// Veterans Day as observed: November 11, or the Friday before a Saturday one or the Monday after a
/// Sunday one.
private func veteransDay(_ year: Int64) -> Int64 {
    let day = daysFromCivil(year, 11, 11)
    switch weekdayIndex(day) {
    case 6:
        return day - 1
    case 0:
        return day + 1
    default:
        return day
    }
}

/// The Friday before Easter Sunday, by the pipeline's own steps (the anonymous Gregorian algorithm).
private func goodFriday(_ year: Int64) -> Int64 {
    let golden = year % 19
    let century = year / 100
    let ofCentury = year % 100
    let correction = (century + 8) / 25
    let moon = (century - correction + 1) / 3
    let epact = (19 * golden + century - century / 4 - moon + 15) % 30
    let weekday = (32 + 2 * (century % 4) + 2 * (ofCentury / 4) - epact - ofCentury % 4) % 7
    let shift = (golden + 11 * epact + 22 * weekday) / 451
    let easter = epact + weekday - 7 * shift + 114
    return daysFromCivil(year, easter / 31, easter % 31 + 1) - 2
}
