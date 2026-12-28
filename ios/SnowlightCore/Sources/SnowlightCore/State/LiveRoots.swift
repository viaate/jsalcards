// Which live root a read asks, and when it asks the other: the site's own rules
// (web/src/data/live-roots.ts), step for step, so the app reads its live files on a network that
// blocks the live host by name, as many a school's and office's does.
//
//   - The first root (the live host) is read first. The second is asked only when the first did
//     not answer: its connection failed, something else came in the file's place, or nothing came
//     within `wait`. While the first answers in time the second is never asked, so on an open
//     network a read is one request, as it was.
//   - A second root that answered is read first for `retry`, then the first is tried first again.
//     While it is read first, a file is asked of it at most every `secondEvery`: its answers count
//     against a limit the site shares (docs/live.md).
//   - A second root that failed is left alone for `retry`; one that was answering until then gets
//     one more try, after the first.
//   - An HTTP error the live host itself sent (a 404, a 429, a 5xx) is its answer: the second root
//     reads that same host and could do no better.
//
// All of it is a function of the answers and the moments it is told: no clock is read here, no
// timer set and nothing fetched. The golden family live-roots runs the site's own `rootedFetch` on
// a fake clock and a fake network and holds this to it: what is asked and when, which root's
// answer is taken, and what is remembered after.
//
// Two things a browser does for the site are done here (`LiveHead.said`). A browser lets the page
// see only an answer that carries the host's leave (Access-Control-Allow-Origin): a filter's block
// page has none, so the site takes it for no answer at all. The app reads the same header. And
// the site's worker may give a kept copy, which the app has none of.
//
// Six rules are the app's own, for a phone (`front`, `online`, `again`, `begin`, `counts`; LiveRootsTests):
//   - a read of the weather outside (State/WeatherRun.swift) goes where the others go and is remembered for neither
//     root: no page waits for those two files, so one that is not there or does not come never turns the school's
//     status to another root;
//   - a read the app was put away during says nothing of either root: the system may have cut it
//     off. It asks no second root when it fails, and one still on its way waits anew from the
//     return;
//   - a second root left alone is tried again after the app came back to the front: the person
//     may have signed in to the network meanwhile;
//   - a change of the phone's network (the system's word, Net/PhoneOnline.swift) is a new start:
//     what was remembered was of the network before, as a tab opened anew forgets it too. So a
//     phone that leaves a school's Wi-Fi reads the live host again with its next read;
//   - a person who taps "Try again" has a second root left alone tried again too;
//   - the quick reads of a file the app wants and has not got (State/LiveRun.swift: 1, 2, 4, 8 and
//     16 s after one that brought nothing) ask the second root though it is left alone. The site's
//     page has its worker's copy to show meanwhile; the app has nothing, and one request lost on a
//     phone just woken would else keep a school's network without its day for ten minutes.
//
// In memory only, for the run of the app. Not public: State/RootedRun.swift keeps the one there is.

import Foundation

/// The two roots.
enum RootPlace: Equatable, Hashable, Sendable {
    case first
    case second

    var other: RootPlace {
        return self == .first ? .second : .first
    }
}

/// What an answer is to the rules.
enum RootSaid: Equatable, Sendable {
    /// The file, or the word that the one held has not changed.
    case file
    /// The live host's own answer, and not the file: an HTTP error.
    case own
    /// No answer from the root: nothing, a page in the file's place, or an error of another's.
    case nothing
}

/// What a host began to answer with: the status and the two headers the rules read, as the
/// UTF-8 bytes they came in.
public struct LiveHead: Equatable, Sendable {
    let status: Int
    /// Content-Type.
    let type: Data?
    /// Access-Control-Allow-Origin.
    let leave: Data?

    public init(status: Int, type: Data?, leave: Data?) {
        self.status = status
        self.type = type
        self.leave = leave
    }

    /// Whether a header, spaces before it aside, begins with `start`, whatever its case.
    private static func begins(_ header: Data?, _ start: String) -> Bool {
        let bytes = (header ?? Data()).drop { $0 == 0x20 || ($0 >= 0x09 && $0 <= 0x0D) }
        return bytes.prefix(start.utf8.count).map { $0 >= 0x41 && $0 <= 0x5A ? $0 + 0x20 : $0 } == Array(start.utf8)
    }

