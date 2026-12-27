import Foundation

// Where the live files are: the two roots the site's build names, the first on the live host,
// the second serving the same files on the site's own domain, for a network that blocks the
// live host by name (.github/workflows/preview.yml, the defaults of VITE_SNOWLIGHT_LIVE_ROOT and
// VITE_SNOWLIGHT_LIVE_FALLBACK; status/shared/live-proxy.ts). Which of the two a read asks, and
// when, is State/LiveRoots.swift's to say.
//
// The site's list of its files (Files/SiteFiles.swift, "live") says which roots the site's own
// page was built with. Where it names others than the two written here, the app reads those, as
// the page does: so the site may move its live files and the app follows with no new version. A
// root from the list is taken only where the site's own rule for one would take it (web/src/pwa/
// config.ts `liveRootOf`: https, a folder, no query, fragment or credentials), and of those only
// in its plainest form (`isLiveRoot`), so nothing a server sends can name anything but a folder on
// a named host; the files asked for there are always the nine below and one more for a widget. One,
// a day's, is named by a real calendar day and by nothing else (`LiveDay`); that one more, one of the
// parts the chances are cut into, and one of the files of how easily schools close by a number the app
// works out from a school's id (`LivePart`); and the standing file by its stamp (`StandingStamp`).
//
// This file and Files/SiteFiles.swift are the two of SnowlightCore that make an address, each in
// one form (tools/check-ios.mjs, rule core.address, which holds the two roots to the site's
// build). Nothing is read here: only the kit's Net/ does.

/// The live root the site's build names first.
private let firstLiveRoot = "https://viaate.github.io/snowlight-live/v1/"

/// The second one it names, on the site's own domain.
private let secondLiveRoot = "https://status.snowlightmap.com/api/live/v1/"

/// A live root: one of the two above, or one the site's list names that passed `isLiveRoot`.
struct LiveRoot: Equatable, Sendable {
    let text: String

    private init(written text: String) {
        self.text = text
    }

    /// A root the site's list names; nil for text that is not one.
    init?(served text: String?) {
        guard let root = text, isLiveRoot(Array(root.utf8)) else {
            return nil
        }
        self.text = root
    }

    static let first = LiveRoot(written: firstLiveRoot)
    static let second = LiveRoot(written: secondLiveRoot)
}

/// The roots the live files are read from.
struct LiveRootPair: Equatable, Sendable {
    let first: LiveRoot
    /// The root asked when the first does not answer; nil for none, and then every read goes to
    /// the first alone, as in a build of the site without one.
    let second: LiveRoot?

    /// The two this app was built with.
    static let built = LiveRootPair(first: LiveRoot.first, second: LiveRoot.second)

    /// The roots a list of the site's names; nil where it names no first one, and then the two
    /// this app was built with stand. A second one that is no root, or is the first again, is
    /// none, as in the site (`builtFetch`, live-roots.ts).
    init?(root: String?, fallback: String?) {
        guard let first = LiveRoot(served: root) else {
            return nil
        }
        let second = LiveRoot(served: fallback)
        self.init(first: first, second: second == first ? nil : second)
    }

    init(first: LiveRoot, second: LiveRoot?) {
        self.first = first
        self.second = second
    }
}

/// A real calendar day: what the address of a day's file is made of.
public struct LiveDay: Equatable, Hashable, Sendable {
    /// YYYY-MM-DD.
    let text: String

    init?(_ day: String) {
        guard let start = siteDayStart(day), isoDay(start) == day else {
            return nil
        }
        text = day
    }
}

/// One of the 127 parts the site cuts predictions/latest.json into, each with the chances of a few
/// hundred districts and private schools in the whole file's own form (docs/predict.md, "The parts";
/// web/src/data/open-address.ts `partOf`). The whole file needs more memory than a widget has, and a part
/// about 7 KB. Which part is asked for says that the school is in one of about 900, and not which it is.
public struct LivePart: Equatable, Hashable, Sendable {
    /// 0 to 126.
    let number: Int

    /// How many there are (`PREDICTION_PARTS`).
    static let count = 127

    init?(number: Int) {
        guard number >= 0, number < LivePart.count else {
            return nil
        }
        self.number = number
    }

    /// The part a school's chances are in: a public school's is its district's, the first seven digits of its id;
    /// a private school's id is a number of 36 digits and letters. Nil for an id of another form.
    init?(of school: HomeSchool) {
        self.init(of: school.id.utf8.count == 12 ? String(school.id.prefix(7)) : school.id)
    }

    /// The part of a district by its seven digits, or of a private school by its own id (`partOf`).
    init?(of id: String) {
        let ofDistrict = id.utf8.count == 7
        guard ofDistrict || id.utf8.count == 8, let whole = Int(id, radix: ofDistrict ? 10 : 36), whole >= 0 else {
            return nil
        }
        self.init(number: whole % LivePart.count)
    }

