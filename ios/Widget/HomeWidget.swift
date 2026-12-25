// The Home Screen's widget, the night map, small, medium and large. What it says is SnowlightCore's (Screens/Night.swift),
// made with the Lock Screen's from the same one reading (WidgetReads.swift); HomeViews.swift draws it over the map the app
// has drawn of the school's surroundings (the kit's Map/NightPictures.swift). Its owner chooses the school in the widget's
// own editor, from those saved in the app: the first of them is whichever school is home there.
//
// In the gallery, before it is on a Home Screen, it shows a made-up chance over a made-up school's map.
//
// tools/check-ios.mjs holds this file to its few names and the forms they are used in (rule widget.lock).

import AppIntents
import SnowlightCore
import SwiftUI
import UIKit
import WidgetKit

struct HomeWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "snowlight.home", intent: NightChoice.self, provider: HomeProvider()) { entry in
            HomeFace(entry: entry)
        }
        .configurationDisplayName(Glance.nightName.text)
        .description(Glance.nightAbout.text)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

// The school it is of ----------------------------------------------------------------------------

/// A line of the editor's list. iOS keeps its number with the widget.
struct NightSchool: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "School"
    static let defaultQuery = NightSchools()

    /// The first line's: whichever school is home in the app.
    static let ofHome = -1

    let id: Int
    let name: ShownText
    let place: ShownText?

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: name.resource, subtitle: place?.resource)
    }

    var school: HomeSchool? {
        HomeSchool(number: id)
    }
}

struct NightSchools: EntityQuery {
    static func all() -> [NightSchool] {
        let saved: [SharedSchool] = SharedPlace.schools()
        let first = NightSchool(id: NightSchool.ofHome, name: SharedSchools.home, place: saved.first?.name)
        return [first] + saved.map { NightSchool(id: $0.school.number, name: $0.name, place: $0.place) }
    }

    /// One that is no longer saved stays the widget's school until another is chosen: no widget turns to another by itself.
    func entities(for numbers: [Int]) async throws -> [NightSchool] {
        let all: [NightSchool] = NightSchools.all()
        return numbers.compactMap { number in
            all.first { $0.id == number } ?? HomeSchool(number: number).map { NightSchool(id: $0.number, name: SharedSchools.what, place: nil) }
        }
    }

    func suggestedEntities() async throws -> [NightSchool] {
        NightSchools.all()
    }

    func defaultResult() async -> NightSchool? {
        NightSchools.all().first
    }
}

struct NightChoice: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "School"

    @Parameter(title: "School")
    var school: NightSchool?
}

// The faces --------------------------------------------------------------------------------------

/// What is under a face: the map, where the app has drawn it, and the other schools on it.
struct NightScene: Sendable {
    let size: NightSize
    let dots: [NightGround.Dot]
    let map: UIImage?

    /// A school's own.
    init(_ size: NightSize, of school: HomeSchool?) {
        let ground: NightGround? = school.flatMap { NightFiles.ground(of: $0) }
        let place: NightGround.Place? = ground?.place(size)
        self.size = size
        dots = place?.dots ?? []
        if let ground, let place {
            map = NightFiles.picture(place, of: ground).flatMap { UIImage(data: $0) }
        } else {
            map = nil
        }
    }

    /// The made-up one's, with its schools or without.
    init(example size: NightSize, hasSchools: Bool) {
        self.size = size
        dots = hasSchools ? size.exampleDots : []
        map = MadeUpNight.map(size).picture
    }
}

struct HomeEntry: TimelineEntry {
    let date: Date
    let glance: Glance
    let scene: NightScene
}

struct HomeProvider: AppIntentTimelineProvider {
    /// Before anything is known: the system draws shapes in the place of its words.
    func placeholder(in context: Context) -> HomeEntry {
        HomeEntry(date: homeMoment(DeviceClock.wall()), glance: Glance.loading, scene: NightScene(example: size(context), hasSchools: false))
    }

    func snapshot(for choice: NightChoice, in context: Context) async -> HomeEntry {
        guard !context.isPreview else {
            return HomeEntry(date: homeMoment(DeviceClock.wall()), glance: Glance.example, scene: NightScene(example: size(context), hasSchools: true))
        }
        let plan: GlancePlan = await WidgetReads.plan(of: choice.school?.school, within: Duration.seconds(4))
        return await entries(plan, choice, context).first ?? placeholder(in: context)
    }

    func timeline(for choice: NightChoice, in context: Context) async -> Timeline<HomeEntry> {
        let plan: GlancePlan = await WidgetReads.plan(of: choice.school?.school, within: Duration.seconds(14))
        let again: Date? = plan.askAgain.map { homeMoment($0) }
        return Timeline(entries: await entries(plan, choice, context), policy: again.map { TimelineReloadPolicy.after($0) } ?? TimelineReloadPolicy.never)
    }

    /// Every face SnowlightCore made, all over the one map.
    private func entries(_ plan: GlancePlan, _ choice: NightChoice, _ context: Context) async -> [HomeEntry] {
        let school: HomeSchool? = await WidgetReads.school(choice.school?.school)
        let own = NightScene(size(context), of: school)
        let none = NightScene(example: own.size, hasSchools: false)
        return plan.entries.map { entry in
            HomeEntry(date: homeMoment(entry.from), glance: entry.glance, scene: entry.glance.night.light == Night.Light.pick ? none : own)
        }
    }

    private func size(_ context: Context) -> NightSize {
        switch context.family {
        case .systemSmall:
            return NightSize.small
        case .systemLarge:
            return NightSize.large
        default:
            return NightSize.medium
        }
    }
}

/// A moment as iOS wants it.
private func homeMoment(_ milliseconds: Int64) -> Date {
    Date(timeIntervalSince1970: Double(milliseconds) * 0.001)
}
