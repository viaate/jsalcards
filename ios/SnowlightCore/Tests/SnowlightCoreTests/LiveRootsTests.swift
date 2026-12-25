import Foundation
import XCTest
@testable import SnowlightCore

/// Which live root a read asks (State/LiveRoots.swift, Files/LiveAddress.swift): the golden family
/// live-roots, made by the site's own `rootedFetch` and `liveRootOf` on a fake clock and a fake
/// network, played again here on the same clock and network; and the app's own rules beside them.
final class LiveRootsTests: XCTestCase {
    private static let pair = LiveRootPair(root: web("live.snow.test/v1/"), fallback: web("status.snow.test/live/v1/"))
    private static let start: Int64 = parseInstant("2027-01-12T11:55:00Z") ?? 0
    private static let json = Data("application/json; charset=utf-8".utf8)
    private static let html = Data("text/html; charset=utf-8".utf8)
    private static let leave = Data("*".utf8)

    /// A made-up address on the web, with the scheme of the app's own roots.
    static func web(_ rest: String) -> String {
        return String(LiveRoot.first.text.prefix(8)) + rest
    }

    // The site's own -----------------------------------------------------------------------------

    func testTheTimesAreTheSites() throws {
        let times = try rows("times")
        XCTAssertEqual(times.count, 1)
        XCTAssertEqual(times[0].dropFirst().map { $0.whole }, [LiveRoots.retry, LiveRoots.secondEvery, LiveRoots.wait])
    }

    /// A root is taken only where the site takes it, and then as it is written; and of what the
    /// site takes as it is written, the app leaves out only what is listed here.
    func testARootOfTheListIsOneTheSiteTakes() throws {
        let stricter: Set<String> = [
            "live.snow.test/v1/?", "live..snow.test/v1/", "-.test/v1/", "live.snow.test/a%2Fb/", "live.snow.test//v1/", "10.0.0.1/v1/", "[::1]/v1/",
            "localhost/v1/", "live.snow.test/v1/(a)/", "live.snow.test/v1/a:b@c/", "live.snow.test./v1/", "live.snow.test/.../",
        ]
        var left: Set<String> = []
        var taken = 0
        for row in try rows("root") {
            let text = try XCTUnwrap(row[1].text)
            let site = row[2].text
            if let root = LiveRoot(served: text) {
                taken += 1
                XCTAssertEqual(root.text, text)
                XCTAssertEqual(site, text, "the site does not take \(text) as it is")
            } else if site == text {
                left.insert(text)
            }
        }
        XCTAssertEqual(taken, 6)
        XCTAssertEqual(left, Set(stricter.map { LiveRootsTests.web($0) }))
    }

    /// What a visit's network answers, as the app hears it. The second root gives no leave to a
    /// reader that is not the site's page, and a filter's page never has any.
    private func head(_ what: String, from place: RootPlace) -> LiveHead? {
        let leave = place == .first ? LiveRootsTests.leave : nil
        switch what {
        case "failed":
            return nil
        case "file":
            return LiveHead(status: 200, type: LiveRootsTests.json, leave: leave)
        case "page":
            return LiveHead(status: 200, type: LiveRootsTests.html, leave: leave)
        case "blocked":
            return LiveHead(status: 403, type: LiveRootsTests.html, leave: nil)
        default:
            // The live host sends its page with an error, the second root the status alone.
            return LiveHead(status: Int(what) ?? 0, type: place == .first ? LiveRootsTests.html : nil, leave: leave)
        }
    }

    /// One read of a visit, as the family writes it and as it went here.
    private final class Played {
        var asked: [[GoldenValue]] = []
        var ended: (after: Int64, place: String?, isOver: Bool)?
        var memory: [GoldenValue] = []
    }