    /// Whether a file is this part: each says which it is, and of how many.
    func holds(_ file: PredictionsFile) -> Bool {
        let fields = file.raw.fields
        return fields?["part"] == JSONValue.number(Double(number)) && fields?["parts"] == JSONValue.number(Double(LivePart.count))
    }
}

/// The whole address of a live file at one of the roots: made only here.
public struct LiveAddress: Equatable, Hashable, Sendable {
    public let address: URL

    init?(_ file: LiveFile, at root: LiveRoot) {
        let path = livePath(file)
        guard let address = URL(string: root.text + path) else {
            return nil
        }
        self.address = address
    }
}

/// A live file's path below a root: the three the site's page reads (web/src/data/files.ts `LIVE_PATHS`), three for the
/// app (the schools that said they are open, docs/notify.md, and the weather outside, docs/live.md), two of the past
/// (web/src/data/habit.ts `habitUrl` and standing.ts `standingUrl`), a day's own (`PUBLISHED_PATHS.liveDay`), and a part of the chances (web/src/data/open-address.ts `partPath`).
private func livePath(_ file: LiveFile) -> String {
    switch file {
    case .closings:
        return "live/closings.json"
    case .predictions:
        return "predictions/latest.json"
    case .season:
        return "live/season.json"
    case .opens:
        return "live/opens.json"
    case .weatherNow:
        return "weather/now.json"
    case .busHour:
        return "weather/bus-hour.json"
    case .habits(let part):
        return "predictions/habits/" + String(part.number) + ".json"
    case .standing(let stamp):
        return "predictions/standing/" + stamp.text + ".json"
    case .day(let day):
        return "live/days/" + day.text + ".json"
    case .part(let part):
        return "predictions/parts/" + String(part.number) + ".json"
    }
}

/// Whether text is a live root in its plainest form: "https://", a host of small letters,
/// digits, dots and hyphens whose last part is letters, maybe a port, and a folder of letters,
/// digits, ".", "_", "~" and "-" ending in "/". The site's `liveRootOf` takes each of these as it
/// is, and some more (an address in numbers, a percent sign, an empty folder name), which the app
/// does not (the golden family live-roots holds the two together).
func isLiveRoot(_ text: [UInt8]) -> Bool {
    let scheme = Array("https://".utf8)
    guard text.count <= 200, text.starts(with: scheme), text.last == slash else {
        return false
    }
    let parts = text.dropFirst(scheme.count).dropLast().split(separator: slash, omittingEmptySubsequences: false)
    guard let place = parts.first, isLiveHost(place) else {
        return false
    }
    return parts.dropFirst().allSatisfy(isLiveFolder)
}

private let slash: UInt8 = 0x2F
private let dot: UInt8 = 0x2E
private let hyphen: UInt8 = 0x2D
private let colon: UInt8 = 0x3A

private func isSmall(_ byte: UInt8) -> Bool {
    return byte >= 0x61 && byte <= 0x7A
}

private func isDigit(_ byte: UInt8) -> Bool {
    return byte >= 0x30 && byte <= 0x39
}

/// A host by its name, of at least two parts, with or without a port that is not the usual one.
private func isLiveHost(_ text: ArraySlice<UInt8>) -> Bool {
    let split = text.split(separator: colon, omittingEmptySubsequences: false)
    guard split.count <= 2, let host = split.first, host.count <= 253 else {
        return false
    }
    if split.count == 2 {
        let digits = split[1]
        guard !digits.isEmpty, digits.count <= 5, digits.allSatisfy(isDigit), digits.first != 0x30,
              let port = Int(String(decoding: digits, as: UTF8.self)), port <= 65_535, port != 443 else {
            return false
        }
    }
    let labels = host.split(separator: dot, omittingEmptySubsequences: false)
    guard labels.count >= 2, let last = labels.last, last.allSatisfy(isSmall) else {
        return false
    }
    // A label that starts "xn--" is a name in another script, which a browser checks further.
    let foreign = Array("xn--".utf8)
    return labels.allSatisfy { label in
        !label.isEmpty && label.count <= 63 && label.first != hyphen && label.last != hyphen && !label.starts(with: foreign)
            && label.allSatisfy { isSmall($0) || isDigit($0) || $0 == hyphen }
    }
}

/// One folder of a root's path: never empty, "." or "..".
private func isLiveFolder(_ text: ArraySlice<UInt8>) -> Bool {
    guard !text.isEmpty, !text.allSatisfy({ $0 == dot }) else {
        return false
    }
    return text.allSatisfy { byte in
        isSmall(byte) || isDigit(byte) || (byte >= 0x41 && byte <= 0x5A) || byte == dot || byte == hyphen || byte == 0x5F || byte == 0x7E
    }
}
