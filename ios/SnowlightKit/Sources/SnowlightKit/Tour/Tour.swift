// The picture tour. Debug builds only: nothing in this folder exists in a release build.
//
// A script outside the app (ios/tools/tour.sh) starts the app once per picture with launch
// arguments, which arrive in the app's defaults:
//
//     -tour.name <picture>        the picture's name; without it the app runs as usual
//     -tour.screen <screen>       the screen to show: myschool, map, callit, settings, search
//                                 or probe (the machine probe, MetalProbe.swift)
//     -tour.appearance <choice>   the look to start with: system, light or dark
//     -tour.then <choice>         a look to switch to in code, after the first frame
//     -tour.outside <layout>      the Outside screen layout to start with: beside or under
//                                 (read only on a phone with an outside screen), or kept:
//                                 leave the layout an earlier launch kept as it is
//     -tour.outsideThen <layout>  a layout to choose in code, after the first frame, through
//                                 the same call the Outside screen tiles make
//     -tour.row shown             show the Outside screen row on a phone without an outside
//                                 screen: the negative sample of the pixel step's check that
//                                 the row is absent on an iPhone (that check must fail on it)
//     -tour.proof ground          the placeholder tabs' ground in the chance teal instead of
//                                 the page color, so a picture shows where it stops
//     -tour.fixture <fixture>     with -tour.screen myschool only: the My School fixture to
//                                 read (TourFixtures.swift: tour-closed, tour-details,
//                                 tour-tomorrow, tour-chance, tour-chance-no-delay,
//                                 tour-night, tour-calm or one of the other states', which
//                                 tools/tour.sh names), read as the app reads its input
//                                 (MySchoolInput.decode)
//     -tour.zone <zone>           with -tour.fixture only: the viewer's time zone for the
//                                 picture, an IANA name, in place of the fixture's own; its
//                                 UTF-8 bytes go to the decoder, which refuses a name off the
//                                 app's list
//     -tour.read <state>          with -tour.fixture only: where the screen's reads of the live
//                                 files stand (route step 8, SnowlightCore's LiveReads):
//                                 loading, the first reads on their way (sheet D's D5
//                                 loading); unreached, the first reads ended with no file
//                                 (D5 can't reach: the fixture's live files left out); or
//                                 live, the first reads ended, the phone online and the
//                                 closings file just taken (D6, its update line); or what the
//                                 phone keeps (lead ruling R39): named, the first reads on
//                                 their way with the school's record had, or kept, no network
//                                 and the page told from the phone's copies; or slow, the first
//                                 reads on their way for longer than 8 seconds; or cut, no
//                                 network and copies that say nothing of the day: the name, D5's
//                                 line and when Snowlight last got through. Without it
//                                 the fixture is handed as it is: settled, no update line
//     -tour.pick <state>          the Pick screen over the tabs: found, a name typed and the
//                                 first school found picked, over the made-up list of schools;
//                                 town, the same with a town typed, whose list goes on to the
//                                 schools near it and has no count; or first, as the app first
//                                 opens, with nothing typed (TourPick.swift); no other tour
//                                 launch shows it, but -tour.schools none
//     -tour.schools <state>       schools saved in a store of the tour's own, none, later, two, lost, five or
//                                 storm, and Pick and Search over the made-up list
//                                 (TourSchools.swift): the UI tests on them, two pictures of Settings,
//                                 and with storm the pictures of My School's list of them (TourDays.swift)
//     -tour.weather shown         with -tour.schools storm: the weather outside those schools (TourDays.swift)
//     -tour.alerts <state>, -tour.storm <state>, -tour.notice <kind>
//                                 the switch for alerts, a storm card and an alert (TourAlerts.swift)
//     -tour.recent shown          with -tour.schools: schools were opened from Search before (TourSchools.swift)
//     -tour.page <fixture>        the page of any school open over the screen named, from a My School
//                                 fixture (TourDays.swift); over -tour.fixture, once the app is back
//     -tour.find found            with -tour.screen search only: the same name typed in Search
//                                 and the schools found (TourPick.swift)
//     -tour.shared story          with -tour.fixture only: the share card of that page alone, story or post (TourShare.swift)
//     -tour.habit <place>         with a fixture: how easily its school closes is known, 1 to 5 on the scale; -tour.habitShow
//                                 with it: its button turned into the two shapes, or the picture of one (TourHabit.swift)
//     -tour.picture made          the school shown has a person's own picture, a made-up one (TourShare.swift)
//     -tour.why open              with -tour.fixture only: open the chance's Why page
//                                 (Tour/TourChance.swift)
//     -tour.room open             the app laid out in the open iPhone Duo's room on this phone
//                                 (TourOpen.swift); folds: the same, folded and opened by turns,
//                                 for the UI test of a fold
//     -tour.roomSize whole        with -tour.room only: that room at its own size, not drawn small,
//                                 its leading part on this phone's screen, for the UI tests that
//                                 touch the panel there
//     -tour.camera national       with -tour.screen map only: make the map view (M3 2.4,
//                                 Map/MapHost.swift) and show it at the site's home view,
//                                 the whole country (M3 2.5): with a school as if a hand had moved
//                                 the map there, so the arrow back to it stands on it
//     -tour.stands list           with that camera and -tour.schools storm: the panel stands at the list of
//                                 the saved schools, not at its one row, and the country in the room over it
//     -tour.lights storm          with -tour.camera: the lights of a made-up storm on it, with
//                                 the key, the pill and the buttons (Tour/TourMap.swift); with
//                                 -tour.room open and no camera: make the map behind Pick or
//                                 Search instead, the whole country with the same lights
//     -tour.lights quiet          the same on a day with no school lit
//     -tour.lights chance         the map of tomorrow's chances round the same storm
//     -tour.lights country        with -tour.camera: the same storm with no home school, as after "Not now"
//     -tour.lights offline        with -tour.camera: no light, and the line that says why; offline with
//                                 nothing ever read, updated with a file from before, unreached online
//     -tour.lights town           with -tour.fixture and no camera: make the map behind My School's
//                                 panel, a made-up town round the fixture's school (Tour/TourMap.swift);
//                                 with -tour.screen callit and -tour.callit town: behind Call it's
//     -tour.camera state          the same, then set by the tour to zoom 6 with Kansas's
//                                 own state-name point at the middle of the area between
//                                 the window's insets (M3 2.3: the picture that proves the
//                                 map's fonts draw place names)
//     -tour.camera near           the same place at zoom 10
//     -tour.dots shown            with a map: every school of a made-up country is a dot on it, from a list as the
//                                 site's (Tour/TourMap.swift)
//     -tour.archive <address>     with -tour.camera: the map reads the school archive there, over the network as the app
//                                 on a phone does; the script serves it (tools/archive-server.mjs)
//     -tour.thenTab back          with -tour.fixture and no map: after the first frame select Settings in code, and
//                                 0.6 seconds later My School again, the words 0.6 seconds after that: iOS can leave the
//                                 chosen tab dark on dark glass when the ground under the bar changes on such a way
//     -tour.takes search          for a UI test: a second after a finger first drags the map Search is selected in code, with the
//                                 finger still on the map, and a second later the screen that was shown before
//     -tour.finger told           for a UI test: how long the app took to hear that a finger was on its way, and whether iOS
//                                 let the app have it, as the value of a clear point in the window's corner (TourFinger.swift)
//     -tour.callit <state>        with -tour.screen callit only: the Call it game on a made-up
//                                 book and fixture (TourCallIt.swift): free, unpicked, sure, picked, chosen, on, sold,
//                                 won, closed, waits, told, asks, first or town
//     -tour.friends <state>       with a state of -tour.callit, or on Settings: a made-up group of friends (TourFriends.swift):
//                                 before, looked, told, ten, make, ready or join
//     -tour.install ends          Settings says when this copy of the app stops opening, a made-up
//                                 end (TourInstall.swift); no other launch of the tour has one
//     -tour.measure parse         with -tour.screen myschool only, and no fixture, camera,
//                                 tab or switch: build a predictions file of today's size in
//                                 memory, read it as the app will, off the main thread, and
//                                 write the seconds and the memory it took in place of the
//                                 words (route step 3, LR-3; TourMeasure.swift)
//
// The screen map is My School with its panel let down over the map, and the screen myschool the same with its page up. Which school
// it has goes by the lights: with storm, quiet or chance the made-up storm's own, else none, and a row that asks for one.
//
// Only a launch with -tour.camera or -tour.lights makes the map view (M3 MC-B15): on every other the panels stand over plain ground.
//
// On such a launch the app:
//
//   1. keeps the choice named by tour.appearance where the app keeps its own choice, or
//      forgets the kept choice when the argument is absent (the app's data survives from
//      one picture to the next); the same for tour.outside and the Outside screen choice,
//      except that tour.outside kept leaves it as it is; and says whether this phone has an
//      outside screen;
//   2. shows the named screen, with animations off;
//   3. about 0.6 seconds after it appears: if tour.then or tour.outsideThen is given, makes
//      that choice through the same call the Settings tiles make, and waits 0.6 seconds
//      more;
//   4. writes the words of the screen's model, one per line, to
//      Documents/tour/<picture>.txt. The script waits for that file and then takes its
//      picture of the simulator's screen.
//
// With a fixture, the My School tab draws the school's panel from it: the tour reads the
// fixture once, makes the screen's model from it (`school` below) and hands that model to
// the root view, which draws it; the words file is then that model's words. While the
// panel is shown, the room it was given and the place SnowlightCore gave it go to the log
// (`notePanel`), so the pictures can be judged against the build spec's numbers.
//
// What the file is: every string the screen's model offers the view, read off the model
// itself. It is not a reading of the screen.
//
// The probe is the one exception. It has no model and shows no word: it stands in place
// of the shell, and its file holds two facts about the machine instead (MetalProbe.swift).
//
// A launch that makes the map view writes its words only once the map is drawn (M3 2.4 item
// 5): once the map has rendered in full and, after the camera is set for the measured
// window, gone idle, or after the limit of
// mapLimit seconds. The engine says it has rendered in full only once for a style, when it
// has loaded (Map::Impl::onDidFinishRenderingMap at ios-v7.1.0 calls it only while the map
// is loading), and that can come before the camera is set, as when My School is shown first;
// it says it is idle after every frame that is in full and needs no other, so the first idle
// after the camera is set comes from a frame drawn in full at that camera. On the frame that
// finishes the loading, the engine says idle first and rendered in full after it
// (Renderer::Impl::render at ios-v7.1.0, src/mln/renderer/renderer_impl.cpp:491-502, calls
// onDidFinishRenderingFrame, which says idle, map_impl.cpp:273-279, before
// onDidFinishRenderingMap), and no frame may follow, so the two are counted in either order:
// the words wait for both. Before its words file it writes the picture's facts file,
// Documents/tour/<picture>.facts.txt, which the script prints and checks and never compares
// with a committed file (M3 2.4 item 1; mapFactLines below). Its words are the tab bar's
// names and the Map model's (the map's VoiceOver label), in that order. The facts' line of
// the map's accessibility reads the one element over the map (Map/SnowlightMapView.swift,
// lead ruling MV-2), and one more line lists the background color of the map view and of
// each view it lies in, up to the window (lead ruling MV-3).
//
// Only keys that begin with "tour." are ever passed. A launch argument shadows a stored
// value for the whole run, so the app's own settings keys are never given this way: if
// they were, the app could keep "system" and still read back "dark", and the picture of
// the switch would prove nothing.
//
// A fixture that is not one of the tour's, or that does not read (a zone off the app's list
// included), makes the launch no tour launch at all: no words file is written, so the
// script's wait for it fails rather than show a guessed screen.