    /// Plays a visit's reads: what is asked and when, how each read ended and what is remembered.
    private func play(_ reads: [[GoldenValue]]) throws -> [Played] {
        var roots = LiveRoots(pair: try XCTUnwrap(LiveRootsTests.pair))
        let files: [String: LiveFile] = ["closings": .closings, "predictions": .predictions, "season": .season]
        let played = reads.map { _ in Played() }
        let starts = reads.map { $0[0].whole }
        var off: Int64 = 0
        var events: [(at: Int64, order: Int, run: (Int64) -> Void)] = []
        var order = 0
        func later(_ at: Int64, _ run: @escaping (Int64) -> Void) {
            order += 1
            events.append((at, order, run))
        }
        func moment(_ now: Int64) -> LiveMoment {
            return LiveMoment(wall: LiveRootsTests.start + now + off, monotonic: now)
        }
        func since(_ value: Int64?) -> GoldenValue {
            return value.map { GoldenValue.number(Double($0 - LiveRootsTests.start)) } ?? GoldenValue.null
        }
        func close(_ id: Int, _ now: Int64, _ place: RootPlace?) {
            guard played[id].ended == nil else {
                return
            }
            played[id].ended = (now - starts[id], place.map { $0 == .first ? "first" : "second" }, place != nil)
            played[id].memory = [since(roots.secondSince), since(roots.offSince)]
            roots.forget(id, isWhole: true)
        }
        func look(_ now: Int64) {
            let asks = roots.asks(at: moment(now))
            for ask in asks {
                let name = ask.place == .first ? "first" : "second"
                played[ask.read].asked.append([.number(Double(now - starts[ask.read])), .string(name)])
                guard case .array(let answer) = reads[ask.read][ask.place == .first ? 3 : 4], let what = answer[1].text, what != "never" else {
                    continue
                }
                later(now + answer[0].whole) { at in
                    roots.heard(ask.read, ask.place, self.head(what, from: ask.place)?.said(at: ask.place) ?? .nothing, at: moment(at))
                }
            }
            for id in roots.ended {
                if case .took(let place)? = roots.verdict(of: id) {
                    close(id, now, place)
                } else {
                    close(id, now, nil)
                }
            }
            if let wait = roots.untilNext(at: moment(now)) {
                later(now + wait) { _ in }
            }
        }
        for (id, read) in reads.enumerated() {
            let file = try XCTUnwrap(files[read[2].text ?? ""])
            later(starts[id]) { at in
                off = read[1].whole
                if roots.begin(id, file, at: moment(at)) != nil {
                    close(id, at, .second)
                }
            }
            later(starts[id] + 20_000) { at in
                close(id, at, nil)
            }
        }
        while let next = events.min(by: { ($0.at, $0.order) < ($1.at, $1.order) }) {
            events.removeAll { $0.order == next.order }
            next.run(next.at)
            look(next.at)
        }
        return played
    }

    func testEveryVisitGoesAsTheSites() throws {
        var visits = 0
        for row in try rows("visit") {
            guard case .array(let reads) = row[1], case .array(let came) = row[2] else {
                return XCTFail("not a visit")
            }
            let scripts = reads.map { $0.list }
            let played = try play(scripts)
            visits += 1
            for (index, one) in came.enumerated() {
                let site = one.list
                let here = played[index]
                let what = "visit \(visits), read \(index): \(scripts[index])"
                XCTAssertEqual(GoldenValue.array(here.asked.map { GoldenValue.array($0) }), site[0], what)
                XCTAssertEqual(site[1].list[0].whole, here.ended?.after, what)
                // Where neither root gave the file the site hands on what the first one sent, a page
                // that is not the file: to the app that is a read that failed.
                let isTaken = site[1].list[1].text != nil && site[1].list[2].text != "page"
                XCTAssertEqual(isTaken ? site[1].list[1].text : nil, here.ended?.place, what)
                XCTAssertEqual(site[2].list, here.memory, what)
            }
        }
        XCTAssertGreaterThanOrEqual(visits, 200)
    }

    // The app's own ------------------------------------------------------------------------------

    private func at(_ ms: Int64) -> LiveMoment {
        return LiveMoment(wall: LiveRootsTests.start + ms, monotonic: ms)
    }