    /// What the answer is, from the root at `place` (live-roots.ts `answered`, `reached` and
    /// `NOT_THERE`). Only the first root's leave can be asked for: the second gives it to the
    /// site's own page alone (live-proxy.ts `originHeaders`), and the app does not say it is one.
    /// So a file is one by its type where it carries no leave; and the second's word that there is
    /// no such file is one only without a page, as it sends its status alone (live-proxy.ts
    /// `refusal`): a page beside it is a filter's.
    func said(at place: RootPlace) -> RootSaid {
        let hasLeave = leave.map { Array($0) == Array("*".utf8) } ?? false
        if status == 304 {
            return .file
        }
        if status == 200 {
            if LiveHead.begins(type, "text/html") {
                return .nothing
            }
            return hasLeave || LiveHead.begins(type, "application/json") ? .file : .nothing
        }
        guard status >= 400 else {
            return .nothing
        }
        switch place {
        case .first:
            return hasLeave ? .own : .nothing
        case .second:
            return (status == 404 || status == 410) && !LiveHead.begins(type, "text/html") ? .own : .nothing
        }
    }
}

/// The visit's memory of the two roots, and the reads on their way.
struct LiveRoots: Equatable {
    /// How long the second root is read first once it answered, and left alone once it failed
    /// (`LIVE_ROOT_RETRY_MS`).
    static let retry: Int64 = 600_000
    /// How often, at most, a file is asked of the second root while it is read first
    /// (`LIVE_ROOT_SECOND_EVERY_MS`).
    static let secondEvery: Int64 = 180_000
    /// How long a root may take to begin its answer before the other is asked, and how long the
    /// second then has (`LIVE_ROOT_WAIT_MS`).
    static let wait: Int64 = 4_000

    /// How a read of the live files ended, by the root whose answer is taken; or neither gave one.
    enum Verdict: Equatable {
        case took(RootPlace)
        case neither
    }

    /// A request to make.
    struct Ask: Equatable {
        /// The read it is for.
        let read: Int
        let file: LiveFile
        let place: RootPlace
        let root: LiveRoot
        /// The pair the root is of.
        let pair: LiveRootPair
    }

    /// A read on its way.
    private struct Read: Equatable {
        let file: LiveFile
        let pair: LiveRootPair
        /// Whether how it goes says something of the roots: not for the weather outside.
        var counts: Bool {
            return !WeatherRun.files.contains(file)
        }
        /// The root read first.
        let lead: RootPlace
        /// Whether the first root alone is read: there is no second, or it is left alone.
        let isAlone: Bool
        /// When each root was asked, on the clock that only moves forward (or the return to the
        /// front since).
        var asked: [RootPlace: Int64] = [:]
        var said: [RootPlace: RootSaid] = [:]
        /// Whether the second root is no longer waited for: it failed, or ran past its wait.
        var isSecondOut = false
        /// Whether the wait of the root read first is over.
        var isHedged = false
        /// Whether the app was put away since the read began, and whether it just came back.
        var wasAway = false
        var isBack = false
        var verdict: Verdict?
    }

    /// What the second root last gave for a file, and when.
    private struct Given: Equatable {
        let at: Int64
        let said: RootSaid
    }

    private(set) var pair: LiveRootPair
    /// When the second root last took over (`LIVE_ROOT_KEY`), on the wall clock.
    private(set) var secondSince: Int64?
    /// When both roots last failed one read (`LIVE_ROOT_OFF_KEY`).
    private(set) var offSince: Int64?
    private var given: [LiveFile: Given] = [:]
    private var reads: [Int: Read] = [:]

    init(pair: LiveRootPair = LiveRootPair.built) {
        self.pair = pair
    }

    /// The roots the site's own list names. Others than those held are a new start; a read on its
    /// way ends with the roots it began with, and says nothing of the new ones.
    mutating func serve(_ served: LiveRootPair?) {
        guard let next = served, next != pair else {
            return
        }
        pair = next
        startAnew()
    }

    /// The app is in front or not.
    mutating func front(_ now: Bool) {
        for (id, read) in reads {
            var next = read
            if now {
                next.isBack = read.wasAway
            } else {
                next.wasAway = true
            }
            reads[id] = next
        }
        if now {
            offSince = nil
        }
    }