#if DEBUG

import CoreLocation
import Foundation
import MapLibre
import SnowlightCore
import SwiftUI
import UIKit

/// What a launch of the tour shows.
enum TourShow: Sendable {
    /// One of the shell's five screens.
    case shell(ScreenID)
    /// The machine probe, in place of the shell.
    case probe
}

/// The camera a map picture asks for (-tour.camera).
enum TourCamera: Sendable {
    /// The site's home view: the whole country (M3 2.5).
    case national
    /// Zoom 6 with Kansas's own state-name point at the middle of the area between the
    /// window's insets (M3 2.3, step 3b2): the bundled city names drawn in the map's fonts.
    case state
    /// The same place at zoom 10, where the school archive has its dots.
    case near

    /// The zoom the tour sets over Kansas's point; nil for the home view.
    var zoom: Double? {
        switch self {
        case .national:
            return nil
        case .state:
            return 6
        case .near:
            return 10
        }
    }
}

/// What one launch of the tour asks for.
struct TourPlan: Sendable {
    /// The picture's name. The words file is Documents/tour/<name>.txt.
    let name: String
    /// The screen to show, as the script names it.
    let screenName: String
    /// What to show.
    let show: TourShow
    /// The look to start with, or nil to start as a fresh install does.
    let appearance: AppearanceChoice?
    /// A look to switch to in code after the first frame, or nil.
    let switchTo: AppearanceChoice?
    /// The Outside screen layout to start with, or nil to start as a fresh install does.
    let outside: OutsideScreenChoice?
    /// True when the layout an earlier launch kept is left as it is (tour.outside kept).
    let keepsOutside: Bool
    /// An Outside screen layout to choose in code after the first frame, or nil.
    let outsideThen: OutsideScreenChoice?
    /// True when the Outside screen row is shown on a phone without an outside screen.
    let forcesRow: Bool
    /// True when the placeholder tabs' ground is drawn in the chance teal.
    let proofGround: Bool
    /// The My School fixture the launch reads, or nil when it names none.
    let fixture: TourFixture?
    /// The camera the map picture asks for, or nil when it names none (-tour.camera).
    let camera: TourCamera?
    /// True when My School's panel is let down (-tour.screen map); and then whether to the list of the saved schools
    /// (-tour.stands list) and not to the one row.
    let lowers: Bool
    let standsAtList: Bool
    /// True when the launch goes to Settings and back to My School in code before its words (-tour.thenTab back).
    let comesBack: Bool
    /// True when the launch makes the map behind the panels: behind Pick or Search, the whole country
    /// with the tour's lights, in the open Duo's room (-tour.lights with -tour.room open), or behind My
    /// School drawn from a fixture, the made-up town round the school (-tour.lights town).
    let behindPanel: Bool
    /// True when the launch measures the read of a predictions file of today's size in
    /// place of writing the screen's words (-tour.measure parse).
    let measures: Bool

    /// True when the launch makes the map view (M3 MC-B15): it names a camera, or asks for the map behind a panel.
    var makesMap: Bool {
        camera != nil || behindPanel
    }

    /// True when that map is the made-up town behind My School.
    var showsTown: Bool {
        behindPanel && fixture != nil
    }

    /// The screen of the shell to open on, or nil when the launch shows the probe.
    var screen: ScreenID? {
        switch show {
        case .shell(let id):
            return id
        case .probe:
            return nil
        }
    }

    /// True when the launch shows the machine probe in place of the shell.
    var showsProbe: Bool {
        switch show {
        case .shell:
            return false
        case .probe:
            return true
        }
    }

    /// The plan of this launch, or nil on every ordinary launch. Read once.
    static let ofThisLaunch: TourPlan? = TourPlan.fromLaunchArguments()