    func testAnAnswerIsJudgedByItsStatusAndHeaders() {
        func said(_ status: Int, _ type: String?, _ leave: String?, _ place: RootPlace) -> RootSaid {
            return LiveHead(status: status, type: type.map { Data($0.utf8) }, leave: leave.map { Data($0.utf8) }).said(at: place)
        }
        let json = "application/json; charset=utf-8"
        for place in [RootPlace.first, .second] {
            XCTAssertEqual(said(200, json, "*", place), .file)
            // A host that gives its leave only when asked by a page: a file by its type.
            XCTAssertEqual(said(200, json, nil, place), .file)
            XCTAssertEqual(said(200, "  Application/JSON", nil, place), .file)
            XCTAssertEqual(said(304, nil, nil, place), .file)
            // A captive portal's or a filter's page, sent as if it were the file.
            XCTAssertEqual(said(200, "text/html", "*", place), .nothing)
            XCTAssertEqual(said(200, " \tTEXT/HTML; charset=utf-8", nil, place), .nothing)
            XCTAssertEqual(said(200, "text/plain", nil, place), .nothing)
            XCTAssertEqual(said(200, nil, nil, place), .nothing)
            // A portal that sends the phone to its own page: the app follows no redirect.
            XCTAssertEqual(said(302, "text/html", nil, place), .nothing)
            XCTAssertEqual(said(204, nil, "*", place), .nothing)
        }
        // The live host's own errors carry its leave; a filter's do not.
        for status in [403, 404, 429, 451, 500, 503] {
            XCTAssertEqual(said(status, "text/html", "*", .first), .own)
            XCTAssertEqual(said(status, "text/html", nil, .first), .nothing)
        }
        XCTAssertEqual(said(404, nil, nil, .second), .own)
        XCTAssertEqual(said(410, nil, nil, .second), .own)
        for status in [403, 429, 500, 502] {
            XCTAssertEqual(said(status, nil, nil, .second), .nothing)
        }
        // The second root's word that a file is not there is its status alone: a page is a filter's.
        for status in [404, 410] {
            XCTAssertEqual(said(status, "text/html", nil, .second), .nothing)
        }
    }

    /// The addresses, whole: the three files at each of the two roots the site is built with
    /// (tools/check-ios.mjs holds the roots to .github/workflows/preview.yml).
    func testTheAddresses() {
        func parts(_ root: LiveRoot?) -> [String] {
            return LiveFile.allCases.map { file in
                let address = root.flatMap { LiveAddress(file, at: $0)?.address }
                XCTAssertEqual(address?.scheme, "https")
                XCTAssertNil(address?.query)
                return (address?.host ?? "") + (address?.path ?? "")
            }
        }
        XCTAssertEqual(parts(LiveRootPair.built.first), [
            "viaate.github.io/snowlight-live/v1/live/closings.json",
            "viaate.github.io/snowlight-live/v1/predictions/latest.json",
            "viaate.github.io/snowlight-live/v1/live/season.json",
        ])
        XCTAssertEqual(parts(LiveRootPair.built.second), [
            "status.snowlightmap.com/api/live/v1/live/closings.json",
            "status.snowlightmap.com/api/live/v1/predictions/latest.json",
            "status.snowlightmap.com/api/live/v1/live/season.json",
        ])
        // Both pass the check a root of the list must pass.
        XCTAssertEqual(LiveRootPair(root: LiveRoot.first.text, fallback: LiveRoot.second.text), LiveRootPair.built)
        XCTAssertNil(LiveRoot(served: LiveRootsTests.web("live.snow.test/") + String(repeating: "a", count: 200) + "/"))
    }

