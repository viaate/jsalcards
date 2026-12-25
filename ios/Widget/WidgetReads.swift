// A widget's one look at the live files: the home school from the folder shared with the app, then what the app itself
// would read of it, by the app's own code (Net/LiveSchool.swift) in its small form: the closings file, the school's own
// part of the chances, and the school's record where the folder has none. The files of the whole country are never read
// here: iOS gives a widget about 30 MB of memory.
//
// Each reading begins with the copies the last one kept, and ends as soon as each file has answered or failed, or
// when its time is up; what is had by then is shown, with its own times. The two sizes ask at the same moment, so a
// reading just made is handed to both.

import Foundation
import SnowlightCore

@MainActor
final class WidgetReads {
    private static var last: (school: HomeSchool, at: Int64, plan: Task<GlancePlan, Never>)?

    private let live = LiveSchool(site: SiteFetcher(), isWidgets: true)
    private var waiting: CheckedContinuation<Void, Never>?

    /// The faces from now on.
    static func plan(within time: Duration) async -> GlancePlan {
        let home: SharedHome = SharedPlace.home()
        let now: Int64 = DeviceClock.forward()
        guard case .school(let school) = home else {
            return home.plan(at: DeviceClock.wall()) ?? GlancePlan.none
        }
        if let one = last, one.school == school, Duration.milliseconds(now - one.at) < Duration.seconds(20) {
            return await one.plan.value
        }
        let plan = Task { @MainActor in
            await WidgetReads().read(school, within: time)
        }
        last = (school: school, at: now, plan: plan)
        return await plan.value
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
