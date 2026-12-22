// My School, live (route-to-phone step 11, R36): the loop that does what SnowlightCore's run of
// the reads says (State/LiveRun.swift), and nothing of its own. At each step it starts the
// reads the run asks for, shows the model it gives and sleeps until it says to look again; each
// answer, each change of school, each time the app comes to the front or leaves it and each
// change of the phone's network is handed to the run and is the next step.
//
// The files are read by Net/LiveFetcher.swift (the three live ones) and Net/SiteFetcher.swift
// (the site's own), and turned from bytes into checked files off the main thread; the screens
// get only what SnowlightCore made of them. The tag of each live file held is kept here, in
// memory only (LR-7), and goes back with the next read of that file.
//
// This is the one caller of the live fetcher (tools/check-ios.mjs, rule net.caller), and the
// root view makes the one LiveSchool: with no school chosen, and on every launch of the picture
// tour or a UI test, it is shown none and makes no request (LR-17).

import Combine
import Foundation
import SnowlightCore

@MainActor
final class LiveSchool: ObservableObject {
    /// What My School shows; nil only with no school.
    @Published private(set) var model: MySchoolModel?
    /// The newest live files taken, for the map and the game; nil before each is first read.
    @Published private(set) var closings: ClosingsFile?
    @Published private(set) var predictions: PredictionsFile?
    @Published private(set) var season: SeasonFile?
    /// The record of the school shown; nil until it is read.
    @Published private(set) var record: SchoolRecord?
    /// Whether the site's directory has no school with the id chosen (it was picked from an
    /// older one): the Pick screen then comes back (Shell/RootView.swift).
    @Published private(set) var schoolGone: Bool = false

    /// Whether the phone is online, for the map's own update line.
    @Published private(set) var online: Bool = true

    private let site: SiteFetcher
    private let live = LiveFetcher()
    private var run = LiveRun()
    /// The tag of each live file held.
    private var tags: [LiveFile: LiveFetcher.Tag] = [:]
    /// The sleep until the next step.
    private var sleeping: Task<Void, Never>?
    /// The watch of the phone's network, from the first school on.
    private var watching: Task<Void, Never>?

    init(site: SiteFetcher) {
        self.site = site
    }

    /// The school to show; nil for none, and then nothing is read.
    func show(_ school: HomeSchool?) {
        run.show(school)
        if school != nil {
            watchNetwork()
        }
        look()
    }

    /// The scene is active or not: files are read only while it is.
    func front(_ inFront: Bool) {
        run.front(inFront)
        look()
    }

    /// One step of the run.
    private func look() {
        let step: LiveStep = run.step(at: LiveSchool.moment(), zone: DeviceClock.zone())
        hand(step.model)
        for ask in step.asks {
            start(ask)
        }
        sleeping?.cancel()
        sleeping = nil
        guard let wake = step.wake else {
            return
        }
        sleeping = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(wake))
            } catch {
                return
            }
            self?.look()
        }
    }

    /// Hands the screens what changed, and only that.
    private func hand(_ next: MySchoolModel?) {
        if model != next {
            model = next
        }
        if closings != run.closings {
            closings = run.closings
        }
        if predictions != run.predictions {
            predictions = run.predictions
        }
        if season != run.season {
            season = run.season
        }
        if record != run.record {
            record = run.record
        }
        if schoolGone != run.schoolGone {
            schoolGone = run.schoolGone
        }
    }

    /// Starts a read, whose answer is the next step.
    private func start(_ ask: LiveAsk) {
        let site: SiteFetcher = self.site
        let live: LiveFetcher = self.live
        var held: LiveFetcher.Tag?
        if case .live(let file) = ask.source {
            held = tags[file]
        }
        let tag = held
        Task { [weak self] in
            let answer: Answer = await LiveSchool.answer(to: ask, site: site, live: live, tag: tag)
            self?.ended(ask, answer)
        }
    }

    private func ended(_ ask: LiveAsk, _ answer: Answer) {
        let stands: Bool = run.ended(ask, answer.end, at: LiveSchool.moment())
        if stands, case .live(let file) = ask.source {
            tags[file] = answer.tag
        }
        look()
    }

    private func watchNetwork() {
        guard watching == nil else {
            return
        }
        watching = Task { [weak self] in
            for await online in PhoneOnline.changes() {
                self?.heard(online: online)
            }
        }
    }

    private func heard(online: Bool) {
        run.online(online)
        if self.online != online {
            self.online = online
        }
        look()
    }

    // The reads, off the main thread ------------------------------------------------------------

    /// How a read ended, and the tag the host gave the file it sent.
    private struct Answer: Sendable {
        let end: LiveEnd
        let tag: LiveFetcher.Tag?
    }

    private nonisolated static func answer(to ask: LiveAsk, site: SiteFetcher, live: LiveFetcher, tag: LiveFetcher.Tag?) async -> Answer {
        switch ask.source {
        case .live(let file):
            let read: LiveFetcher.Answer = await live.read(LiveSchool.fetched(file), within: ask.seconds, tag: tag)
            switch read {
            case .file(let data, let given):
                return Answer(end: await LiveSchool.decoded(data, for: ask), tag: given)
            case .unchanged:
                return Answer(end: LiveEnd.unchanged, tag: nil)
            case .tooMany:
                return Answer(end: LiveEnd.tooMany, tag: nil)
            case .failed:
                return Answer(end: LiveEnd.failed, tag: nil)
            }
        case .files(let again):
            guard let files = await site.files(again: again) else {
                return Answer(end: LiveEnd.failed, tag: nil)
            }
            return Answer(end: LiveEnd.brought(LiveBrought(files)), tag: nil)
        case .site(let name):
            guard let data = await site.read(name, within: ask.seconds) else {
                return Answer(end: LiveEnd.failed, tag: nil)
            }
            return Answer(end: await LiveSchool.decoded(data, for: ask), tag: nil)
        }
    }

    /// A read's bytes read and checked, in a task of its own, never on the main thread.
    private nonisolated static func decoded(_ data: Data, for ask: LiveAsk) async -> LiveEnd {
        let task = Task<LiveEnd, Never>.detached(priority: .userInitiated) {
            guard let brought = ask.decode(data) else {
                return LiveEnd.failed
            }
            return LiveEnd.brought(brought)
        }
        return await task.value
    }

    /// The live fetcher's name for a file (it knows nothing of SnowlightCore).
    private nonisolated static func fetched(_ file: LiveFile) -> LiveFetcher.File {
        switch file {
        case .closings:
            return LiveFetcher.File.closings
        case .predictions:
            return LiveFetcher.File.predictions
        case .season:
            return LiveFetcher.File.season
        }
    }

    /// The moment, on the phone's two clocks.
    private static func moment() -> LiveMoment {
        LiveMoment(wall: DeviceClock.wall(), monotonic: DeviceClock.forward())
    }
}
