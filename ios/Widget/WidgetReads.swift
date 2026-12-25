// A widget's one look at the live files: the home school from the folder shared with the app, then what the app itself
// would read of it, by the app's own code (Net/LiveSchool.swift) in its small form: the closings file, the school's own
// part of the chances, and the school's record where the folder has none. The files of the whole country are never read
// here: iOS gives a widget about 30 MB of memory.
//
// Each reading begins with the copies the last one kept, and ends as soon as each file has answered or failed, or
// when its time is up; what is had by then is shown, with its own times. The two sizes ask at the same moment, so
// both wait for the one reading that is under way; and iOS asks a dozen times within three seconds as a phone is
// locked, for which one that has just ended will do, if it had something to say (`GlancePlan.answers`). No older one is
// ever handed on: iOS can keep this process asleep for an hour and then ask again, so its age is by the wall clock,
// which goes on in a sleep.

import Foundation
import SnowlightCore

@MainActor
final class WidgetReads {
    private static var underWay: (school: HomeSchool, time: Duration, number: Int, plan: Task<GlancePlan, Never>)?
    private static var number = 0
    private static var ended: (school: HomeSchool, time: Duration, plan: GlancePlan)?

    private let live = LiveSchool(site: SiteFetcher(), for: LiveReader.widget)
    private var waiting: CheckedContinuation<Void, Never>?

    /// The faces from now on.
    static func plan(within time: Duration) async -> GlancePlan {
        let home: SharedHome = SharedPlace.home()
        guard case .school(let school) = home else {
            return home.plan(at: DeviceClock.wall()) ?? GlancePlan.none
        }
        // One that gives up sooner is not waited for.
        if let one = underWay, one.school == school, one.time >= time {
            return await one.plan.value
        }
        if let one = ended, one.school == school, one.time >= time, one.plan.answers(at: DeviceClock.wall()) {
            return one.plan
        }
        number += 1
        let own: Int = number
        let plan = Task { @MainActor in
            await WidgetReads().read(school, within: time)
        }
        underWay = (school: school, time: time, number: own, plan: plan)
        let made: GlancePlan = await plan.value
        if underWay?.number == own {
            underWay = nil
            ended = (school: school, time: time, plan: made)
        }
        return made
    }

    private func read(_ school: HomeSchool, within time: Duration) async -> GlancePlan {
        live.saved([school])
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
        let plan: GlancePlan = live.glances()
        live.front(false)
        await live.finished()
        return plan
    }

    /// Goes on, once.
    private func go() {
        waiting?.resume()
        waiting = nil
    }
}
