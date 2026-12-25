// A widget's one look at the live files: a school from the folder shared with the app, the home school or the one its
// owner chose for it, then what the app itself would read of it, by the app's own code (Net/LiveSchool.swift) in its small
// form: the closings file, the school's own part of the chances, and the school's record where the folder has none. The
// files of the whole country are never read here: iOS gives a widget about 30 MB of memory.
//
// Each reading begins with the copies the last one kept, and ends as soon as each file has answered or failed, or
// when its time is up; what is had by then is shown, with its own times. All sizes ask at the same moment, on the Lock
// Screen and on the Home Screen, so those of one school wait for the one reading that is under way; and iOS asks a dozen
// times within three seconds as a phone is locked, for which one that has just ended will do, if it had something to say
// (`GlancePlan.answers`). Those of two schools are read one after the other, so that the closings of the country are never
// held twice. No older one is ever handed on: iOS can keep this process asleep for an hour and then ask again, so its age is
// by the wall clock, which goes on in a sleep.

import Foundation
import SnowlightCore

@MainActor
final class WidgetReads {
    /// What a widget draws: the faces, and the schools around that they were made on, whose lights they name.
    struct Reading: Sendable {
        let plan: GlancePlan
        var ground: NightGround?
    }

    private struct UnderWay {
        let time: Duration
        let number: Int
        let plan: Task<Reading, Never>
    }

    private struct Ended {
        let time: Duration
        let read: Reading
    }

    private static var underWay: [HomeSchool: UnderWay] = [:]
    private static var ended: [HomeSchool: Ended] = [:]
    private static var last: Task<Reading, Never>?
    private static var number = 0

    private let live = LiveSchool(site: SiteFetcher(), for: LiveReader.widget)
    private var waiting: CheckedContinuation<Void, Never>?

    /// The faces from now on, of the home school or of another.
    static func plan(of chosen: HomeSchool? = nil, within time: Duration) async -> Reading {
        let home: SharedHome = chosen.map { SharedHome.school($0) } ?? SharedPlace.home()
        guard case .school(let school) = home else {
            return Reading(plan: home.plan(at: DeviceClock.wall()) ?? GlancePlan.none)
        }
        // One that gives up sooner is not waited for.
        if let one = underWay[school], one.time >= time {
            return await one.plan.value
        }
        if let one = ended[school], one.time >= time, one.read.plan.answers(at: DeviceClock.wall()), one.read.ground == NightFiles.ground(of: school) {
            return one.read
        }
        number += 1
        let own: Int = number
        let before: Task<Reading, Never>? = last
        let start: Int64 = DeviceClock.forward()
        let plan = Task { @MainActor in
            _ = await before?.value
            // What was spent waiting is taken off, but for enough that the copies kept may speak (KeptRules.wait).
            let left: Duration = time - Duration.milliseconds(DeviceClock.forward() - start)
            return await WidgetReads().read(school, within: max(left, Duration.seconds(5)))
        }
        last = plan
        underWay[school] = UnderWay(time: time, number: own, plan: plan)
        let made: Reading = await plan.value
        if underWay[school]?.number == own {
            underWay[school] = nil
            ended[school] = Ended(time: time, read: made)
        }
        return made
    }

    private func read(_ school: HomeSchool, within time: Duration) async -> Reading {
        if let kept = SharedPlace.kept(with: school) {
            live.saved(kept)
        }
        live.show(school)
        live.front(true)
        let clock = Task { [weak self] in
            try? await Task.sleep(for: time)
            self?.go()
        }
        if !live.settled {
            await withCheckedContinuation { continuation in
                waiting = continuation
                live.stepped = { [weak self] in
                    if self?.live.settled ?? true {
                        self?.go()
                    }
                }
            }
        }
        clock.cancel()
        live.stepped = nil
        let ground: NightGround? = NightFiles.ground(of: school)
        let read = Reading(plan: live.glances(on: ground), ground: ground)
        live.front(false)
        await live.finished()
        return read
    }

    /// Goes on, once.
    private func go() {
        waiting?.resume()
        waiting = nil
    }
}
