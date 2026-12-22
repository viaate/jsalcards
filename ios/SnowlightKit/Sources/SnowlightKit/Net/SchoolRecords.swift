// The records of the schools besides the home school whose day is on the screen: the other saved schools'
// and the one whose page is open. This loop does what SnowlightCore's run of them says
// (State/RecordRun.swift) and nothing of its own: it makes the one read asked for, hands its end back,
// and sleeps until the run says to look again. What a read is held to is Net/SiteFetcher.swift's: the
// same three files of the site as the home school's record, at the same addresses, so nothing sent says
// which school was meant, only which 256 it is among.
//
// The records are kept in memory for the run of the app, and nowhere else. A school tapped on a map is
// known by its place in the directory; its record is read here too, once, and kept with the others.
//
// It is made once, by the map feed (Map/MapFeed.swift), which is started on no launch of the picture tour
// (tools/check-ios.mjs, rules map.host and net.caller), and is told there when the app is in front.

import Foundation
import SnowlightCore

@MainActor
final class SchoolRecords {
    /// What is known of the records.
    private(set) var run = RecordRun()
    /// Called when that has changed.
    var changed: (() -> Void)?

    private var site: SiteFetcher?
    private var reading: Task<Void, Never>?
    private var sleeping: Task<Void, Never>?
    /// The details' index, by which a tapped school is found.
    private var shards: SchoolShards?

    func start(site: SiteFetcher) {
        self.site = site
        look()
    }

    /// The schools whose records are to be had, the soonest first.
    func want(_ schools: [HomeSchool]) {
        run.want(schools)
        look()
    }

    /// A school that is no longer listed is asked for by hand: it is looked for once more.
    func lookAgain(for school: HomeSchool) {
        run.lookAgain(for: school)
        look()
    }

    /// That a school was found again has been handed on.
    func told(_ school: HomeSchool) {
        run.told(school)
    }

    /// The live files now held, and the home school's record, which its own run has read.
    func hear(closings: ClosingsFile?, predictions: PredictionsFile?, home: SchoolRecord?) {
        if let record = home {
            run.took(record)
        }
        run.hold(closings: closings, predictions: predictions)
        look()
    }

    /// The app is in front or not: files are read only while it is.
    func front(_ now: Bool) {
        run.front(now)
        reading?.cancel()
        reading = nil
        look()
    }

    /// The phone is back online.
    func online() {
        run.online()
        look()
    }

    /// One step of the run.
    private func look() {
        sleeping?.cancel()
        sleeping = nil
        guard site != nil else {
            return
        }
        let step: RecordStep = run.step(at: SchoolRecords.moment())
        if let ask = step.ask {
            start(ask)
        }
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

    private func start(_ ask: RecordAsk) {
        guard let site = site else {
            return
        }
        reading?.cancel()
        reading = Task { [weak self] in
            let brought: RecordBrought? = await SchoolRecords.answer(to: ask, site: site)
            if !Task.isCancelled {
                self?.ended(ask, brought)
            }
        }
    }

    private func ended(_ ask: RecordAsk, _ brought: RecordBrought?) {
        run.ended(ask, brought, at: SchoolRecords.moment())
        look()
        changed?()
    }

    /// The record of a school tapped on a map: the one had, or read now, from the details' index, which is
    /// kept, and the shard it is in; `again` for the site's list of files read anew. Nil where a read
    /// brought nothing, or is of another edition of the directory than the tap.
    func record(of school: TappedSchool, again: Bool) async -> SchoolRecord? {
        if let had = run.record(of: school) {
            return had
        }
        guard let site = site else {
            return nil
        }
        if again || shards?.file(of: school) == nil {
            shards = nil
            guard let files = await site.files(again: again), let name = files.detailsIndex, let data = await site.read(name) else {
                return nil
            }
            let task = Task<SchoolShards?, Never>.detached(priority: .userInitiated) {
                SchoolShards.decode(data)
            }
            shards = await task.value
        }
        guard let name = shards?.file(of: school), let data = await site.read(name) else {
            return nil
        }
        let task = Task<SchoolRecord?, Never>.detached(priority: .userInitiated) {
            school.record(in: data)
        }
        guard let record = await task.value else {
            return nil
        }
        run.took(record)
        changed?()
        return record
    }

    /// A read, and its bytes read and checked off the main thread.
    private nonisolated static func answer(to ask: RecordAsk, site: SiteFetcher) async -> RecordBrought? {
        switch ask.source {
        case .live:
            // The live files are the home school's run's to read.
            return nil
        case .files(let again):
            return await site.files(again: again).map { files in RecordBrought(files) }
        case .site(let name):
            guard let data = await site.read(name, within: ask.seconds) else {
                return nil
            }
            let task = Task<RecordBrought?, Never>.detached(priority: .userInitiated) {
                ask.decode(data)
            }
            return await task.value
        }
    }

    /// The moment, on the phone's two clocks.
    private static func moment() -> LiveMoment {
        LiveMoment(wall: DeviceClock.wall(), monotonic: DeviceClock.forward())
    }
}