    private static func fromLaunchArguments() -> TourPlan? {
        let defaults = UserDefaults.standard
        guard let name = defaults.string(forKey: "tour.name") else {
            return nil
        }
        guard TourPlan.isPlainName(name) else {
            Tour.note("the picture's name is not a plain name")
            return nil
        }
        guard let screenName = defaults.string(forKey: "tour.screen"), TourPlan.isPlainName(screenName) else {
            Tour.note("no screen was named for the picture " + name)
            return nil
        }
        guard let show = TourPlan.show(named: screenName) else {
            Tour.note("there is no screen named " + screenName)
            return nil
        }
        var fixture: TourFixture?
        if let fixtureName = defaults.string(forKey: "tour.fixture") {
            let isTown = screenName == "callit" && defaults.string(forKey: "tour.lights") == "town"
            guard screenName == "myschool" || isTown else {
                Tour.note("tour.fixture is read only with the screen myschool, or callit over the town, not " + screenName)
                return nil
            }
            guard TourPlan.isPlainName(fixtureName) else {
                Tour.note("the fixture's name is not a plain name")
                return nil
            }
            guard let bytes = TourFixtures.bytes(named: fixtureName) else {
                Tour.note("there is no tour fixture named " + fixtureName)
                return nil
            }
            var read: TourRead?
            if let readName = defaults.string(forKey: "tour.read") {
                switch readName {
                case "loading":
                    read = TourRead.loading
                case "unreached":
                    read = TourRead.unreached
                case "live":
                    read = TourRead.live
                case "named":
                    read = TourRead.named
                case "kept":
                    read = TourRead.kept
                case "slow":
                    read = TourRead.slow
                case "cut":
                    read = TourRead.cut
                default:
                    Tour.note("there is no tour read named " + readName)
                    return nil
                }
            }
            let named = TourFixture(name: fixtureName, bytes: bytes, viewerZone: defaults.string(forKey: "tour.zone"), read: read)
            guard named.input != nil else {
                Tour.note("the tour fixture " + fixtureName + " does not read" + named.zoneNote)
                return nil
            }
            fixture = named
        } else if defaults.string(forKey: "tour.zone") != nil || defaults.string(forKey: "tour.read") != nil {
            Tour.note("tour.zone and tour.read are read only with tour.fixture")
            return nil
        }
        var camera: TourCamera?
        if let cameraName = defaults.string(forKey: "tour.camera") {
            // With the schools of a UI test the app may start on another screen, and go to the map from there.
            guard screenName == "map" || (screenName == "myschool" && defaults.string(forKey: "tour.schools") != nil && fixture == nil) else {
                Tour.note("tour.camera is read only with the screen map, or myschool with tour.schools and no fixture, not " + screenName)
                return nil
            }
            switch cameraName {
            case "national":
                camera = TourCamera.national
            case "state":
                camera = TourCamera.state
            case "near":
                camera = TourCamera.near
            default:
                Tour.note("there is no tour camera named " + cameraName)
                return nil
            }
        }
        var comesBack = false
        if let tabName = defaults.string(forKey: "tour.thenTab") {
            guard case .shell = show else {
                Tour.note("tour.thenTab is read only with a screen of the shell, not " + screenName)
                return nil
            }
            switch tabName {
            case "back":
                let switches = defaults.string(forKey: "tour.then") != nil || defaults.string(forKey: "tour.outsideThen") != nil
                guard screenName == "myschool", fixture != nil, camera == nil, defaults.string(forKey: "tour.lights") == nil, !switches else {
                    Tour.note("tour.thenTab back is read only with the screen myschool and a fixture, and no camera, lights or switch")
                    return nil
                }
                comesBack = true
            default:
                Tour.note("tour.thenTab is read only as back, not " + tabName)
                return nil
            }
        }
        var behindPanel = false
        if defaults.string(forKey: "tour.lights") != nil && camera == nil {
            let isPick = defaults.string(forKey: "tour.pick") != nil
            let isCountry = defaults.string(forKey: "tour.room") == "open" && (screenName == "search" || isPick)
            let isTown = defaults.string(forKey: "tour.lights") == "town" && fixture != nil
            guard isCountry || isTown else {
                Tour.note("tour.lights is read only with tour.camera, in the open Duo's room on Pick or Search, or as town with a fixture")
                return nil
            }
            behindPanel = true
        }
        var standsAtList = false
        if let stands = defaults.string(forKey: "tour.stands") {
            guard stands == "list", camera == TourCamera.national, screenName == "map", defaults.string(forKey: "tour.schools") == "storm" else {
                Tour.note("tour.stands is read only as list, with the screen map, the camera national and the schools storm")
                return nil
            }
            standsAtList = true
        }
        if camera != nil || behindPanel {
            // A map picture writes its words once the map is drawn; it makes no look or
            // layout switch of its own (M3 part 1).
            if defaults.string(forKey: "tour.then") != nil || defaults.string(forKey: "tour.outsideThen") != nil {
                Tour.note("tour.then and tour.outsideThen are not read on a launch that makes the map view")
                return nil
            }
        }
        var measures = false
        if let measureName = defaults.string(forKey: "tour.measure") {
            guard measureName == "parse" else {
                Tour.note("there is no tour measure named " + measureName)
                return nil
            }
            let switches = defaults.string(forKey: "tour.then") != nil || defaults.string(forKey: "tour.outsideThen") != nil
            guard screenName == "myschool", fixture == nil, camera == nil, !comesBack, !behindPanel, !switches else {
                Tour.note("tour.measure is read only with the screen myschool, and no fixture, camera, tab or switch")
                return nil
            }
            measures = true
        }
        let keepsOutside = defaults.string(forKey: "tour.outside") == "kept"
        return TourPlan(
            name: name,
            screenName: screenName,
            show: show,
            appearance: TourPlan.choice(under: "tour.appearance", in: defaults),
            switchTo: TourPlan.choice(under: "tour.then", in: defaults),
            outside: keepsOutside ? nil : TourPlan.layout(under: "tour.outside", in: defaults),
            keepsOutside: keepsOutside,
            outsideThen: TourPlan.layout(under: "tour.outsideThen", in: defaults),
            forcesRow: TourPlan.forcesRow(in: defaults),
            proofGround: TourPlan.proofGround(in: defaults),
            fixture: fixture,
            camera: camera,
            lowers: screenName == "map",
            standsAtList: standsAtList,
            comesBack: comesBack,
            behindPanel: behindPanel,
            measures: measures
        )
    }

    private static func show(named name: String) -> TourShow? {
        switch name {
        case "myschool":
            return .shell(.mySchool)
        case "map":
            return .shell(.mySchool)
        case "callit":
            return .shell(.callIt)
        case "settings":
            return .shell(.settings)
        case "search":
            return .shell(.search)
        case "probe":
            return .probe
        default:
            return nil
        }
    }

    /// The choice a launch argument names, or nil when the argument is absent. A value
    /// that is not one of the three is said out loud and read as absent.
    private static func choice(under key: String, in defaults: UserDefaults) -> AppearanceChoice? {
        guard let value = defaults.string(forKey: key) else {
            return nil
        }
        for choice in AppearanceChoice.allCases where Tour.name(of: choice) == value {
            return choice
        }
        Tour.note(key + " is not system, light or dark")
        return nil
    }

    /// The Outside screen layout a launch argument names, or nil when it is absent. A value
    /// that is not beside or under is said out loud and read as absent.
    private static func layout(under key: String, in defaults: UserDefaults) -> OutsideScreenChoice? {
        guard let value = defaults.string(forKey: key) else {
            return nil
        }
        for choice in OutsideScreenChoice.allCases where Tour.name(of: choice) == value {
            return choice
        }
        Tour.note(key + " is not beside or under")
        return nil
    }

    /// True when tour.row says shown. Anything else is said out loud and read as absent.
    private static func forcesRow(in defaults: UserDefaults) -> Bool {
        guard let value = defaults.string(forKey: "tour.row") else {
            return false
        }
        if value == "shown" {
            return true
        }
        Tour.note("tour.row is not shown")
        return false
    }

    /// True when tour.proof says ground. Anything else is said out loud and read as absent.
    private static func proofGround(in defaults: UserDefaults) -> Bool {
        guard let value = defaults.string(forKey: "tour.proof") else {
            return false
        }
        if value == "ground" {
            return true
        }
        Tour.note("tour.proof is not ground")
        return false
    }

    /// Lower-case letters, digits and hyphens only, so a name is safe as a file name.
    private static func isPlainName(_ text: String) -> Bool {
        let bytes = Array(text.utf8)
        if bytes.isEmpty || bytes.count > 64 {
            return false
        }
        for byte in bytes {
            let isLetter = byte >= 0x61 && byte <= 0x7A
            let isDigit = byte >= 0x30 && byte <= 0x39
            let isHyphen = byte == 0x2D
            if !(isLetter || isDigit || isHyphen) {
                return false
            }
        }
        return true
    }
}

/// Where a launch shows the screen's reads of the live files standing (-tour.read, route
/// step 8).
enum TourRead: Sendable {
    /// The first reads on their way (sheet D's D5 loading).
    case loading
    /// The first reads ended, and none brought a file (D5 can't reach).
    case unreached
    /// The first reads ended, the phone online, the closings file just taken (D6).
    case live
    /// The first reads on their way, the school's record kept on the phone (R39).
    case named
    /// No network, the page told from the phone's copies (R39).
    case kept
    /// The first reads on their way for longer than 8 seconds.
    case slow
    /// No network, and the phone's copies say nothing of the school's day.
    case cut
}

/// A My School fixture a launch names, the viewer's zone the launch gives for it, and where
/// its reads stand.
struct TourFixture: Sendable {
    /// The fixture's name, as tour.fixture gives it.
    let name: String
    /// The fixture's bytes (TourFixtures.swift).
    let bytes: Data
    /// The zone tour.zone names, or nil to keep the fixture's own viewer_zone.
    let viewerZone: String?
    /// Where the reads stand (tour.read), or nil to hand the fixture as it is.
    let read: TourRead?

