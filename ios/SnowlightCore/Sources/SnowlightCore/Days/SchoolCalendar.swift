import Foundation

// The school days of the site's one calendar, and the next chance it gives
// (web/src/data/school-calendar.ts `isSchoolDay`, `nextChance`): Monday to Friday from August 15
// to June 15, except Thanksgiving Thursday and Friday and December 24 to January 1. It is the
// calendar the chances are made by and no school's own, so nothing here says that a school is
// off; it says which day the next chance is for. Held to the site by the golden family
// next-chance.json (NextChanceTests).

/// A long time off, by what most schools call it (`LongBreak`).
enum LongBreak: Equatable {
    case winter
    case summer
}

/// The next chance (`NextChance`).
struct NextChance: Equatable {
    /// The day it is for, YYYY-MM-DD.
    let day: String
    /// The day it first shows: the one before it.
    let shows: String
    /// The long break before it; nil on a weekend or at Thanksgiving.
    let after: LongBreak?
}

/// The long break a day is in (`longBreak`), by its count of days since 1970; nil for none.
private func longBreak(_ days: Int64) -> LongBreak? {
    let civil = civilFromDays(days)
    // December 24 is 1224, January 1 is 101.
    let monthDay = civil.month * 100 + civil.day
    if monthDay >= 1224 || monthDay == 101 {
        return LongBreak.winter
    }
    return monthDay > 615 && monthDay < 815 ? LongBreak.summer : nil
}

/// Whether a day is a school day in that calendar, by its count of days since 1970.
private func isSchoolDay(_ days: Int64) -> Bool {
    let weekday = weekdayIndex(days)
    if weekday == 0 || weekday == 6 || longBreak(days) != nil {
        return false
    }
    let civil = civilFromDays(days)
    guard civil.month == 11 else {
        return true
    }
    // Thanksgiving, the fourth Thursday of November, and the Friday after it.
    let isFeast = weekday == 4 && civil.day >= 22 && civil.day <= 28
    let isDayAfter = weekday == 5 && civil.day >= 23 && civil.day <= 29
    return !isFeast && !isDayAfter
}

/// Whether a day (YYYY-MM-DD) is a school day in the calendar the chances are made by
/// (`isSchoolDay`); false for a text that names no day.
func isSchoolDay(_ day: String) -> Bool {
    guard let start = siteDayStart(day) else {
        return false
    }
    return isSchoolDay(floorDivide(start, dayMs))
}

/// Whether the app says "No school" of a day (YYYY-MM-DD): a Saturday or a Sunday that no long break holds. A
/// break's days and Thanksgiving's are not told so, since the calendar is no school's own. The one rule of the
/// widgets, the live card, My School, the map's card and the saved schools; never true of a school day.
func isNoSchoolWeekend(_ day: String) -> Bool {
    guard let start = siteDayStart(day), let next = nextChance(day) else {
        return false
    }
    let weekday = weekdayIndex(floorDivide(start, dayMs))
    return (weekday == 0 || weekday == 6) && next.after == nil
}

/// The school day before `day`, for a day the file counts as one right after a closing
/// (`schoolDayBefore`): Friday for a Monday and for the Tuesday after Martin Luther King Jr. Day or
/// Presidents' Day (the third Monday of January and of February), else the day before. No file has
/// such a day after a longer break. Nil for a text that names no day.
func schoolDayBefore(_ day: String) -> String? {
    guard let start = siteDayStart(day) else {
        return nil
    }
    let days = floorDivide(start, dayMs)
    let civil = civilFromDays(days)
    let weekday = weekdayIndex(days)
    if weekday == 1 {
        return isoDay(start - 3 * dayMs)
    }
    let afterHoliday = weekday == 2 && civil.month <= 2 && civil.day >= 16 && civil.day <= 22
    return isoDay(start - (afterHoliday ? 4 : 1) * dayMs)
}

/// The next chance after `today`, a school's own day (`nextChance`): for the next school day, and
/// first shown the day before it, as each predictions file holds a day and the next one alone. The
/// break is the one in the whole run of days off around `today`: Saturday, January 2, is still
/// winter break, though its own weekend is not named one. Nil for a text that names no day.
func nextChance(_ today: String) -> NextChance? {
    guard let start = siteDayStart(today) else {
        return nil
    }
    let now = floorDivide(start, dayMs)
    var after: LongBreak?
    // Back over the days off that today is one of, then on to the next school day.
    var day = now
    while !isSchoolDay(day) {
        after = after ?? longBreak(day)
        day -= 1
    }
    day = now + 1
    while !isSchoolDay(day) {
        after = after ?? longBreak(day)
        day += 1
    }
    guard let next = isoDay(day * dayMs), let shows = isoDay((day - 1) * dayMs) else {
        return nil
    }
    return NextChance(day: next, shows: shows, after: after)
}
