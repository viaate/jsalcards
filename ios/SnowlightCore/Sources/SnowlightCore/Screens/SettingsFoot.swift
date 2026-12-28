import Foundation

// The foot of Settings: that no school makes this app, with the link to the site's Support page (the App Store asks
// for both), and whose map data its maps are drawn from; when this copy of the app stops opening, with the button that has the phone say so the day
// before (lead R39); and the drawing's last row (settings-light.html), the app's name over its links to
// two of the site's own pages. And the same line for the top of My School in the
// copy's last two days, where it is seen in time by a person who never opens Settings.
//
// Where the app holds no profile (a simulator, and so every picture and test, and a copy from the App
// Store), or one that lists no phones (Files/InstallEnd.swift), or the phone's zone is not on the app's
// list, nothing is said of an end. Once the end is past nothing is said either: the
// line would be false, and iOS no longer opens the app.

/// Where the notice of the day before stands, as the phone last said it.
public enum InstallReminder: Equatable, Sendable {
    /// None is set.
    case none
    /// One is set.
    case set
    /// It was asked for and iOS does not let the app show one.
    case refused
}

/// What the phone says as the end is told: its clock, its zone's name as bytes, and whether it is set
/// to 24 hours.
public struct InstallClock: Equatable, Sendable {
    let now: Int64
    let zone: String?
    let hours24: Bool

    public init(now: Int64, zone: Data, hours24: Bool) {
        self.now = now
        self.zone = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        self.hours24 = hours24
    }
}

/// How long before the end My School says it too: the copy's last two days.
private let lastDaysMs: Int64 = 2 * dayMs

/// The minute of the day before at which the phone gives its notice: 6 PM, when a person is up, and
/// the evening before a school day is still ahead. The end itself can be in the middle of the night.
private let remindMinute: Int64 = 18 * 60

extension InstallEnd {
    /// The line that says it, until it is past.
    public func line(_ clock: InstallClock) -> ShownText? {
        guard clock.now < at, let zone = clock.zone else {
            return nil
        }
        return InstallLines.worksUntil(at, zone: zone, hours24: clock.hours24)
    }

    /// The same line in the last two days, for the top of My School; nil before them.
    public func lastDaysLine(_ clock: InstallClock) -> ShownText? {
        return at - clock.now <= lastDaysMs ? line(clock) : nil
    }

    /// How long until the notice of the day before is due, in seconds; nil where that time
    /// is past, so no notice can be set, and for a clock not known.
    public func remindsIn(_ clock: InstallClock) -> Double? {
        guard let zone = clock.zone, let lastDay = localDay(at, zone), let start = siteDayStart(lastDay),
              let dayBefore = isoDay(start - dayMs), let due = atWall(dayBefore, remindMinute, zone), due > clock.now else {
            return nil
        }
        return Double(due - clock.now) / 1000
    }

    /// What the notice says, whatever the day.
    public static var notice: ShownText {
        return AppWords.stopsOpeningTomorrow
    }
}

/// The foot of Settings.
public struct SettingsFoot: Equatable, Sendable {
    /// When this copy stops opening, and the button under it.
    public struct Install: Equatable, Sendable {
        public let line: ShownText
        /// The button that sets the notice of the day before, and takes it back; nil once that time
        /// is past.
        public let remind: ShownText?
        /// Whether the notice is set.
        public let isSet: Bool
        /// The button to the app's page in iOS Settings, in the other's place where iOS refused.
        public let openSettings: ShownText?
    }

    /// One of the links.
    public struct Link: Equatable, Sendable {
        public let title: ShownText
        public let page: SitePage
    }

    /// Whose map data the maps are drawn from: the two names the map's own credit has, each a link (the kit's
    /// Map/MapNames.swift holds the addresses, which are the site's).
    public struct MapData: Equatable, Sendable {
        public let title: ShownText
        public let openMapTiles: ShownText
        public let openStreetMap: ShownText
    }

    /// That no school or government makes this app, and that it can be wrong.
    public let maker: ShownText
    /// Support, under that line.
    public let support: Link
    /// Beside Support: opens the licenses that travel with the app.
    public let licenses: ShownText
    /// "Map data" and its two links, under Support.
    public let mapData: MapData
    public let install: Install?
    public let name: ShownText
    /// Where the temperature outside comes from, over the links.
    public let temperature: ShownText
    /// How Snowlight guesses, then the privacy policy.
    public let links: [Link]

    public init(end: InstallEnd?, clock: InstallClock, reminder: InstallReminder) {
        if let known = end, let line = known.line(clock) {
            let canRemind = known.remindsIn(clock) != nil
            let isRefused = reminder == .refused
            install = Install(
                line: line,
                remind: canRemind && !isRefused ? AppWords.remindMeTheDayBefore : nil,
                isSet: canRemind && reminder == .set,
                openSettings: canRemind && isRefused ? AppWords.openSettings : nil
            )
        } else {
            install = nil
        }
        maker = AppWords.notBySchool
        support = SettingsFoot.link(to: .support)
        licenses = AppWords.licenses
        mapData = MapData(title: AppWords.mapData, openMapTiles: AppWords.openMapTiles, openStreetMap: AppWords.openStreetMap)
        name = SiteWords.appName
        temperature = AppWords.temperatureComesFrom
        links = [SettingsFoot.link(to: .how), SettingsFoot.link(to: .privacy)]
    }

    private static func link(to page: SitePage) -> Link {
        return Link(title: SettingsFoot.title(of: page), page: page)
    }

    private static func title(of page: SitePage) -> ShownText {
        switch page {
        case .how:
            return SiteWords.howTitle
        case .privacy:
            return SiteWords.privacyTitle
        case .support:
            return SiteWords.supportTitle
        }
    }
}
