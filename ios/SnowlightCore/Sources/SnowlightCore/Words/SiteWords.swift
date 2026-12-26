// The site's fixed words, each beside its key path in web/src/copy.ts (and, for the details
// and the chance's two lines, web/src/copy-details.ts and web/src/copy-chance.ts).
//
// Not public: no code outside SnowlightCore can name this table, so a view can never
// reach past its screen model for a word. Tests reach it with `@testable import` and
// compare each word with the site's own, read from the golden files copy.json and
// details.json, which the generator writes by loading the site's own modules.

/// A status's line for today, for tomorrow, and the word that leads a dated day
/// (`copy.statusLine.<status>`).
struct StatusLineWords {
    let today: ShownText
    let tomorrow: ShownText
    let on: ShownText
}

enum SiteWords {
    /// `copy.appName`
    static let appName = ShownText("Snowlight")

    // The titles of the three pages Settings links to (golden family `pages`).

    /// `howCopy.title` (web/src/copy-how.ts)
    static let howTitle = ShownText("How Snowlight guesses")
    /// `appPrivacyCopy.title` (web/src/copy-app-privacy.ts)
    static let privacyTitle = ShownText("Privacy policy")
    /// `supportCopy.title` (web/src/copy-support.ts)
    static let supportTitle = ShownText("Support")

    /// `copy.search.placeholder`
    static let searchPlaceholder = ShownText("Search a school, city, or ZIP")
    /// `copy.search.clear`: the VoiceOver label of the button that empties the field.
    static let searchClear = ShownText("Clear search")

    /// `copy.map.label`: the map view's VoiceOver label (M3 SPEC r6 4.2).
    static let mapLabel = ShownText("Map of weather school closings")
    /// `copy.map.locate`
    static let mapLocate = ShownText("Show my area")
    /// `copy.map.attribution`
    static let mapAttribution = ShownText("Map attribution")
    /// `copy.map.closePopup`
    static let mapClosePopup = ShownText("Close")
    /// `flightsCopy.back`, as the chance's Why page has it.
    static let back = ShownText(ChanceWords.back)
    /// `copy.legend.label`
    static let legendLabel = ShownText("Legend")

    /// `copy.open.today`: said of a school that said so itself (Files/OpensFile.swift).
    static let openToday = ShownText("Open today")

    // Status names: `copy.status.*`.

    /// `copy.status.closed`
    static let statusClosed = ShownText("Closed")
    /// `copy.status.delayed`
    static let statusDelayed = ShownText("Delayed")
    /// `copy.status.remote`
    static let statusRemote = ShownText("Remote")
    /// `copy.status.earlyDismissal`
    static let statusEarlyDismissal = ShownText("Early dismissal")

    /// A status's name (`copy.status[STATUS_KEYS[code]]`).
    static func status(_ status: ClosingStatus) -> ShownText {
        switch status {
        case .closed:
            return statusClosed
        case .delayed:
            return statusDelayed
        case .remote:
            return statusRemote
        case .earlyDismissal:
            return statusEarlyDismissal
        }
    }

    // A school's status line: `copy.statusLine.*.{today, tomorrow, on}`.

    /// `copy.statusLine.closed`
    static let statusLineClosed = StatusLineWords(
        today: ShownText("Closed today"),
        tomorrow: ShownText("Closed tomorrow"),
        on: ShownText("Closed")
    )
    /// `copy.statusLine.delayed`
    static let statusLineDelayed = StatusLineWords(
        today: ShownText("Delayed start today"),
        tomorrow: ShownText("Delayed start tomorrow"),
        on: ShownText("Delayed start")
    )
    /// `copy.statusLine.remote`
    static let statusLineRemote = StatusLineWords(
        today: ShownText("Remote learning today"),
        tomorrow: ShownText("Remote learning tomorrow"),
        on: ShownText("Remote learning")
    )
    /// `copy.statusLine.earlyDismissal`
    static let statusLineEarlyDismissal = StatusLineWords(
        today: ShownText("Early dismissal today"),
        tomorrow: ShownText("Early dismissal tomorrow"),
        on: ShownText("Early dismissal")
    )

    /// A status's line (`copy.statusLine[STATUS_KEYS[code]]`).
    static func statusLine(_ status: ClosingStatus) -> StatusLineWords {
        switch status {
        case .closed:
            return statusLineClosed
        case .delayed:
            return statusLineDelayed
        case .remote:
            return statusLineRemote
        case .earlyDismissal:
            return statusLineEarlyDismissal
        }
    }

    /// `copy.days.today`
    static let daysToday = ShownText("Today")
    /// `copy.days.tomorrow`
    static let daysTomorrow = ShownText("Tomorrow")

    /// `copy.live.updated`
    static let liveUpdated = ShownText("Updated")
    /// `copy.live.offline`
    static let liveOffline = ShownText("Offline")

    /// `copy.nav.live`
    static let navLive = ShownText("Live")

    /// `copy.detail.posted`
    static let detailPosted = ShownText("Posted")
    /// `copy.detail.confirmed`
    static let detailConfirmed = ShownText("Confirmed by our team")
    /// `copy.detail.phone`
    static let detailPhone = ShownText("Phone")
    /// `copy.detail.address`
    static let detailAddress = ShownText("Address")
    /// `copy.actions.share`
    static let share = ShownText("Share")

    /// `chanceCopy.noSchool` (copy-chance.ts)
    static let chanceNoSchool = ShownText("Chance of no school")
    /// `chanceCopy.waitLine` (copy-chance.ts): in the chance's place while the file holds no
    /// school day ahead yet (`waitsForNextDay`, Days/ChanceDay.swift) and its days are not the
    /// ones the calendar gives, so no day can be named (`ChanceLines.waitLine`).
    /// `SiteFormat.waiting` says it with the day.
    static let chanceWaitLine = ShownText("The chance of no school shows up here the day before each school day.")

    /// `detailsCopy.said.*` (copy-details.ts), one sentence per detail code, in code order
    /// (the generated `Detail` codes 0 to 21).
    static let detailSentences: [ShownText] = [
        // 0 students_and_staff
        ShownText("For students and staff."),
        // 1 staff_report
        ShownText("Staff go in, students stay home."),
        // 2 staff_late
        ShownText("Staff start late too."),
        // 3 buses_snow_routes
        ShownText("Buses run snow routes."),
        // 4 buses_emergency_routes
        ShownText("Buses run emergency routes."),
        // 5 buses_paved_roads
        ShownText("Buses run on paved roads only."),
        // 6 buses_limited
        ShownText("Buses run limited routes."),
        // 7 no_buses
        ShownText("No buses."),
        // 8 no_breakfast
        ShownText("No breakfast."),
        // 9 no_lunch
        ShownText("No lunch."),
        // 10 no_hot_lunch
        ShownText("No hot lunch."),
        // 11 grab_and_go
        ShownText("Grab-and-go meals."),
        // 12 no_am_prek
        ShownText("No morning pre-K."),
        // 13 no_pm_prek
        ShownText("No afternoon pre-K."),
        // 14 no_prek
        ShownText("No pre-K."),
        // 15 activities_cancelled
        ShownText("Activities cancelled."),
        // 16 after_school_cancelled
        ShownText("After-school activities cancelled."),
        // 17 evening_cancelled
        ShownText("Evening activities cancelled."),
        // 18 childcare_closed
        ShownText("Childcare closed."),
        // 19 childcare_open
        ShownText("Childcare open."),
        // 20 offices_closed
        ShownText("Offices closed."),
        // 21 offices_open
        ShownText("Offices open."),
    ]
}
