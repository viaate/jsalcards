// The Lock Screen's widgets: the round one and the wide one, two sizes of one widget, both in the picker. What they
// say is SnowlightCore's (Screens/Glance.swift), each face with the moment it is from; this folder reads the files for
// it (WidgetReads.swift) and draws it (LockViews.swift). The Home Screen's takes the same faces (HomeWidget.swift).
//
// iOS is handed every face until long after it will have asked again, so nothing on the Lock Screen outlives what was
// read, and is asked to come back at the moment SnowlightCore names: often in the hours when schools decide, seldom in
// the others. It comes when it likes.
//
// tools/check-ios.mjs holds this folder to its files, its few names and the forms they are used in (rule widget.lock).

import SnowlightCore
import SwiftUI
import WidgetKit

@main
struct SnowlightWidgets: WidgetBundle {
    var body: some Widget {
        HomeWidget()
        HillWidget()
        BeamWidget()
        LockWidget()
        StormWidget()
    }
}

struct LockWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "snowlight.lock", provider: LockProvider()) { entry in
            LockFace(glance: entry.glance)
        }
        .configurationDisplayName(Glance.name.text)
        .description(Glance.about.text)
        .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

/// One face, and the moment it is from.
struct LockEntry: TimelineEntry {
    let date: Date
    let glance: Glance

    init(date: Date, glance: Glance) {
        self.date = date
        self.glance = glance
    }

    init(_ entry: GlanceEntry) {
        self.init(date: moment(entry.from), glance: entry.glance)
    }
}

struct LockProvider: TimelineProvider {
    /// Before anything is known: the system draws shapes in the place of its words.
    func placeholder(in context: Context) -> LockEntry {
        LockEntry(date: moment(DeviceClock.wall()), glance: Glance.loading)
    }

    /// The face in the picker, for which iOS waits only a moment.
    func getSnapshot(in context: Context, completion: @escaping (LockEntry) -> Void) {
        Task { @MainActor in
            let plan: GlancePlan = await WidgetReads.plan(within: Duration.seconds(4)).plan
            completion(plan.entries.first.map { LockEntry($0) } ?? placeholder(in: context))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LockEntry>) -> Void) {
        Task { @MainActor in
            let plan: GlancePlan = await WidgetReads.plan(within: Duration.seconds(14)).plan
            let again: Date? = plan.askAgain.map { moment($0) }
            completion(Timeline(entries: plan.entries.map { LockEntry($0) }, policy: again.map { TimelineReloadPolicy.after($0) } ?? TimelineReloadPolicy.never))
        }
    }
}

/// A moment as iOS wants it.
private func moment(_ milliseconds: Int64) -> Date {
    Date(timeIntervalSince1970: Double(milliseconds) * 0.001)
}