    /// The phone is on a network, another one maybe than before.
    mutating func online() {
        startAnew()
    }

    /// A person asks for what is not had: a second root left alone is tried again. What it gave stands, since its
    /// answers count against a limit.
    mutating func again() {
        offSince = nil
    }

    private mutating func startAnew() {
        secondSince = nil
        offSince = nil
        given = [:]
    }

    // A read ----------------------------------------------------------------------------------

    /// Whether `since` was less than `ms` ago (`recent`: a clock set back past it counts as that long).
    private static func isRecent(_ since: Int64?, at now: LiveMoment, _ ms: Int64 = LiveRoots.retry) -> Bool {
        guard let from = since else {
            return false
        }
        let age = now.wall - from
        return age >= 0 && age < ms
    }

    /// A read of a file begins, `isQuick` for one of the quick reads of a file wanted. What the
    /// second root last gave, where that was less than `secondEvery` ago and it is read first: no
    /// request is made, and the read is over. Else nil, and `asks` says what to request.
    mutating func begin(_ id: Int, _ file: LiveFile, isQuick: Bool = false, at now: LiveMoment) -> RootSaid? {
        let isAlone = pair.second == nil || (!isQuick && LiveRoots.isRecent(offSince, at: now))
        let isSecondFirst = !isAlone && LiveRoots.isRecent(secondSince, at: now)
        if isSecondFirst, let last = given[file], LiveRoots.isRecent(last.at, at: now, LiveRoots.secondEvery) {
            return last.said
        }
        reads[id] = Read(file: file, pair: pair, lead: isSecondFirst ? .second : .first, isAlone: isAlone)
        return nil
    }

    /// The requests to make at `now`: each new read's first, and the other root's where the first
    /// asked has not answered in time. What ended meanwhile is in `verdict(of:)`.
    mutating func asks(at now: LiveMoment) -> [Ask] {
        var made: [Ask] = []
        for id in reads.keys.sorted() {
            guard var read = reads[id], read.verdict == nil else {
                continue
            }
            if read.isBack {
                read.isBack = false
                read.asked = read.asked.mapValues { _ in now.monotonic }
            }
            for place in begun(&read, at: now) {
                if let root = place == .first ? read.pair.first : read.pair.second {
                    made.append(Ask(read: id, file: read.file, place: place, root: root, pair: read.pair))
                }
            }
            reads[id] = read
        }
        return made
    }

    /// The roots a read is to ask at `now`, its waits that are over seen to first.
    private mutating func begun(_ read: inout Read, at now: LiveMoment) -> [RootPlace] {
        var places: [RootPlace] = []
        if read.asked.isEmpty {
            read.asked[read.lead] = now.monotonic
            places.append(read.lead)
        }
        if !read.isAlone {
            if untilOut(read, at: now) == 0 {
                struck(&read, ranOut: true, at: now)
                check(&read)
            }
            if read.verdict == nil, untilHedge(read, at: now) == 0 {
                read.isHedged = true
                if read.asked[read.lead.other] == nil {
                    read.asked[read.lead.other] = now.monotonic
                    places.append(read.lead.other)
                }
            }
        }
        return places
    }

    /// How long until the other root is asked too: at once where the one read first failed; nil
    /// where it was, or is not to be.
    private func untilHedge(_ read: Read, at now: LiveMoment) -> Int64? {
        guard !read.isAlone, !read.isHedged, let since = read.asked[read.lead] else {
            return nil
        }
        return max(0, LiveRoots.wait - (now.monotonic - since))
    }

    /// How long until the second root is no longer waited for; nil where it has answered, is out
    /// already or was not asked.
    private func untilOut(_ read: Read, at now: LiveMoment) -> Int64? {
        guard !read.isAlone, !read.isSecondOut, read.said[.second] == nil, let since = read.asked[.second] else {
            return nil
        }
        return max(0, LiveRoots.wait - (now.monotonic - since))
    }

    /// How long from `now` until `asks` has something to do; nil for nothing.
    func untilNext(at now: LiveMoment) -> Int64? {
        var first: Int64?
        for read in reads.values where read.verdict == nil {
            let waits: [Int64?] = [read.asked.isEmpty || read.isBack ? 0 : nil, untilHedge(read, at: now), untilOut(read, at: now)]
            for wait in waits.compactMap({ $0 }) {
                first = min(first ?? wait, wait)
            }
        }
        return first
    }

