// The picture tour. Debug builds only: nothing in this folder exists in a release build.
//
// A script outside the app (ios/tools/tour.sh) starts the app once per picture with launch
// arguments, which arrive in the app's defaults:
//
//     -tour.name <picture>        the picture's name; without it the app runs as usual
//     -tour.screen <screen>       the screen to show: myschool, map, callit, settings, search,
//                                 probe (the machine probe, MetalProbe.swift) or map-probe
//                                 (the map engine's probe, MapProbe.swift; M3 step 1b)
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
//                                 read (TourFixtures.swift: tour-closed, tour-details or
//                                 tour-tomorrow), read as the app reads its input
//                                 (MySchoolInput.decode)
//     -tour.zone <zone>           with -tour.fixture only: the viewer's time zone for the
//                                 picture, an IANA name, in place of the fixture's own; its
//                                 UTF-8 bytes go to the decoder, which refuses a name off the
//                                 app's list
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
// The map engine's probe stands in place of the shell too, and its words file is empty:
// before it, the tour writes the picture's facts file, Documents/tour/<picture>.facts.txt,
// which the script prints and checks and never compares with a committed file (M3 2.4
// item 1; mapFactLines below).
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
    /// The map engine's probe, in place of the shell (M3 step 1b).
    case mapProbe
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

    /// The screen of the shell to open on, or nil when the launch shows the probe.
    var screen: ScreenID? {
        switch show {
        case .shell(let id):
            return id
        case .probe, .mapProbe:
            return nil
        }
    }

    /// True when the launch shows the machine probe in place of the shell.
    var showsProbe: Bool {
        switch show {
        case .shell, .mapProbe:
            return false
        case .probe:
            return true
        }
    }

    /// True when the launch shows the map engine's probe in place of the shell.
    var showsMapProbe: Bool {
        switch show {
        case .shell, .probe:
            return false
        case .mapProbe:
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
            guard screenName == "myschool" else {
                Tour.note("tour.fixture is read only with the screen myschool, not " + screenName)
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
            let named = TourFixture(name: fixtureName, bytes: bytes, viewerZone: defaults.string(forKey: "tour.zone"))
            guard named.input != nil else {
                Tour.note("the tour fixture " + fixtureName + " does not read" + named.zoneNote)
                return nil
            }
            fixture = named
        } else if defaults.string(forKey: "tour.zone") != nil {
            Tour.note("tour.zone is read only with tour.fixture")
            return nil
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
            fixture: fixture
        )
    }

    private static func show(named name: String) -> TourShow? {
        switch name {
        case "myschool":
            return .shell(.mySchool)
        case "map":
            return .shell(.map)
        case "callit":
            return .shell(.callIt)
        case "settings":
            return .shell(.settings)
        case "search":
            return .shell(.search)
        case "probe":
            return .probe
        case "map-probe":
            return .mapProbe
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

/// A My School fixture a launch names, and the viewer's zone the launch gives for it.
struct TourFixture: Sendable {
    /// The fixture's name, as tour.fixture gives it.
    let name: String
    /// The fixture's bytes (TourFixtures.swift).
    let bytes: Data
    /// The zone tour.zone names, or nil to keep the fixture's own viewer_zone.
    let viewerZone: String?

    /// The screen's input the fixture holds, read as the app reads its input: the zone goes
    /// in as its UTF-8 bytes. Nil when the fixture does not read.
    var input: MySchoolInput? {
        MySchoolInput.decode(bytes, viewerZone: viewerZone.map { Data($0.utf8) })
    }

    /// The words of a note that name the viewer's zone the launch gave, or none.
    var zoneNote: String {
        guard let zone = viewerZone else {
            return ""
        }
        return " with the viewer's zone " + zone
    }
}

/// Put on the root view in debug builds. On an ordinary launch it does nothing. On a tour
/// launch it turns animations off and, a little after the shell appears, makes the switch
/// the launch asked for, if any, and has the words of the screen's model written; all the
/// while, the window's measure goes to the log. On the one launch that asks for the probe,
/// it shows the probe in place of the shell; on the one that asks for the map engine's
/// probe, that probe.
struct TourStage: ViewModifier {
    /// The app's appearance choice: the same object the Settings tiles change.
    let appearance: AppearanceStore
    /// The app's Outside screen choice: the same object its tiles change.
    let outside: OutsideScreenStore

    func body(content: Content) -> some View {
        if let plan = TourPlan.ofThisLaunch, plan.showsProbe {
            // None of the shell is shown on this launch, and the probe writes its own file.
            MetalProbeScreen(plan: plan)
        } else if let plan = TourPlan.ofThisLaunch, plan.showsMapProbe {
            // None of the shell is shown on this launch either; the map probe writes its
            // facts file and its empty words file itself.
            MapProbeScreen(plan: plan)
        } else {
            // Behind the shell, a view of no look that writes the window's size, safe area,
            // size classes and the places of the system's bars to the log whenever they
            // change (TourGeometry.swift).
            content.background {
                TourGeometry().ignoresSafeArea()
            }
            .environment(\.placeholderGround, TourPlan.ofThisLaunch?.proofGround == true ? Token.chance : Token.page)
            .onAppear {
                guard let plan = TourPlan.ofThisLaunch, Tour.begin() else {
                    return
                }
                UIView.setAnimationsEnabled(false)
                Tour.note("showing " + plan.screenName + " for the picture " + plan.name)
                let store = appearance
                let layout = outside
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

    /// The My School screen's model on a launch that names a fixture, made once from the
    /// fixture as the app makes it from its input; nil on every other launch.
    static let school: MySchoolModel? = TourPlan.ofThisLaunch?.fixture?.input.map { input in
        mySchoolModel(input)
    }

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
        // The My School screen drawn from a fixture: the model the root view draws.
        if screen == ScreenID.mySchool, let school = Tour.school {
            Tour.write(shownTexts(in: school).map { $0.drawnString }, for: plan)
            return
        }
        // The same model the root view draws: with the Outside screen row only on a phone
        // that has an outside screen.
        let outsideScreen: OutsideScreenChoice? = Tour.showsOutsideScreenRow ? layout.choice : nil
        let model = ShellModel(appearance: store.choice, outsideScreen: outsideScreen).screen(screen)
        let lines = shownTexts(in: model).map { $0.drawnString }
        Tour.write(lines, for: plan)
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

    // The map's facts (M3 2.4 item 1) ----------------------------------------------------

    /// The map views the tour has made on this launch.
    static var mapViewsMade = 0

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
        TourNetwork.guardTheNetwork()
        return true
    }()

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

    /// The facts of a map picture, in this order (M3 2.4 item 1, as far as step 1b's probe
    /// prints them): the map views made; the network requests; idle after a full render or
    /// not within the limit, and the seconds from the view's creation to that idle; the
    /// window's size; the map view's own content inset; the framework's version from its
    /// own bundle; one line for every message the engine logged, or "engine: none".
    static func mapFactLines(map: MLNMapView, idle: Bool, seconds: TimeInterval?, limit: Int) -> [String] {
        var lines = [
            "map views made: " + String(Tour.mapViewsMade),
            "network requests: " + String(TourNetwork.requests),
        ]
        if idle {
            lines.append("map: idle")
        } else {
            lines.append("map: not idle after " + String(limit) + " s")
        }
        if let seconds = seconds {
            lines.append("seconds to idle: " + String(format: "%.2f", seconds))
        }
        let window = map.window?.bounds.size ?? map.bounds.size
        lines.append("window: \(window.width) x \(window.height) pt")
        let inset = map.contentInset
        lines.append("content inset: top \(inset.top) leading \(inset.left) bottom \(inset.bottom) trailing \(inset.right)")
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