    /// The site's list says where its page reads the live files: another pair is taken whole, a
    /// list that names no root leaves the app's own.
    func testTheRootsOfTheSitesList() throws {
        func served(_ live: String) -> LiveRootPair? {
            let list = #"{"schema_version": 1, "directory": {"generated_on": "2026-09-24", "schools": 6, "districts": 2}, "files": {}, "live": \#(live)}"#
            return SiteFiles.decode(Data(list.utf8))?.live
        }
        func named(_ root: String?, _ fallback: String?) -> LiveRootPair? {
            func quoted(_ text: String?) -> String {
                return text.map { "\"\($0)\"" } ?? "null"
            }
            return served("{\"root\": \(quoted(root)), \"fallback\": \(quoted(fallback))}")
        }
        let (first, second) = (LiveRootsTests.web("live.snow.test/v1/"), LiveRootsTests.web("status.snow.test/live/v1/"))
        XCTAssertEqual(named(LiveRoot.first.text, LiveRoot.second.text), LiveRootPair.built)
        let moved = try XCTUnwrap(named(first, second))
        XCTAssertEqual(moved, LiveRootsTests.pair)
        // A second root that is none, or the first again: the first is read alone, as the page does.
        for fallback in [nil, second.replacingOccurrences(of: "https", with: "http"), first, "live"] {
            let one = named(first, fallback)
            XCTAssertEqual(one?.first, moved.first)
            XCTAssertNil(one?.second, fallback ?? "null")
        }
        // No root the app takes: its own stand.
        for root in [nil, "live", "", first.replacingOccurrences(of: "https", with: "http"), String(first.dropLast()), first + "?a=1"] {
            XCTAssertNil(named(root, second), root ?? "null")
        }
        for live in ["null", "{}", "[]", "3", #"{"root": 3}"#] {
            XCTAssertNil(served(live), live)
        }

        // Other roots are a new start: what was remembered was of the old ones.
        var roots = LiveRoots()
        XCTAssertNil(roots.begin(1, .closings, at: at(0)))
        XCTAssertEqual(roots.asks(at: at(0)).map { $0.root }, [LiveRoot.first])
        roots.heard(1, .first, .nothing, at: at(10))
        XCTAssertEqual(roots.asks(at: at(10)).map { $0.root }, [LiveRoot.second])
        roots.serve(nil)
        roots.serve(LiveRootPair.built)
        roots.heard(1, .second, .file, at: at(20))
        XCTAssertNotNil(roots.secondSince)
        roots.serve(moved)
        XCTAssertNil(roots.secondSince)
        XCTAssertNil(roots.begin(2, .closings, at: at(30)))
        XCTAssertEqual(roots.asks(at: at(30)).map { $0.root }, [moved.first])

        // A read on its way as they come ends with the roots it began with, and says nothing of them.
        for said in [RootSaid.file, .own, .nothing] {
            var old = LiveRoots()
            _ = old.begin(1, .closings, at: at(0))
            _ = old.asks(at: at(0))
            old.serve(moved)
            old.heard(1, .first, .nothing, at: at(10))
            XCTAssertEqual(old.asks(at: at(10)).map { $0.root }, [LiveRoot.second])
            old.heard(1, .second, said, at: at(20))
            XCTAssertEqual(old.verdict(of: 1), said == .nothing ? .neither : .took(.second))
            XCTAssertNil(old.secondSince)
            XCTAssertNil(old.offSince)
            old.forget(1, isWhole: true)
            XCTAssertNil(old.begin(2, .closings, at: at(30)))
            XCTAssertEqual(old.asks(at: at(30)).map { $0.root }, [moved.first])
        }
    }

    /// A read the app was put away during: the system may have cut it off, so its failure asks no
    /// second root and is remembered of neither.
    func testAReadCutOffWhileAwaySaysNothingOfTheRoots() throws {
        var roots = LiveRoots()
        XCTAssertNil(roots.begin(1, .closings, at: at(0)))
        XCTAssertEqual(roots.asks(at: at(0)).map { $0.place }, [.first])
        roots.front(false)
        roots.front(true)
        roots.heard(1, .first, .nothing, at: at(9_000))
        XCTAssertEqual(roots.verdict(of: 1), .neither)
        XCTAssertEqual(roots.asks(at: at(9_000)).count, 0)
        XCTAssertNil(roots.secondSince)
        XCTAssertNil(roots.offSince)
        // One still on its way waits anew from the return: the second root is asked four seconds
        // after it, not at once, and not never.
        XCTAssertNil(roots.begin(2, .closings, at: at(10_000)))
        XCTAssertEqual(roots.asks(at: at(10_000)).map { $0.place }, [.first])
        roots.front(false)
        roots.front(true)
        XCTAssertEqual(roots.untilNext(at: at(16_000)), 0)
        XCTAssertEqual(roots.asks(at: at(16_000)).count, 0)
        XCTAssertEqual(roots.untilNext(at: at(16_000)), 4_000)
        XCTAssertEqual(roots.asks(at: at(19_999)).count, 0)
        XCTAssertEqual(roots.asks(at: at(20_000)).map { $0.place }, [.second])
        roots.heard(2, .second, .file, at: at(20_100))
        XCTAssertEqual(roots.verdict(of: 2), .took(.second))
        XCTAssertNotNil(roots.secondSince)
    }

