import Foundation

// What the Pick screen shows ("Pick your school", approved draft 3's onboarding-pick), and what
// the Search tab shows under its field: the schools found for what is typed, or nearest to the
// phone. The site's engine finds them (Search/SearchEngine.swift), and Screens/SchoolFinder.swift
// says which of its answers become rows, and in what order.
//
// Questions are numbered as they are asked (`PickState`), and an answer to an older question
// never takes the place of a newer one's, however late it comes.

/// One stretch of a school's name, stronger where it matched what was typed.
public struct NameRun: Equatable, Sendable {
    public let text: ShownText
    public let strong: Bool
}

/// A school to pick.
public struct PickRow: Equatable, Sendable {
    public let school: HomeSchool
    public let name: [NameRun]
    /// Where it is, "Wrenwood, PA"; nil where the index does not say.
    public let place: ShownText?
    /// The same on the map, as the index has it, for a map behind the rows (Screens/PickMap.swift).
    public let spot: MapPlace?

    init(school: HomeSchool, name: [NameRun], place: ShownText?, spot: MapPlace? = nil) {
        self.school = school
        self.name = name
        self.place = place
        self.spot = spot
    }

    /// The whole name, for VoiceOver.
    public var whole: ShownText {
        return PickLines.whole(name)
    }
}

/// A place to look for schools around: where the phone is, or where the home school is. It orders
/// what is found, on the phone (`SchoolFinder`), and nothing else reads it: where the phone is, is
/// never written down and never sent.
public struct PhonePlace: Equatable, Sendable {
    let latitude: Double
    let longitude: Double

    /// Nil for numbers that are no place on Earth.
    public init?(latitude: Double, longitude: Double) {
        guard latitude.isFinite, longitude.isFinite, abs(latitude) <= 90, abs(longitude) <= 180 else {
            return nil
        }
        self.latitude = latitude
        self.longitude = longitude
    }
}

/// What the Pick screen, or the Search tab, knows while it is open: the question last asked, the
/// newest answer that came, whether the list of schools is there, and the school tapped.
public struct PickState: Equatable, Sendable {
    /// The number of the last question; questions count from 1.
    private var asked = 0
    /// The number of the question the rows answer, or the last one withdrawn.
    private var answered = 0
    /// The newest answer; nil where nothing is asked.
    private var list: PickList?
    /// The list of schools could not be read, and is being asked for again.
    private var failed = false
    /// The list of schools is being read: the screen is open and it is not there yet.
    private var reading = false
    /// The phone does not let the app know where it is, and was asked by a tap.
    private var refused = false
    /// The newest question is which schools are near the phone.
    private var near = false
    /// The school tapped.
    public private(set) var chosen: PickRow?

    public init() {}

    /// A question asked: gives its number, which its answer hands back. `nearPhone` where it is which
    /// schools are near the phone, and not what is typed.
    public mutating func ask(nearPhone: Bool = false) -> Int {
        refused = false
        near = nearPhone
        asked += 1
        return asked
    }

    /// The question withdrawn (the field emptied, or the phone's place not given): nothing is
    /// shown, and no answer on its way will be.
    public mutating func withdraw() {
        refused = false
        near = false
        asked += 1
        answered = asked
        list = nil
        chosen = nil
    }

    /// "Use my location" was tapped, and the phone does not let the app have it: the question is
    /// withdrawn, and the screen says so until the next one, or until the phone does (`allowed`).
    /// Gives the line it says, for VoiceOver to say at each tap: a second one changes nothing seen.
    public mutating func refuse() -> ShownText {
        withdraw()
        refused = true
        return AppWords.locationOff
    }

    /// The phone may let the app know where it is now: what said that it does not goes.
    public mutating func allowed() {
        refused = false
    }

    /// Whether the screen says that the phone does not let the app know where it is.
    public var isRefused: Bool {
        return refused
    }

    /// Whether what is shown, or looked for, is of the phone's place: also that the phone does not give it.
    public var isNear: Bool {
        return near || refused
    }

    /// Whether nothing is asked, so that Search has its own page (Screens/SearchStart.swift): also while the
    /// list of schools is on its way or did not come.
    public var isAtRest: Bool {
        return list == nil && asked == answered && !refused
    }

    /// An answer to question `number`: shown unless a newer one's is, or it was withdrawn. The
    /// school tapped stays tapped while it is still among the rows.
    public mutating func answer(_ found: PickList, to number: Int) {
        guard number > answered, number <= asked else {
            return
        }
        answered = number
        list = found
        failed = false
        if let school = chosen?.school, !found.rows.contains(where: { $0.school == school }) {
            chosen = nil
        }
    }

