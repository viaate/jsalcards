// The names file: the only file in SnowlightKit or the app, outside the debug tour, that
// may hold text in quotes.
//
// It holds names that are never shown: system symbol names, and the asset names of the
// app's own glyphs (Glyphs.xcassets). Each sits inside a small type whose string cannot be
// read from outside this file, and which hands out only what the name is for: a symbol or
// a glyph gives its image. Nothing in this file hands out a string, so no name here can
// reach the screen as a word. A script (ios/tools/check-ios.mjs) keeps every name here to
// lower-case letters, digits and dots.
//
// The key the appearance choice is kept under is not here: SnowlightCore keeps the choice
// itself (AppearanceChoice.kept, keep and forget), so its stored word never crosses into
// this package.

import SnowlightCore
import SwiftUI

/// One of Apple's system symbols. It gives its image and nothing else.
struct SymbolName {
    fileprivate let name: String

    var image: Image {
        Image(systemName: name)
    }

    /// The tick beside the chosen appearance.
    static let tick = SymbolName(name: "checkmark")

    // Pick, Search and Settings' saved schools.

    /// The search field's glass.
    static let search = SymbolName(name: "magnifyingglass")
    /// The button that empties the field.
    static let clear = SymbolName(name: "xmark.circle.fill")
    /// The button that closes a card on the map.
    static let close = SymbolName(name: "xmark")
    /// "Use my location".
    static let location = SymbolName(name: "location")
    /// "Never sent to us".
    static let lock = SymbolName(name: "lock.fill")
    /// "Add a school".
    static let plus = SymbolName(name: "plus")
    /// "Play with friends".
    static let friends = SymbolName(name: "person.2.fill")
    /// "Remind me the day before".
    static let bell = SymbolName(name: "bell")
    /// A saved school's grip.
    static let grip = SymbolName(name: "line.3.horizontal")

    // A person's own picture of a school, in Settings (Picture/PicturePicker.swift).
    static let more = SymbolName(name: "ellipsis")
    static let photo = SymbolName(name: "photo")
    static let trash = SymbolName(name: "trash")

    /// The map's locate button: the drawing's own arrow (d3t/app.js `locate`), which is the
    /// system's.
    static let locate = SymbolName(name: "location.fill")
    /// The same button with no school picked, back to the whole country.
    static let country = SymbolName(name: "globe.americas")
    /// The map's layers button.
    static let layers = SymbolName(name: "square.3.layers.3d")
    /// The map's credit button.
    static let credit = SymbolName(name: "info")

    // The chance's details and its Why page (MySchool/ChanceBlock.swift, WhyPage.swift).
    static let snow = SymbolName(name: "snowflake")
    static let ice = SymbolName(name: "drop.fill")
    static let alert = SymbolName(name: "exclamationmark.triangle.fill")
    static let alertRound = SymbolName(name: "exclamationmark.circle.fill")
    static let calm = SymbolName(name: "info.circle")
    static let saidOpen = SymbolName(name: "megaphone.fill")
    static let cold = SymbolName(name: "thermometer.snowflake")
    /// The snow forecast for a posted day, beside its big word (MySchool/WeatherBlock.swift).
    static let snowCloud = SymbolName(name: "cloud.snow.fill")
    /// What is outside with no snow seen falling, and the bus before the bus hour.
    static let thermometer = SymbolName(name: "thermometer.medium")
    static let bus = SymbolName(name: "bus.fill")
    static let onward = SymbolName(name: "chevron.right")
    static let back = SymbolName(name: "chevron.left")

    // Call it (CallIt/CallItParts.swift, CallItHelp.swift): the "?" by its title, that a card opens, and that a side can
    // be changed.
    static let question = SymbolName(name: "questionmark")
    static let unfold = SymbolName(name: "chevron.down")
    static let swap = SymbolName(name: "arrow.left.arrow.right")

    // The school's page: the share button (Apple's own drawing for it, as the draft's is) and its facts.
    static let share = SymbolName(name: "square.and.arrow.up")
    static let phone = SymbolName(name: "phone.fill")
    /// "Text a live update".
    static let message = SymbolName(name: "message.fill")
    static let address = SymbolName(name: "mappin")

    // The Lock Screen's widgets (ios/Widget/LockViews.swift).
    /// No school day.
    static let calendar = SymbolName(name: "calendar")
    /// A late start, an early end, or nothing posted yet.
    static let clock = SymbolName(name: "clock")
    /// Remote learning.
    static let house = SymbolName(name: "house")
    /// What was read is too old, or nothing was.
    static let noCloud = SymbolName(name: "icloud.slash")
}

/// The map under the Home Screen's widget before it is a school's own (ios/Widget/Night.xcassets): the gallery's.
struct MadeUpNight {
    fileprivate let name: String

    var picture: UIImage? {
        UIImage(named: name)
    }

    static func map(_ size: NightSize) -> MadeUpNight {
        switch size {
        case .small:
            return MadeUpNight(name: "night.small")
        case .medium:
            return MadeUpNight(name: "night.medium")
        case .large:
            return MadeUpNight(name: "night.large")
        }
    }

    /// The same, seen from low over the ground, under the look "Light beams".
    static func beams(_ size: NightSize) -> MadeUpNight {
        switch size {
        case .small:
            return MadeUpNight(name: "beams.small")
        case .medium:
            return MadeUpNight(name: "beams.medium")
        case .large:
            return MadeUpNight(name: "beams.large")
        }
    }
}

/// The files of the app's own bundle (ios/App), by their kind.
enum AppFileKind {
    /// The map engine's license, which must travel with the app, is the one text file there.
    static let license = "txt"
}

/// One of the app's own glyphs: approved draft 3's drawings, each one flat filled path in
/// Glyphs.xcassets, drawn as a template in the color around it (the app's icon, beside them, in its own
/// colors). It gives its image and nothing else.
struct GlyphName {
    fileprivate let name: String

    /// The image for a tab's icon, inside the tab's Label: the tab's spoken name is the
    /// Label's title, so the asset name is never read.
    var tabImage: Image {
        Image(name, bundle: .module)
    }

    /// The image with no accessibility label, for a drawing beside words: VoiceOver
    /// never reads its asset name.
    var decorative: Image {
        Image(decorative: name, bundle: .module)
    }

    // The four tabs: filled when the tab is chosen, line when it is not.
    static let schoolFill = GlyphName(name: "glyph.school.fill")
    static let schoolLine = GlyphName(name: "glyph.school.line")
    static let mapFill = GlyphName(name: "glyph.map.fill")
    static let mapLine = GlyphName(name: "glyph.map.line")
    static let pickFill = GlyphName(name: "glyph.pick.fill")
    static let pickLine = GlyphName(name: "glyph.pick.line")
    static let gearFill = GlyphName(name: "glyph.gear.fill")
    static let gearLine = GlyphName(name: "glyph.gear.line")

    /// The clock beside the posted time on My School.
    static let clock = GlyphName(name: "glyph.clock")

    /// The streak's flame on Call it.
    static let flame = GlyphName(name: "glyph.flame")

    /// The app's own icon, in its own colors, at the foot of Settings.
    static let appIcon = GlyphName(name: "app.icon")
}

/// The apps that take a picture for a story, a whole phone screen high, by the names iOS gives their parts in the share
/// sheet: they are handed the card's story shape (Shell/Shown.swift).
enum StoryApps {
    private static let names = ["com.burbn.instagram.shareextension", "com.toyopagroup.picaboo.share"]

    static func has(_ activity: UIActivity.ActivityType?) -> Bool {
        names.contains { name in activity == UIActivity.ActivityType(name) }
    }
}
