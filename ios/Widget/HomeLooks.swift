// The three looks of the Home Screen's widget, and the two ways to pick one.
//
//   - In the gallery each look stands by itself, with its own picture, name and line: the night map first (HomeWidget.swift),
//     then the snow hill and the light beams.
//   - In the widget's own editor "Look" stands under "School". Another look there changes the widget where it is and keeps its
//     school.
//
// iOS shows the value a widget begins with from the source, one for each question its editor asks. So each place in the gallery
// has its own three lines below, with its own look to begin with, and what is common to them is in HomeWidget.swift: one
// provider and one reading serve all three.
//
// The map of the light beams is drawn by the app, and only where that look is on this phone. Only a widget can read what its
// owner chose, so each time iOS asks one for its faces it leaves the sizes in the shared folder (SnowlightCore's
// State/SharedLooks.swift).
//
// tools/check-ios.mjs holds this file to its few names and the forms they are used in (rule widget.lock).

import AppIntents
import SnowlightCore
import SwiftUI
import WidgetKit

/// The looks as the editor lists them. iOS takes these words from the source as the app is built; they are SnowlightCore's.
enum ChosenLook: String, AppEnum {
    case night
    case hill
    case beams

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Look"
    static let caseDisplayRepresentations: [ChosenLook: DisplayRepresentation] = [
        .night: "Night map",
        .hill: "Snow hill",
        .beams: "Light beams",
    ]
}

/// What every one of the three asks for.
protocol LookChoice {
    /// The look it has when it is added.
    static var first: ChosenLook { get }
    var school: String? { get }
    var look: ChosenLook { get }
}

// The other two in the gallery -----------------------------------------------------------------------

struct HillWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "snowlight.hill", intent: HillChoice.self, provider: HomeProvider<HillChoice>()) { entry in
            LookFace(entry: entry)
        }
        .configurationDisplayName(HomeLook.hill.name.text)
        .description(HomeLook.hill.about.text)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

struct HillChoice: WidgetConfigurationIntent, LookChoice {
    static let title: LocalizedStringResource = "School"
    static let first = ChosenLook.hill

    @Parameter(title: "School", optionsProvider: SchoolLines())
    var school: String?

    @Parameter(title: "Look", default: ChosenLook.hill)
    var look: ChosenLook
}

struct BeamWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "snowlight.beams", intent: BeamChoice.self, provider: HomeProvider<BeamChoice>()) { entry in
            LookFace(entry: entry)
        }
        .configurationDisplayName(HomeLook.beams.name.text)
        .description(HomeLook.beams.about.text)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

struct BeamChoice: WidgetConfigurationIntent, LookChoice {
    static let title: LocalizedStringResource = "School"
    static let first = ChosenLook.beams

    @Parameter(title: "School", optionsProvider: SchoolLines())
    var school: String?

    @Parameter(title: "Look", default: ChosenLook.beams)
    var look: ChosenLook
}

// The face --------------------------------------------------------------------------------------

/// What is under a face in its look. No look loads another's picture.
enum LookScene: Sendable {
    case night(NightScene)
    case hill(NightSize)
    case beams(BeamScene)

    /// A school's own.
    init(_ look: ChosenLook, _ size: NightSize, on ground: NightGround?) {
        switch look {
        case .night:
            self = LookScene.night(NightScene(size, on: ground))
        case .hill:
            self = LookScene.hill(size)
        case .beams:
            self = LookScene.beams(BeamScene(size, on: ground))
        }
    }

    /// The made-up one's, with its schools or without.
    init(example look: ChosenLook, _ size: NightSize, hasSchools: Bool) {
        switch look {
        case .night:
            self = LookScene.night(NightScene(example: size, hasSchools: hasSchools))
        case .hill:
            self = LookScene.hill(size)
        case .beams:
            self = LookScene.beams(BeamScene(example: size, hasSchools: hasSchools))
        }
    }
}

struct LookFace: View {
    let entry: HomeEntry

    var body: some View {
        switch entry.scene {
        case .night(let scene):
            HomeFace(entry: entry, scene: scene)
        case .hill(let size):
            HillFace(entry: entry, size: size)
        case .beams(let scene):
            BeamFace(entry: entry, scene: scene)
        }
    }
}

// Where the light beams are ----------------------------------------------------------------------

enum LooksInUse {
    /// Leaves for the app the sizes the light beams are on this phone in. The one that is asking is counted as it is asked:
    /// iOS may still have its look from before.
    static func tell(_ look: ChosenLook, _ size: NightSize) async {
        let there: Set<NightSize>? = await withCheckedContinuation { continuation in
            WidgetCenter.shared.getCurrentConfigurations { answer in
                let widgets: [WidgetInfo]? = try? answer.get()
                let sizes: [NightSize]? = widgets?.filter { LooksInUse.look(of: $0) == ChosenLook.beams }.compactMap { LooksInUse.size(of: $0) }
                continuation.resume(returning: sizes.map { Set($0) })
            }
        }
        var sizes: Set<NightSize> = there ?? SharedPlace.beams()
        if look == ChosenLook.beams {
            sizes.insert(size)
        }
        SharedPlace.put(beams: sizes)
    }

    /// By its place in the gallery: what one of them asks could be read as another's, with that one's look to begin with.
    private static func look(of widget: WidgetInfo) -> ChosenLook {
        switch widget.kind {
        case "snowlight.hill":
            return widget.widgetConfigurationIntent(of: HillChoice.self)?.look ?? HillChoice.first
        case "snowlight.beams":
            return widget.widgetConfigurationIntent(of: BeamChoice.self)?.look ?? BeamChoice.first
        default:
            return widget.widgetConfigurationIntent(of: NightChoice.self)?.look ?? NightChoice.first
        }
    }

    private static func size(of widget: WidgetInfo) -> NightSize? {
        switch widget.family {
        case .systemSmall:
            return NightSize.small
        case .systemMedium:
            return NightSize.medium
        case .systemLarge:
            return NightSize.large
        default:
            return nil
        }
    }
}