    /// Both roots failed, so the second is left alone; it is tried again after ten minutes, as in
    /// the site, or once the person came back to the app or the phone back online.
    func testASecondRootLeftAloneIsTriedAgainAfterAReturn() throws {
        func failed() -> LiveRoots {
            var roots = LiveRoots()
            _ = roots.begin(1, .closings, at: at(0))
            _ = roots.asks(at: at(0))
            roots.heard(1, .first, .nothing, at: at(10))
            _ = roots.asks(at: at(10))
            roots.heard(1, .second, .nothing, at: at(20))
            XCTAssertEqual(roots.verdict(of: 1), .neither)
            roots.forget(1, isWhole: false)
            XCTAssertEqual(roots.offSince, LiveRootsTests.start + 20)
            return roots
        }
        func places(_ given: LiveRoots, from ms: Int64, isQuick: Bool = false) -> [RootPlace] {
            var roots = given
            _ = roots.begin(2, .closings, isQuick: isQuick, at: at(ms))
            var places = roots.asks(at: at(ms)).map { $0.place }
            roots.heard(2, .first, .nothing, at: at(ms + 10))
            places += roots.asks(at: at(ms + 10)).map { $0.place }
            return places
        }
        XCTAssertEqual(places(failed(), from: 60_000), [.first])
        XCTAssertEqual(places(failed(), from: 600_019), [.first])
        XCTAssertEqual(places(failed(), from: 600_020), [.first, .second])
        // The quick read of a file the app has not got waits for neither.
        XCTAssertEqual(places(failed(), from: 1_020, isQuick: true), [.first, .second])
        var back = failed()
        back.front(false)
        XCTAssertEqual(places(back, from: 60_000), [.first])
        back.front(true)
        XCTAssertEqual(places(back, from: 60_000), [.first, .second])
        var online = failed()
        online.online()
        XCTAssertEqual(places(online, from: 60_000), [.first, .second])
    }

    /// A change of the phone's network is a new start: the first root is asked first again, and what
    /// the second one gave on the network before is not handed out for it.
    func testAnotherNetworkIsANewStart() throws {
        var roots = LiveRoots()
        _ = roots.begin(1, .closings, at: at(0))
        _ = roots.asks(at: at(0))
        roots.heard(1, .first, .nothing, at: at(10))
        _ = roots.asks(at: at(10))
        roots.heard(1, .second, .file, at: at(20))
        roots.forget(1, isWhole: true)
        XCTAssertEqual(roots.secondSince, LiveRootsTests.start + 20)
        XCTAssertEqual(roots.begin(2, .closings, at: at(60_000)), .file, "the file it gave a minute ago stands")
        XCTAssertNil(roots.begin(3, .season, at: at(60_000)))
        XCTAssertEqual(roots.asks(at: at(60_000)).map { $0.place }, [.second])
        roots.online()
        XCTAssertNil(roots.secondSince)
        XCTAssertNil(roots.begin(4, .closings, at: at(60_010)))
        XCTAssertEqual(roots.asks(at: at(60_010)).map { $0.place }, [.first])
    }

    private func rows(_ kind: String) throws -> [[GoldenValue]] {
        return try GoldenFile.family("live-roots").cases.map { $0.list }.filter { $0.first?.text == kind }
    }
}

private extension GoldenValue {
    var list: [GoldenValue] {
        if case .array(let values) = self {
            return values
        }
        return []
    }

    var whole: Int64 {
        if case .number(let value) = self {
            return Int64(value)
        }
        return Int64.min
    }
}