    /// The screen's input the fixture holds, read as the app reads its input: the zone goes
    /// in as its UTF-8 bytes; then, with tour.read, at that point of its reads (SnowlightCore's
    /// `reading` and `withNoLiveFile`). Nil when the fixture does not read.
    var input: MySchoolInput? {
        guard let decoded = Tour.decode(bytes, viewerZone: viewerZone.map { Data($0.utf8) }) else {
            return nil
        }
        switch read {
        case .none:
            return decoded
        case .some(.loading):
            return decoded.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))
        case .some(.unreached):
            return decoded.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))
        case .some(.live):
            return decoded.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))
        case .some(.named), .some(.slow):
            return decoded.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))
        case .some(.kept), .some(.cut):
            return decoded.reading(LiveReads(settled: true, online: false, closingsHeldMs: 0))
        }
    }

    /// The screen's model, made of the input as the app makes it.
    var model: MySchoolModel? {
        guard let input = self.input else {
            return nil
        }
        switch read {
        case .some(.named):
            return waitingModel(input, settled: false)
        case .some(.unreached):
            return waitingModel(input, named: false, settled: true)
        case .some(.slow):
            return waitingModel(input, named: false, settled: false, isSlow: true)
        case .some(.cut):
            return waitingModel(input, settled: true)
        case .none, .some(.loading), .some(.live), .some(.kept):
            return mySchoolModel(input)
        }
    }

    /// The words of a note that name the viewer's zone the launch gave, or none, and where
    /// the reads stand.
    var zoneNote: String {
        var note = ""
        if let zone = viewerZone {
            note += " with the viewer's zone " + zone
        }
        switch read {
        case .none:
            break
        case .some(.loading):
            note += ", its first reads on their way"
        case .some(.unreached):
            note += ", its first reads ended with no file"
        case .some(.live):
            note += ", its files just read"
        case .some(.named):
            note += ", its first reads on their way and its record kept"
        case .some(.kept):
            note += ", its files kept and no network"
        case .some(.slow):
            note += ", its first reads on their way for long"
        case .some(.cut):
            note += ", its files kept with nothing of the day to say, and no network"
        }
        return note
    }
}

/// Put on the root view in debug builds. On an ordinary launch it does nothing. On a tour
/// launch it turns animations off and, a little after the shell appears, makes the switch
/// the launch asked for, if any, and has the words of the screen's model written; all the
/// while, the window's measure goes to the log. On the one launch that asks for the probe,
/// it shows the probe in place of the shell. On a launch that makes the map view, the words
/// wait for the map (Tour.beginMap).
struct TourStage: ViewModifier {
    /// The app's appearance choice: the same object the Settings tiles change.
    let appearance: AppearanceStore
    /// The app's Outside screen choice: the same object its tiles change.
    let outside: OutsideScreenStore
    /// The tab shown: the same selection the tab bar changes.
    let selection: Binding<ScreenID>
    /// Where My School's panel stands.
    let stand: PanelStand

    func body(content: Content) -> some View {
        if let plan = TourPlan.ofThisLaunch, plan.showsProbe {
            // None of the shell is shown on this launch, and the probe writes its own file.
            MetalProbeScreen(plan: plan)
        } else {
            // Behind the shell, a view of no look that writes the window's size, safe area,
            // size classes and the places of the system's bars to the log whenever they
            // change (TourGeometry.swift).
            content.background {
                TourGeometry().ignoresSafeArea()
                if Tour.opensRoom {
                    TourOpen()
                        .frame(width: 0, height: 0)
                }
                if Tour.tellsFinger {
                    TourFinger()
                        .frame(width: 0, height: 0)
                }
            }
            .overlay {
                if let shape = Tour.cardShape {
                    TourShare(shape: shape)
                }
                if let kind = Tour.habitKind {
                    TourHabit(kind: kind)
                }
            }
            .environment(\.placeholderGround, TourPlan.ofThisLaunch?.proofGround == true ? Token.chance : Token.page)
            .onAppear {
                guard let plan = TourPlan.ofThisLaunch, Tour.begin() else {
                    return
                }
                UIView.setAnimationsEnabled(false)
                Tour.addPicture()
                Tour.note("showing " + plan.screenName + " for the picture " + plan.name)
                let store = appearance
                let layout = outside
                Tour.lower(stand, for: plan)
                Tour.takeMap(through: selection)
                if plan.makesMap {
                    Tour.beginMap(for: plan, shownWith: store, layout: layout)
                    return
                }
                if plan.measures {
                    TourMeasure.run(for: plan)
                    return
                }
                if plan.comesBack {
                    Tour.goAndComeBack(for: plan, shownWith: store, layout: layout, selection: selection)
                    return
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    if plan.switchTo == nil && plan.outsideThen == nil {
                        Tour.writeWords(for: plan, shownWith: store, layout: layout)
                        return
                    }
                    // The same calls a tap on a Settings tile makes.
                    if let next = plan.switchTo {
                        store.choose(next)
                        Tour.note("switched the look in code to " + Tour.name(of: next))
                    }
                    if let nextLayout = plan.outsideThen {
                        layout.choose(nextLayout)
                        Tour.note("chose the Outside screen layout " + Tour.name(of: nextLayout) + " in code, through the tiles' own call")
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                        Tour.writeWords(for: plan, shownWith: store, layout: layout)
                    }
                }
            }
        }
    }
}

enum Tour {
    /// Step 1 of a tour launch, done before the app reads its own choice: keep the look
    /// the launch names where the app keeps its choice, or forget what is kept there. On
    /// an ordinary launch this does nothing. It runs once however often it is called.
    static func prepare() {
        _ = Tour.prepared
    }

    private static let prepared: Bool = {
        guard let plan = TourPlan.ofThisLaunch else {
            return false
        }
        let defaults = UserDefaults.standard
        if let choice = plan.appearance {
            choice.keep(in: defaults)
            Tour.note("kept the look " + Tour.name(of: choice) + " for the picture " + plan.name)
        } else {
            AppearanceChoice.forget(in: defaults)
            Tour.note("forgot any kept look for the picture " + plan.name)
        }
        if plan.keepsOutside {
            let kept = OutsideScreenChoice.kept(in: defaults)
            Tour.note("left the kept Outside screen layout as it was, " + Tour.name(of: kept) + ", for the picture " + plan.name)
        } else if let layout = plan.outside {
            layout.keep(in: defaults)
            Tour.note("kept the Outside screen layout " + Tour.name(of: layout) + " for the picture " + plan.name)
        } else {
            OutsideScreenChoice.forget(in: defaults)
            Tour.note("forgot any kept Outside screen layout for the picture " + plan.name)
        }
        Tour.note("this phone has an outside screen: " + (ThisPhone.hasOuterScreen ? "yes" : "no"))
        if plan.forcesRow {
            Tour.note("the Outside screen row is shown for the picture " + plan.name + " although this phone may have no outside screen: a negative sample")
        }
        if plan.proofGround {
            Tour.note("the placeholder tabs' ground is drawn in the chance teal for the picture " + plan.name)
        }
        if let fixture = plan.fixture {
            Tour.note("read the My School fixture " + fixture.name + fixture.zoneNote + " for the picture " + plan.name)
        }
        Task { @MainActor in
            TourAlerts.begin()
        }
        if plan.makesMap {
            // The map's files the tour hands the style, written at launch, before the map.
            _ = Tour.mapSources
        }
        return true
    }()

    /// A choice's name in the tour's own launch arguments and notes. The app's stored form
    /// is SnowlightCore's and is not public; the tour names the three choices itself.
    static func name(of choice: AppearanceChoice) -> String {
        switch choice {
        case .system:
            return "system"
        case .light:
            return "light"
        case .dark:
            return "dark"
        }
    }

    /// An Outside screen layout's name in the tour's own launch arguments and notes.
    static func name(of layout: OutsideScreenChoice) -> String {
        switch layout {
        case .besideTheMap:
            return "beside"
        case .underTheControls:
            return "under"
        }
    }

    /// A screen's name in the tour's own launch arguments, notes and facts.
    static func name(of screen: ScreenID) -> String {
        switch screen {
        case .mySchool:
            return "myschool"
        case .callIt:
            return "callit"
        case .settings:
            return "settings"
        case .search:
            return "search"
        }
    }

    /// The My School screen's model on a launch that names a fixture, made once from the
    /// fixture as the app makes it from its input; nil on every other launch.
    static let school: MySchoolModel? = TourPlan.ofThisLaunch?.fixture?.model