    /// The root at `place` answered a read, or failed it (`.nothing`): the answer is judged once,
    /// by the first it says.
    mutating func heard(_ id: Int, _ place: RootPlace, _ said: RootSaid, at now: LiveMoment) {
        guard var read = reads[id], read.verdict == nil, read.asked[place] != nil, read.said[place] == nil else {
            return
        }
        read.said[place] = said
        settle(&read, place, said, at: now)
        reads[id] = read
    }

    /// `settle` of live-roots.ts.
    private mutating func settle(_ read: inout Read, _ place: RootPlace, _ said: RootSaid, at now: LiveMoment) {
        if read.isAlone {
            read.verdict = said == .nothing ? .neither : .took(place)
            return
        }
        if said != .nothing {
            read.verdict = .took(place)
            if read.pair == pair, read.counts {
                took(read.file, place, said, at: now)
            } else if read.pair == pair, place == .second {
                given[read.file] = Given(at: now.wall, said: said)
            }
            return
        }
        if place == .second {
            struck(&read, ranOut: false, at: now)
        }
        // The root read first failed: the other is asked at once (by `asks`), but for a read the
        // app was put away during.
        if place == read.lead, read.asked[place.other] == nil {
            if read.wasAway {
                read.verdict = .neither
                return
            }
            read.asked[place] = now.monotonic - LiveRoots.wait
        }
        check(&read)
    }

    /// Neither gave the file, once the first has answered and the second is no longer waited for.
    private func check(_ read: inout Read) {
        if read.said[.first] != nil, read.isSecondOut || read.said[.second] != nil {
            read.verdict = .neither
        }
    }

    /// Whether a file's reads say which root to read from. The one of the open schools does not, nor do those of the past:
    /// they are read beside the others, and a host that lacks one alone must not turn them to the other root, or off it.
    private static func tells(_ file: LiveFile) -> Bool {
        switch file {
        case .opens, .habits, .standing:
            return false
        case .closings, .predictions, .season, .weatherNow, .busHour, .day, .part:
            return true
        }
    }

    /// The root whose answer is taken is remembered (`took`, and the second's 404 or 410).
    private mutating func took(_ file: LiveFile, _ place: RootPlace, _ said: RootSaid, at now: LiveMoment) {
        guard LiveRoots.tells(file) else {
            if place == .second {
                given[file] = Given(at: now.wall, said: said)
            }
            return
        }
        switch place {
        case .first:
            // The live host's error is its answer, and says nothing of where to read.
            if said == .file {
                offSince = nil
                secondSince = nil
                given = [:]
            }
        case .second:
            offSince = nil
            if !LiveRoots.isRecent(secondSince, at: now) {
                secondSince = now.wall
            }
            given[file] = Given(at: now.wall, said: said)
        }
    }

    /// The second root failed, or gave nothing within its wait (`struck`).
    private mutating func struck(_ read: inout Read, ranOut: Bool, at now: LiveMoment) {
        guard !read.isSecondOut else {
            return
        }
        read.isSecondOut = true
        // Nothing is remembered of a read the app was put away during, or of other roots than these.
        guard !read.wasAway, read.pair == pair, read.counts, LiveRoots.tells(read.file) else {
            return
        }
        secondSince = nil
        given[read.file] = nil
        if ranOut || read.lead == .first {
            offSince = now.wall
        }
    }

    // How a read ended --------------------------------------------------------------------------

    /// How a read ended, once it has.
    func verdict(of id: Int) -> Verdict? {
        return reads[id]?.verdict
    }

    /// The reads that ended.
    var ended: [Int] {
        return reads.keys.filter { reads[$0]?.verdict != nil }.sorted()
    }

    /// A read is over, or was given up. `isWhole` for one whose file came: else what the second
    /// root began to send for it is no file it gave (it broke off, is still on its way at the
    /// read's time limit, or was not the file), and it is asked for again when next wanted.
    mutating func forget(_ id: Int, isWhole: Bool) {
        if !isWhole, let read = reads[id], read.verdict == .took(.second), given[read.file]?.said == .file {
            given[read.file] = nil
        }
        reads[id] = nil
    }
}
