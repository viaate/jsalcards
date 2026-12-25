// The Home Screen's widget, small, medium and large. What it says is SnowlightCore's (Screens/Night.swift), made with the Lock
// Screen's from the same one reading (WidgetReads.swift). It has three looks, each with its own place in the gallery
// (HomeLooks.swift); HomeViews.swift draws the first of them, the night map, over the map the app has drawn of the school's
// surroundings (the kit's Map/NightPictures.swift). Its owner chooses the school and the look in the widget's own
// editor: the schools are those saved in the app, the first of them whichever is home there.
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
        AppIntentConfiguration(kind: "snowlight.home", intent: NightChoice.self, provider: HomeProvider<NightChoice>()) { entry in
            LookFace(entry: entry)
        }
        .configurationDisplayName(HomeLook.night.name.text)
        .description(HomeLook.night.about.text)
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

/// The night map's own. A widget from before there were other looks has no look kept with it, and stays the night map.
struct NightChoice: WidgetConfigurationIntent, LookChoice {
    static let title: LocalizedStringResource = "School"
    static let first = ChosenLook.night

    @Parameter(title: "School")
    var school: NightSchool?

    @Parameter(title: "Look", default: ChosenLook.night)
    var look: ChosenLook
}

// The faces --------------------------------------------------------------------------------------

/// What is under a face: the map, where the app has drawn it, and the other schools on it.
struct NightScene: Sendable {
    let size: NightSize
    let dots: [NightGround.Dot]
    let map: UIImage?

    /// A school's own.
    init(_ size: NightSize, on ground: NightGround?) {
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
    let scene: LookScene
}

struct HomeProvider<Choice: WidgetConfigurationIntent & LookChoice>: AppIntentTimelineProvider {
    /// Before anything is known: the system draws shapes in the place of its words.
    func placeholder(in context: Context) -> HomeEntry {
        HomeEntry(date: homeMoment(DeviceClock.wall()), glance: Glance.loading, scene: LookScene(example: Choice.first, size(context), hasSchools: false))
    }

    func snapshot(for choice: Choice, in context: Context) async -> HomeEntry {
        guard !context.isPreview else {
            return HomeEntry(date: homeMoment(DeviceClock.wall()), glance: Glance.example, scene: LookScene(example: choice.look, size(context), hasSchools: true))
        }
        let read: WidgetReads.Reading = await WidgetReads.plan(of: choice.school?.school, within: Duration.seconds(4))
        return entries(read, choice.look, context).first ?? placeholder(in: context)
    }

    func timeline(for choice: Choice, in context: Context) async -> Timeline<HomeEntry> {
        await LooksInUse.tell(choice.look, size(context))
        let read: WidgetReads.Reading = await WidgetReads.plan(of: choice.school?.school, within: Duration.seconds(14))
        let again: Date? = read.plan.askAgain.map { homeMoment($0) }
        return Timeline(entries: entries(read, choice.look, context), policy: again.map { TimelineReloadPolicy.after($0) } ?? TimelineReloadPolicy.never)
    }

    /// Every face SnowlightCore made, all over the one scene.
    private func entries(_ read: WidgetReads.Reading, _ look: ChosenLook, _ context: Context) -> [HomeEntry] {
        let own = LookScene(look, size(context), on: read.ground)
        let none = LookScene(example: look, size(context), hasSchools: false)
        return read.plan.entries.map { entry in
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