    /// Writes the room the My School panel was given and the place SnowlightCore gave it
    /// (M1 2.0), in points: the build spec's measured rooms are 874 high with a bottom inset
    /// of 83 and 402 wide (an iPhone 17 Pro), and 678 high and 382 wide (the closed Duo).
    static func notePanel(window: CGSize, insets: EdgeInsets, shape: PanelShape, place: PanelPlace) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        var shapeName = "bottom bar"
        switch shape {
        case .bottomBar:
            shapeName = "bottom bar"
        case .outsideBeside:
            shapeName = "outside, beside the map"
        case .outsideUnder:
            shapeName = "outside, under the controls"
        }
        note("my school: window \(window.width) x \(window.height) pt; safe area top \(insets.top) leading \(insets.leading) bottom \(insets.bottom) trailing \(insets.trailing); shape \(shapeName); rest \(place.rest); marker \(place.markerX), \(place.markerY); margin \(place.margin), trailing \(place.trailing); grabber centre \(place.grabberCentre); callout from \(place.calloutFrom) to \(place.calloutTo)")
        if let floating = place.floating {
            note("my school floats: the panel at \(floating.x), \(floating.y), \(floating.width) wide, at most \(floating.most) high")
        }
    }

    /// Writes the places a panel over the map can stand at (Panel/GlassPanel.swift); one of them is one
    /// with no grabber.
    static func noteHeights(_ heights: PanelHeights) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        note("the panel over the map stands at \(heights.tops), counted from the window's top")
    }

    /// Writes how a finger let a panel go (Panel/PanelDrag.swift): how far from where it took it, the
    /// speed the pan tells, and how long it had stood still.
    static func noteDrag(way: CGFloat, speed: CGFloat, stood: TimeInterval) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        note("a panel let go: \(way) pt from where it was taken, \(speed) pt a second, \(stood) s after its last move")
    }

    /// Writes that a touch on a panel began or ended, and where, or with no place that the system took it back; and
    /// that its grabber heard a tap (Panel/PanelDrag.swift). Where a test's tap did nothing, these say whether the app
    /// was told of it.
    static func noteTouch(down: Bool, at place: CGPoint?, made: TimeInterval) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        let said: String = place.map { at in "\(at.x), \(at.y)" } ?? "no place: the system took it back"
        note("a panel's touch: \(down ? "down" : "up") at \(said); \(late(made))")
    }

    /// How long after a finger's move the app heard of it: a busy app hears late, and of many at once.
    private static func late(_ made: TimeInterval) -> String {
        "heard \(Int((ProcessInfo.processInfo.systemUptime - made) * 1000)) ms late"
    }

    /// The same for a map (Map/MapTaps.swift): a finger down on it, and what its drag came to there: that it
    /// was taken for one, how many moves the app heard of, and that it is over.
    static func noteMapTouch(at place: CGPoint, made: TimeInterval) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        mapMoves = 0
        mapPaces = 0
        note("a map's touch: down at \(place.x), \(place.y); \(late(made))")
    }

    private static var mapMoves = 0
    private static var mapPaces = 0

    /// The map asks for another pace (Map/MapHost.swift, `pace`): up as a move begins, down as it ends, and never in between,
    /// however long a finger has it. What each drag came to is told with its end, and tools/ui-test.sh reads it.
    static func noteMapPace() {
        mapPaces += 1
    }

    static func noteMapDrag(_ pan: UIPanGestureRecognizer) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        let at: CGPoint = pan.location(in: nil)
        switch pan.state {
        case UIGestureRecognizer.State.began:
            mapIsHeld = true
            takesMap?()
            takesMap = nil
            note("a map's touch: a drag, from \(at.x), \(at.y)")
        case UIGestureRecognizer.State.changed:
            mapMoves += 1
        case UIGestureRecognizer.State.ended, UIGestureRecognizer.State.cancelled:
            mapIsHeld = false
            let speed: CGPoint = pan.velocity(in: nil)
            let end: String = pan.state == UIGestureRecognizer.State.ended ? "let go" : "taken back by the system"
            note("a map's touch: the drag was \(end) at \(at.x), \(at.y), after \(mapMoves) moves, at \(Int(speed.x)), \(Int(speed.y)) points a second; the map's pace changed \(mapPaces) times")
        default:
            note("a map's touch: the drag came to state \(pan.state.rawValue)")
        }
    }

    /// Where the map came to rest, whether a hand had moved it, and whether the whole country is in
    /// view there (Map/MapHost.swift).
    static func noteMapRest(_ map: MLNMapView, byHand: Bool, isWhole: Bool) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        note("the map rests: " + cameraLine(map) + "; by a hand: \(byHand); the whole country in view: \(isWhole)")
    }

    static func noteGrabberTap(lowers: Bool, isHeld: Bool) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        note("a panel's touch: a tap on the grabber, which \(lowers ? "lowers" : "raises") it; held by a finger: \(isHeld)")
    }

    /// Writes where the whole country stands beside a panel, in points (Pick/CountryMap.swift).
    static func noteCountry(_ place: CountryPlace) {
        guard TourPlan.ofThisLaunch != nil else {
            return
        }
        note("the country stands: window \(place.layout.width) x \(place.layout.height) pt; across \(place.leading) to \(place.trailing); lines from \(place.top), key down to \(place.foot); insets top \(place.layout.top) leading \(place.layout.leading) bottom \(place.layout.bottom) trailing \(place.layout.trailing)")
    }

    /// True when Settings shows the Outside screen row on this launch: on a phone with an
    /// outside screen, and on the one tour launch that forces it as a negative sample.
    static var showsOutsideScreenRow: Bool {
        ThisPhone.hasOuterScreen || TourPlan.ofThisLaunch?.forcesRow == true
    }

    private static var begun = false

    /// True the first time it is asked, on the main thread: the tour runs once a launch.
    static func begin() -> Bool {
        if Tour.begun {
            return false
        }
        Tour.begun = true
        return true
    }

    /// Writes the words file of a picture: the words of the screen's model as the screen
    /// is shown now, one per line.
    static func writeWords(for plan: TourPlan, shownWith store: AppearanceStore, layout: OutsideScreenStore) {
        guard let screen = plan.screen else {
            note("the picture " + plan.name + " shows no screen of the shell, so it has no words")
            return
        }
        // The page of a school open over the screen (-tour.page, TourDays.swift): the model it draws.
        if let lines = MainActor.assumeIsolated({ Tour.pageLines }) {
            Tour.write(lines, for: plan)
            return
        }
        // The Pick screen (-tour.pick, TourPick.swift): the model it draws.
        if Tour.showsPick {
            Tour.write(shownTexts(in: PickModel(Tour.pickState)).map { $0.drawnString }, for: plan)
            return
        }
        // The share card of a fixture's page (-tour.shared, TourShare.swift): its own lines.
        if let lines = Tour.cardWords {
            Tour.write(lines, for: plan)
            return
        }
        // The picture a student sends (-tour.habitShow, TourHabit.swift): its own lines.
        if let lines = Tour.habitWords {
            Tour.write(lines, for: plan)
            return
        }
        // The My School screen drawn from a fixture: the model the root view draws.
        if screen == ScreenID.mySchool, let lines = Tour.schoolLines {
            Tour.write(lines, for: plan)
            return
        }
        // The Call it screen on a launch that asks for the game.
        if screen == ScreenID.callIt, TourCallIt.game != nil, let lines = MainActor.assumeIsolated({ TourCallIt.lines }) {
            Tour.write(lines, for: plan)
            return
        }
        // The same model the root view draws: with the Outside screen row only on a phone
        // that has an outside screen.
        let outsideScreen: OutsideScreenChoice? = Tour.showsOutsideScreenRow ? layout.choice : nil
        let model = ShellModel(appearance: store.choice, outsideScreen: outsideScreen, schools: TourSchools.kept).screen(screen)
        var texts = shownTexts(in: model)
        if screen == ScreenID.settings {
            // Read on the main thread, where every words file is written.
            let foot: SettingsFoot = MainActor.assumeIsolated { ThisInstall.shared.foot }
            texts += shownTexts(in: foot)
        }
        let search: [String] = MainActor.assumeIsolated { Tour.searchLines }
        let friends: [String] = screen == ScreenID.settings ? MainActor.assumeIsolated { TourFriends.section } : []
        Tour.write(texts.map { $0.drawnString } + search + friends, for: plan)
    }

    /// The words of My School drawn from a fixture, on the main thread: the page's, those of its card of
    /// the schools around, and the other saved schools' days; nil on a launch that names no fixture.
    private static var schoolLines: [String]? {
        guard let school = Tour.school else {
            return nil
        }
        var shown: [ShownText] = shownTexts(in: school)
        if let around = Tour.around {
            shown += shownTexts(in: around)
        }
        return shown.map { $0.drawnString } + MainActor.assumeIsolated { Tour.otherDayLines }
    }

    /// Writes the words file of a picture, Documents/tour/<picture>.txt.
    static func write(_ lines: [String], for plan: TourPlan) {
        Tour.write(lines, named: plan.name + ".txt", draft: plan.name + ".draft")
    }

    /// Writes the facts file of a map picture, Documents/tour/<picture>.facts.txt (M3 2.4
    /// item 1). It is written before the picture's words file, which the script waits for.
    static func writeMapFacts(_ lines: [String], for plan: TourPlan) {
        Tour.write(lines, named: plan.name + ".facts.txt", draft: plan.name + ".facts.draft")
    }

    /// Writes a draft first, then moves it, so the script outside never reads a
    /// half-written file.
    private static func write(_ lines: [String], named name: String, draft draftName: String) {
        let files = FileManager.default
        guard let documents = files.urls(for: .documentDirectory, in: .userDomainMask).first else {
            note("this app has no Documents folder")
            return
        }
        let folder = documents.appendingPathComponent("tour", isDirectory: true)
        let draft = folder.appendingPathComponent(draftName, isDirectory: false)
        let ready = folder.appendingPathComponent(name, isDirectory: false)
        var text = ""
        for line in lines {
            text += line
            text += "\n"
        }
        do {
            try files.createDirectory(at: folder, withIntermediateDirectories: true, attributes: nil)
            try Data(text.utf8).write(to: draft)
            if files.fileExists(atPath: ready.path) {
                try files.removeItem(at: ready)
            }
            try files.moveItem(at: draft, to: ready)
            note("wrote " + ready.path)
        } catch {
            note("the file " + name + " could not be written: " + String(describing: error))
        }
    }

    // The map (M3 2.4) ---------------------------------------------------------------------

    /// True when this launch makes a map view (M3 MC-B15).
    static var makesMap: Bool {
        TourPlan.ofThisLaunch?.makesMap == true
    }

    /// Lets My School's panel down on a launch that asks for it, or has its map moved, once the page has said how it stands.
    @MainActor static func lower(_ stand: PanelStand, for plan: TourPlan) {
        panelStand = stand
        guard plan.lowers || Tour.mapWay != nil else {
            return
        }
        DispatchQueue.main.async {
            if stand.floats {
                stand.lower()
            } else {
                stand.settle(plan.standsAtList ? PanelStop.list : PanelStop.row)
            }
        }
    }

    private static weak var panelStand: PanelStand?

    /// What a finger that drags the map sets off, once, on a launch that asks for it (-tour.takes search).
    private static var takesMap: (() -> Void)?

    static func takeMap(through selection: Binding<ScreenID>) {
        guard UserDefaults.standard.string(forKey: "tour.takes") == "search" else {
            return
        }
        takesMap = {
            for (seconds, screen) in [(1.0, ScreenID.search), (2.0, selection.wrappedValue)] {
                DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
                    selection.wrappedValue = screen
                    Tour.note("selected the tab " + Tour.name(of: screen) + " in code, a finger on the map: " + (mapIsHeld ? "yes" : "no"))
                }
            }
        }
    }

    private static var mapIsHeld = false

    /// Where that panel stands, as the facts of a map picture have it.
    @MainActor private static var panelPlace: String {
        switch panelStand?.stop {
        case .some(.page):
            return "page"
        case .some(.list):
            return "list"
        case .some(.row):
            return "down"
        case .none:
            return "none"
        }
    }

    /// Where the map opens as if a hand had moved it there, on a launch with the panel down over a school's map: at the whole
    /// country, in the room over the list where the panel stands there, once that is measured. Nil on every other.
    static func opening(on model: MapModel, in layout: MapLayout) -> MapView? {
        guard let plan = TourPlan.ofThisLaunch, plan.lowers, plan.camera == TourCamera.national else {
            return nil
        }
        guard plan.standsAtList else {
            return model.home
        }
        guard let top = mapSheetTop else {
            return nil
        }
        let room = mapTabLayout(
            windowWidth: layout.width,
            windowHeight: layout.height,
            top: layout.top,
            leading: layout.leading,
            bottom: layout.bottom,
            trailing: layout.trailing,
            panelEnd: nil,
            sheetTop: top
        )
        return SnowlightCore.mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: room)).home
    }

    /// Where the list of the saved schools begins, once it is laid out; and who hears of it.
    static var mapSheetTop: Double?
    static var sheetMoved: (() -> Void)?

    /// The limit L (M3 2.4 item 5): how long a map picture waits, from the map view's making,
    /// for the map to render in full and go idle before its facts are written anyway, and
    /// then say "map: not idle after L s" and fail the picture. 20 s: the map engine's probe
    /// went idle in 2.94 s on step 1b's run (iOS app run 46193488514), not above 10, so the
    /// limit stays 20 (it would be twice the probe's seconds, at most 50, above 10).
    static let mapLimit = 20

    /// The addresses the style's placeholders are replaced with on a tour launch (M3 2.2 rows
    /// 3 and 5, 5.1): the tour's school archive, written once from TourFixtures.swift into the
    /// app's temporary folder, and its street-tile folder there, which holds the made-up town's four
    /// tiles (TourMap.swift) and no other: every other camera is below the street tiles' zoom 7 or far
    /// from there. Both as file:// URLs.
    static let mapSources: MapSources = {
        let files = FileManager.default
        let tiles = files.temporaryDirectory
            .appendingPathComponent("tour", isDirectory: true)
            .appendingPathComponent("tiles", isDirectory: true)
        let archive = tiles.appendingPathComponent("tour-map-schools.pmtiles", isDirectory: false)
        let streets = tiles.appendingPathComponent("ofm", isDirectory: true)
        do {
            try files.createDirectory(at: streets, withIntermediateDirectories: true, attributes: nil)
            if let bytes = TourFixtures.bytes(named: "tiles/tour-map-schools.pmtiles") {
                try bytes.write(to: archive)
                Tour.note("wrote the tour's school archive, " + String(bytes.count) + " bytes, to " + archive.path)
            } else {
                Tour.note("there is no tour fixture tiles/tour-map-schools.pmtiles")
            }
            try Tour.writeTown(in: streets)
        } catch {
            Tour.note("the tour's map files could not be written: " + String(describing: error))
        }
        return MapSources(schools: Tour.archive ?? archive.absoluteString, tiles: streets.absoluteString)
    }()

    /// The school archive a launch reads over the network, as the app on a phone does; nil on every other launch, which
    /// reads the tour's own file.
    static let archive: String? = Tour.makesMap ? UserDefaults.standard.string(forKey: "tour.archive") : nil

    /// The map views the tour has seen made on this launch.
    static var mapViewsMade = 0

    /// What the map's facts are read from, as the map reports it (Map/MapHost.swift,
    /// MySchool/MySchoolScreen.swift, MySchool/NoSchoolMap.swift, Shell/RootView.swift).
    private static weak var mapView: MLNMapView?
    private static weak var mapElement: UIView?
    private static var mapMadeAt: TimeInterval = 0
    private static var mapModel: MapModel?
    private static var mapCameraSet = false
    /// The tour's own camera (-tour.camera state), once set for the window measured last.
    private static var tourCameraSet: MapView?
    private static var mapRenderedFully = false
    private static var mapIdleAt: TimeInterval?
    /// Whether every school's dot is on the map, on a launch that has them (-tour.dots).
    private static var mapDotsPut = Tour.dots == nil
    /// Whether the map's lights are drawn yet: not while their programs are being made.
    private static var mapLightsPut = false
    private static var mapWritten = false
    private static var mapWindow: CGSize?
    private static var mapInsets: EdgeInsets?
    private static var tabShown: ScreenID?
    private static var mapPlan: TourPlan?
    private static var mapStore: AppearanceStore?
    private static var mapLayoutStore: OutsideScreenStore?

    /// Before the first map view, once: the engine's log level set to verbose, with a handler
    /// that keeps every message for the facts file (MC-B20), and the network guard
    /// (TourNetwork.swift). The level must be set: its default is none, and a message
    /// reaches the handler only when the level is not none and the message's level is at or
    /// below it; verbose is the last level, so every message passes. Touching the shared
    /// configuration also hands the engine core's own messages to it.
    static func prepareMapEngine() {
        _ = Tour.mapEnginePrepared
    }

    private static let mapEnginePrepared: Bool = {
        let logging = MLNLoggingConfiguration.shared
        logging.handler = { level, _, _, message in
            EngineLog.keep(Tour.levelName(level) + " " + message.replacingOccurrences(of: "\n", with: " "))
        }
        logging.loggingLevel = .verbose
        Tour.note("the map engine logs every message at its verbose level to the tour")
        if let archive = Tour.archive {
            // The one map that is to read over the network, by the app's own way to it.
            MapEngine.prepare()
            Tour.note("no network guard: the map reads the school archive " + archive)
        } else {
            TourNetwork.guardTheNetwork()
        }
        return true
    }()

    /// On a launch that makes the map view, once the shell has appeared: keeps what the words
    /// are written from, and waits for the map. If no map view has been
    /// made within the limit, the facts are written as they stand, and fail the picture.
    static func beginMap(for plan: TourPlan, shownWith store: AppearanceStore, layout: OutsideScreenStore) {
        mapPlan = plan
        mapStore = store
        mapLayoutStore = layout
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(Tour.mapLimit + 5)) {
            if Tour.mapViewsMade == 0 {
                Tour.note("no map view was made within " + String(Tour.mapLimit + 5) + " s")
                Tour.finishMap(idle: false)
            }
        }
        Tour.maybeFinishMap()
    }

    /// Goes to Settings and back to My School, through the tab bar's own selection, and writes the words there.
    static func goAndComeBack(for plan: TourPlan, shownWith store: AppearanceStore, layout: OutsideScreenStore, selection: Binding<ScreenID>) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            selection.wrappedValue = ScreenID.settings
            Tour.note("selected the tab " + Tour.name(of: ScreenID.settings) + " in code, through the tab bar's own selection")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                selection.wrappedValue = ScreenID.mySchool
                Tour.note("selected the tab " + Tour.name(of: ScreenID.mySchool) + " in code, through the tab bar's own selection")
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    Tour.writeWords(for: plan, shownWith: store, layout: layout)
                }
            }
        }
    }

    /// The map view was made (Map/MapHost.swift), with the one element VoiceOver finds over
    /// it: counted, its clock started, and the limit set.
    static func noteMapMade(_ map: MLNMapView, element: UIView) {
        mapViewsMade += 1
        mapView = map
        mapElement = element
        mapMadeAt = ProcessInfo.processInfo.systemUptime
        map.prefetchesTiles = false
        note("made the map view (" + String(mapViewsMade) + " made on this launch)")
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(Tour.mapLimit)) {
            if !Tour.mapWritten {
                // This word itself is due at the limit. Late, it tells that the app had no turn on its main
                // thread meanwhile, so that the Mac stood still and the map had not the whole limit to draw in.
                let late: TimeInterval = ProcessInfo.processInfo.systemUptime - Tour.mapMadeAt - TimeInterval(Tour.mapLimit)
                Tour.note("the limit's end was heard " + String(format: "%.1f", late) + " s late")
                Tour.note("the map did not render in full and go idle within " + String(Tour.mapLimit) + " s")
            }
            Tour.finishMap(idle: false)
        }
    }

    /// The map's style text could not be read from the kit's bundle: no map view is made.
    static func noteMapStyleUnread(_ look: MapLook) {
        note("the " + (look == MapLook.dark ? "dark" : "pale") + " map's style could not be read from the kit's bundle, so no map view was made")
    }

    /// The camera was set for a measured window (Map/MapHost.swift): the map is drawn for the
    /// picture only once it has rendered in full and gone idle after this.
    static func noteMapCamera(_ map: MLNMapView, model: MapModel) {
        mapModel = model
        mapCameraSet = true
        mapIdleAt = nil
        note("set the map's camera: " + cameraLine(map))
        // The host has just set its own camera: the tour's, if the launch names one, again.
        tourCameraSet = nil
        setTourCamera()
    }

    /// Every school's dot was put on the map (Map/MapHost.swift): it is drawn for the picture only once it has gone idle
    /// after this.
    static func noteMapDots() {
        mapDotsPut = true
        mapIdleAt = nil
        note("every school's dot is on the map")
    }

    /// What the map draws its lights with (Map/MapGlow.swift).
    static func noteMapLights(circles: Bool, light: Bool) {
        mapLightsPut = circles || light
        mapIdleAt = nil
        note("the map's lights are " + (light ? "light" : circles ? "circles" : "not drawn yet"))
    }

    /// What the phone's graphics said against one of the light's programs. Told from a thread of its own.
    static func noteNoLight(_ why: Error) {
        note("the graphics refuse a program of the light: " + String(describing: why))
    }

    /// Kansas's own state-name point, which the "state" camera puts at the middle of the area
    /// between the window's insets (M3 2.3): the site's (namedStates, state-names.ts:141,
    /// probe-cut.out), as the export writes it into Map/Styles/us-state-names.json (feature 13).
    static let kansasLon = -98.322
    static let kansasLat = 38.181

    /// The "state" camera for the window's insets (M3 2.3), and the "near" one: its zoom, 6 or 10, Kansas's point at the
    /// middle of the area between the insets, as the site's own viewLimits places a near place
    /// at the frame's center (limits.ts:248). The map view's content inset is held at zero
    /// (Map/MapHost.swift), so the camera is the window's middle, and the point lies half the
    /// difference of opposite insets from it: the camera is that far from the point, in a world
    /// of 512 x 2^zoom points (the 512-point tiles the site's home view is worked out in, M3 2.5).
    /// On the iPhone 17 Pro (top 62, bottom 83) the point is at 201, 426.5 pt.
    static func stateCamera(insets: EdgeInsets, zoom: Double) -> MapView {
        let world = 512 * pow(2, zoom)
        let latitude = kansasLat * Double.pi / 180
        let x = (kansasLon + 180) / 360 * world
        let y = (1 - log(tan(latitude) + 1 / cos(latitude)) / Double.pi) / 2 * world
        let centerX = x + (Double(insets.trailing) - Double(insets.leading)) / 2
        let centerY = y + (Double(insets.bottom) - Double(insets.top)) / 2
        let lon = centerX / world * 360 - 180
        let lat = atan(sinh(Double.pi * (1 - 2 * centerY / world))) * 180 / Double.pi
        return MapView(lat: lat, lon: lon, zoom: zoom)
    }

    /// Sets the tour's own camera on a launch that names one (-tour.camera state or near), once the host
    /// has set its camera and the window's insets are measured, and again for a new window.
    /// The idle that finishes the picture must come after it.
    private static func setTourCamera() {
        guard let zoom = TourPlan.ofThisLaunch?.camera?.zoom, mapCameraSet, let map = mapView, let insets = mapInsets else {
            return
        }
        let camera = stateCamera(insets: insets, zoom: zoom)
        if tourCameraSet == camera {
            return
        }
        map.setCenter(CLLocationCoordinate2D(latitude: camera.lat, longitude: camera.lon), zoomLevel: camera.zoom, animated: false)
        tourCameraSet = camera
        mapIdleAt = nil
        note("set the tour's own camera: " + cameraLine(map))
    }

    /// True when the camera the launch asks for is set: the host's, and the tour's own if the
    /// launch names one; and every school's dot is on the map, where it has them.
    private static var cameraReady: Bool {
        mapCameraSet && mapDotsPut && mapLightsPut && (TourPlan.ofThisLaunch?.camera?.zoom == nil || tourCameraSet != nil)
            && (TourPlan.ofThisLaunch?.standsAtList != true || mapSheetTop != nil)
    }

    /// The map has rendered in full. On the frame that finishes the loading this comes just
    /// after that frame's idle (see the top of this file), so it may finish the picture.
    static func noteMapRendered(fully: Bool) {
        if fully {
            mapRenderedFully = true
            maybeFinishMap()
        }
    }

    /// The map has gone idle: the first time after the camera is set is kept.
    static func noteMapIdle() {
        if cameraReady && mapIdleAt == nil {
            mapIdleAt = ProcessInfo.processInfo.systemUptime
            maybeFinishMap()
        }
    }

    static func noteMapFailed(_ error: Error) {
        note("the map did not load: " + String(describing: error))
    }

    /// The window the map lies in, and its safe area's insets (MySchool/MySchoolScreen.swift, MySchool/NoSchoolMap.swift).
    static func noteMapWindow(window: CGSize, insets: EdgeInsets) {
        mapWindow = window
        mapInsets = insets
        setTourCamera()
    }

    /// The tab the tab bar shows (Shell/RootView.swift).
    static func noteTab(_ screen: ScreenID) {
        tabShown = screen
        if makesMap {
            note("the tab shown: " + name(of: screen))
        }
    }

    /// The facts and the words, once the map is drawn.
    private static func maybeFinishMap() {
        if mapPlan != nil && mapRenderedFully && cameraReady && mapIdleAt != nil {
            finishMap(idle: true)
        }
    }

    /// Writes the facts, then the words file, once. What comes later changes nothing.
    private static func finishMap(idle: Bool) {
        guard !mapWritten, let plan = mapPlan else {
            return
        }
        mapWritten = true
        var seconds: TimeInterval?
        if idle, let at = mapIdleAt {
            seconds = at - mapMadeAt
        }
        writeMapFacts(mapFactLines(idle: idle, seconds: seconds), for: plan)
        // The words over the made-up town are the page's own: Call it's with the game, or My School's.
        if plan.showsTown, plan.screen == ScreenID.callIt, let lines = MainActor.assumeIsolated({ TourCallIt.lines }) {
            write(lines, for: plan)
            return
        }
        if plan.showsTown, let lines = Tour.schoolLines {
            // With the map moved the panel is down, and its row says the school.
            let row: [String] = Tour.mapWay == nil ? [] : MainActor.assumeIsolated { Tour.rowLines }
            write(lines + row, for: plan)
            return
        }
        // The words behind a panel: the page's own model, what is found in it, and the live map's.
        if plan.behindPanel {
            write(countryLines(for: plan), for: plan)
            return
        }
        // The words: the tab bar's names, from the same shell model the root view draws, the row's, and
        // the Map model's.
        var lines: [String] = []
        if let store = mapStore {
            let outsideScreen: OutsideScreenChoice? = Tour.showsOutsideScreenRow ? mapLayoutStore?.choice : nil
            let shell = ShellModel(appearance: store.choice, outsideScreen: outsideScreen)
            lines += shownTexts(in: shell.tabs).map { $0.drawnString }
        }
        // What the live map says, before the map's label, which stays the last line.
        if let live = Tour.mapLights {
            lines += shownTexts(in: live).map { $0.drawnString }
        }
        // The saved schools' days, in the panel's list.
        lines += MainActor.assumeIsolated { Tour.dayLines }
        // The open card's, and what it offers.
        lines += MainActor.assumeIsolated { Tour.cardLines }
        // The one row's of the panel let down.
        lines += MainActor.assumeIsolated { Tour.rowLines }
        if let model = mapModel {
            lines += shownTexts(in: model).map { $0.drawnString }
        }
        write(lines, for: plan)
    }

    /// The words of Pick or Search over the whole country, and of the map behind it.
    private static func countryLines(for plan: TourPlan) -> [String] {
        var shown: [ShownText] = []
        if Tour.showsPick {
            shown += shownTexts(in: PickModel(Tour.pickState))
        } else if let store = mapStore, let screen = plan.screen {
            shown += shownTexts(in: ShellModel(appearance: store.choice).screen(screen))
            shown += shownTexts(in: PickResults(Tour.findState))
        }
        var lines: [String] = shown.map { $0.drawnString }
        lines += MainActor.assumeIsolated { Tour.searchLines }
        if let live = Tour.mapLights {
            lines += shownTexts(in: live).map { $0.drawnString }
        }
        return lines
    }

    /// A log level's name in the facts file.
    private static func levelName(_ level: MLNLoggingLevel) -> String {
        if level == .none {
            return "none"
        }
        if level == .fault {
            return "fault"
        }
        if level == .error {
            return "error"
        }
        if level == .warning {
            return "warning"
        }
        if level == .info {
            return "info"
        }
        if level == .verbose {
            return "verbose"
        }
        // The one level left, which the framework's header declares in some builds only.
        return "debug"
    }

    /// The camera the map shows, as the facts print it.
    private static func cameraLine(_ map: MLNMapView) -> String {
        let center = map.centerCoordinate
        return "lon " + String(format: "%.7f", center.longitude) + " lat " + String(format: "%.7f", center.latitude) + " zoom " + String(format: "%.7f", map.zoomLevel)
    }

    /// The names of the accessibility traits a view has, joined by "+"; "none" for none.
    private static func traitNames(_ traits: UIAccessibilityTraits) -> String {
        let known: [(UIAccessibilityTraits, String)] = [
            (.button, "button"), (.link, "link"), (.header, "header"), (.searchField, "searchField"),
            (.image, "image"), (.selected, "selected"), (.playsSound, "playsSound"), (.keyboardKey, "keyboardKey"),
            (.staticText, "staticText"), (.summaryElement, "summaryElement"), (.notEnabled, "notEnabled"),
            (.updatesFrequently, "updatesFrequently"), (.startsMediaSession, "startsMediaSession"),
            (.adjustable, "adjustable"), (.allowsDirectInteraction, "allowsDirectInteraction"),
            (.causesPageTurn, "causesPageTurn"), (.tabBar, "tabBar"),
        ]
        var names: [String] = []
        var left = traits
        for (trait, name) in known where traits.contains(trait) {
            names.append(name)
            left.remove(trait)
        }
        if !left.isEmpty {
            names.append("other " + String(left.rawValue, radix: 16))
        }
        return names.isEmpty ? "none" : names.joined(separator: "+")
    }

    /// The background color of a view and of each view it lies in, up to the window, as the
    /// facts print it (lead ruling MV-3): each view's class and its color as #rrggbbaa,
    /// resolved for the view's own traits, or "none" when it has none, from the map view up.
    private static func backgroundsLine(_ map: UIView) -> String {
        var parts: [String] = []
        var next: UIView? = map
        while let view = next {
            var color = "none"
            if let background = view.backgroundColor {
                var red: CGFloat = 0
                var green: CGFloat = 0
                var blue: CGFloat = 0
                var alpha: CGFloat = 0
                if background.resolvedColor(with: view.traitCollection).getRed(&red, green: &green, blue: &blue, alpha: &alpha) {
                    color = String(format: "#%02x%02x%02x%02x", Tour.byte(red), Tour.byte(green), Tour.byte(blue), Tour.byte(alpha))
                } else {
                    color = "unread"
                }
            }
            // The class's name, without its generic arguments (a hosting view's are long).
            let name = String(describing: type(of: view)).split(separator: "<", maxSplits: 1).first.map { String($0) } ?? "view"
            parts.append(name + " " + color)
            next = view.superview
        }
        return "superview backgrounds: " + parts.joined(separator: " < ")
    }

    /// A color channel, 0 to 1, as a byte.
    private static func byte(_ channel: CGFloat) -> Int32 {
        Int32((min(max(channel, 0), 1) * 255).rounded())
    }

    /// The facts of a map picture, in this order (M3 2.4 item 1): the map views made; the
    /// network requests; idle after a full render or not within the limit, and the seconds
    /// from the view's making to that idle; the tab shown, and where My School's panel stands; the window and the content
    /// insets; the map view's own content inset; the accessibility (element, label, value,
    /// children, traits) of the one element over the map (lead ruling MV-2); the map's
    /// camera; the background color of the map view and of each view it lies in, up to the
    /// window (lead ruling MV-3); the framework's version from its own bundle; one line for
    /// every message the engine logged, or "engine: none".
    static func mapFactLines(idle: Bool, seconds: TimeInterval?) -> [String] {
        var lines = [
            "map views made: " + String(Tour.mapViewsMade),
            Tour.archive == nil ? "network requests: " + String(TourNetwork.requests) : "network requests: the school archive's, not counted",
        ]
        if idle {
            lines.append("map: idle")
        } else {
            lines.append("map: not idle after " + String(Tour.mapLimit) + " s")
        }
        if let seconds = seconds {
            lines.append("seconds to idle: " + String(format: "%.2f", seconds))
        }
        lines.append("tab shown: " + (tabShown.map { Tour.name(of: $0) } ?? "none"))
        lines.append("panel: " + MainActor.assumeIsolated { Tour.panelPlace })
        if let window = mapWindow, let insets = mapInsets {
            lines.append("window: \(window.width) x \(window.height) pt; insets top \(insets.top) leading \(insets.leading) bottom \(insets.bottom) trailing \(insets.trailing)")
        } else {
            lines.append("window: not measured")
        }
        if let map = mapView {
            let inset = map.contentInset
            lines.append("content inset: top \(inset.top) leading \(inset.left) bottom \(inset.bottom) trailing \(inset.right)")
            if let one = mapElement {
                let element = one.isAccessibilityElement ? "true" : "false"
                let label = one.accessibilityLabel ?? ""
                let value = one.accessibilityValue ?? ""
                let traits = traitNames(one.accessibilityTraits)
                lines.append("accessibility: element " + element + "; label \"" + label + "\"; value \"" + value + "\"; elements " + String(one.accessibilityElementCount()) + "; traits " + traits)
            } else {
                lines.append("accessibility: no element")
            }
            lines.append("camera: " + cameraLine(map))
            if Tour.archive != nil {
                // The dots the engine has drawn from the archive's own tiles, in the layer that reads them.
                let drawn = map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["school-dots"])
                lines.append("dots from the archive: " + String(drawn.count))
            }
            lines.append(backgroundsLine(map))
        } else {
            lines.append("map view: none")
        }
        let version = Bundle(for: MLNMapView.self).object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        lines.append("framework version: " + (version ?? "none"))
        let logged = EngineLog.all
        if logged.isEmpty {
            lines.append("engine: none")
        } else {
            for message in logged {
                lines.append("engine: " + message)
            }
        }
        return lines
    }

    /// One line on the app's standard error, which the script keeps in a file.
    static func note(_ message: String) {
        FileHandle.standardError.write(Data(("tour: " + message + "\n").utf8))
        TourNotes.keep(message)
    }
}

/// Every message the map engine logs, kept for the facts file. The engine calls its handler
/// from threads of its own, so the list is locked.
enum EngineLog {
    private static let lock = NSLock()
    private static var kept: [String] = []

    static func keep(_ line: String) {
        lock.lock()
        kept.append(line)
        lock.unlock()
    }

    static var all: [String] {
        lock.lock()
        defer { lock.unlock() }
        return kept
    }
}

#endif