    /// The list of schools did not come; it is asked for again by the caller.
    public mutating func failedToLoad() {
        failed = true
    }

    /// The screen opened: the list of schools is asked for, and how the tries ended when it was open
    /// before says nothing of this one.
    public mutating func opened() {
        reading = true
        failed = false
    }

    /// The list of schools is there.
    public mutating func loaded() {
        failed = false
        reading = false
    }

    /// A row tapped.
    public mutating func choose(_ row: PickRow) {
        chosen = row
    }

    /// What is under the field now.
    var found: PickFound {
        let waits = asked > answered
        if let list = list {
            // The newest answer stays while a newer question is being answered.
            return list.rows.isEmpty ? (waits ? .looking : .none) : .rows(list)
        }
        if waits {
            return failed ? .failed : .looking
        }
        if refused {
            return .refused
        }
        // Nothing is asked. A first try still on its way says nothing on the screen; one that failed
        // does, before a name is typed for nothing.
        if failed {
            return .failed
        }
        return reading ? .reading : .nothing
    }
}

/// What is under the field.
enum PickFound: Equatable {
    /// Nothing is asked.
    case nothing
    /// Nothing is asked, and the first try for the list of schools is still on its way.
    case reading
    case looking
    /// The list of schools did not come, whether anything is asked or not.
    case failed
    /// The phone does not let the app know where it is.
    case refused
    /// No school matches.
    case none
    case rows(PickList)

    /// The schools found; none in any other state.
    var rows: [PickRow] {
        if case .rows(let list) = self {
            return list.rows
        }
        return []
    }
}

/// What the screens draw under the field: nothing, one line, or the schools found.
public enum PickResults: Equatable, Sendable {
    case nothing
    /// Nothing is drawn, and VoiceOver reads the line: the list of schools is on its way for the
    /// first time and nothing is typed yet, so nothing on the screen says it (lead ruling R36d).
    case unseen(ShownText)
    case line(ShownText)
    /// The phone does not let the app know where it is: the line that says so, and the button that
    /// opens the app's own page in iOS Settings (lead R37).
    case refused(ShownText, open: ShownText)
    /// The heading, the count beside it and the rows; no count where the list is not whole, since it
    /// would read as if there were no more.
    case found(heading: ShownText, count: ShownText?, rows: [PickRow])

    /// Whether anything is drawn under "Use my location", which then has a line under it.
    public var isDrawn: Bool {
        switch self {
        case .nothing, .unseen:
            return false
        case .line, .refused, .found:
            return true
        }
    }

    public init(_ state: PickState) {
        switch state.found {
        case .nothing:
            self = .nothing
        case .reading:
            self = .unseen(AppWords.loadingSchools)
        case .looking:
            self = .line(AppWords.findingYourSchool)
        case .failed:
            self = .line(AppWords.couldntLoadSchools)
        case .refused:
            self = .refused(AppWords.locationOff, open: AppWords.openSettings)
        case .none:
            self = .line(AppWords.noSchoolsFound)
        case .rows(let list):
            self = .found(heading: AppWords.results, count: list.isWhole ? PickLines.count(list.rows.count) : nil, rows: list.rows)
        }
    }
}

/// The Pick screen: its words, in the order drawn, and what is found.
public struct PickModel: Equatable, Sendable {
    /// The wordmark over the map's ground.
    public let brand: ShownText
    public let title: ShownText
    /// The button that puts it off: the app goes on to its map, with no school.
    public let notNow: ShownText
    /// The line under the title: the drawing's, or that the picked school has left the list.
    public let lede: ShownText
    /// The empty field's prompt, the site's own.
    public let prompt: ShownText
    public let useMyLocation: ShownText
    public let neverSent: ShownText
    public let results: PickResults
    public let goOn: ShownText

    /// `gone` where the screen is back because the site's directory no longer has the school
    /// picked: the line under the title then says so, in place of the drawing's (lead ruling R36d).
    public init(_ state: PickState, gone: Bool = false) {
        brand = SiteWords.appName
        title = AppWords.pickYourSchool
        notNow = AppWords.notNow
        lede = gone ? AppWords.schoolGone : AppWords.opensToItEveryTime
        prompt = SiteWords.searchPlaceholder
        useMyLocation = AppWords.useMyLocation
        neverSent = AppWords.neverSentToUs
        results = PickResults(state)
        goOn = AppWords.goOn
    }

    /// VoiceOver's label of the button that empties the field.
    public static var clear: ShownText {
        return SiteWords.searchClear
    }
}
