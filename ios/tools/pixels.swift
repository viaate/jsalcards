// pixels.swift <folder>
//
// Reads the color at a few named points in each picture of the tour and prints them, so
// that whoever can read the job's log can tell a light screen from a dark one, see which
// tab is chosen, and see that the Settings tiles are drawn, without opening a picture. A
// plain script for the Mac runner: CoreGraphics and ImageIO only.
//
// For every PNG under the folder it prints one line per point:
//
//     <picture> <x%> <y%> #rrggbb <what it should be> ok|WRONG
//
// with x from the left and y from the top. It ends with status 1 if any judged line says
// WRONG, if a picture cannot be read or has no named point, or if there is no picture at
// all. Lines that are not judged end in yes or no and never fail the run: the Metal
// probe's (facts about the machine), the tab bar's over the map, and the tab bar's and the
// tiles' on a device other than the one their places were measured on.
//
// The points, by the screen a picture shows (its name is <look>-<screen>[-more]):
//   - every picture but the probe and the map pictures: 50%, 60% is the page color of the
//     look the screen is in (the light or dark `page` token); 50%, 75% on Call it with no school
//     picked (<look>-callit), whose glyph, words and button stand in the middle: there also
//     something drawn of each of the three (noSchoolPoints);
//   - the tab screens (myschool, callit, settings): on the tab bar, at 94% from
//     the top, a point inside each tab's capsule and clear of its symbol and its name
//     (x 10%, 47%, 69%). The chosen tab's point is the system's capsule, at least 12
//     away from the page color in some channel; the other two are the bar's glass, within
//     10 of it, and on the dark Settings, where the glass is lighter over what scrolls, within 4 of
//     the shade measured there (glassOverScrollDark), as on Call it's dark panel, where it is not (glassOverPanelDark). So a picture
//     with no tab bar, or with the wrong tab chosen, fails;
//   - settings: a point on the Light tile (40%, 22%), white in either look, and one on the
//     Dark tile (72%, 22%), the dark page color in either look; and a run down x 10% from
//     37% to 41%, all the page color: no Outside screen row, which only the Duo has;
//   - search: the page point only (iOS folds the bar into one button there); with schools saved
//     (<look>-search-saved) that point is at 97%, right of the rows, and searchSavedPoints below has the
//     rest; the same page in the open Duo's panel is light-search-open-saved (searchOpenPoints);
//   - the probe: 10%, 25% is the teal the Metal view is cleared to.
//   - a map picture (M3, from step 1b), named <look>-map or <look>-map-<more>:
//     no page point, since the map is not the page; the three tab bar points printed only
//     (over the map, the bar's glass shows the map, not the page; which tab is shown, and how
//     its panel stands, are the facts' lines, M3 2.4 item 1); then the picture's own lines (M3 2.5), each
//     traced to the exported style (ios/SnowlightKit/Sources/SnowlightKit/Map/Styles/
//     dark.json), at the site's home view for the iPhone 17 Pro's window with its insets,
//     the camera at the window's middle, and judged on the device they were worked out for:
//       - dark-map-national-quiet: two points of the map's
//         ground, #000000 exact: the Atlantic, and inside Kansas (the dark style's
//         `background` and its land, which is the same black: `us-land` is hidden);
//       - dark-map-national-quiet: the national outline (`us-outline-simple`, #8f8f8f,
//         0.6 pt: the site's hairline at 3x, web/index.html's min-resolution 2.5dppx rule,
//         export-style.mjs pageHairline) on the Rio Grande, in a box of 8 x 8 pt round it: its farthest shade at least 24
//         from #000000 in some channel. Judged from M3 step 3a2 (lead ruling V-S1), so the
//         picture shows the map was seen, not the system's black.
//       - dark-map-state (M3 2.3, from step 3b2): zoom 6 with Kansas's own state-name point
//         at the middle of the area between the insets (201, 426.5 pt). Wichita's ink line:
//         in the box 30 pt either side of Wichita's point (289.7, 483.3 pt) and 8 pt above
//         and below, the ink found as the ink lines below find it, at least 20 pt wide, its
//         two edges printed (so the map's fonts draw place names: U3). And one point of the
//         map's ground beside it, at 62%, 55% (249.2, 480.7 pt), #000000 exact.
//       - light-map-lights and dark-map-lights (R36): the lights of a made-up storm, the key,
//         the pill and the buttons over the national view; one point, the core of the chosen
//         school's marker, in the look's closed color. By day also the water of the closed schools
//         (State/GlowWater.swift) in the thick of a group, and the dry land between two groups.
//       - light-map-chance: the same water in teal, deep where the chance is high and pale where it is low.
//       - light-map-dots and dark-map-dots: a quiet day with every school of a made-up country on the map
//         (Map/SchoolDots.swift), over the same view, where none is a dot: bare land in all of two boxes inside Colorado
//         and Texas, clear of their borders; the ground of the Atlantic; and a state's line and the nation's.
//       - dark-map-archive: the dots of a school archive read over the network (tools/archive.sh), at zoom 10: the one
//         in the middle of the free part, in the dots' own color, and the ground beside it.
//       - light-map-saved and dark-map-saved (lead R39): the saved schools' days in the panel over the same
//         map (savedPoints below).
//   - the page of any school (light-school-page, dark-school-page-chance, lead R39): schoolPagePoints below.
//   - My School drawn from a tour fixture (<look>-myschool-closed, M1 5.4): the panel's
//     ground in place of the page, at 50%, 75% (201, 655.5 pt: the empty panel below the
//     season card, which ends at 547, and above the tab bar at 791), `sheet` within 8; the
//     tab bar's points as above, held to `sheet` (the bar floats over the panel, which runs
//     to the bottom edge; in light `sheet` is the page's white); the map's ground at 5%,
//     23% (20.1, 201.0 pt: below the marker's halo, above the panel's shadow), `mapBg`
//     within 8; the marker's core at 43%, 17% (172.9, 148.6 pt, inside the 8 pt core round
//     the dot at 175, 151), `closed` within 12; the season card at 8%, 56% (32.2, 489.4 pt:
//     left of its text, inside its corner), `fill` within 8; and the grabber at 50%, 31%
//     (201.0, 270.9 pt; it is 183 to 219 by 267 to 272), `grab` within 16. Each is judged
//     only on the device the places were measured on (the build spec's geometry-r2.out).
//     And four ink lines (lead ruling R21, B1), so the letter spacing cannot drift: the
//     district line, the day line, Posted's words and the season card's line. Each is read
//     in a box of the picture, in points, as the first and the last column whose ink covers
//     at least half (between the box's middle shade, its ground, and its farthest shade,
//     its ink), to a fraction of a pixel. Each is held to the draft's own ink, drawn from
//     its HTML with the fixture's words through its renderer (premium/render.cjs, 3x, in
//     Playwright 1.63.0's Chromium, which draws draft 3's pictures pixel for pixel): the
//     edge the line is aligned by within 1 pt, the other within 1 pt or 1% of the line's
//     width, whichever is larger. Posted is aligned by its right edge, the others by their
//     left. Judged on the device the places were measured on.
//     The same on <look>-myschool-details (details known: the panel at 240, the dot at 140)
//     and <look>-myschool-tomorrow (the closed screen with tomorrow's words), but: on
//     -details the marker's point is 43%, 16% (172.9, 139.8 pt), there is no grabber point
//     (no whole percent lands on its 5 pt, 247 to 252), the ink lines' boxes move with the
//     panel, and the details line's ink is printed only; on -tomorrow the day line and
//     Posted are held to the draft's ink with tomorrow's words.
//     And on light-myschool-closed-ax5 (the closed screen at the largest text size, M1
//     6.4), judged by eye for nothing cut and nothing overlapping: only the map's ground
//     and the marker's core (43%, 17%) are judged, since the panel sits where it does at
//     every text size; the panel's ground and the tab bar's points are printed only, and
//     there is no season card point, no grabber point and no ink line (the text has grown).
//     Of the text one thing is judged: the day line's first line, "Tuesday,", over the tab bar and alone on
//     its line: ink from x 5% to 40%, y 85% to 87% (742.9 to 760.4 pt), and none from 60% to 95% there. In
//     version 4's first pictures the share button took the district line's width, that line broke once more,
//     and there stood the foot of "Closed", the day under the bar.
//     One more line holds lead ruling R24 X2 there: the callout's chip whole on screen.
//     With its text stopped at xxxLarge the callout fits its room (16 to 386) whole: it
//     is drawn from 16, its chip 275.7 to 355.3 by 89 to 115 (the capsule keeps its 38
//     pt, 83 to 121), its word ending at 343.7 (measured on iOS app run 43713159511's
//     picture). 87%, 12% (349.7, 104.7 pt) lies in the chip's trailing padding, right of
//     its word and inside its rounded end: `closedChip` within 12, judged where measured.
//     Before R24 the chip ran off the screen and that point was the name's ink (#0d0e12;
//     run 43708366968).
//     And on the pictures of its other states (route steps 9 and 12 to 14: StatePicture and
//     mySchoolStatePoints below): the same grounds, tab points and grabber, the marker each
//     draws in its own color, each card's `fill` and the big word's color.
//   - Pick your school (<look>-pick, lane PICK, and <look>-pick-first, the same screen with nothing
//     typed): its own points (pickPoints below), and no page or tab bar point, since it lies over
//     the whole window;
//   - Call it with the game (<look>-callit-<state>, R36): the map's ground, the school's dot, the grabber, the tab bar, and what the
//     state draws: the two tiles, the amounts and the button under them, the card over the question, the panel's ground, or
//     the sheet of How it works (callItPoints below).
//   - "How cooked are you" (<look>-myschool-cooked-<which>), and the picture a student sends of it (light-cooked-<shape>):
//     cookedPoints below;
//     and on the first, wherever the tab bar is, the chosen tab's glyph against the glass beside it, at least 3 to 1
//     (chosenTab below): over the block's night and its snow iOS turns the bar's glass over, and the glyph has to turn with it;
//   - the share cards (light-card-<state>-<shape>): the card's own ground and the black round it (shareCardPoints below);
//   - every other picture at the largest text size (<picture>-ax5): its ground alone (largestPoints below);
//   - the iPad's pictures (ipad-<look>-<screen>): two points, printed only (ipadPoints below);
//   - the iPhone Duo's closed pictures (duo-closed-<look>-<screen>[-<variant>]): their own
//     points, measured on the Duo, with the Outside screen row and the two layouts, My
//     School drawn from a tour fixture in both layouts, and Call it with the game (see duoPoints below).
//
// A run is a line of points down one column, printed as one line with the shade that
// tells (the farthest from the color it is held to).
//
// The tab and tile places were measured on the pictures of iPhone 17 Pro on iOS 26.5 (iOS
// app run 42914332720). On another device (SIM_DEVICE in the job's environment) those lines
// are printed and not judged, until their places are measured there.
//
// This samples named points and nothing more. It does not compare pictures, it does not
// read words, and it cannot judge glass: that stays for a person's eyes.

import CoreGraphics
import Foundation
import ImageIO

func twoHexDigits(_ value: Int) -> String {
    let digits = Array("0123456789abcdef")
    let clamped = min(255, max(0, value))
    return String(digits[clamped / 16]) + String(digits[clamped % 16])
}

struct Shade {
    let red: Int
    let green: Int
    let blue: Int

    var hex: String {
        "#" + twoHexDigits(red) + twoHexDigits(green) + twoHexDigits(blue)
    }

    /// The largest difference in any one channel.
    func distance(to other: Shade) -> Int {
        max(abs(red - other.red), max(abs(green - other.green), abs(blue - other.blue)))
    }
}

/// What a point must show.
enum Expect {
    /// This color, within a tolerance per channel.
    case near(Shade, Int)
    /// Not this color: more than the given difference in at least one channel.
    case awayFrom(Shade, Int)

    func holds(for seen: Shade) -> Bool {
        switch self {
        case .near(let want, let tolerance):
            return seen.distance(to: want) <= tolerance
        case .awayFrom(let other, let least):
            return seen.distance(to: other) >= least
        }
    }
}

/// What a run of points down a picture must show, from one height to another.
enum Run {
    /// At least one point at least this far from the color: something is drawn there.
    case someAwayFrom(Shade, Int)
    /// Every point within this tolerance of the color: nothing is drawn there.
    case allNear(Shade, Int)
}

struct NamedPoint {
    /// Percent from the left.
    let x: Int
    /// Percent from the top. For a run, where it starts.
    let y: Int
    let expect: Expect
    let what: String
    /// False: printed as yes or no, never a failure.
    let judged: Bool
    /// For a run down the picture: where it ends, in percent from the top, and what it
    /// must show. Nil for a single point.
    var runTo: Int? = nil
    var run: Run? = nil
    /// For a run across the picture instead, or a box: where it ends, in percent from the
    /// left (a run across has runTo equal to y). Nil for a run down one column.
    var runAcrossTo: Int? = nil
    /// True for a negative sample: a picture known to be wrong for this run, on which the
    /// run must NOT hold (ok when it fails, WRONG when it holds).
    var mustFail: Bool = false
}

/// The colors the named points are held to. The two page colors are the app's `page`
/// token, light and dark; the teal is what the Metal probe clears its view to.
enum Wanted {
    static let pageLight = Shade(red: 0xff, green: 0xff, blue: 0xff)
    static let pageDark = Shade(red: 0x13, green: 0x14, blue: 0x18)
    /// The green of the made-up picture of a school (Tour/TourPicture.swift).
    static let ownPicture = Shade(red: 0x21, green: 0x59, blue: 0x4a)
    static let probeTeal = Shade(red: 0x12, green: 0xa5, blue: 0x94)
    /// The tab bar's glass over the dark Settings page. That page is a scroll view since version 4 (its last row
    /// stands at its foot), and over one iOS draws its glass lighter than over a plain page: #17181b there, this
    /// here, the same at nine points of the bar and the round button (iOS app run 51257986225). In light the glass is white over either.
    static let glassOverScrollDark = Shade(red: 0x1f, green: 0x21, blue: 0x26)
    /// The same glass over a dark panel whose page ends at the bar's top edge, My School's and Call it's: the shade it has over a plain
    /// ground, the same on every such picture (iOS app run 52443277354). While that page ran on under it, out of sight, the glass
    /// took light from what lay there, #23252b to #26272e.
    static let glassOverPanelDark = Shade(red: 0x1a, green: 0x1a, blue: 0x1e)
    /// The dark map's ground (M3 2.5): the exported dark style's `background`, the site's
    /// Midnight `bg`; its land is the same (`us-land` is hidden).
    static let mapGroundDark = Shade(red: 0x00, green: 0x00, blue: 0x00)

    // My School's colors, the tokens of SnowlightCore's State/Tokens.swift (approved draft 3,
    // d3t/app.css), light and dark.
    /// `sheet`, the panel's ground: CSS:17, :71.
    static let sheetLight = Shade(red: 0xff, green: 0xff, blue: 0xff)
    static let sheetDark = Shade(red: 0x1b, green: 0x1c, blue: 0x21)
    /// `mapBg`, the map's ground: CSS:50, :102.
    static let mapBgLight = Shade(red: 0xe6, green: 0xeb, blue: 0xf2)
    static let mapBgDark = Shade(red: 0x00, green: 0x00, blue: 0x00)
    /// The light map's land at the national view: light.json's `us-land`.
    static let mapLandLight = Shade(red: 0xee, green: 0xf0, blue: 0xf2)
    /// The water of the white map (State/GlowWater.swift), as deep as it is at the points that ask for it.
    static let waterClosed = Shade(red: 0x27, green: 0x77, blue: 0xb7)
    static let waterHighChance = Shade(red: 0x16, green: 0x75, blue: 0x69)
    static let waterLowChance = Shade(red: 0x9c, green: 0xdb, blue: 0xd2)
    /// The closed marker's core: `closed` by day (CSS:234), #7fd4ff at night (CSS:230).
    static let markerLight = Shade(red: 0x1d, green: 0x9b, blue: 0xe6)
    static let markerDark = Shade(red: 0x7f, green: 0xd4, blue: 0xff)
    /// The closed marker's core on the Duo's dark details picture (AD), at 38%, 12% (177.1,
    /// 81.4 pt): the approved picture's own colour there, read off
    /// design/app/duo/out/closed-details-dark.png (lead ruling R23 M1). The draft's dark panel
    /// top shadow (CSS:73, 0 -14 40 rgba(0,0,0,0.62)) lies over the dot, which sits 30 pt above
    /// the panel's top at 114 (DUOD:77, :131), so the picture reads #6fbae1 there, not the bare
    /// token #7fd4ff.
    static let markerDarkDuoDetails = Shade(red: 0x6f, green: 0xba, blue: 0xe1)
    /// `fill`, the season card: CSS:15, :69.
    static let fillLight = Shade(red: 0xf2, green: 0xf3, blue: 0xf5)
    static let fillDark = Shade(red: 0x2a, green: 0x2b, blue: 0x31)
    /// `fill2`, the capsule of a button that waits: CSS:16, :70.
    static let fill2Light = Shade(red: 0xe7, green: 0xe8, blue: 0xec)
    static let fill2Dark = Shade(red: 0x39, green: 0x3a, blue: 0x42)
    /// A tenth of `closed` over `sheet`: the card of a right pick on Call it.
    static let rightLight = Shade(red: 0xe8, green: 0xf5, blue: 0xfc)
    static let rightDark = Shade(red: 0x25, green: 0x2e, blue: 0x37)
    /// `solid`, an ink-filled control and Call it's picked tile: CSS:21, :75.
    static let solidLight = Shade(red: 0x0d, green: 0x0e, blue: 0x12)
    static let solidDark = Shade(red: 0xf4, green: 0xf5, blue: 0xf7)
    /// The open Duo's glass panel over the light map, in the row of "Use my location" (iOS app run 51257986225).
    static let panelGlassLight = Shade(red: 0xf3, green: 0xf5, blue: 0xf7)
    /// `grab`, the grabber: CSS:20, :74.
    static let grabLight = Shade(red: 0xd4, green: 0xd5, blue: 0xda)
    static let grabDark = Shade(red: 0x55, green: 0x57, blue: 0x5f)
    /// `closedChip`, the callout's chip, light: CSS:33 (the -ax5 picture is light only).
    static let chipLight = Shade(red: 0x17, green: 0x91, blue: 0xdc)

    // The chance's marker (route step 6, sheet D's D1: SnowlightCore's Shadows.chanceRing and
    // chanceCore, from d3t/app.js:163 and app.css:231, :235-236).
    /// The chance marker's core: `ink` by day (CSS:236), white at night (CSS:231).
    static let chanceCoreLight = Shade(red: 0x0d, green: 0x0e, blue: 0x12)
    static let chanceCoreDark = Shade(red: 0xff, green: 0xff, blue: 0xff)
    /// The ring's arc: #12a594 by day, #5fe3cc at night (JS:163).
    static let chanceArcLight = Shade(red: 0x12, green: 0xa5, blue: 0x94)
    static let chanceArcDark = Shade(red: 0x5f, green: 0xe3, blue: 0xcc)
    /// The ring's track: #0d0e12 at 0.10 over the white disc by day (#e6e6e7), white at 0.2
    /// over the dark map's black at night (#333333) (JS:163, CSS:235), with, at night, the
    /// dot's soft glow over it (CSS:231, 0 0 14px 5px white at 0.22): the draft's own pixel
    /// at the point is #404040, 13 from the track alone, so the line wants the draft's pixel,
    /// as lead ruling R23 M2 rules where the draft lays something over the token. Traced to
    /// sheet D's design/app/sheet-d/png/d1-chance-dark.png and d1b-chance-delay-dark.png (2x)
    /// at 40%, 17% (160.8, 148.6 pt): #404040, and the same in their 3x re-render with the
    /// fixtures' words.
    static let chanceTrackLight = Shade(red: 0xe6, green: 0xe6, blue: 0xe7)
    static let chanceTrackDark = Shade(red: 0x40, green: 0x40, blue: 0x40)
}

/// The device the tab and tile places were measured on.
let measuredOn = "iPhone 17 Pro"
let device = ProcessInfo.processInfo.environment["SIM_DEVICE"] ?? measuredOn
let placesMeasuredHere = device == measuredOn

/// The three tabs in the order of the bar, each with the x of its point: inside its capsule, clear of its icon
/// and its name. Measured with three tabs on iOS 27.2 alone (iPhone 18 Pro, as wide; icons at 73, 158 and 244 pt across), where Search
/// lies in the same bar; on iOS 26, where these are judged, they are still to be measured.
let tabs: [(screen: String, x: Int)] = [("myschool", 10), ("callit", 47), ("settings", 69)]
let tabBarY = 94

/// The points of a My School picture drawn from a tour fixture, <look>-myschool-<variant>
/// (M1 5.4), in its look; empty for a variant whose places are not written here.
func mySchoolPoints(look dark: Bool, variant: String) -> [NamedPoint] {
    if variant.hasPrefix("now-") {
        return outsideNowPoints(look: dark, variant: String(variant.dropFirst(4)))
    }
    if ["chance", "chance-delay", "night", "calm", "opens-chance"].contains(variant) {
        // The line under the chance: 543 to 563, or 567 to 587 under the late start's; on the calm
        // day, whose number stands higher with no badge over it, it has no point.
        // "Open today" under the name of a school with a small chance (-opens-chance): "Not posted yet" at 563 to 577.
        let line: Int? = variant == "calm" ? nil : (["chance-delay", "opens-chance"].contains(variant) ? 66 : 63)
        return mySchoolChancePoints(look: dark, calm: variant == "calm" || variant == "opens-chance", line: line)
    }
    if variant == "late" {
        // A small chance with no badge, as the calm day's, so its lines stand where light-myschool-calm has
        // them (iOS app run 51586208724): the line under the chance across y 60%, the one row's words across 70%.
        let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
        return mySchoolChancePoints(look: dark, calm: true, line: 60) + [NamedPoint(
            x: 13, y: 70, expect: .awayFrom(sheet, 60),
            what: "the row that says no alert starts before school: ink somewhere across to x 60%", judged: placesMeasuredHere,
            runTo: 70, run: .someAwayFrom(sheet, 60), runAcrossTo: 60
        )]
    }
    if variant == "why" || variant == "why-calm" || variant == "why-late" || variant == "why-after" {
        return whyPagePoints(look: dark, alert: variant == "why")
    }
    if variant == "loading" || variant == "cant-reach" {
        return mySchoolFirstReadPoints(look: dark, loading: variant == "loading") + (variant == "loading" ? [] : mySchoolTryAgainPoints(look: dark, y: 49))
    }
    if variant == "slow" {
        return mySchoolFirstReadPoints(look: dark, loading: true) + mySchoolSlowPoints(look: dark)
    }
    if variant == "cant-reach-named" {
        return mySchoolFirstReadPoints(look: dark, loading: false) + mySchoolTryAgainPoints(look: dark, y: 58)
    }
    if variant == "named" {
        return mySchoolFirstReadPoints(look: dark, loading: false) + mySchoolNamedPoints(look: dark)
    }
    if let state = StatePicture.all[variant] {
        return mySchoolStatePoints(look: dark, state: state)
    }
    if variant == "moved" || variant == "away" {
        // The town of -map moved by a hand, which lets the panel down to its one row: no page is there to read.
        return movedTownPoints(look: dark, isAway: variant == "away", marker: dark ? Wanted.markerDark : Wanted.markerLight)
    }
    if variant == "dots", let quiet = StatePicture.all["nothing"] {
        // The quiet day over the drawn town, every school around a dot: where the ground is read, a name stands.
        return mySchoolStatePoints(look: dark, state: quiet).filter { $0.x != 5 || $0.y != 23 } + dottedTownPoints(look: dark)
    }
    // The update line's picture (route step 8, D6) is the closed screen with one more line at
    // the panel's foot: the closed screen's points, and a run across that line.
    // A closed day with more under it (tour-closed-next, -friday, -first, -cold) is that screen with cards down to
    // the bar and, at the word's right, its forecast (closedDayPoints); -map is the first over a drawn town.
    let whole = ["closed-next", "closed-friday", "closed-first", "closed-cold", "map", "picture"].contains(variant)
    guard whole || ["closed", "details", "tomorrow", "closed-ax5", "closed-next-ax5", "live", "kept", "facts", "others"].contains(variant) else {
        return []
    }
    // At the largest text size (closed-ax5, M1 6.4) the panel rests and the marker sits where
    // they do at the standard size (PanelPlace reads no text size), so the map's ground and
    // the marker are judged; the panel's ground and the tab bar are printed only, and the
    // grown text leaves no place for the season card's or the grabber's point.
    let largest = variant == "closed-ax5" || variant == "closed-next-ax5"
    let judgedHere = placesMeasuredHere && !largest
    // With details known the panel rests at 240 and the dot sits at 140, not 260 and 151
    // (myschool-closed-details-light.html:15, :108): the marker's point moves to 43%, 16%
    // (172.9, 139.8 pt), and no whole percent lands on the grabber's 5 pt (247 to 252).
    // For tomorrow the drawing is the closed screen's (M1 2.4).
    let details = variant == "details"
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let marker = pick(Wanted.markerLight, Wanted.markerDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        // In the panel's margin where rows run under the card.
        NamedPoint(x: variant == "others" || whole ? 3 : 50, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: judgedHere),
    ]
    // The page ends at the tab bar: no card lies behind its glass.
    for tab in tabs {
        if tab.screen == "myschool" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(sheet, 12), what: what, judged: judgedHere))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(sheet, 10), what: what, judged: judgedHere))
        }
    }
    if variant == "map" {
        points += townPoints(look: dark)
    } else {
        points.append(NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere))
    }
    points.append(NamedPoint(x: 43, y: details ? 16 : 17, expect: .near(marker, 12), what: "the closed marker's core " + marker.hex, judged: placesMeasuredHere))
    if largest {
        // Lead ruling R24 X2: the chip whole and on screen, in its trailing padding (the
        // chip 275.7 to 355.3 pt at this size, its word ending at 343.7).
        points.append(NamedPoint(x: 87, y: 12, expect: .near(Wanted.chipLight, 12), what: "the callout's chip, whole on screen, closedChip " + Wanted.chipLight.hex, judged: placesMeasuredHere))
        points.append(NamedPoint(x: 5, y: 85, expect: .awayFrom(sheet, 60), what: "the day over the tab bar: ink somewhere in the box to x 40%, 87%", judged: placesMeasuredHere,
                                 runTo: 87, run: .someAwayFrom(sheet, 60), runAcrossTo: 40))
        points.append(NamedPoint(x: 60, y: 85, expect: .near(sheet, 8), what: "nothing after the day's first word, and nothing of the big word: the sheet all over the box to x 95%, 87%", judged: placesMeasuredHere,
                                 runTo: 87, run: .allNear(sheet, 8), runAcrossTo: 95))
        return points
    }
    points.append(NamedPoint(x: 8, y: 56, expect: .near(fill, 8), what: (whole ? "the first card under the day, fill " : "the season card, fill ") + fill.hex, judged: placesMeasuredHere))
    if whole {
        points += closedDayPoints(look: dark, variant: variant)
    }
    if !details {
        points.append(NamedPoint(x: 50, y: 31, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: placesMeasuredHere))
    }
    points.append(shareButtonPoint(y: details ? 32 : 34, fill: fill))
    if variant == "picture" {
        // tour-closed-next with a person's own picture: before the district's line, and in the callout.
        points += [(6, 34, "before the district's line"), (9, 12, "in the callout")].map { x, y, place in
            NamedPoint(x: x, y: y, expect: .near(Wanted.ownPicture, 12), what: "a person's own picture " + place + " " + Wanted.ownPicture.hex, judged: placesMeasuredHere)
        }
    }
    if variant == "facts" {
        // Under the season card, whose foot is at 547: the phone's row from 561 to 617, its number at the
        // row's end across y 67% (585.6 pt), and the address's under it, its second line across y 77%
        // (673.0 pt); each some point at least 60 from the panel's sheet. Worked out from the lengths, and
        // so drawn (iOS app run 51689163344).
        points.append(NamedPoint(x: 62, y: 67, expect: .awayFrom(sheet, 60), what: "the phone's number drawn: ink somewhere across to x 95%", judged: placesMeasuredHere,
                                 runTo: 67, run: .someAwayFrom(sheet, 60), runAcrossTo: 95))
        points.append(NamedPoint(x: 13, y: 77, expect: .awayFrom(sheet, 60), what: "the address's second line drawn: ink somewhere across to x 40%", judged: placesMeasuredHere,
                                 runTo: 77, run: .someAwayFrom(sheet, 60), runAcrossTo: 40))
    }
    if variant == "others" {
        // Under the season card, whose foot is at 547 (lead R39): the heading of the other saved schools from
        // about 567, and their two rows, 62 high each, from about 597 and 659, each its name and its day under
        // it: some point of each at least 60 from the panel's sheet. Worked out from the lengths, and so drawn
        // (iOS app run 51689163344).
        for (name, y, to) in [("heading of the other saved schools", 65, 68), ("first of them", 70, 74), ("second of them", 77, 81)] {
            points.append(NamedPoint(x: 5, y: y, expect: .awayFrom(sheet, 60), what: "the " + name + ": ink somewhere in the box to 50%, " + String(to) + "%", judged: placesMeasuredHere,
                                     runTo: to, run: .someAwayFrom(sheet, 60), runAcrossTo: 50))
        }
    }
    if variant == "live" || variant == "kept" {
        // D6:74, :96: the update line, 564 to 579 pt, centred (its ink 163.2 to 238.8 in the
        // draft's renderer): across y 65% (568.1 pt), from x 38% to 62% (152.8 to 249.2 pt),
        // some point at least 60 from the panel's sheet, `ink3` on `sheet` (#6f727b on white
        // is 144 away, #8b8e99 on #1b1c21 112).
        points.append(NamedPoint(
            x: 38, y: 65, expect: .awayFrom(sheet, 60),
            what: "the update line drawn at the panel's foot: ink somewhere across to x 62%", judged: placesMeasuredHere,
            runTo: 65, run: .someAwayFrom(sheet, 60), runAcrossTo: 62
        ))
    }
    return points
}

/// The points of what stands under a closed day (MySchool/WeatherBlock.swift, DayCards.swift, CardNightChart.swift,
/// SeasonStripView.swift, NearbyCard.swift), worked out from the lengths (ClosedBands) and so drawn (run 51722281669): each
/// a box with some point in it at least 60 from the ground it lies on. On every one the forecast at the big
/// word's right: its amount at 365 to 401, over its title at 403 to 423, both ending at 382 across. Then
///   - tour-closed-next (and the same over a drawn town): the next day's card from 475 to 635, its bars standing on
///     602; the season card to 777, the strip's marks standing on 744;
///   - tour-closed-friday: the wait's card and its line of two rows to 566, the strip's marks on 675;
///   - tour-closed-first: the chance's card with no night to 565, then the schools around, a dot each, at 644 to 656;
///   - tour-closed-cold: the same page, whose forecast is how cold it feels, "−8°". It is about 43 wide, so it stands
///     from about 339 to 382 and its sign ends at about 332: a box from 85% (341.7) is the value's own ink.
///     Worked out in the same way, and so drawn in run 51740269524.
func closedDayPoints(look dark: Bool, variant: String) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let fill = dark ? Wanted.fillDark : Wanted.fillLight
    var boxes: [(x: Int, y: Int, toX: Int, toY: Int, ground: Shade, what: String)] = [
        (65, 43, 94, 45, sheet, "the day's forecast beside the big word"),
        (72, 47, 94, 48, sheet, "the forecast's title under it"),
    ]
    if variant == "closed-cold" {
        boxes.append((85, 43, 94, 45, sheet, "how cold it feels, beside the big word, right of its sign"))
    }
    switch variant {
    case "closed-friday":
        boxes.append((10, 75, 90, 77, fill, "the marks of the school year's strip"))
    case "closed-first", "closed-cold":
        boxes.append((9, 74, 50, 75, fill, "a dot for each school around"))
    default:
        boxes.append((10, 66, 90, 68, fill, "the bars of the night in the next day's card"))
        boxes.append((10, 83, 90, 85, fill, "the marks of the school year's strip"))
    }
    return boxes.map { box in
        NamedPoint(x: box.x, y: box.y, expect: .awayFrom(box.ground, 60),
                   what: box.what + " drawn: ink somewhere in the box to " + String(box.toX) + "%, " + String(box.toY) + "%", judged: placesMeasuredHere,
                   runTo: box.toY, run: .someAwayFrom(box.ground, 60), runAcrossTo: box.toX)
    }
}

/// The points of what is outside the school now (<look>-myschool-now-<variant>; MySchool/WeatherBlock.swift, ChanceBlock.swift,
/// WhyPage.swift, Schools/SavedDaysList.swift), measured on iOS app run 52003496403: each a box with some point in it at
/// least 60 from the panel's sheet.
func outsideNowPoints(look dark: Bool, variant: String) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let boxes: [(x: Int, y: Int, toX: Int, toY: Int, what: String)]
    switch variant {
    case "closed":
        boxes = [(75, 41, 94, 43, "the degrees beside the big word"), (62, 45, 94, 45, "the town under them"), (5, 51, 60, 53, "the day's snow, the first gray line")]
    case "delayed":
        boxes = [(75, 41, 94, 43, "the degrees beside the big word"), (74, 45, 94, 45, "the short title under them"), (5, 55, 60, 56, "the day's snow, the first gray line")]
    case "nothing":
        boxes = [(77, 42, 94, 45, "the degrees beside the line"), (65, 47, 94, 47, "the town under them")]
    case "chance":
        boxes = [(74, 51, 94, 53, "the bus hour's degrees beside the chance"), (69, 56, 94, 56, "the bus hour under them"), (83, 75, 86, 75, "the bus before 7 AM")]
    case "why":
        boxes = [(15, 74, 32, 75, "the bus hour's row"), (5, 89, 50, 91, "the first part of the sum, one line high")]
    case "why-rows":
        boxes = [(15, 74, 32, 75, "the bus hour's row"), (15, 80, 80, 83, "what the bus hour is, open under it")]
    case "others":
        boxes = [(82, 71, 94, 72, "the degrees at the end of a saved school's row")]
    default:
        return []
    }
    let base = variant == "others" ? mySchoolPoints(look: dark, variant: "others")
        : [NamedPoint(x: 3, y: 60, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: placesMeasuredHere)]
    return base + boxes.map { box in
        NamedPoint(x: box.x, y: box.y, expect: .awayFrom(sheet, 60),
                   what: box.what + " drawn: ink somewhere in the box to " + String(box.toX) + "%, " + String(box.toY) + "%", judged: placesMeasuredHere,
                   runTo: box.toY, run: .someAwayFrom(sheet, 60), runAcrossTo: box.toX)
    }
}

/// The points of the made-up town behind My School (<look>-myschool-map; Tour/TourMap.swift), whose school stands at
/// the marker's 175, 151 at zoom 11: two of the schools around it, lit, at 329.1, 79.2 and 236.1, 173.2 pt, and
/// its freeway, which runs from 88, 244 to 221, 157, in the box between.
///
/// Behind Call it (<look>-callit-town) it is 5:14 PM, the map is tomorrow's and nobody has posted for it: the same two
/// schools are unlit, and whose map it is stands three hundredths lower, over a panel that begins lower.
func townPoints(look dark: Bool, tomorrow: Bool = false) -> [NamedPoint] {
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    let schools = tomorrow ? [
        NamedPoint(x: 82, y: 9, expect: .near(ground, 12), what: "a school of the town, unlit for tomorrow, right of the callout", judged: placesMeasuredHere),
        NamedPoint(x: 59, y: 20, expect: .near(ground, 12), what: "a school of the town, unlit for tomorrow, under the callout", judged: placesMeasuredHere),
    ] : [
        NamedPoint(x: 82, y: 9, expect: .awayFrom(ground, 60), what: "a school of the town, lit, right of the callout", judged: placesMeasuredHere),
        NamedPoint(x: 59, y: 20, expect: .awayFrom(ground, 60), what: "a school of the town, lit, under the callout", judged: placesMeasuredHere),
    ]
    let from = tomorrow ? 30 : 27
    return schools + [
        NamedPoint(x: 22, y: 22, expect: .awayFrom(ground, 24), what: "the town's streets drawn: some line in the box to x 50%, 25%", judged: placesMeasuredHere,
                   runTo: 25, run: .someAwayFrom(ground, 24), runAcrossTo: 50),
        NamedPoint(x: 70, y: from, expect: .awayFrom(ground, 120), what: "whose map it is, over the panel: ink in the box to x 95%, " + String(from + 1) + "%", judged: placesMeasuredHere,
                   runTo: from + 1, run: .someAwayFrom(ground, 120), runAcrossTo: 95),
    ]
}

/// The points of that town on a day with nothing posted, every school in it a dot (<look>-myschool-dots;
/// tools/make-tour-schools.mjs): two of them, 2.7 pt in radius, at 221, 191 and 87, 136 pt, each alone in its box, and
/// the ground beside.
func dottedTownPoints(look dark: Bool) -> [NamedPoint] {
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    return [
        NamedPoint(x: 54, y: 21, expect: .awayFrom(ground, 100), what: "a school around, a dot under the marker's right: somewhere in the box to x 56%, 23%", judged: placesMeasuredHere,
                   runTo: 23, run: .someAwayFrom(ground, 100), runAcrossTo: 56),
        NamedPoint(x: 20, y: 14, expect: .awayFrom(ground, 100), what: "a school around, a dot under the callout's left: somewhere in the box to x 23%, 17%", judged: placesMeasuredHere,
                   runTo: 17, run: .someAwayFrom(ground, 100), runAcrossTo: 23),
        NamedPoint(x: 62, y: 20, expect: .near(ground, 12), what: "no school there: the map's ground " + ground.hex, judged: placesMeasuredHere),
    ]
}

/// The points of that town moved by a hand (tools/tour.sh, -tour.moved): 36 down and 70 to the left, where the school's
/// marker stands at 105, 187 and a school around it at 166, 209; or 43 down and 249 to the left, where the marker is out
/// of the window and the other of the two schools stands at 80, 122.
func movedTownPoints(look dark: Bool, isAway: Bool, marker: Shade) -> [NamedPoint] {
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    if isAway {
        return [NamedPoint(x: 20, y: 14, expect: .awayFrom(ground, 60), what: "a school of the town, lit, gone with the map", judged: placesMeasuredHere)]
    }
    return [
        NamedPoint(x: 26, y: 21, expect: .near(marker, 12), what: "the closed marker's core " + marker.hex + ", gone with the map", judged: placesMeasuredHere),
        NamedPoint(x: 41, y: 24, expect: .awayFrom(ground, 60), what: "a school of the town, lit, gone with the map", judged: placesMeasuredHere),
    ]
}

/// The round share button at the end of the top row (lead R39; CSS:292, 36 round, `fill`), its middle at
/// 364 across and 40 under the panel's top: read at 87% (349.7 pt), 14 left of the middle, inside the
/// round and clear of the drawing in it.
func shareButtonPoint(y: Int, fill: Shade) -> NamedPoint {
    NamedPoint(x: 87, y: y, expect: .near(fill, 8), what: "the share button, fill " + fill.hex, judged: placesMeasuredHere)
}

/// What a picture of one of My School's other states shows (route steps 9 and 12 to 14: sheet
/// D's D1c, D2, D3, D4, D7 and D8), as its points need it. Every place and color was read off
/// the drafts' own pages with the fixtures' words, at 3x, in both looks.
struct StatePicture {
    /// The marker over the map.
    enum Marker {
        case closed
        case unlit
        /// The chance's, over the chance's rest: 288, the dot at 147 (mySchoolChancePoints).
        case chance
        /// Another posted status's (lead R39): the closed one's in this color, by day and at night.
        case status(light: Shade, dark: Shade)

        /// Over the chance's rest, whose grabber is lower.
        var isChance: Bool {
            if case .chance = self {
                return true
            }
            return false
        }
    }
    let marker: Marker
    /// Where the panel's ground is read at 75% from the top, in percent across: its middle, or
    /// its margin (12.1 pt) where a card lies there.
    var ground: Int = 50
    /// True where the panel rests at 240 for a line under the day, the dot at 140: its core is
    /// read at 43%, 16% and no whole percent lands on the grabber (as on -details).
    var raised: Bool = false
    /// The cards' points, each a percent from the top at 8% across (32.2 pt: inside the card,
    /// left of its text), top to bottom.
    let cards: [Int]
    /// Where the page has the line that says how new its files are under the chance: a height, in percent, that
    /// only then has the line after it, what the chance was last night.
    var after: Int? = nil
    /// Where the forecast stands under the day: its amount's height, in percent from the top.
    var under: (y: Int, to: Int)? = nil
    /// A point inside the first letter's stem of the big word or the line in its place: its
    /// percent from the top at 6% across (24.1 pt), its color by day and at night, and what it is.
    let word: (y: Int, light: Shade, dark: Shade, what: String)

    /// `closedHero`, the big word of a closing (CSS:32, :86), and `closed`, its shape (CSS:30, :84).
    private static let closedWord = (y: 45, light: Shade(red: 0x0b, green: 0x84, blue: 0xcc), dark: Shade(red: 0x7f, green: 0xd4, blue: 0xff), what: "Closed in closedHero")

    static let all: [String: StatePicture] = [
        // D2: the season card at 505 to 577 under the fact line, 475 to 547 with none, and 571 to
        // 643 under "Early dismissal" on two lines; the word in its status's ink (CSS:36-40, :90-94);
        // the marker in its color (CSS:35, :37, :39, :89, :91, :93), where the closed one stands.
        "delayed": StatePicture(marker: .status(light: Shade(red: 0xf0, green: 0xa0, blue: 0x20), dark: Shade(red: 0xf6, green: 0xb8, blue: 0x4a)), cards: [61], word: (45, Shade(red: 0x9a, green: 0x62, blue: 0x00), Shade(red: 0xf6, green: 0xb8, blue: 0x4a), "Delayed in delayedInk")),
        // The same delay on a day with a forecast (tour-delayed-next), which has no room beside this word: it goes
        // under the day, 493 to 529, its sign from 20 to 49 across; the next day's card at 546 to 706, the season
        // card from 716 on, under the tab bar. Worked out from the lengths.
        "delayed-next": StatePicture(marker: .status(light: Shade(red: 0xf0, green: 0xa0, blue: 0x20), dark: Shade(red: 0xf6, green: 0xb8, blue: 0x4a)), ground: 3, cards: [64, 70, 84], under: (57, 60), word: (45, Shade(red: 0x9a, green: 0x62, blue: 0x00), Shade(red: 0xf6, green: 0xb8, blue: 0x4a), "Delayed in delayedInk")),
        "remote": StatePicture(marker: .status(light: Shade(red: 0x8f, green: 0x72, blue: 0xf7), dark: Shade(red: 0xb7, green: 0x9c, blue: 0xff)), cards: [56], word: (45, Shade(red: 0x6a, green: 0x4a, blue: 0xd8), Shade(red: 0xb7, green: 0x9c, blue: 0xff), "Remote in remoteInk")),
        "early": StatePicture(marker: .status(light: Shade(red: 0x22, green: 0xb4, blue: 0x6d), dark: Shade(red: 0x45, green: 0xc9, blue: 0x87)), cards: [69], word: (45, Shade(red: 0x0f, green: 0x7a, blue: 0x49), Shade(red: 0x5a, green: 0xd4, blue: 0x97), "Early in earlyInk")),
        // D3 on a Saturday: "No school" on one line from 362, the season card at 492 to 564 under the grey line. Worked out
        // from the run that had "No closing or delay on file" on two lines of 40 and the card 40 lower.
        "nothing": StatePicture(marker: .unlit, cards: [60], word: (43, Shade(red: 0x0d, green: 0x0e, blue: 0x12), Shade(red: 0xf4, green: 0xf5, blue: 0xf7), "the line that nothing is posted, in ink")),
        // "Open today" in D3's place and height, as the school's own list says it, and under its day the card that no day was
        // counted, 450 to 543. Read off iOS app run 52017495461.
        "opens": StatePicture(marker: .unlit, cards: [55, 61], word: (43, Shade(red: 0x0d, green: 0x0e, blue: 0x12), Shade(red: 0xf4, green: 0xf5, blue: 0xf7), "Open today in ink")),
        // D1c: the chance's card at 475 to 565, the season card at 575 to 647.
        "beside": StatePicture(marker: .closed, cards: [59, 70], word: closedWord),
        // D4a and D4b: Wednesday's card at 475 to 562, Thursday's, with its late start's line, at
        // 572 to 677, the season card at 687 to 759.
        "days": StatePicture(marker: .closed, ground: 3, cards: [59, 70, 82], word: closedWord),
        // D4c: no card; the shape of the line under the name, 9 round at 20, 386.5.
        // "Not posted yet · Live · 8:09 PM" from 566 to 580 under the chance, and what it was last night from
        // 598 to 612, where it stood itself without that line.
        "evening": StatePicture(marker: .chance, ground: 3, cards: [], after: 69, word: (45, Wanted.markerLight, Wanted.markerDark, "Closed today's shape in closed")),
        // D4d: the line in closedInk (CSS:31, :85), the season card at 449 to 521.
        "early-posted": StatePicture(marker: .unlit, cards: [55], word: (43, Shade(red: 0x0a, green: 0x74, blue: 0xb8), Shade(red: 0x7f, green: 0xd4, blue: 0xff), "Closed tomorrow in closedInk")),
        // D8: the panel at 240, the campus under the name, so the big word where it is at 260;
        // the note under the day and the season card at 498 to 570.
        "note": StatePicture(marker: .closed, raised: true, cards: [61], word: closedWord),
        // The season card with a remote day at 475 to 569: "since Oct 27" on its line's second row.
        "season": StatePicture(marker: .closed, cards: [60], word: closedWord),
    ]
}

/// The points of a picture of one of those states on the iPhone, <look>-myschool-<variant>: the
/// panel's ground at 50%, 75% (655.5 pt), the tab points at 94%, the map's ground at 5%, 23%
/// and the grabber at 50%, 31% (34% under the chance), as on the closed screen; the marker's core at 43%, 17%
/// (and across 12% the callout over a delay's, remote learning's or an early dismissal's); each card's `fill`;
/// and the big word's own color.
func mySchoolStatePoints(look dark: Bool, state: StatePicture) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: state.ground, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: placesMeasuredHere),
        NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
    ]
    if !state.raised {
        points.append(NamedPoint(x: 50, y: state.marker.isChance ? 34 : 31, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: placesMeasuredHere))
    }
    for tab in tabs {
        if tab.screen == "myschool" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(sheet, 12), what: what, judged: placesMeasuredHere))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(sheet, 10), what: what, judged: placesMeasuredHere))
        }
    }
    switch state.marker {
    case .closed:
        let core = pick(Wanted.markerLight, Wanted.markerDark)
        points.append(NamedPoint(x: 43, y: state.raised ? 16 : 17, expect: .near(core, 12), what: "the closed marker's core " + core.hex, judged: placesMeasuredHere))
    case .unlit, .chance:
        // One pair of colors (CSS:231, :236-237): `ink` by day, white at night.
        let core = pick(Wanted.chanceCoreLight, Wanted.chanceCoreDark)
        points.append(NamedPoint(x: 43, y: 17, expect: .near(core, 12), what: "the plain marker's core, or the chance's " + core.hex, judged: placesMeasuredHere))
    case .status(let light, let night):
        // The callout over it: across y 12% (104.9 pt, the middle of the capsule, 83 to 121), from x 30%
        // to 70%, some point at least 60 from the map's ground: its words.
        let core = pick(light, night)
        points += [
            NamedPoint(x: 43, y: 17, expect: .near(core, 12), what: "the status's marker's core " + core.hex, judged: placesMeasuredHere),
            NamedPoint(x: 30, y: 12, expect: .awayFrom(mapBg, 60), what: "the callout drawn: ink somewhere across to x 70%", judged: placesMeasuredHere,
                       runTo: 12, run: .someAwayFrom(mapBg, 60), runAcrossTo: 70),
        ]
    }
    for card in state.cards {
        points.append(NamedPoint(x: 8, y: card, expect: .near(fill, 8), what: "a card, fill " + fill.hex, judged: placesMeasuredHere))
    }
    points.append(shareButtonPoint(y: state.marker.isChance ? 38 : (state.raised ? 32 : 34), fill: fill))
    if let down = state.after {
        points.append(NamedPoint(x: 5, y: down, expect: .awayFrom(sheet, 60), what: "the line under the chance and one more after it: ink somewhere across to x 45%", judged: placesMeasuredHere,
                                 runTo: down, run: .someAwayFrom(sheet, 60), runAcrossTo: 45))
    }
    if let under = state.under {
        points.append(NamedPoint(x: 5, y: under.y, expect: .awayFrom(sheet, 60), what: "the day's forecast under the day: ink somewhere in the box to 35%, " + String(under.to) + "%", judged: placesMeasuredHere,
                                 runTo: under.to, run: .someAwayFrom(sheet, 60), runAcrossTo: 35))
    }
    let word = pick(state.word.light, state.word.dark)
    points.append(NamedPoint(x: 6, y: state.word.y, expect: .near(word, 12), what: state.word.what + " " + word.hex, judged: placesMeasuredHere))
    return points
}

/// The points of the first read's pictures on the iPhone (route step 8, sheet D's D5:
/// <look>-myschool-loading and -cant-reach), in its look. The panel rests at 260, the status
/// page's rest (D5:14), and nothing of the school is drawn over the map:
///   - the panel's ground at 50%, 75%, the tab points at 94% and the map's ground at 5%, 23%,
///     as on the closed screen;
///   - no marker: where the closed one would be, 43%, 17% (172.9, 148.6 pt), the map's
///     ground `mapBg` within 8;
///   - no callout: where it would be, 50%, 11% (201.0, 96.1 pt, below the map's 90 pt fade),
///     the map's ground within 8;
///   - the grabber at 50%, 31% (201.0, 270.9 pt; it is 267 to 272): `grab` within 16;
///   - on -loading, the bones (D5:71-73, :85-86): the district line's at 15%, 34% (60.3,
///     297.2 pt; the bone 20 to 128.6 across, 291 to 309 down) and the name's at 37%, 39%
///     (148.7, 340.9 pt; 20 to 309.6, 327 to 353), `fill` within 8; and right of each,
///     40%, 34% (160.8 pt) and 85%, 39% (341.7 pt), the panel's `sheet` within 8 (in dark
///     the panel's top gradient there is within 4 of it, the draft's own #1e1f25): the
///     bones are 30% and 80% of the column, not the row.
/// The can't-reach line's ink is read as an ink line (mySchoolInkLines). Each colour was read
/// off the draft's own render at the same point: the bones #f2f3f5 and #2a2b31, the map
/// #e6ebf2 and #000000, the grabber #d4d5da and #55575f, the panel #ffffff and #1b1c21.
func mySchoolFirstReadPoints(look dark: Bool, loading: Bool) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: 50, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: placesMeasuredHere),
    ]
    for tab in tabs {
        if tab.screen == "myschool" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(sheet, 12), what: what, judged: placesMeasuredHere))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(sheet, 10), what: what, judged: placesMeasuredHere))
        }
    }
    points += [
        NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 43, y: 17, expect: .near(mapBg, 8), what: "no marker: the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 50, y: 11, expect: .near(mapBg, 8), what: "no callout: the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 50, y: 31, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: placesMeasuredHere),
    ]
    if loading {
        points += [
            NamedPoint(x: 15, y: 34, expect: .near(fill, 8), what: "the district line's bone, fill " + fill.hex, judged: placesMeasuredHere),
            NamedPoint(x: 37, y: 39, expect: .near(fill, 8), what: "the name's bone, fill " + fill.hex, judged: placesMeasuredHere),
            NamedPoint(x: 40, y: 34, expect: .near(sheet, 8), what: "right of the district line's bone (30% of the column): the panel's sheet " + sheet.hex, judged: placesMeasuredHere),
            NamedPoint(x: 85, y: 39, expect: .near(sheet, 8), what: "right of the name's bone (80% of the column): the panel's sheet " + sheet.hex, judged: placesMeasuredHere),
        ]
    }
    return points
}

/// The button under the line that the data cannot be reached (MySchool/FirstRead.swift `TryAgainBlock`), a capsule
/// from 20 across in `fill`, read in its first 16, before its word. Worked out from the lengths: under the
/// line's two lines (282 to 362), 8, a grey line of 22 and 12 more it is 404 to 448 down; under a name the line
/// starts at 366, so it is 488 to 532.
func mySchoolTryAgainPoints(look dark: Bool, y: Int) -> [NamedPoint] {
    let fill = dark ? Wanted.fillDark : Wanted.fillLight
    return [
        NamedPoint(x: 7, y: y, expect: .near(fill, 8), what: "the button that tries again, fill " + fill.hex, judged: placesMeasuredHere),
    ]
}

/// The grey line under the shapes that have stood for long, 14 under the name's bone (327 to 353) and 22 high:
/// some ink of it across, at least 60 from the panel's sheet. Worked out from the lengths.
func mySchoolSlowPoints(look dark: Bool) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    return [
        NamedPoint(x: 5, y: 43, expect: .awayFrom(sheet, 60), what: "the line that it is still loading: ink somewhere across to x 60%", judged: placesMeasuredHere,
                   runTo: 43, run: .someAwayFrom(sheet, 60), runAcrossTo: 60),
    ]
}

/// The shapes under a name already drawn (lead ruling R39, light-myschool-named; MySchool/FirstRead.swift
/// `NextBones`), beside the points every page of the first reads has: under the top row (282 to 318), the name
/// (9 below it, 27 high) and 12 more, the long bone 366 to 392 down and 20 to 309.6 across, and 9 below it
/// the short one, 401 to 419 and 20 to 128.6; right of each the panel's `sheet`. The name's ink is read as an ink line.
func mySchoolNamedPoints(look dark: Bool) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let fill = dark ? Wanted.fillDark : Wanted.fillLight
    return [
        NamedPoint(x: 37, y: 43, expect: .near(fill, 8), what: "the long bone under the name, fill " + fill.hex, judged: placesMeasuredHere),
        NamedPoint(x: 15, y: 47, expect: .near(fill, 8), what: "the short bone under it, fill " + fill.hex, judged: placesMeasuredHere),
        NamedPoint(x: 85, y: 43, expect: .near(sheet, 8), what: "right of the long bone (80% of the column): the panel's sheet " + sheet.hex, judged: placesMeasuredHere),
        NamedPoint(x: 40, y: 47, expect: .near(sheet, 8), what: "right of the short bone (30% of the column): the panel's sheet " + sheet.hex, judged: placesMeasuredHere),
    ]
}

/// The points of the chance's pictures on the iPhone (route step 6, sheet D's D1 and D1b:
/// <look>-myschool-chance and -chance-delay), in its look. The panel rests at 288 and the dot
/// sits at 175, 147 (HC:9, :83; SnowlightCore's PanelPlace under the chance), the ring of the
/// chance round it (34 round; its circle 14.7 from the dot by day with a 4 pt stroke, 15.2 at
/// night with 3, JS:44, :163) and the dot in it (12 round by day, 16 at night, CSS:231, :236):
///   - the panel's ground at 50%, 75% and the tab points at 94%, as on the closed screen;
///   - the map's ground at 5%, 23% (20.1, 201.0 pt): `mapBg` within 8;
///   - the dot at 43%, 17% (172.9, 148.6 pt, 2.7 from its centre): `ink` by day, white at
///     night, within 12;
///   - the ring's arc at 46%, 18% (184.9, 157.3 pt: 14.3 from the dot, 136 degrees round from
///     12 o'clock, inside the arc of the fixture's 62%, which runs to 223 degrees): #12a594 by
///     day, #5fe3cc at night, within 16;
///   - the ring's track at 40%, 17% (160.8, 148.6 pt: 14.3 from the dot, at 264 degrees, past
///     the arc): #e6e6e7 by day, #404040 at night (the track under the dot's glow), within 12;
///   - the grabber at 50%, 34% (201.0, 297.2 pt; it is 295 to 300): `grab` within 16.
/// No season card point: the chance's page draws none (R27 Q2 (b)). Each color was read off
/// the draft's own render at the same point (the README's "The chance (route step 6)"): the
/// dot #0d0e12 and #fefefe, the arc #12a594 and #6ae5cf (11 from #5fe3cc, its edge's blend),
/// the track #e6e6e7 and #404040, the map #e6ebf2 and #000000, the grabber #d4d5da and #55575f.
/// Judged on the device the places were measured on.
///
/// From the chance's details on (R36, lane CHANCE) its rows run under the chance, so the panel's
/// ground is read in its margin, at 3% (12.1 pt: the content starts at 20). The night's picture
/// (tour-night, 64%) has the same places; the calm day's (tour-calm, 2%) has an arc of 7 degrees,
/// so its ring shows the track where the others show the arc.
/// And the line under the chance, "Not posted yet · Live · 6:50 AM" (lead R39), its files just read:
/// across `line` percent down, from x 5% to 45% (20.1 to 180.9 pt), some point at least 60 from the
/// panel's sheet, `ink2` on `sheet`. Its place is worked out from the lengths (BandsTests), not
/// measured on a picture.
func mySchoolChancePoints(look dark: Bool, calm: Bool = false, line: Int? = nil) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let core = pick(Wanted.chanceCoreLight, Wanted.chanceCoreDark)
    let arc = pick(Wanted.chanceArcLight, Wanted.chanceArcDark)
    let track = pick(Wanted.chanceTrackLight, Wanted.chanceTrackDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: 3, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: placesMeasuredHere),
    ]
    for tab in tabs {
        if tab.screen == "myschool" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(sheet, 12), what: what, judged: placesMeasuredHere))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(sheet, 10), what: what, judged: placesMeasuredHere))
        }
    }
    points += [
        NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 43, y: 17, expect: .near(core, 12), what: "the chance marker's dot " + core.hex, judged: placesMeasuredHere),
        calm
            ? NamedPoint(x: 46, y: 18, expect: .near(track, 16), what: "the ring's track past a small chance's arc " + track.hex, judged: placesMeasuredHere)
            : NamedPoint(x: 46, y: 18, expect: .near(arc, 16), what: "the chance ring's arc " + arc.hex, judged: placesMeasuredHere),
        NamedPoint(x: 40, y: 17, expect: .near(track, 12), what: "the chance ring's track " + track.hex, judged: placesMeasuredHere),
        NamedPoint(x: 50, y: 34, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: placesMeasuredHere),
    ]
    points.append(shareButtonPoint(y: 38, fill: pick(Wanted.fillLight, Wanted.fillDark)))
    if let down = line {
        points.append(NamedPoint(
            x: 5, y: down, expect: .awayFrom(sheet, 60),
            what: "the line under the chance drawn: ink somewhere across to x 45%", judged: placesMeasuredHere,
            runTo: down, run: .someAwayFrom(sheet, 60), runAcrossTo: 45
        ))
    }
    return points
}

/// The points of the Why page's pictures (R36, lane CHANCE: <look>-myschool-why over a storm
/// night, -why-calm, -why-late, whose alert starts too late to count and so has no card, and -why-after), in
/// its look: the map's ground at the window's top (5%, 4%: 20.1, 35.0 pt,
/// left of the clock); the panel's ground in its margin at 75%, and at 94%, where the page has no
/// tab bar; and on a day with an alert, its card at 90%, 15% (361.8, 131.1 pt: inside the card's
/// corner, right of its words). Flat grounds, placed by the drawing, and so found (iOS app run
/// 51689163344).
func whyPagePoints(look dark: Bool, alert: Bool) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let mapBg = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    var points = [
        NamedPoint(x: 5, y: 4, expect: .near(mapBg, 8), what: "the map's ground over the Why page, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 3, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex, judged: placesMeasuredHere),
        NamedPoint(x: 3, y: tabBarY, expect: .near(sheet, 8), what: "no tab bar on the Why page: the sheet " + sheet.hex, judged: placesMeasuredHere),
    ]
    if alert {
        points.append(NamedPoint(x: 90, y: 15, expect: .near(sheet, 8), what: "the alert's card, sheet " + sheet.hex, judged: placesMeasuredHere))
    }
    return points
}

/// The points of the Call it pictures on the iPhone (R36), in its look; empty for another variant. The panel rests where
/// the chance's does (288, the dot at 175, 147), so the map's ground, the dot and the grabber are read at
/// mySchoolChancePoints' own places: the closed marker's dot on -waits and -won, the chance's on the others. The
/// page ends at the tab bar's top edge (Panel/PanelStage.swift, `endsAtBar`), so the bar's points are held to `sheet` whatever
/// stands on the page. Then, by the lengths of the tiles drawn again on December 27, 2026:
///   - the two tiles, 421 to 513 pt by the lengths, 20 to 196 and 206 to 382 across: at 6%, 53% (24.1, 463.2 pt, left of the
///     mark and of the percent) and at 93%, 53% (373.9 pt), each within 8: the picked one's `solid` and the other's `fill`
///     on -picked, -chosen, -used and -sold, `fill` twice on -free and -first, where none is picked, and on -on and
///     -closed, whose side stands, the picked one's alone: the other one is drawn at less than half its strength there;
///   - under them, on -picked and -chosen, the amounts, 529 to 575 pt, 20 to 135 and 143 to 258 across: at 10%, 63% (40.2,
///     550.6 pt, left of the number) the first one's `fill`, and at 42%, 63% (168.8 pt) the second's, `fill` too until it is
///     chosen and `sheet` once it is; and the button, 20 to 382 across: at 10%, 70% (40.2, 611.8 pt) on -chosen, at 10%,
///     68% (594.3 pt) on -on, its `solid`;
///   - on -told, -asks, -back, -detail and -won, the card over the question, whose top is at 371 pt and which is some 110 high or
///     more: at 93%, 48% (373.9, 419.5 pt), in the card's side beside its words, its `fill`, and on -won, a pick that was right, a
///     tenth of `closed` over the sheet, each within 8;
///   - on -waits and -break, the panel's ground in its margin, at 3%, 86% (12, 751.6 pt): the rows go on under the bar;
///   - on the friends' pictures (-friends-<state>, Tour/TourFriends.swift) the map's points and the bar's, and the tiles as the
///     pick has them: on -unpicked the card with how Monday went, a pick that was right, and `fill` twice under it at 68%
///     (611.8 pt); both on -before; and on -looked, -ten and -told the picked one's alone, since the other can't be picked
///     after a look or 9 PM; and on the sheets (-make, -ready, -join, -refused) the sheet's own `page` in its margin at 4%,
///     75%, within 8;
///   - on -how and -rules, what the "?" opens: its sheet at 5%, 75%, in its margin. The map and the dot are dimmed under it;
///   - on -first-ax5, the largest text size, the map's ground and the dot alone, as on
///     light-myschool-closed-ax5: they stand where they do at the standard size, and the grown text leaves
///     no place for the others. The grabber and the tab bar are printed only.
func callItPoints(look dark: Bool, variant: String) -> [NamedPoint] {
    let states = ["free", "picked", "chosen", "on", "sold", "won", "closed", "waits", "told", "asks", "first", "used", "back", "detail", "break", "town"]
    let largest = variant.hasSuffix("-ax5")
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    if ["how", "rules"].contains(variant) {
        return [NamedPoint(x: 5, y: 75, expect: .near(sheet, 8), what: "the sheet of How it works, sheet " + sheet.hex, judged: placesMeasuredHere)]
    }
    let friends = ["friends-unpicked", "friends-before", "friends-looked", "friends-ten", "friends-told"]
    if ["friends-make", "friends-ready", "friends-join", "friends-refused"].contains(variant) {
        let page = dark ? Wanted.pageDark : Wanted.pageLight
        return [NamedPoint(x: 4, y: 75, expect: .near(page, 8), what: "the sheet's ground in its margin, page " + page.hex, judged: placesMeasuredHere)]
    }
    guard states.contains(variant) || friends.contains(variant) || variant == "first-ax5" else {
        return []
    }
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let isClosed = ["waits", "won"].contains(variant)
    let dot = isClosed ? pick(Wanted.markerLight, Wanted.markerDark) : pick(Wanted.chanceCoreLight, Wanted.chanceCoreDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let right = pick(Wanted.rightLight, Wanted.rightDark)
    let solid = pick(Wanted.solidLight, Wanted.solidDark)
    // Over the drawn town (<look>-callit-town) the ground there may be a street: the town's own points are read.
    let ground = NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere)
    var points = (variant == "town" ? townPoints(look: dark, tomorrow: true) : [ground]) + [
        NamedPoint(x: 43, y: 17, expect: .near(dot, 12), what: "the school's dot " + dot.hex, judged: placesMeasuredHere),
        NamedPoint(x: 50, y: 34, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: placesMeasuredHere && !largest),
    ]
    let drawn = { (x: Int, y: Int, shade: Shade, what: String) in
        points.append(NamedPoint(x: x, y: y, expect: .near(shade, 8), what: what + " " + shade.hex, judged: placesMeasuredHere))
    }
    switch variant {
    case "picked", "chosen", "sold", "used", "town", "friends-before":
        drawn(6, 53, solid, "the picked tile, solid")
        drawn(93, 53, fill, "the other tile, fill")
    case "closed", "on", "friends-looked", "friends-ten", "friends-told":
        drawn(6, 53, solid, "the picked tile, solid")
    case "free", "first":
        drawn(6, 53, fill, "the Closed tile, fill")
        drawn(93, 53, fill, "the Open tile, fill")
    case "told", "asks", "back", "detail":
        drawn(93, 48, fill, "the card over the question, fill")
    case "won":
        drawn(93, 48, right, "the card of a right pick, a tenth of closed over the sheet")
    case "waits", "break":
        drawn(3, 86, sheet, "the panel's ground, sheet")
    case "friends-unpicked":
        drawn(93, 48, right, "the card of a right pick, a tenth of closed over the sheet")
        drawn(6, 68, fill, "the Closed tile, fill")
        drawn(93, 68, fill, "the Open tile, fill")
    default:
        break
    }
    switch variant {
    case "picked", "town":
        drawn(10, 63, fill, "the first amount, fill")
        drawn(42, 63, fill, "the second amount, not chosen, fill")
    case "chosen":
        drawn(10, 63, fill, "the first amount, fill")
        drawn(42, 63, sheet, "inside the ring of the amount chosen, sheet")
        drawn(10, 70, solid, "the button that puts it on, solid")
    case "on":
        drawn(10, 68, solid, "the button that sells them, solid")
    default:
        break
    }
    for tab in tabs {
        if tab.screen == "callit" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(sheet, 12), what: what, judged: placesMeasuredHere && !largest))
        } else if dark {
            let what = "the bar's glass over " + tab.screen + ", as over a plain ground: " + Wanted.glassOverPanelDark.hex
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(Wanted.glassOverPanelDark, 4), what: what, judged: placesMeasuredHere && !largest))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the panel's sheet"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(sheet, 10), what: what, judged: placesMeasuredHere && !largest))
        }
    }
    return points
}

/// A line of text whose ink is read across a box of the picture (lead ruling R21, B1).
struct InkLine {
    let what: String
    /// The box, in points from the window's top leading corner.
    let top: Double
    let bottom: Double
    let left: Double
    let right: Double
    /// The draft's first and last ink, in points, and how far each may be from it.
    let first: Double
    let firstWithin: Double
    let last: Double
    let lastWithin: Double
    /// False: printed as yes or no, never a failure (a line measured for the report only).
    var judged: Bool = true
    /// When set, the line holds when there is ink at least this wide, in points, and its two
    /// edges are printed; the draft's first and last are not read (a map's place name, M3 2.3).
    var wide: Double? = nil
}

extension InkLine {
    /// A line held only to its ink being at least so wide, in points (M3 2.3): no draft's ink.
    init(what: String, top: Double, bottom: Double, left: Double, right: Double, atLeastWide: Double) {
        self.init(what: what, top: top, bottom: bottom, left: left, right: right, first: left, firstWithin: 0, last: right, lastWithin: 0)
        wide = atLeastWide
    }
}

/// The window the My School places were measured in, in points across (iPhone 17 Pro).
let windowPointsAcross = 402.0

/// The ink lines of a My School picture, <look>-myschool-<variant>; empty for a variant
/// whose lines are not written here. The draft's ink: the probe of the draft's own HTML
/// with the fixture's words, at 3x, in either look (the same to 0.01 pt).
func mySchoolInkLines(variant: String) -> [InkLine] {
    switch variant {
    case "closed-next", "closed-first", "closed-cold", "map":
        // The closed screen's own three lines over the cards.
        return Array(mySchoolInkLines(variant: "closed").prefix(3))
    case "closed":
        return [
            // "Synthetic District One · Grades 6–8", 242.53 wide: left aligned.
            InkLine(what: "the district line", top: 290, bottom: 310, left: 15, right: 330, first: 20.74, firstWithin: 1, last: 263.27, lastWithin: 2.43),
            // "Tuesday, January 12", 171.89 wide (the approved picture's own line): left aligned; the clock is right of 240.
            InkLine(what: "the day line", top: 435, bottom: 457, left: 15, right: 240, first: 20.29, firstWithin: 1, last: 192.18, lastWithin: 1.72),
            // "Posted 5:42 AM", 107.68 wide: right aligned; the clock's ink ends left of 268.5.
            InkLine(what: "Posted's words", top: 435, bottom: 457, left: 268.5, right: 392, first: 273.02, firstWithin: 1.08, last: 380.70, lastWithin: 1),
            // "2 closed · 1 delayed since Oct 27", 253.27 wide (the approved picture's own line): left aligned, inside the card.
            InkLine(what: "the season card's line", top: 512, bottom: 534, left: 30, right: 345, first: 37.00, firstWithin: 1, last: 290.27, lastWithin: 2.53),
        ]
    case "details":
        // The draft's details form (myschool-closed-details-light.html) with the fixture's
        // words, through the same renderer: the same words at the same x as on the closed
        // screen; the panel 20 higher (rest 240, :15) and the season card 3 lower (the
        // details line's 6 + 20, then 14 to the card, :33, :38).
        return [
            InkLine(what: "the district line", top: 270, bottom: 290, left: 15, right: 330, first: 20.74, firstWithin: 1, last: 263.27, lastWithin: 2.43),
            InkLine(what: "the day line", top: 415, bottom: 437, left: 15, right: 240, first: 20.29, firstWithin: 1, last: 192.18, lastWithin: 1.72),
            InkLine(what: "Posted's words", top: 415, bottom: 437, left: 268.5, right: 392, first: 273.02, firstWithin: 1.08, last: 380.70, lastWithin: 1),
            InkLine(what: "the season card's line", top: 515, bottom: 537, left: 30, right: 345, first: 37.00, firstWithin: 1, last: 290.27, lastWithin: 2.53),
            // "No buses. After-school activities cancelled.", 295.97 wide in the draft's
            // renderer: printed for the report, not judged (not one of R21's four lines).
            InkLine(what: "the details line", top: 444, bottom: 464, left: 15, right: 392, first: 21.17, firstWithin: 1, last: 317.14, lastWithin: 2.96, judged: false),
        ]
    case "tomorrow":
        // The closed screen's drawing with tomorrow's words (M1 2.4), the draft's HTML with
        // them through the same renderer: the day and Posted change, the rest is closed's.
        return [
            InkLine(what: "the district line", top: 290, bottom: 310, left: 15, right: 330, first: 20.74, firstWithin: 1, last: 263.27, lastWithin: 2.43),
            // "Wednesday, January 13", 201.81 wide: left aligned; the clock is right of 250.
            InkLine(what: "the day line", top: 435, bottom: 457, left: 15, right: 250, first: 20.32, firstWithin: 1, last: 222.13, lastWithin: 2.02),
            // "Posted 4:10 PM", 105.34 wide: right aligned; the clock's ink ends left of 271.
            InkLine(what: "Posted's words", top: 435, bottom: 457, left: 271, right: 392, first: 275.35, firstWithin: 1.05, last: 380.70, lastWithin: 1),
            InkLine(what: "the season card's line", top: 512, bottom: 534, left: 30, right: 345, first: 37.00, firstWithin: 1, last: 290.27, lastWithin: 2.53),
        ]
    case "live":
        // The update line's picture (route step 8, sheet D's D6, d6-live-light.html with
        // tour-closed's words, "Live · 6:50 AM", through the same renderer at 3x, the same in
        // either look to 0.01 pt): the closed screen's four lines, judged as there, and the
        // update line, in the new `updateLine` style, whose tracking is not fitted yet:
        // printed only.
        return mySchoolInkLines(variant: "closed") + [
            // "Live · 6:50 AM", 75.63 wide: centred on the column (20 to 382, its middle 201).
            InkLine(what: "the update line", top: 564, bottom: 579, left: 15, right: 392, first: 163.20, firstWithin: 1, last: 238.83, lastWithin: 1, judged: false),
        ]
    case "named", "cant-reach-named":
        // The school's name over the shapes of the first reads (R39): the closed screen's own district line.
        return Array(mySchoolInkLines(variant: "closed").prefix(1))
    case "kept":
        // The page told from the phone's copies with no network (R39): the closed screen's four lines, as there.
        // Its update line, "Offline · Updated 6:50 AM", is the sum of parts the draft draws in one style: some ink across it is all that is read.
        return mySchoolInkLines(variant: "closed")
    case "cant-reach":
        // The line that says the data cannot be reached (route step 8, sheet D's D5,
        // d5-cant-reach-light.html, through the same renderer at 3x, the same in either look
        // to 0.04 pt): two lines of 40 from 282, broken after "reach", in the new `cantReach`
        // style, whose tracking is not fitted yet: printed only.
        return [
            // "Snowlight can’t reach", 321.93 wide: left aligned.
            InkLine(what: "the can't-reach line's first line", top: 282, bottom: 322, left: 15, right: 392, first: 20.91, firstWithin: 1, last: 342.84, lastWithin: 3.22, judged: false),
            // "its data right now.", 260.88 wide: left aligned.
            InkLine(what: "the can't-reach line's second line", top: 322, bottom: 362, left: 15, right: 392, first: 21.37, firstWithin: 1, last: 282.25, lastWithin: 2.61, judged: false),
        ]
    case "chance", "chance-delay":
        // The chance (route step 6): sheet D's D1 and D1b (d1-chance-light.html,
        // d1b-chance-delay-light.html) with the fixtures' words, through the same renderer at
        // 3x, the same in either look to 0.03 pt. The panel rests at 288, so the district line
        // sits 28 lower than on the closed screen. The district line and the late start's
        // line are in `panelLine`, fitted (R21 B1, R22 F1): judged. The number, its sign and
        // the chance's line are in the three new styles, whose tracking is not fitted yet
        // (TypeStyles.swift): printed only, until the first run's pictures fit them.
        var lines = [
            InkLine(what: "the district line", top: 318, bottom: 338, left: 15, right: 330, first: 20.74, firstWithin: 1, last: 263.27, lastWithin: 2.43),
            // "62", 96.55 wide: left aligned, 3 left of the content's edge; the sign's box
            // begins at 120.6.
            InkLine(what: "the chance's number", top: 430, bottom: 498, left: 10, right: 118.6, first: 19.86, firstWithin: 1, last: 116.41, lastWithin: 1, judged: false),
            // "%", 29.12 wide: 4 right of the number, its top 1 below the number's.
            InkLine(what: "the chance's sign", top: 431, bottom: 467, left: 118.6, right: 158, first: 121.98, firstWithin: 1, last: 151.10, lastWithin: 1, judged: false),
            // "Chance of no school Tuesday", 249.56 wide: left aligned.
            InkLine(what: "the chance's line", top: 506, bottom: 531, left: 15, right: 392, first: 20.58, firstWithin: 1, last: 270.14, lastWithin: 2.50, judged: false),
        ]
        if variant == "chance-delay" {
            // "21% chance of a late start instead", 230.48 wide: left aligned, 12 under the
            // chance's line (D1B:67).
            lines.append(InkLine(what: "the late start's line", top: 543, bottom: 563, left: 15, right: 392, first: 20.92, firstWithin: 1, last: 251.40, lastWithin: 2.30))
        }
        return lines
    default:
        return []
    }
}

/// The ink lines of a picture: My School's drawn from a tour fixture, and the map's place
/// name on dark-map-state.
func inkLines(for picture: String) -> [InkLine] {
    if picture == "dark-map-state" {
        // Wichita's name (M3 2.3; the spec's probe-cut-r5.out): at zoom 6 with Kansas's
        // state-name point (lon -98.322, lat 38.181) at 201, 426.5 pt, Wichita (rank 73) is at
        // 289.7, 483.3 pt. dark.json's us-label-city-4 (ranks 54 to 84, from zoom 4.8) draws
        // its name centered on that point in Geist Map Medium, 12 pt at zoom 6, #878787 to
        // #a3a3a3 by zoom, with a black halo. The box: 30 pt either side of the point and 8 pt
        // above and below. Nothing else is drawn in it: Kansas's southern border (lat 37.0)
        // lies about 79 pt below Wichita (lat 37.69), the other two cities named in the window
        // are far, and no state name is drawn in part 1. It holds when there is ink at least
        // 20 pt wide; its edges are printed, for the look beside the site on a Mac. No ink here
        // is U3 "no": route B (M3 2.3).
        return [InkLine(what: "Wichita's name (dark.json us-label-city-4, Geist Map Medium 12 pt)", top: 475.3, bottom: 491.3, left: 259.7, right: 319.7, atLeastWide: 20)]
    }
    let parts = picture.split(separator: "-").map { String($0) }
    guard parts.count > 2, parts[0] == "light" || parts[0] == "dark", parts[1] == "myschool" else {
        return []
    }
    return mySchoolInkLines(variant: parts[2...].joined(separator: "-"))
}

/// Two decimals, for the log.
func twoDecimals(_ value: Double) -> String {
    String(format: "%.2f", value)
}

/// The page color a picture's screen is in: the forced pictures are in the look opposite
/// to the one their name begins with.
func pageShade(for picture: String) -> (shade: Shade, name: String)? {
    let light: (shade: Shade, name: String) = (Wanted.pageLight, "page light " + Wanted.pageLight.hex)
    let dark: (shade: Shade, name: String) = (Wanted.pageDark, "page dark " + Wanted.pageDark.hex)
    if picture == "light-settings-forced-dark" {
        return dark
    }
    if picture == "dark-settings-forced-light" || picture == "light-settings-dark-then-system" {
        return light
    }
    if picture.hasPrefix("light-") {
        return light
    }
    if picture.hasPrefix("dark-") {
        return dark
    }
    return nil
}

/// The iPhone Duo's closed pictures (tools/duo.sh, on the iOS 27 job) are named
/// duo-closed-<look>-<screen>. Their places were measured by the app itself on the Duo
/// simulator (iOS app run 43137086885): a window of 466 x 678 pt whose right 84 pt are the
/// system's own column of controls, its tab bar there (x 397, 69 wide, the full height)
/// with the tabs in a platter at x 394 to 442, down to y 654, and nothing along the
/// bottom. So, in percent of the picture:
///   - 40%, 60% is the page color, in the content left of that column (judged);
///   - on the tab screens but the map, 25%, 94% is the page color too: no tab bar runs along the
///     bottom, as it does on an iPhone (judged; printed on search, which iOS lays out
///     differently);
///   - 90%, 66% is in the side platter, between two of its tabs: its glass, printed and
///     not judged until its color is measured.
/// The Outside screen setting (the Duo only): settings, with either layout chosen: down x
/// 10% from 31% to 50% of the height, at least one point drawn in ink (at least 60 from the
/// page): the Outside screen row, its heading and the first tile's bold bar, below the
/// Appearance row, which ends at about 30% (judged).
/// Something drawn, so that a blank picture fails (judged on every Duo picture):
///   - the system's side controls: down x 90% (419 pt, the middle of the platter at x 394
///     to 442) from 58% to 96% (393 to 651 pt), some point at least 60 from the page: the
///     tab icons and the search glyph, which only the system draws there;
///   - the page title, on every screen but search and My School (which draws none): across
///     y 4% (27 pt) from x 4% to 40%, some point at least 60 from the page.
/// Which Outside screen tile is ringed, on the Duo's Settings pictures (judged): across y
/// 42% (285 pt, the middle of the tiles), from x 2% to 4% (9 to 18.6 pt) the first tile's
/// ring when Beside the map is chosen, and from x 41% to 42% (191 to 195.7 pt), between the
/// two tiles, the second tile's ring when Under the controls is chosen (settings-under, and
/// settings-chose-under and settings-kept, where it was chosen in code and then kept across
/// a launch); the other place the page all along. Measured on run 43204344211's grids: the
/// first ring's left side near 15.5 to 18 pt, the second's near 192.5 to 197 pt.
/// My School drawn from a tour fixture (M1 5.4; places in points from the build spec's
/// geometry-r2.out): see duoMySchoolPoints.
let duoClosed = "duo-closed-"

/// The points of the Duo's My School pictures drawn from a tour fixture (M1 5.4):
/// duo-closed-<look>-myschool-closed (S1 Beside the map, A: the panel at 140, the dot at
/// 175, 87), -myschool-details (S2 in A: the panel at 114, the dot at 175, 84) and
/// -myschool-closed-under (S1 Under the controls, B: the panel at 134, the dot at 175, 85);
/// empty for a variant whose places are not written here. Besides the side controls' run:
///   - 40%, 75% (186.4, 508.5 pt: the empty panel below the season card, which ends at 427,
///     424 or 421, and left of the column at 382): `sheet` within 8;
///   - 25%, 94% (116.5, 637.3 pt): no tab bar along the bottom, `sheet` within 8;
///   - 90%, 66%: the side platter's glass, printed, as on the other screens;
///   - 90%, 40% (419.4, 271.2 pt, in the column between the status cluster and the tabs):
///     the column's ground, `mapBg` within 16 in A (the map runs under the column,
///     duo.css:16), `sheet` within 16 in B (the panel runs under it,
///     closed-myschool-under-light.html:80);
///   - the marker's core at 38%, 13% (177.1, 88.1 pt) in A and B, 38%, 12% (177.1, 81.4 pt)
///     with details: `closed` within 12; in dark with details the approved picture's own
///     colour there, #6fbae1, within 12 (R23 M1: the draft's panel top shadow lies over the dot);
///   - the season card at 6%, 54% (28.0, 366.1 pt: left of its text at 32, inside its
///     corner): `fill` within 8;
///   - the grabber (36 x 5, 7 below the panel's top, 173 to 209 across) at 41%, 22% in A
///     (191.1, 149.2 pt; 147 to 152), 41%, 18% with details (122.0 pt; 121 to 126) and
///     41%, 21% in B (142.4 pt; 141 to 146): `grab` within 16;
///   - in B only, 50%, 21% (233.0, 142.4 pt), where a grabber centred on the whole 466 pt
///     panel would be (215 to 251): `sheet` within 8 (in dark the panel's top gradient
///     there is within 6 of `sheet`).
/// Every line is judged: the places were measured on the Duo.
/// The chance's pictures (route step 6, sheet D's D1 and D1b: -myschool-chance and
/// -chance-delay Beside the map, -chance-under Under the controls) rest where the closed ones
/// do (140, the dot at 87; 134, the dot at 85), so they take the same points but for the
/// season card's, which the chance's page does not draw: the dot at 38%, 13% (177.1, 88.1 pt)
/// is the chance marker's (`ink` by day, white at night, within 12), and the ring's arc is
/// printed: Beside the map at 39%, 15% (181.7, 101.7 pt: 16.2 from the dot at 175, 87, 155
/// degrees round), Under the controls at 40%, 14% (186.4, 94.9 pt: 15.1 from the dot at 175,
/// 85, 131 degrees round), each inside the ring's stroke and the arc of 62% (to 223 degrees).
func duoMySchoolPoints(look dark: Bool, variant: String, page: Shade) -> [NamedPoint] {
    if ["chance", "chance-delay", "chance-under"].contains(variant) {
        return duoChancePoints(look: dark, under: variant == "chance-under", page: page)
    }
    if variant == "loading" || variant == "cant-reach" {
        return duoFirstReadPoints(look: dark, loading: variant == "loading", page: page)
    }
    guard ["closed", "closed-next", "details", "closed-under", "live"].contains(variant) else {
        return []
    }
    let details = variant == "details"
    let under = variant == "closed-under"
    // A closed day with cards down to the window's foot: the sheet is read in the panel's margin.
    let whole = variant == "closed-next"
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    // R23 M1: in dark with details, the approved picture's own colour under the panel's top
    // shadow (see Wanted.markerDarkDuoDetails), within the same 12.
    let marker = pick(Wanted.markerLight, details ? Wanted.markerDarkDuoDetails : Wanted.markerDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: whole ? 2 : 40, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex + ", left of the side controls", judged: true),
        NamedPoint(x: whole ? 2 : 25, y: 94, expect: .near(sheet, 8), what: "no tab bar along the bottom: the panel's sheet " + sheet.hex, judged: true),
        NamedPoint(x: 90, y: 66, expect: .awayFrom(page, 3), what: "the side tab platter's glass, at least 3 from the page", judged: false),
        under
            ? NamedPoint(x: 90, y: 40, expect: .near(sheet, 16), what: "Under the controls: the panel's sheet " + sheet.hex + " runs on under the side column", judged: true)
            : NamedPoint(x: 90, y: 40, expect: .near(mapBg, 16), what: "Beside the map: the map's ground, mapBg " + mapBg.hex + ", runs on under the side column", judged: true),
        NamedPoint(x: 38, y: details ? 12 : 13, expect: .near(marker, 12), what: "the closed marker's core " + marker.hex, judged: true),
        NamedPoint(x: 6, y: 54, expect: .near(fill, 8), what: (whole ? "the next day's card, fill " : "the season card, fill ") + fill.hex, judged: true),
        NamedPoint(x: 41, y: details ? 18 : (under ? 21 : 22), expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: true),
    ]
    if under {
        points.append(NamedPoint(x: 50, y: 21, expect: .near(sheet, 8), what: "no grabber centred on the whole panel: the sheet " + sheet.hex, judged: true))
    }
    if whole {
        // Worked out from the lengths (ClosedBands) and so drawn, the panel 120 higher than the iPhone's: the forecast's amount
        // at 245 to 281, ending at 366 across, and the bars of the night standing on 482.
        points.append(NamedPoint(x: 55, y: 38, expect: .awayFrom(sheet, 60), what: "the day's forecast beside the big word: ink somewhere in the box to 77%, 40%", judged: true,
                                 runTo: 40, run: .someAwayFrom(sheet, 60), runAcrossTo: 77))
        points.append(NamedPoint(x: 8, y: 69, expect: .awayFrom(fill, 60), what: "the bars of the night in the next day's card: ink somewhere in the box to 70%, 70%", judged: true,
                                 runTo: 70, run: .someAwayFrom(fill, 60), runAcrossTo: 70))
    }
    if variant == "live" {
        // The update line (route step 8, D6 in A; the Duo's tour takes no -live picture until
        // route step 2's split, LEAD-RULINGS R35, and these points are kept for it): 444 to 459 pt, centred on the content
        // (16 to 366 on the simulator's 466 pt; its middle 191): across y 67% (454.3 pt), from
        // x 30% to 52% (139.8 to 242.3 pt), some point at least 60 from the panel's sheet.
        points.append(NamedPoint(
            x: 30, y: 67, expect: .awayFrom(sheet, 60),
            what: "the update line drawn at the panel's foot: ink somewhere across to x 52%", judged: true,
            runTo: 67, run: .someAwayFrom(sheet, 60), runAcrossTo: 52
        ))
    }
    return points
}

/// The points of the Duo's first read's pictures (route step 8, sheet D's D5 in A:
/// -myschool-loading and -cant-reach, taken in light only until route step 2, LEAD-RULINGS
/// R35): the panel at 140, the status page's rest, and nothing
/// of the school over the map. M1's Duo points but the season card's and the marker's, and:
///   - no marker: where it would be, 38%, 13% (177.1, 88.1 pt), the map's ground within 8;
///   - on -loading, the bones (on the simulator's 350 pt column: 105 and 280 wide): the
///     district line's at 15%, 26% (69.9, 176.3 pt; 16 to 121, 171 to 189) and the name's at
///     40%, 32% (186.4, 217.0 pt; 16 to 296, 207 to 233), `fill` within 8; right of the
///     district line's, 32%, 26% (149.1 pt), the panel's `sheet` within 8.
func duoFirstReadPoints(look dark: Bool, loading: Bool, page: Shade) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: 40, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex + ", left of the side controls", judged: true),
        NamedPoint(x: 25, y: 94, expect: .near(sheet, 8), what: "no tab bar along the bottom: the panel's sheet " + sheet.hex, judged: true),
        NamedPoint(x: 90, y: 66, expect: .awayFrom(page, 3), what: "the side tab platter's glass, at least 3 from the page", judged: false),
        NamedPoint(x: 90, y: 40, expect: .near(mapBg, 16), what: "Beside the map: the map's ground, mapBg " + mapBg.hex + ", runs on under the side column", judged: true),
        NamedPoint(x: 38, y: 13, expect: .near(mapBg, 8), what: "no marker: the map's ground, mapBg " + mapBg.hex, judged: true),
        NamedPoint(x: 41, y: 22, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: true),
    ]
    if loading {
        points += [
            NamedPoint(x: 15, y: 26, expect: .near(fill, 8), what: "the district line's bone, fill " + fill.hex, judged: true),
            NamedPoint(x: 40, y: 32, expect: .near(fill, 8), what: "the name's bone, fill " + fill.hex, judged: true),
            NamedPoint(x: 32, y: 26, expect: .near(sheet, 8), what: "right of the district line's bone (30% of the column): the panel's sheet " + sheet.hex, judged: true),
        ]
    }
    return points
}

/// The points of the Duo's chance pictures (route step 6): see duoMySchoolPoints.
func duoChancePoints(look dark: Bool, under: Bool, page: Shade) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let core = pick(Wanted.chanceCoreLight, Wanted.chanceCoreDark)
    let arc = pick(Wanted.chanceArcLight, Wanted.chanceArcDark)
    let grab = pick(Wanted.grabLight, Wanted.grabDark)
    var points = [
        NamedPoint(x: 2, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex + ", in its margin", judged: true),
        NamedPoint(x: 25, y: 94, expect: .near(sheet, 8), what: "no tab bar along the bottom: the panel's sheet " + sheet.hex, judged: true),
        NamedPoint(x: 90, y: 66, expect: .awayFrom(page, 3), what: "the side tab platter's glass, at least 3 from the page", judged: false),
        under
            ? NamedPoint(x: 90, y: 40, expect: .near(sheet, 16), what: "Under the controls: the panel's sheet " + sheet.hex + " runs on under the side column", judged: true)
            : NamedPoint(x: 90, y: 40, expect: .near(mapBg, 16), what: "Beside the map: the map's ground, mapBg " + mapBg.hex + ", runs on under the side column", judged: true),
        NamedPoint(x: 38, y: 13, expect: .near(core, 12), what: "the chance marker's dot " + core.hex, judged: true),
        NamedPoint(x: under ? 40 : 39, y: under ? 14 : 15, expect: .near(arc, 16), what: "the chance ring's arc " + arc.hex, judged: false),
        NamedPoint(x: 41, y: under ? 21 : 22, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: true),
    ]
    if under {
        points.append(NamedPoint(x: 50, y: 21, expect: .near(sheet, 8), what: "no grabber centred on the whole panel: the sheet " + sheet.hex, judged: true))
    }
    return points
}

/// Pick your school on the closed Duo, duo-closed-light-myschool-pick, worked out from the Duo's
/// drawing (closed-pick-light.html: the sheet's top at 200, the first row at 445, each 58 high):
///   - the sheet right of its title at 75%, 35% (349.5, 237.3 pt): `sheet` within 8;
///   - the picked row's ground at 2%, 70% (9.3, 474.6 pt, left of the column): `fill` within 8;
///   - no wide Continue: at 60%, 93% (279.6, 630.5 pt), in the last row between its name and its
///     ring, where the wide button was: `sheet` within 8.
/// Continue's own place is the side controls' run, which every Duo picture has: down x 90%, some
/// ink, and on this screen nothing else is there, since it covers the tabs.
/// With nothing typed (-pick-first) no row is picked, so the sheet is at 2%, 70% too; and Continue waits,
/// its chevron paler: some point at least 40 from the page down the same run, where the map's ground is 26
/// away. The waiting chevron, #a2a7ad, is 93 away here (iOS app run 51689163344).
func duoPickPoints(first: Bool) -> [NamedPoint] {
    let sheet = Wanted.sheetLight
    let fill = Wanted.fillLight
    var points = [
        NamedPoint(x: 80, y: 35, expect: .near(sheet, 8), what: "the sheet right of its title and of Not now, sheet " + sheet.hex, judged: true),
        first
            ? NamedPoint(x: 2, y: 70, expect: .near(sheet, 8), what: "no row picked: the sheet " + sheet.hex, judged: true)
            : NamedPoint(x: 2, y: 70, expect: .near(fill, 8), what: "the picked row's ground, fill " + fill.hex, judged: true),
        NamedPoint(x: 60, y: 93, expect: .near(sheet, 8), what: "no wide Continue at the sheet's foot: the sheet " + sheet.hex, judged: true),
    ]
    if first {
        points.append(NamedPoint(x: 90, y: 58, expect: .awayFrom(Wanted.pageLight, 40), what: "Continue waiting among the side controls: its paler chevron somewhere down to 96%", judged: true,
                                 runTo: 96, run: .someAwayFrom(Wanted.pageLight, 40)))
    }
    return points
}

/// The Why page on the closed Duo, Beside the map (duo-closed-light-myschool-why), over tour-chance's day,
/// worked out from MySchool/WhyPage.swift: the panel from the leading edge to the side controls at 382, the
/// column beside it the map's own ground. What is asked for holds wherever the system stands the bar's button on
/// this phone, and so however far down the alert's card and the panel begin; on its first picture (iOS app run
/// 51689163344) the button is in the column under the clock, at y 29%, the card starts at 13% and the panel at 36%:
///   - the panel's ground at its leading edge, at 0%, 75% and down at 97%: `sheet` within 8 (the day's call has
///     a ground of its own from 4 pt on, so no point stands further in);
///   - the page's words, some ink in the box from x 4%, y 40% to 40%, 60%;
///   - the column's ground at 90%, 40%: `mapBg` within 16, the panel stopping at the side controls.
/// Printed: the alert's card at 75%, 17% (349.5, 115.3 pt, right of its words), and the run down x 90% of every
/// Duo picture, which is empty here.
func duoWhyPoints() -> [NamedPoint] {
    let sheet = Wanted.sheetLight
    let mapBg = Wanted.mapBgLight
    return [
        NamedPoint(x: 0, y: 75, expect: .near(sheet, 8), what: "the panel's ground at its leading edge, sheet " + sheet.hex, judged: true),
        NamedPoint(x: 0, y: 97, expect: .near(sheet, 8), what: "the panel's ground on to the window's foot, sheet " + sheet.hex, judged: true),
        NamedPoint(x: 4, y: 40, expect: .awayFrom(sheet, 60), what: "the page's words: ink somewhere in the box to 40%, 60%", judged: true,
                   runTo: 60, run: .someAwayFrom(sheet, 60), runAcrossTo: 40),
        NamedPoint(x: 90, y: 40, expect: .near(mapBg, 16), what: "Beside the map: the map's ground, mapBg " + mapBg.hex + ", under the side column", judged: true),
        NamedPoint(x: 75, y: 17, expect: .near(sheet, 8), what: "the alert's card, sheet " + sheet.hex, judged: false),
        NamedPoint(x: 90, y: 58, expect: .awayFrom(mapBg, 60), what: "something of the system's in the side column's lower half: ink somewhere down to 96%", judged: false,
                   runTo: 96, run: .someAwayFrom(mapBg, 60)),
    ]
}

/// My School's panel at its list of saved schools on the closed Duo, Beside the map (duo-closed-light-map-saved), worked
/// out from State/MapSheetPlace.swift: its top at 348 of 678, its four rows 62 high from 415 to 663, its ground
/// from the leading edge to 382, its words from 16 to 366:
///   - the grabber down x 41% (191.1 pt; 173 to 209 across, 355 to 360 down) from y 52% to 53%, some point at
///     least 30 from `sheet`;
///   - each row's words, in the boxes from x 4% to 40% at the middle of its name: y 64% to 65%, 73% to 74%, 82%
///     to 83%, and "Add a school" 93% to 94%;
///   - the sheet right of its words, down x 80% (372.8 pt) from y 66% to 97%, and under the last row, in the box
///     from x 4%, 98% to 80%, 99%: `sheet` within 8 all over;
///   - the map's ground in the side column, printed only (this simulator does draw the map: iOS app run
///     51689163344).
func duoSavedPoints() -> [NamedPoint] {
    let sheet = Wanted.sheetLight
    var points = [
        NamedPoint(x: 41, y: 52, expect: .awayFrom(sheet, 30), what: "the sheet's grabber, somewhere down to y 53%", judged: true,
                   runTo: 53, run: .someAwayFrom(sheet, 30)),
        NamedPoint(x: 80, y: 66, expect: .near(sheet, 8), what: "the sheet right of its rows, down to y 97%, sheet " + sheet.hex, judged: true,
                   runTo: 97, run: .allNear(sheet, 8)),
        NamedPoint(x: 4, y: 98, expect: .near(sheet, 8), what: "no part of a row under the last one: the sheet all over the box to x 80%, 99%", judged: true,
                   runTo: 99, run: .allNear(sheet, 8), runAcrossTo: 80),
        NamedPoint(x: 90, y: 40, expect: .near(Wanted.mapBgLight, 16), what: "the map's ground under the side column, mapBg " + Wanted.mapBgLight.hex, judged: false),
    ]
    for (y, name) in [(64, "first school's name"), (73, "second school's name"), (82, "third school's name"), (93, "last row's words, Add a school")] {
        points.append(NamedPoint(x: 4, y: y, expect: .awayFrom(sheet, 60), what: "the " + name + ": ink somewhere in the box to x 40%, " + String(y + 1) + "%", judged: true,
                                 runTo: y + 1, run: .someAwayFrom(sheet, 60), runAcrossTo: 40))
    }
    return points
}

/// A school's page on the closed Duo, in the system's sheet over Settings (duo-closed-light-settings-page), which
/// iOS runs on under its side controls (iOS app run 51689163344). What is asked for holds wherever it stands
/// it: the page is there, its words, some ink in the box from x 4%, y 10% to 60%, 45%; and at 60%, 20%
/// (279.6, 135.6 pt), where Settings has the middle of its Dark tile, nothing of that tile's color. Printed: the
/// share button's and Close's `fill`, for a sheet that runs from the window's top to the side controls (their
/// middles at 303 and 348, 40 down).
func duoPagePoints() -> [NamedPoint] {
    let sheet = Wanted.sheetLight
    let fill = Wanted.fillLight
    return [
        NamedPoint(x: 4, y: 10, expect: .awayFrom(sheet, 60), what: "the page's words: ink somewhere in the box to 60%, 45%", judged: true,
                   runTo: 45, run: .someAwayFrom(sheet, 60), runAcrossTo: 60),
        NamedPoint(x: 60, y: 20, expect: .awayFrom(Wanted.pageDark, 60), what: "the page over Settings: not its Dark tile " + Wanted.pageDark.hex, judged: true),
        NamedPoint(x: 62, y: 6, expect: .near(fill, 8), what: "the share button beside Close, fill " + fill.hex, judged: false),
        NamedPoint(x: 72, y: 6, expect: .near(fill, 8), what: "Close at the row's end, fill " + fill.hex, judged: false),
    ]
}

/// Call it with the game on the closed Duo, Beside the map (duo-closed-light-callit-picked): the points of the
/// chance's picture there, whose panel, dot and grabber are its own, and the two tiles, which stand under the
/// panel's top as on the iPhone but for the school's name over them (301 to 393 pt by the lengths), 16 to 186 and 196 to 366 across by the draft's
/// lengths: at 5%, 51% (23.3, 345.8 pt, left of the mark) the picked one's `solid` and at 77%, 51% (358.8 pt) the
/// other's `fill`, each within 8. The panel's ground is read in its
/// margin alone.
func duoCallItPoints() -> [NamedPoint] {
    let sheet = Wanted.sheetLight
    let mapBg = Wanted.mapBgLight
    let dot = Wanted.chanceCoreLight
    let grab = Wanted.grabLight
    let solid = Wanted.solidLight
    let fill = Wanted.fillLight
    return [
        NamedPoint(x: 2, y: 75, expect: .near(sheet, 8), what: "the panel's ground, sheet " + sheet.hex + ", in its margin", judged: true),
        NamedPoint(x: 90, y: 40, expect: .near(mapBg, 16), what: "Beside the map: the map's ground, mapBg " + mapBg.hex + ", runs on under the side column", judged: true),
        NamedPoint(x: 90, y: 66, expect: .awayFrom(sheet, 3), what: "the side tab platter's glass, at least 3 from the sheet", judged: false),
        NamedPoint(x: 38, y: 13, expect: .near(dot, 12), what: "the chance marker's dot " + dot.hex, judged: true),
        NamedPoint(x: 41, y: 22, expect: .near(grab, 16), what: "the grabber, grab " + grab.hex, judged: true),
        NamedPoint(x: 5, y: 51, expect: .near(solid, 8), what: "the picked tile, solid " + solid.hex, judged: true),
        NamedPoint(x: 77, y: 51, expect: .near(fill, 8), what: "the other tile, fill " + fill.hex, judged: true),
    ]
}

/// A tab with no school picked, on the closed Duo: something of its glyph, its words and its button, each
/// somewhere across the middle of the room left of the side controls.
func duoNoSchoolPoints(_ page: Shade) -> [NamedPoint] {
    return [
        NamedPoint(x: 30, y: 36, expect: .awayFrom(page, 40), what: "the tab's glyph, somewhere down to 40%", judged: true,
                   runTo: 40, run: .someAwayFrom(page, 40), runAcrossTo: 52),
        NamedPoint(x: 30, y: 45, expect: .awayFrom(page, 60), what: "its name or its line, somewhere down to 49%", judged: true,
                   runTo: 49, run: .someAwayFrom(page, 60), runAcrossTo: 52),
        NamedPoint(x: 30, y: 57, expect: .awayFrom(page, 60), what: "its button, somewhere down to 60%", judged: true,
                   runTo: 60, run: .someAwayFrom(page, 60), runAcrossTo: 52),
    ]
}

func duoPoints(for rest: String) -> [NamedPoint] {
    guard let page = pageShade(for: rest) else {
        return []
    }
    let parts = rest.split(separator: "-").map { String($0) }
    let screen = parts.count > 1 ? parts[1] : ""
    let variant = parts.count > 2 ? parts[2...].joined(separator: "-") : ""
    let tabScreen = tabs.contains(where: { $0.screen == screen })
    var drawn = [NamedPoint(
        x: 90, y: 58, expect: .awayFrom(page.shade, 60),
        what: "the system's side controls drawn: an icon or the search glyph somewhere down to 96%", judged: true,
        runTo: 96, run: .someAwayFrom(page.shade, 60)
    )]
    if screen == "myschool" && variant == "pick" {
        return drawn + duoPickPoints(first: false)
    }
    if screen == "myschool" && variant == "pick-first" {
        return duoPickPoints(first: true)
    }
    if screen == "myschool" && variant == "why" {
        return duoWhyPoints()
    }
    if screen == "map" && variant == "saved" {
        return drawn + duoSavedPoints()
    }
    if screen == "map" && variant.isEmpty {
        // The whole country, with no school picked: the map's ground, not the page's.
        let isDark = page.shade.hex == Wanted.pageDark.hex
        let ground = isDark ? Wanted.mapGroundDark : Wanted.mapBgLight
        return [
            NamedPoint(x: 90, y: 58, expect: .awayFrom(ground, 60), what: "the system's side controls drawn over the map: something somewhere down to 96%", judged: true,
                       runTo: 96, run: .someAwayFrom(ground, 60)),
            NamedPoint(x: 90, y: 40, expect: .near(ground, 16), what: "the map's ground under the side column " + ground.hex, judged: false),
        ]
    }
    if screen == "settings" && variant == "page" {
        return duoPagePoints()
    }
    if screen == "callit" && variant == "picked" {
        return drawn + duoCallItPoints()
    }
    if screen == "myschool" {
        let points = duoMySchoolPoints(look: page.shade.hex == Wanted.pageDark.hex, variant: variant, page: page.shade)
        return points.isEmpty ? [] : drawn + points
    }
    // Call it is pictured there with no school picked: Shell/NoSchoolTab.swift, in the middle.
    let noSchool = screen == "callit" && variant.isEmpty
    if noSchool {
        drawn += duoNoSchoolPoints(page.shade)
    } else if screen != "search" {
        drawn.append(NamedPoint(
            x: 4, y: 4, expect: .awayFrom(page.shade, 60),
            what: "the page title drawn: ink somewhere across to x 40%", judged: true,
            runTo: 4, run: .someAwayFrom(page.shade, 60), runAcrossTo: 40
        ))
    }
    var points = [
        // On Settings between the tiles' labels and the page's last lines.
        NamedPoint(x: 40, y: noSchool ? 75 : (screen == "settings" ? 53 : 60), expect: .near(page.shade, 8), what: page.name + ", the content left of the side controls", judged: true),
        NamedPoint(x: 25, y: 94, expect: .near(page.shade, 8), what: "no tab bar along the bottom: " + page.name, judged: tabScreen),
        NamedPoint(x: 90, y: 66, expect: .awayFrom(page.shade, 3), what: "the side tab platter's glass, at least 3 from the page", judged: false),
    ]
    if screen == "settings" {
        points.append(NamedPoint(
            x: 10, y: 31, expect: .awayFrom(page.shade, 60),
            what: "the Outside screen row: ink somewhere down to 50%", judged: true,
            runTo: 50, run: .someAwayFrom(page.shade, 60)
        ))
        let underChosen = variant == "under" || variant == "chose-under" || variant == "kept"
        let ringed = NamedPoint(
            x: underChosen ? 41 : 2, y: 42, expect: .awayFrom(page.shade, 60),
            what: (underChosen ? "Under the controls" : "Beside the map") + " chosen: its tile's ring", judged: true,
            runTo: 42, run: .someAwayFrom(page.shade, 60), runAcrossTo: underChosen ? 42 : 4
        )
        let plain = NamedPoint(
            x: underChosen ? 2 : 41, y: 42, expect: .near(page.shade, 12),
            what: (underChosen ? "Beside the map" : "Under the controls") + " not chosen: no ring, the page", judged: true,
            runTo: 42, run: .allNear(page.shade, 12), runAcrossTo: underChosen ? 4 : 42
        )
        points += [ringed, plain]
    }
    return drawn + points
}

/// The points of a map picture, <look>-map or <look>-map-<more> (M3, from step 1b): see the list at the top.
func mapPoints(for picture: String, page: Shade) -> [NamedPoint] {
    var points: [NamedPoint] = []
    for tab in tabs {
        if tab.screen == "myschool" {
            let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the page, over the map"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(page, 12), what: what, judged: false))
        } else {
            let what = "the bar's glass over " + tab.screen + ", within 10 of the page, over the map"
            points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(page, 10), what: what, judged: false))
        }
    }
    if picture == "dark-map-national-quiet" {
        let ground = Wanted.mapGroundDark
        // The ground points of M3 2.5 (the spec's probe-points-r5.out): at the site's home
        // view for 402 x 874 with 62 on top and 83 below (lon -95.858, lat 36.7941046, zoom
        // 2.2911058), the camera at the window's middle.
        // (91%, 52%) = 365.8, 454.5 pt: the Atlantic at lon -72.18, lat 34.757, 26 pt from the
        // nearest drawn line: dark.json `background`, #000000.
        points.append(NamedPoint(x: 91, y: 52, expect: .near(ground, 0), what: "the map's ground, the Atlantic: the dark style's background " + ground.hex + " exact", judged: placesMeasuredHere))
        // (46%, 48%) = 184.9, 419.5 pt: inside Kansas at lon -98.168, lat 38.778, 11 pt from
        // the nearest drawn line: the land, which is the background (us-land hidden), #000000.
        points.append(NamedPoint(x: 46, y: 48, expect: .near(ground, 0), what: "the map's ground, inside Kansas: the dark style's land, its background " + ground.hex + " exact", judged: placesMeasuredHere))
    }
    let says = picture.split(separator: "-").dropFirst(2).first.map { String($0) } ?? ""
    if ["", "offline", "updated", "unreached"].contains(says) {
        // The map with no school picked, and with nothing on it: the Atlantic of the points above, the map's
        // ground in either look, where the page would be.
        let isDark = page.hex == Wanted.pageDark.hex
        let ground = isDark ? Wanted.mapGroundDark : Wanted.mapBgLight
        points.append(NamedPoint(x: 91, y: 52, expect: .near(ground, 8), what: "the map's ground, the Atlantic " + ground.hex, judged: placesMeasuredHere))
    }
    if picture == "light-map-lights" || picture == "dark-map-lights" {
        // The live map (R36; Tour/TourMap.swift): the chosen school of the fixture
        // tour-map-lights stands at lon -84.3076, lat 41.654144, which the home view above puts at
        // (70%, 45%) = 281.4, 393.3 pt: the core of its marker, which goes with the map, in the
        // closed color of the look (Tokens.swift `closed`).
        let closed = picture == "light-map-lights" ? Wanted.markerLight : Wanted.markerDark
        points.append(NamedPoint(x: 70, y: 45, expect: .near(closed, 12), what: "the chosen school's marker, its core in the closed color " + closed.hex, judged: placesMeasuredHere))
    }
    if picture == "light-map-lights" || picture == "light-map-chance" {
        // By day the lights are water, and these are its colors at those places as the app's own shader has them for the fixture's
        // schools (drawn on Linux, the same as on the Mac to 1). Round the deep ones, two pixels every way, the water changes by 3 at
        // most; the pale one is a small drop's middle, where it changes by 5 a pixel. No line of the map is there.
        let water = picture == "light-map-lights" ? [(x: 78, y: 50, color: Wanted.waterClosed, what: "the water in the thick of a group of closed schools, ")]
            : [(x: 67, y: 44, color: Wanted.waterHighChance, what: "the water where the chance is high, "), (x: 82, y: 45, color: Wanted.waterLowChance, what: "the water where it is low, ")]
        for place in water {
            points.append(NamedPoint(x: place.x, y: place.y, expect: .near(place.color, 8), what: place.what + place.color.hex, judged: placesMeasuredHere))
        }
        points.append(NamedPoint(x: 60, y: 47, expect: .near(Wanted.mapLandLight, 2), what: "dry land between two groups " + Wanted.mapLandLight.hex, judged: placesMeasuredHere))
    }
    if picture == "light-map-dots" || picture == "dark-map-dots" {
        // Colorado lies from x 27% to 39% and y 46% to 50% in the home view above, and the box in Texas from Dallas to
        // the coast's cities. Of the made-up schools of tools/make-tour-schools.mjs 637 are in the one and 1,296 in the
        // other (SchoolDotsTests), and no light and no line of the map: with a dot for each,
        // at least 690 and 1,455 pixels there are 30 or more from the land. The site draws none so far out (dots.ts).
        let ground = picture == "light-map-dots" ? Wanted.mapBgLight : Wanted.mapGroundDark
        let land = picture == "light-map-dots" ? Wanted.mapLandLight : Wanted.mapGroundDark
        points.append(NamedPoint(x: 28, y: 46, expect: .near(land, 2), what: "no school of Colorado is a dot: the land " + land.hex + " in all of the box to x 38%, 49%", judged: placesMeasuredHere,
                                 runTo: 49, run: .allNear(land, 2), runAcrossTo: 38))
        points.append(NamedPoint(x: 42, y: 54, expect: .near(land, 2), what: "no school of Texas is a dot: the land " + land.hex + " in all of the box to x 51%, 57%", judged: placesMeasuredHere,
                                 runTo: 57, run: .allNear(land, 2), runAcrossTo: 51))
        points.append(NamedPoint(x: 91, y: 52, expect: .near(ground, 8), what: "the Atlantic: the map's ground " + ground.hex, judged: placesMeasuredHere))
    }
    if picture == "dark-map-archive" {
        // The archive's own school in the middle of the free part, at 201, 426.5 pt, 2.4 in radius at zoom 10.
        let dot = Shade(red: 0xf5, green: 0xf5, blue: 0xf5)
        points.append(NamedPoint(x: 50, y: 49, expect: .near(dot, 8), what: "a school of the archive, its dot " + dot.hex, judged: placesMeasuredHere))
        points.append(NamedPoint(x: 62, y: 49, expect: .near(Wanted.mapGroundDark, 0), what: "no school there: the map's ground, exact", judged: placesMeasuredHere))
    }
    if picture == "light-map-card" {
        // A tapped school's card (lead R37; Map/MapCardView.swift, SnowlightCore's MapCardPlace): its
        // foot stands 12 pt over the tab bar's top, at 779 of 874, and its first button is 44 high
        // and 16 in from the card's edges, so from 719 to 763 and from 32 across: at (9%, 85%) =
        // 36.2, 742.9 pt, before its words, it is `solid`, so the two buttons stand side by side. And the ring round the school's light, in
        // ink, 7.3 pt from its middle at 255.6, 392.5: across y 45% (393.3) from x 61% to 63%.
        points.append(NamedPoint(x: 9, y: 85, expect: .near(Wanted.solidLight, 8), what: "the card's first button, solid " + Wanted.solidLight.hex, judged: placesMeasuredHere))
        points.append(NamedPoint(x: 61, y: 45, expect: .awayFrom(Wanted.mapBgLight, 150), what: "the ring round the tapped school's light: ink somewhere across to x 63%", judged: placesMeasuredHere,
                                 runTo: 45, run: .someAwayFrom(Wanted.mapBgLight, 150), runAcrossTo: 63))
    }
    if picture == "dark-map-state" {
        let ground = Wanted.mapGroundDark
        // M3 2.3: (62%, 55%) = 249.2, 480.7 pt, about 40 pt left of Wichita's point and clear of
        // its name, inside Kansas at the "state" camera: the land, which is the dark style's
        // background (us-land hidden), #000000.
        points.append(NamedPoint(x: 62, y: 55, expect: .near(ground, 0), what: "the map's ground beside Wichita's name: the dark style's land, its background " + ground.hex + " exact", judged: placesMeasuredHere))
    }
    return points
}

/// The points of My School's panel at its list of saved schools (<look>-map-saved), worked out from
/// State/MapSheetPlace.swift on the iPhone 17 Pro: three schools and "Add a school", so its top at 461 of
/// 874, its four rows 62 high from 528 to 776, all over the tab bar at 791:
///   - the sheet at 97%, 86% (389.9, 751.6 pt, right of the last row's words): `sheet` within 8;
///   - the grabber at 50%, 54% (201.0, 472.0 pt; it is 183 to 219 by 468 to 473): `grab` within 16;
///   - each row's words: across from x 5% to 50%, ink at the middle of its name (y 63%, 70% and 77%), and of
///     "Add a school" (85%), which stood half under the tab bar in version 4's first pictures;
///   - the first two rows' shapes, in the box from 5%, 64% to 7%, 66%, and 71% to 73%: something drawn;
///   - no row under the bar: its glass over the symbols, right of Call it's, in the box from 47%, 91% to
///     55%, 92% (188.9 to 221.1 across, 795.3 to 804.1 down), `sheet` within 14 all over. The bar itself is
///     within 10 of it there; with "Add a school" under it, whose words iOS showed upside down in it, the
///     box had shades 22 away by day and 49 at night;
///   - the storm's lights, down x 70% from y 25% to 28%: the country stands 165 pt higher than with no
///     sheet, so the chosen school's dot is at 281.4, 228.4.
func savedPoints(look dark: Bool) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let grab = dark ? Wanted.grabDark : Wanted.grabLight
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    var points = [
        NamedPoint(x: 97, y: 86, expect: .near(sheet, 8), what: "the sheet beside the last row, over the tab bar, sheet " + sheet.hex, judged: placesMeasuredHere),
        NamedPoint(x: 50, y: 54, expect: .near(grab, 16), what: "the sheet's grabber, grab " + grab.hex, judged: placesMeasuredHere),
        NamedPoint(x: 70, y: 25, expect: .awayFrom(ground, 60), what: "the lights over the sheet: something of them somewhere down to y 28%", judged: placesMeasuredHere,
                   runTo: 28, run: .someAwayFrom(ground, 60)),
        NamedPoint(x: 47, y: 91, expect: .near(sheet, 14), what: "no row shows through the tab bar: its glass, within 14 of the sheet, in the box to 55%, 92%", judged: placesMeasuredHere,
                   runTo: 92, run: .allNear(sheet, 14), runAcrossTo: 55),
    ]
    for (y, name) in [(63, "first school's name"), (70, "second school's name"), (77, "third school's name"), (85, "last row's words, Add a school")] {
        points.append(NamedPoint(x: 5, y: y, expect: .awayFrom(sheet, 60), what: "the " + name + ": ink somewhere across to x 50%", judged: placesMeasuredHere,
                                 runTo: y, run: .someAwayFrom(sheet, 60), runAcrossTo: 50))
    }
    for (y, name) in [(64, "first"), (71, "second")] {
        points.append(NamedPoint(x: 5, y: y, expect: .awayFrom(sheet, 60), what: "the " + name + " school's status shape: drawn somewhere in the box to 7%, " + String(y + 2) + "%",
                                 judged: placesMeasuredHere, runTo: y + 2, run: .someAwayFrom(sheet, 60), runAcrossTo: 7))
    }
    return points
}

/// Search with nothing typed and schools saved (<look>-search-saved): the page beside its rows, and its rows
/// down past the picture's middle, where the plain page has nothing. Where each stands is the system's, whose
/// bar the page starts under, so each is looked for in a wide box:
///   - the page down x 97% (390 pt, right of the rows, which end at 382) from y 20% to 80%;
///   - the page's words: ink somewhere from x 5% to 50% in each fifth of the way from y 12% to 72%.
func searchSavedPoints(page: Shade) -> [NamedPoint] {
    var points = [
        NamedPoint(x: 97, y: 20, expect: .near(page, 8), what: "the page beside the rows, down to y 80%", judged: placesMeasuredHere,
                   runTo: 80, run: .allNear(page, 8)),
    ]
    for (from, end) in [(12, 24), (24, 36), (36, 48), (48, 60), (60, 72)] {
        points.append(NamedPoint(x: 5, y: from, expect: .awayFrom(page, 60), what: "the schools' rows: ink somewhere in the box to 50%, " + String(end) + "%",
                                 judged: placesMeasuredHere, runTo: end, run: .someAwayFrom(page, 60), runAcrossTo: 50))
    }
    return points
}

/// The same in the panel of the open iPhone Duo's room (light-search-open-saved; the room as countryPoints has
/// it): the bare map beside the panel and the pill's words over it, as with schools found; and in the panel ink
/// somewhere from x 3% to 20% in each box from y 38% to 58%, down to the last of the schools.
func searchOpenPoints() -> [NamedPoint] {
    let ground = Wanted.mapBgLight
    var points = [
        NamedPoint(x: 47, y: 56, expect: .near(ground, 8), what: "the map beside the panel, mapBg " + ground.hex, judged: placesMeasuredHere),
        NamedPoint(x: 60, y: 35, expect: .awayFrom(ground, 60), what: "the pill's words over the map: ink somewhere in the box to 74%, 36%",
                   judged: placesMeasuredHere, runTo: 36, run: .someAwayFrom(ground, 60), runAcrossTo: 74),
    ]
    for (from, end) in [(38, 42), (42, 46), (46, 50), (50, 54), (54, 58)] {
        points.append(NamedPoint(x: 3, y: from, expect: .awayFrom(ground, 60), what: "the schools in the panel: ink somewhere in the box to 20%, " + String(end) + "%",
                                 judged: placesMeasuredHere, runTo: end, run: .someAwayFrom(ground, 60), runAcrossTo: 20))
    }
    return points
}

/// The points of the page of any school in the system's sheet, over Settings (light-school-page,
/// dark-school-page-chance). iOS stands that sheet's top edge at 62, where the safe area starts (iOS app run
/// 51257986225), and the page's top row is 22 under it, 36 high, its middle at 102:
///   - the sheet down x 98% (394 pt, outside the column) from y 20% to 90%: `sheet` within 8 all the way;
///   - in that one row, across y 12% (104.9 pt): the district line, some ink from x 5% to 50%; the share
///     button at 76% (305.5 pt, 14 left of its middle at 319) and Close at 87% (349.7, its middle at 364):
///     `fill` within 8, inside each round and clear of its drawing. In version 4's first pictures that row
///     was empty and the two stood one under the other;
///   - the school's name in the box from 5%, 16% to 50%, 17% (139.8 to 148.6 pt), and the day's big word or
///     number from 24% to 25% (209.8 to 218.5).
func schoolPagePoints(look dark: Bool) -> [NamedPoint] {
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let fill = dark ? Wanted.fillDark : Wanted.fillLight
    return [
        NamedPoint(x: 98, y: 20, expect: .near(sheet, 8), what: "the page's ground down to y 90%, sheet " + sheet.hex, judged: placesMeasuredHere,
                   runTo: 90, run: .allNear(sheet, 8)),
        NamedPoint(x: 5, y: 12, expect: .awayFrom(sheet, 60), what: "the district line in the top row: ink somewhere across to x 50%", judged: placesMeasuredHere,
                   runTo: 12, run: .someAwayFrom(sheet, 60), runAcrossTo: 50),
        NamedPoint(x: 76, y: 12, expect: .near(fill, 8), what: "the share button beside Close, fill " + fill.hex, judged: placesMeasuredHere),
        NamedPoint(x: 87, y: 12, expect: .near(fill, 8), what: "Close at the row's end, fill " + fill.hex, judged: placesMeasuredHere),
        NamedPoint(x: 5, y: 16, expect: .awayFrom(sheet, 60), what: "the school's name: ink somewhere in the box to 50%, 17%", judged: placesMeasuredHere,
                   runTo: 17, run: .someAwayFrom(sheet, 60), runAcrossTo: 50),
        NamedPoint(x: 5, y: 24, expect: .awayFrom(sheet, 60), what: "the day's big word or number: ink somewhere in the box to 50%, 25%", judged: placesMeasuredHere,
                   runTo: 25, run: .someAwayFrom(sheet, 60), runAcrossTo: 50),
    ]
}

/// A box of a picture, in points from the window's top leading corner, whose farthest shade
/// from a color must be at least so far from it in some channel (M3 2.5): something is drawn
/// in the box; or, with `most`, no farther than that: nothing is, or nothing so strong.
struct ShadeBox {
    let what: String
    let top: Double
    let bottom: Double
    let left: Double
    let right: Double
    let from: Shade
    var least: Int = 0
    var most: Int? = nil
    var judged: Bool = true

    func holds(for seen: Shade) -> Bool {
        let distance = seen.distance(to: from)
        if let limit = most {
            return distance <= limit
        }
        return distance >= least
    }
}

/// The boxes at the foot of Settings, whose last lines follow its last section, so they stand as low as that is: how much
/// lower than on the plain page, worked out from iOS app run 52082408411's pictures, where the lines' first ink was 37
/// under the ink of the last section's labels on the page that is longer than the screen (-install):
///   - the ring round the mark, left of it: the drawing's half point in `line`, 25 from the dark page, where
///     the mark's own night sky is 9 from it;
///   - the two links, no stronger than `ink2`, which is 164 from the page in light and 157 in dark; the name's
///     `ink` is 242 and 225;
///   - on -install, the bell before the button's words, which start 34 in, and the end of the line over it:
///     its second line starts with the date, so it reaches past 120, where the time alone ended at 80.
func settingsFootBoxes(for picture: String) -> [ShadeBox] {
    guard let page = pageShade(for: picture)?.shade else {
        return []
    }
    let isLong = picture == "light-settings-install"
    let lower: Double
    switch picture {
    case "light-settings-install":
        lower = 294
    case "light-settings-saved", "light-settings-picture":
        lower = 196
    case "light-settings-forced-row":
        lower = 141.5
    case "light-settings-first":
        lower = 53
    default:
        lower = 0
    }
    var boxes = [
        ShadeBox(what: "the ring round the app's mark, at least 16 from the page", top: 434 + lower, bottom: 448 + lower, left: 19, right: 20, from: page, least: 16),
        ShadeBox(what: "the last row's links, no stronger than ink2: at most 170 from the page", top: 445 + lower, bottom: 460 + lower, left: 66, right: 330, from: page, most: 170),
    ]
    if isLong {
        boxes += [
            ShadeBox(what: "the bell before the button's words, at least 60 from the page", top: 654, bottom: 678, left: 20, right: 42, from: page, least: 60),
            ShadeBox(what: "between the bell and the words: the page", top: 654, bottom: 678, left: 43, right: 53, from: page, most: 8),
            ShadeBox(what: "the line's second line, longer than its time alone: at least 60 from the page", top: 626, bottom: 636, left: 120, right: 180, from: page, least: 60),
        ]
    }
    return boxes
}

/// The boxes of a picture: the national outline's on dark-map-national-quiet (M3 2.5) and, with a state's line, on
/// light-map-dots and dark-map-dots, those at the foot of
/// Settings, and two of Pick's panel in the open Duo's room (`openPoints` says how the room is drawn).
func shadeBoxes(for picture: String) -> [ShadeBox] {
    let parts = picture.split(separator: "-").map { String($0) }
    if parts.count > 1 && parts[1] == "settings" && !isLargest(picture) && picture != "light-settings-rename" {
        return settingsFootBoxes(for: picture)
    }
    if picture == "light-myschool-open-first" || picture == "light-myschool-open-pick" {
        // The upper part of the title's letters, whose ink starts at 312 pt and ends at 322: in full ink, 217
        // from the map. iOS had faded them there, to 139 at the most, for the empty bar of the stack Pick is in.
        var boxes = [
            ShadeBox(what: "the top of the title's letters in full ink: at least 190 from the map", top: 312.7, bottom: 315.4, left: 6, right: 70, from: Wanted.mapBgLight, least: 190),
        ]
        if picture == "light-myschool-open-first" {
            // The foot of "Use my location", the last thing in the short panel: its row ends at 384 pt.
            boxes.append(ShadeBox(what: "no line under Use my location with nothing below it: the panel's glass within 5", top: 382.7, bottom: 385.4, left: 20, right: 150, from: Wanted.panelGlassLight, most: 5))
        }
        return boxes
    }
    if picture == "dark-map-national-quiet" {
        // The spec's probe-coast-r6.out, from the bundled land-simple line at the same home
        // view: 178, 522 pt (44.3%, 59.7%), on the national outline on the Rio Grande at lon
        // -99.162, lat 26.419, 0.4 pt from the line's center; 45.2 pt from the nearest state
        // line; one stretch of the outline within 12 pt and no other land line. The box is
        // the 8 x 8 pt round it. Traced to dark.json `us-outline-simple`: #8f8f8f, 0.6 pt (the
        // site's hairline on a 3x screen, web/index.html's min-resolution 2.5dppx rule, read by
        // export-style.mjs pageHairline), opacity 1 below zoom 5.5, drawing only the
        // land-simple features.
        return [ShadeBox(what: "the national outline on the Rio Grande (us-outline-simple #8f8f8f, 0.6 pt): its farthest shade at least 24 from " + Wanted.mapGroundDark.hex, top: 518, bottom: 526, left: 174, right: 182, from: Wanted.mapGroundDark, least: 24)]
    }
    if picture == "light-map-dots" || picture == "dark-map-dots" {
        // The same box of the nation's outline, and one of the line between Colorado and Kansas, at 157.7 pt: in the
        // pictures of the quiet day before the map had dots, 134 and 68 from the land by day, 143 and 77 at night.
        let land = picture == "light-map-dots" ? Wanted.mapLandLight : Wanted.mapGroundDark
        return [
            ShadeBox(what: "the nation's outline on the Rio Grande (us-outline-simple): its farthest shade at least 24 from the land", top: 518, bottom: 526, left: 174, right: 182, from: land, least: 24),
            ShadeBox(what: "Colorado's line with Kansas (us-states-simple): its farthest shade at least 24 from the land", top: 416, bottom: 424, left: 154, right: 162, from: land, least: 24),
        ]
    }
    return []
}

/// The points of Pick your school's pictures (lane PICK, R36), in their look, worked out from
/// approved draft 3's places on the iPhone 17 Pro (402 x 874 pt; the sheet's top at 302, the
/// rows from 547, each 58 high, Continue 778 to 834):
///   - the map's ground at 90%, 23% (361.8, 201.0 pt): `mapBg` within 8;
///   - the sheet right of its title at 97%, 40% (389.9, 349.6 pt): `sheet` within 8 (at night
///     the panel's gradient is still in it there);
///   - the picked row's ground at 3%, 66% (12.1, 576.8 pt, left of the column): `fill` within 8;
///   - Continue at 15%, 92% (60.3, 804.1 pt, left of its word): `solid` within 8.
/// With nothing typed (<look>-pick-first) the same two, and:
///   - no row: `sheet` within 8 at 3%, 66%, and all down x 50% from y 58% to 85% (506.9 to 742.9 pt,
///     between "Use my location" and Continue);
///   - Continue waits, grey on grey (Pick/PickScreen.swift): at its own point `fill2` within 8, so it
///     is there and at least 60 from `solid`, so it is not ready; and its word can be read, `ink3`
///     somewhere in the box x 42% to 58%, y 91% to 93%: paled as a whole, the word had been 1.1:1 on its ground.
/// With a town typed (light-pick-town), whose first school, the one picked, has a name of two lines, all of the
/// first four, and:
///   - no count at the right of "Results", where light-pick has "4 schools" from 525 to 537: `sheet` within 8
///     all over the box x 70% to 95%, y 60% to 61% (524 to 533 pt);
///   - the picked row is a line higher: 73, down to 620, where a row of one line ends at 605. So at 4%, 69%
///     (16.1, 603.1 pt) its `fill` within 8, where the round corner of the lower row leaves the sheet; and the
///     town under the second line, ink in the box x 5% to 25%, y 69% to 70%, where the lower row has none.
func pickPoints(look dark: Bool, first: Bool, town: Bool) -> [NamedPoint] {
    let pick = { (light: Shade, darkShade: Shade) -> Shade in dark ? darkShade : light }
    let mapBg = pick(Wanted.mapBgLight, Wanted.mapBgDark)
    let sheet = pick(Wanted.sheetLight, Wanted.sheetDark)
    let fill = pick(Wanted.fillLight, Wanted.fillDark)
    let solid = pick(Wanted.solidLight, Wanted.solidDark)
    let grounds = [
        NamedPoint(x: 90, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere),
        NamedPoint(x: 97, y: 40, expect: .near(sheet, 8), what: "the sheet right of its title, sheet " + sheet.hex, judged: placesMeasuredHere),
    ]
    if first {
        let waiting = pick(Wanted.fill2Light, Wanted.fill2Dark)
        return grounds + [
            NamedPoint(x: 3, y: 66, expect: .near(sheet, 8), what: "no row picked: the sheet " + sheet.hex, judged: placesMeasuredHere),
            NamedPoint(x: 50, y: 58, expect: .near(sheet, 8), what: "nothing listed: the sheet all the way down to 85%", judged: placesMeasuredHere,
                       runTo: 85, run: .allNear(sheet, 8)),
            NamedPoint(x: 15, y: 92, expect: .awayFrom(sheet, 20), what: "Continue drawn: at least 20 from the sheet", judged: placesMeasuredHere),
            NamedPoint(x: 15, y: 92, expect: .awayFrom(solid, 60), what: "Continue waiting: at least 60 from solid " + solid.hex, judged: placesMeasuredHere),
            NamedPoint(x: 15, y: 92, expect: .near(waiting, 8), what: "Continue's capsule while it waits, fill2 " + waiting.hex, judged: placesMeasuredHere),
            NamedPoint(x: 42, y: 91, expect: .awayFrom(waiting, 60), what: "Continue's word while it waits: ink somewhere in the box to 58%, 93%", judged: placesMeasuredHere,
                       runTo: 93, run: .someAwayFrom(waiting, 60), runAcrossTo: 58),
        ]
    }
    let picked = grounds + [
        NamedPoint(x: 3, y: 66, expect: .near(fill, 8), what: "the picked row's ground, fill " + fill.hex, judged: placesMeasuredHere),
        NamedPoint(x: 15, y: 92, expect: .near(solid, 8), what: "Continue, solid " + solid.hex, judged: placesMeasuredHere),
    ]
    if town {
        return picked + [
            NamedPoint(x: 70, y: 60, expect: .near(sheet, 8), what: "no count beside Results: the sheet all over the box to 95%, 61%", judged: placesMeasuredHere,
                       runTo: 61, run: .allNear(sheet, 8), runAcrossTo: 95),
            NamedPoint(x: 4, y: 69, expect: .near(fill, 8), what: "the picked row, higher for its name's second line: fill " + fill.hex, judged: placesMeasuredHere),
            NamedPoint(x: 5, y: 69, expect: .awayFrom(sheet, 60), what: "the town under that second line: ink somewhere in the box to 25%, 70%", judged: placesMeasuredHere,
                       runTo: 70, run: .someAwayFrom(sheet, 60), runAcrossTo: 25),
        ]
    }
    return picked
}

/// The points of the open iPhone Duo's layout, <look>-myschool-open-<fixture>: the open Duo's room,
/// 951 x 669 pt, drawn at 402 / 951 in the middle of the iPhone 17 Pro's 402 x 874 screen
/// (Tour/TourOpen.swift), so a point x, y of the room is at 0.4227 x, 295.6 + 0.4227 y. Judged: two
/// runs showed the room given as it is asked for (iOS app runs 50995571770 and 51103686792), but
/// that the iPhone's own bars stood at its foot, where the open Duo has none. The room now has none
/// either (Tour/TourOpen.swift), so what is asked for at the foot is what the Duo has there:
///   - the school's marker at 71%, 50% (675, 334.5 of the room; the marker's middle at 679.5,
///     334.5): its core within 12;
///   - the map's ground at 60%, 45% (571, 231), beside the panel, and at 21%, 65% (200, 645), under
///     its foot: `mapBg` within 8;
///   - the day's big word or the number in the panel: across y 38% (86 of the room), some point
///     from x 2% to 25% at least 60 from the ground;
///   - on -open-others, the other saved schools under the day (lead R39): their heading in the box from x 3% to
///     25%, y 49% to 50% (314 to 334 of the room), and the two names, 51% to 52% (355 to 376) and 54% to
///     55% (417 to 438), each as far under the panel's top as on the iPhone's page;
///   - on -open-closed-next, whose panel is as high as the room lets it be, so that no map is under its foot:
///     the strip's marks (467 to 492 of the room), in the box from x 3% to 25% at y 57%.
func openPoints(look dark: Bool, chance: Bool, others: Bool, whole: Bool) -> [NamedPoint] {
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    let closed = dark ? Wanted.markerDark : Wanted.markerLight
    let core = chance ? (dark ? Wanted.chanceCoreDark : Wanted.chanceCoreLight) : closed
    var points = [
        NamedPoint(x: 71, y: 50, expect: .near(core, 12), what: "the school's marker in the middle of the free map, " + core.hex, judged: placesMeasuredHere),
        NamedPoint(x: 60, y: 45, expect: .near(ground, 8), what: "the map beside the panel, mapBg " + ground.hex, judged: placesMeasuredHere),
        NamedPoint(x: 21, y: 65, expect: .near(ground, 8), what: "the map under the panel's foot, mapBg " + ground.hex, judged: placesMeasuredHere && !whole),
        NamedPoint(x: 2, y: 38, expect: .awayFrom(ground, 60), what: "the panel's words: ink somewhere across to x 25%", judged: placesMeasuredHere,
                   runTo: 38, run: .someAwayFrom(ground, 60), runAcrossTo: 25),
    ]
    if whole {
        points.append(NamedPoint(x: 3, y: 57, expect: .awayFrom(ground, 60), what: "the marks of the school year's strip in the panel: ink somewhere across to x 25%", judged: placesMeasuredHere,
                                 runTo: 57, run: .someAwayFrom(ground, 60), runAcrossTo: 25))
    }
    if others {
        for (y, name) in [(49, "heading of the other saved schools"), (51, "first of them"), (54, "second of them")] {
            points.append(NamedPoint(x: 3, y: y, expect: .awayFrom(ground, 60), what: "the " + name + " in the panel: ink somewhere in the box to 25%, " + String(y + 1) + "%", judged: placesMeasuredHere,
                                     runTo: y + 1, run: .someAwayFrom(ground, 60), runAcrossTo: 25))
        }
    }
    return points
}

/// The points of the whole country behind a panel in the same room (Pick/CountryMap.swift):
/// light-myschool-open-pick, light-myschool-open-town and dark-search-open-found, worked out from
/// State/CountryPlace.swift; and light-myschool-open-first, Pick as the app first opens, whose country
/// takes the width under the short panel, so a line of it is looked for there, where the others have the
/// bare map. On Search the room's foot holds an iPhone's own tab bar, so the country stands a little higher
/// than on a Duo, and what depends on it is looked for down a run. Judged, as the others of this room:
///   - the map's ground at 47%, 56% (447, 459 of the room), off the country's south-west coast: 91 under
///     its line on Pick, and on Search over the key at either place that can have. That bar is 83 high
///     until the tour has made its room, 64 in it; where the map view is made late, the country is laid out
///     over the higher one alone and stays 19 up, the key's top at 525, not 544 (iOS app run 51689163344,
///     where the point, then at 60%, was on the key). Which of the two it was tools/tour.sh reads from the
///     app's own line (check_country), and it fails on any other;
///   - the first line over the map, in the box from 60%, 35% to 74%, 36% (24 to 45 of the room): on
///     Pick the wordmark, on Search the pill's words;
///   - down x 68% (648) from y 43% to 52%: the school found (339.9 of the room with no bar): on Pick
///     its marker with the stem and the name over it, on Search its pin;
///   - the panel's words, across from x 3% to 15%: on Pick its title (y 36%: 45 of the room), on
///     Search the results' heading (39%: 107);
///   - on Pick as it first opens, down x 21% (200) from y 47% to 58% (272 to 500 of the room): the
///     country's lines under the panel;
///   - on Pick, in the box from 75%, 65% to 89%, 66% (713 to 846, 645 to 666 of the room): some ink of the map's
///     credit, which is 651 to 667 down and ends at 851. On Search the room's foot is higher, so it is not read;
///   - on Pick with a town typed: no count at the right of "Results", where -open-pick has "4 schools" from
///     393 to 398 pt (the panel's glass within 12 all over the box x 30% to 41%, y 45% to 46%); the town under
///     the second line of the picked name, across y 49% (428.3 pt) from x 3% to 15%, between two rows where
///     that name has one; rows down to the panel's own foot, 661 of the room (575 pt): ink in the box x 3% to
///     20%, y 62% to 65%, where -open-pick has the map; and the picked school's name over the map, 252 down
///     and some 390 wide up to 851 across: ink across y 46% from x 55% to 65%, darker than any line of the map.
func countryPoints(look dark: Bool, pick: Bool, first: Bool, town: Bool) -> [NamedPoint] {
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    let credit = NamedPoint(x: 75, y: 65, expect: .awayFrom(ground, 60), what: "the map's credit under the key: ink somewhere in the box to 89%, 66%",
                            judged: placesMeasuredHere, runTo: 66, run: .someAwayFrom(ground, 60), runAcrossTo: 89)
    if first {
        return [
            NamedPoint(x: 21, y: 47, expect: .awayFrom(ground, 40), what: "the country under the short panel: a line of it somewhere down to y 58%", judged: placesMeasuredHere,
                       runTo: 58, run: .someAwayFrom(ground, 40)),
            NamedPoint(x: 60, y: 35, expect: .awayFrom(ground, 60), what: "the wordmark over the map: ink somewhere in the box to 74%, 36%",
                       judged: placesMeasuredHere, runTo: 36, run: .someAwayFrom(ground, 60), runAcrossTo: 74),
            NamedPoint(x: 3, y: 36, expect: .awayFrom(ground, 60), what: "the panel's words: ink somewhere across to x 15%", judged: placesMeasuredHere,
                       runTo: 36, run: .someAwayFrom(ground, 60), runAcrossTo: 15),
            credit,
        ]
    }
    var points = [
        NamedPoint(x: 47, y: 56, expect: .near(ground, 8), what: "the map beside the panel, mapBg " + ground.hex, judged: placesMeasuredHere),
        NamedPoint(x: 60, y: 35, expect: .awayFrom(ground, 60), what: (pick ? "the wordmark" : "the pill's words") + " over the map: ink somewhere in the box to 74%, 36%",
                   judged: placesMeasuredHere, runTo: 36, run: .someAwayFrom(ground, 60), runAcrossTo: 74),
        NamedPoint(x: 68, y: 43, expect: .awayFrom(ground, 60), what: "the school found on the map: ink somewhere down to y 52%", judged: placesMeasuredHere,
                   runTo: 52, run: .someAwayFrom(ground, 60)),
        NamedPoint(x: 3, y: pick ? 36 : 39, expect: .awayFrom(ground, 60), what: "the panel's words: ink somewhere across to x 15%", judged: placesMeasuredHere,
                   runTo: pick ? 36 : 39, run: .someAwayFrom(ground, 60), runAcrossTo: 15),
    ]
    if pick {
        points.append(credit)
    }
    if town {
        let glass = Wanted.panelGlassLight
        return points + [
            NamedPoint(x: 30, y: 45, expect: .near(glass, 12), what: "no count beside Results: the panel's glass all over the box to 41%, 46%", judged: placesMeasuredHere,
                       runTo: 46, run: .allNear(glass, 12), runAcrossTo: 41),
            NamedPoint(x: 3, y: 49, expect: .awayFrom(glass, 60), what: "the town under the second line of the picked name: ink somewhere across to x 15%", judged: placesMeasuredHere,
                       runTo: 49, run: .someAwayFrom(glass, 60), runAcrossTo: 15),
            NamedPoint(x: 3, y: 62, expect: .awayFrom(glass, 60), what: "rows down to the panel's foot: ink somewhere in the box to 20%, 65%", judged: placesMeasuredHere,
                       runTo: 65, run: .someAwayFrom(glass, 60), runAcrossTo: 20),
            NamedPoint(x: 55, y: 46, expect: .awayFrom(ground, 150), what: "the picked school's long name over the map: ink somewhere across to x 65%", judged: placesMeasuredHere,
                       runTo: 46, run: .someAwayFrom(ground, 150), runAcrossTo: 65),
        ]
    }
    return points
}

/// The search field is on the screen, with nothing pulled down: on iOS 27 its ground under the title, right of
/// the prompt's middle and between the words of the row below; on iOS 26 its prompt at the window's foot.
func searchFieldPoint(_ page: Shade) -> NamedPoint {
    let onTop = (ProcessInfo.processInfo.environment["SIM_OS_PREFIX"] ?? "").hasPrefix("iOS 27")
    return NamedPoint(
        x: onTop ? 55 : 35, y: onTop ? 12 : 93, expect: .awayFrom(page, onTop ? 8 : 60),
        what: "the search field drawn: something of it somewhere down to " + (onTop ? "30%" : "95%"), judged: true,
        runTo: onTop ? 30 : 95, run: .someAwayFrom(page, onTop ? 8 : 60), runAcrossTo: onTop ? 56 : 60
    )
}

/// What stands in the middle of a tab with no school picked (Shell/NoSchoolTab.swift), worked out from its
/// lengths. The free room is from 62 to 791, its middle at 426.5; the block is 185 high with its line on one row
/// and 205 on two, so its parts are, on one row or on two: the glyph from 334 or 324, 56 high; the words
/// from 402 or 392 to 451 or 461; the button from 471 or 481, 48 high. Each box is inside both.
func noSchoolPoints(_ page: Shade) -> [NamedPoint] {
    let parts: [(name: String, from: Int, to: Int, least: Int)] = [
        ("the tab's glyph", 39, 43, 40), ("the tab's name and its line", 46, 51, 60), ("the button that opens Pick", 56, 59, 60),
    ]
    return parts.map { part in
        NamedPoint(x: 42, y: part.from, expect: .awayFrom(page, part.least), what: part.name + ": something drawn in the box to 58%, " + String(part.to) + "%",
                   judged: placesMeasuredHere, runTo: part.to, run: .someAwayFrom(page, part.least), runAcrossTo: 58)
    }
}

/// The pictures of the largest text size that have points of their own, from before the rest had one.
let largestWithPoints = ["light-myschool-closed-ax5", "light-myschool-closed-next-ax5", "light-callit-first-ax5"]

/// Whether a picture is one of the others at the largest text size, or at the first of the accessibility sizes (tools/tour.sh, the map list).
func isLargest(_ picture: String) -> Bool {
    picture.hasSuffix("-ax1") || picture.hasSuffix("-ax5") && !largestWithPoints.contains(picture)
}

/// The points of a picture at the largest text size, light, judged by eye but for its ground, where no text
/// can stand at any size: the map's over the panel, which rests where it does at every size (Pick, and My
/// School but its Why, whose words lie on a sheet from 81% down), and else the 8 pt at the left edge, clear of every margin,
/// `page` on Search and Settings and `sheet`, of the same white, on the pages. The map has a point that is printed only.
func largestPoints(for picture: String) -> [NamedPoint] {
    let mapBg = Wanted.mapBgLight
    let page = Wanted.pageLight
    if picture.hasPrefix("light-map-") {
        return [NamedPoint(x: 3, y: 60, expect: .awayFrom(page, 3), what: "the map at the left edge, not the page", judged: false)]
    }
    if picture.hasPrefix("light-pick") {
        return [NamedPoint(x: 90, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere)]
    }
    let isWhy = picture.hasPrefix("light-myschool-why") || picture.hasPrefix("light-myschool-now-why")
    if picture.hasPrefix("light-myschool-") && !isWhy {
        return [NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere)]
    }
    if picture.hasPrefix("light-callit-") && !picture.hasPrefix("light-callit-how") {
        return [NamedPoint(x: 5, y: 23, expect: .near(mapBg, 8), what: "the map's ground, mapBg " + mapBg.hex, judged: placesMeasuredHere)]
    }
    return [NamedPoint(x: 2, y: isWhy ? 90 : 60, expect: .near(page, 8), what: "the page's ground at its left edge " + page.hex, judged: placesMeasuredHere)]
}

/// The points of an iPad picture (ipad-<look>-<screen>), printed and never judged: iPadOS says how large the
/// phone's window is and where it stands. The window's middle, and what the iPad has beside it.
func ipadPoints() -> [NamedPoint] {
    let black = Shade(red: 0, green: 0, blue: 0)
    return [
        NamedPoint(x: 50, y: 60, expect: .awayFrom(black, 0), what: "the middle of the iPad's screen", judged: false),
        NamedPoint(x: 3, y: 50, expect: .awayFrom(black, 0), what: "the iPad's left edge, beside the window", judged: false),
    ]
}

/// The points of a share card (light-card-<state>-<shape>), as wide as the screen and in its middle: its ground at both
/// edges, whole across, and black over it and under it.
func shareCardPoints(for picture: String) -> [NamedPoint] {
    let grounds = [
        "closed": Shade(red: 0x17, green: 0x91, blue: 0xdc),
        "delayed": Shade(red: 0xf0, green: 0xa0, blue: 0x20),
        "night": Shade(red: 0x14, green: 0x3f, blue: 0x3c),
    ]
    let parts = picture.split(separator: "-").map { String($0) }
    guard parts.count == 4, let ground = grounds[parts[2]] else {
        return []
    }
    let black = Shade(red: 0, green: 0, blue: 0)
    return [(2, 50), (98, 50), (2, 65), (98, 65)].map { x, y in
        NamedPoint(x: x, y: y, expect: .near(ground, 8), what: "the card's ground " + ground.hex, judged: placesMeasuredHere)
    } + [6, 97].map { y in
        NamedPoint(x: 50, y: y, expect: .near(black, 8), what: "nothing over or under the card", judged: placesMeasuredHere)
    }
}

/// The points of a picture with "How cooked are you" or the district's own row of the why in it (<look>-myschool-cooked-<which>,
/// light-myschool-before-why-rows, dark-myschool-open-cooked), and of a picture a student sends, alone (light-cooked-<shape>).
func cookedPoints(for picture: String) -> [NamedPoint]? {
    let dark = picture.hasPrefix("dark-")
    let ground = dark ? Wanted.mapBgDark : Wanted.mapBgLight
    let sheet = dark ? Wanted.sheetDark : Wanted.sheetLight
    let black = Shade(red: 0, green: 0, blue: 0)
    if picture.hasPrefix("light-cooked-") {
        // As wide as the screen and in its middle: 715 of 874 points high, or 503.
        let foot = picture.hasSuffix("story") ? 90 : 78
        let snow = Shade(red: 0xbd, green: 0xd9, blue: 0xee)
        return [
            NamedPoint(x: 98, y: foot, expect: .near(snow, 24), what: "the snow at the picture's foot " + snow.hex, judged: placesMeasuredHere),
            NamedPoint(x: 50, y: 6, expect: .near(black, 8), what: "nothing over the picture", judged: placesMeasuredHere),
            NamedPoint(x: 50, y: 97, expect: .near(black, 8), what: "nothing under it", judged: placesMeasuredHere),
        ]
    }
    if picture == "dark-myschool-open-cooked" {
        return [NamedPoint(x: 60, y: 45, expect: .near(ground, 8), what: "the map beside the panel, mapBg " + ground.hex, judged: placesMeasuredHere)]
    }
    guard picture.contains("-myschool-cooked-") || picture.contains("-myschool-before-") else {
        return nil
    }
    if picture.contains("-why") {
        return [NamedPoint(x: 97, y: 40, expect: .near(sheet, 8), what: "the sheet right of the page's words " + sheet.hex, judged: placesMeasuredHere)]
    }
    return [
        NamedPoint(x: 5, y: 23, expect: .near(ground, 8), what: "the map's ground, mapBg " + ground.hex, judged: placesMeasuredHere),
        // In light the block is the one dark thing at the panel's left edge.
        NamedPoint(x: 8, y: 45, expect: .awayFrom(sheet, 150), what: "the block's night left of its words, somewhere down to 88%", judged: placesMeasuredHere && !dark,
                   runTo: 88, run: .someAwayFrom(sheet, 150)),
    ]
}

/// The chosen tab as the eye has to find it: the solid roof of My School's glyph, and the glass of its capsule on both sides
/// of the glyph, in points of the iPhone 17 Pro's window (the glyph is drawn from 57 to 77 across and from 805 to 825 down).
struct TabGlyph {
    let ink: CGRect
    let grounds: [CGRect]
    /// The least contrast of the two, as the web's own rule counts it for what is no text (WCAG 1.4.11).
    let least: Double
}

/// On the pictures with "How cooked are you" at the tab bar, and on the way back to it from Settings (-back). That block is a night
/// with a hill of snow, whatever the look: while the page ran on under the bar the first turned iOS's glass dark in the light look
/// (-cooked-1-xxxl), the second turned it light in the dark look (dark-myschool-cooked-1). The glyph stood there at 1.3 to 1 and 1.0 to 1 while its color was the app's look's; the other pictures
/// have 4 to 1 and more. Its place is measured on iOS 27.2 alone, as the tabs' are (`tabs`).
func chosenTab(for picture: String) -> TabGlyph? {
    guard picture.hasPrefix("light-myschool-cooked-") || picture.hasPrefix("dark-myschool-cooked-"), !picture.contains("-why") else {
        return nil
    }
    return TabGlyph(
        ink: CGRect(x: 71.5, y: 808, width: 4.5, height: 3),
        grounds: [CGRect(x: 46, y: 805, width: 14, height: 20), CGRect(x: 88, y: 805, width: 14, height: 20)],
        least: 3
    )
}

/// The points to read in a picture, by the picture's name.
func namedPoints(for picture: String) -> [NamedPoint] {
    if picture.hasPrefix(duoClosed) {
        return duoPoints(for: String(picture.dropFirst(duoClosed.count)))
    }
    if picture == "dark-probe" {
        return [NamedPoint(x: 10, y: 25, expect: .near(Wanted.probeTeal, 8), what: "the Metal view's teal " + Wanted.probeTeal.hex, judged: false)]
    }
    if picture.hasPrefix("ipad-") {
        return ipadPoints()
    }
    if isLargest(picture) {
        return largestPoints(for: picture)
    }
    if let points = cookedPoints(for: picture) {
        return points
    }
    guard let page = pageShade(for: picture) else {
        return []
    }
    if picture.hasPrefix("light-card-") {
        return shareCardPoints(for: picture)
    }
    let parts = picture.split(separator: "-").map { String($0) }
    let screen = parts.count > 1 ? parts[1] : ""
    if screen == "pick" {
        let state = parts.count > 2 ? parts[2] : ""
        return pickPoints(look: page.shade.hex == Wanted.pageDark.hex, first: state == "first", town: state == "town")
    }
    if screen == "school" {
        return schoolPagePoints(look: page.shade.hex == Wanted.pageDark.hex)
    }
    if picture == "light-settings-first" {
        // Settings with no school: its row that opens Pick stands over the tiles, which lie lower for it. Judged by
        // eye, and by its last row as every picture of Settings (`settingsFootBoxes`).
        return [NamedPoint(x: 3, y: 60, expect: .near(page.shade, 8), what: page.name, judged: true)]
    }
    if picture == "light-settings-rename" {
        // The sheet that changes a person's name in their group, over Settings: its own ground, as on the friends' sheets of
        // Call it (`callItPoints`), and nothing of the page under it.
        return [NamedPoint(x: 4, y: 75, expect: .near(page.shade, 8), what: "the sheet's ground in its margin, " + page.name, judged: placesMeasuredHere)]
    }
    if picture == "light-map-moved" {
        return [NamedPoint(x: 50, y: 48, expect: .awayFrom(page.shade, 3), what: "the map of one state, not the page", judged: false)]
    }
    if picture == "light-map-open" || picture == "dark-map-unreached-open" {
        // The open Duo's room drawn small on this iPhone: judged by eye and by its facts.
        return [NamedPoint(x: 50, y: 48, expect: .awayFrom(page.shade, 3), what: "the map in the open room, not the page", judged: false)]
    }
    if screen == "map" && (parts.dropFirst(2).first == "saved" || parts.dropFirst(2) == ["now", "saved"]) {
        return savedPoints(look: page.shade.hex == Wanted.pageDark.hex)
    }
    if screen == "map" {
        return mapPoints(for: picture, page: page.shade)
    }
    if picture == "light-search-open-saved" {
        return searchOpenPoints()
    }
    if screen == "search" && (parts.dropFirst(2).first == "saved" || parts.dropFirst(2) == ["now", "saved"]) {
        return searchSavedPoints(page: page.shade)
    }
    if parts.count > 3 && parts[2] == "open" && ["pick", "town", "found", "first"].contains(parts[3]) {
        let isTown = parts[3] == "town"
        return countryPoints(look: page.shade.hex == Wanted.pageDark.hex, pick: parts[3] == "pick" || isTown, first: parts[3] == "first", town: isTown)
    }
    if screen == "myschool" && parts.count > 3 && parts[2] == "open" {
        return openPoints(look: page.shade.hex == Wanted.pageDark.hex, chance: parts[3] == "chance", others: parts[3] == "others", whole: parts.count > 4)
    }
    if screen == "myschool" && parts.count > 2 {
        return mySchoolPoints(look: page.shade.hex == Wanted.pageDark.hex, variant: parts[2...].joined(separator: "-"))
    }
    if screen == "callit" && parts.count > 2 {
        return callItPoints(look: page.shade.hex == Wanted.pageDark.hex, variant: parts[2...].joined(separator: "-"))
    }
    let noSchool = parts.count == 2 && screen == "callit"
    var points = [NamedPoint(x: 50, y: noSchool ? 75 : 60, expect: .near(page.shade, 8), what: page.name, judged: true)]
    if noSchool {
        points += noSchoolPoints(page.shade)
    }
    if screen == "search" {
        points.append(searchFieldPoint(page.shade))
    }
    if tabs.contains(where: { $0.screen == screen }) {
        for tab in tabs {
            if tab.screen == screen {
                let what = "the chosen tab's capsule (" + tab.screen + "), at least 12 from the page"
                points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .awayFrom(page.shade, 12), what: what, judged: placesMeasuredHere))
            } else if screen == "settings" && page.shade.hex == Wanted.pageDark.hex {
                let what = "the bar's glass over " + tab.screen + ", lighter over the page that scrolls: " + Wanted.glassOverScrollDark.hex
                points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(Wanted.glassOverScrollDark, 4), what: what, judged: placesMeasuredHere))
            } else {
                let what = "the bar's glass over " + tab.screen + ", within 10 of the page"
                points.append(NamedPoint(x: tab.x, y: tabBarY, expect: .near(page.shade, 10), what: what, judged: placesMeasuredHere))
            }
        }
    }
    if picture == "light-settings-picture" {
        points.append(NamedPoint(x: 6, y: 20, expect: .near(Wanted.ownPicture, 12), what: "a person's own picture on the first row " + Wanted.ownPicture.hex, judged: placesMeasuredHere))
    }
    if ["light-settings-saved", "light-settings-install", "light-settings-picture"].contains(picture) {
        // Settings with two schools saved (R36d). Places worked out from the plain Settings
        // pictures', whose tiles lie from 175 to 237 pt: with the Saved schools section over
        // them (its heading, two rows of 58 from 150 pt, "Add a school" of 52) they lie from
        // 372 to 434. The two rows' words are drawn, each somewhere left of the middle.
        for (from, end, name) in [(18, 22, "home"), (25, 29, "second")] {
            points.append(NamedPoint(
                x: 5, y: from, expect: .awayFrom(page.shade, 60),
                what: "the " + name + " school's row drawn: ink somewhere across to x 50%", judged: placesMeasuredHere,
                runTo: end, run: .someAwayFrom(page.shade, 60), runAcrossTo: 50
            ))
        }
        points.append(NamedPoint(x: 40, y: 46, expect: .near(Wanted.pageLight, 8), what: "the Light tile " + Wanted.pageLight.hex, judged: placesMeasuredHere))
        points.append(NamedPoint(x: 72, y: 46, expect: .near(Wanted.pageDark, 8), what: "the Dark tile " + Wanted.pageDark.hex, judged: placesMeasuredHere))
        if picture == "light-settings-install" {
            // The foot of Settings (lead R39), worked out from the page's own foot at 791 pt up: the last
            // row from 713, the button's row from 649, and over it the line that says when this copy
            // stops opening, on one line or two. Each has ink somewhere right of the icon's place.
            for (from, end, name) in [(71, 75, "the line that says when this copy stops opening"), (76, 79, "the button under it"), (83, 88, "the last row's words")] {
                points.append(NamedPoint(
                    x: 14, y: from, expect: .awayFrom(page.shade, 60),
                    what: name + " drawn: ink somewhere across to x 50%", judged: placesMeasuredHere,
                    runTo: end, run: .someAwayFrom(page.shade, 60), runAcrossTo: 50
                ))
            }
        }
    } else if screen == "settings" {
        points.append(NamedPoint(x: 40, y: 22, expect: .near(Wanted.pageLight, 8), what: "the Light tile " + Wanted.pageLight.hex, judged: placesMeasuredHere))
        points.append(NamedPoint(x: 72, y: 22, expect: .near(Wanted.pageDark, 8), what: "the Dark tile " + Wanted.pageDark.hex, judged: placesMeasuredHere))
        // No Outside screen row on an iPhone: under the Appearance row, which ends at about
        // 30%, the page down x 60% from 37% to 41%, between two of the page's last lines, where the
        // row's second tile would be. On
        // light-settings-forced-row, where the tour shows the row on this iPhone, the same
        // run must fail: the negative sample that shows it can.
        let forced = picture == "light-settings-forced-row"
        points.append(NamedPoint(
            x: 60, y: 37, expect: .near(page.shade, 8),
            what: forced
                ? "the row forced on (a negative sample): the 'no Outside screen row' run must fail here"
                : "no Outside screen row: the page all the way down to 41%",
            judged: placesMeasuredHere,
            runTo: 41, run: .allNear(page.shade, 8), mustFail: forced
        ))
    }
    return points
}

func loadPicture(atPath path: String) -> CGImage? {
    let url = URL(fileURLWithPath: path)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
        return nil
    }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
}

/// A picture drawn once into an 8-bit sRGB bitmap, to read colors from. In that bitmap the
/// first row of bytes is the top row of the picture, and each pixel is four bytes: red,
/// green, blue, alpha.
struct Bitmap {
    let context: CGContext
    let width: Int
    let height: Int

    init?(_ picture: CGImage) {
        width = picture.width
        height = picture.height
        guard width > 0, height > 0 else {
            return nil
        }
        guard let space = CGColorSpace(name: CGColorSpace.sRGB) else {
            return nil
        }
        let alphaLast: UInt32 = CGImageAlphaInfo.premultipliedLast.rawValue
        guard let made = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: width * 4,
            space: space,
            bitmapInfo: alphaLast
        ) else {
            return nil
        }
        made.draw(picture, in: CGRect(x: 0, y: 0, width: width, height: height))
        context = made
    }

    func shade(xPercent: Int, yPercent: Int) -> Shade? {
        guard let memory = context.data else {
            return nil
        }
        let column = min(width - 1, max(0, width * xPercent / 100))
        let row = min(height - 1, max(0, height * yPercent / 100))
        let bytes = memory.assumingMemoryBound(to: UInt8.self)
        let offset = row * context.bytesPerRow + column * 4
        return Shade(red: Int(bytes[offset]), green: Int(bytes[offset + 1]), blue: Int(bytes[offset + 2]))
    }

    /// Reads every row of one column from one height to another (in percent of the
    /// picture). Says whether the run holds, and the shade that tells: the one farthest
    /// from the color.
    /// With `xToPercent`, every pixel of the box from x to that x as well (a run across
    /// when the two heights are one).
    func run(xPercent: Int, fromPercent: Int, toPercent: Int, run: Run, xToPercent: Int? = nil) -> (holds: Bool, telling: Shade)? {
        guard let memory = context.data else {
            return nil
        }
        let column = min(width - 1, max(0, width * xPercent / 100))
        let lastColumn = min(width - 1, max(0, width * (xToPercent ?? xPercent) / 100))
        let first = min(height - 1, max(0, height * fromPercent / 100))
        let last = min(height - 1, max(0, height * toPercent / 100))
        if last < first || lastColumn < column {
            return nil
        }
        let bytes = memory.assumingMemoryBound(to: UInt8.self)
        let color: Shade
        let tolerance: Int
        switch run {
        case .someAwayFrom(let other, let least):
            color = other
            tolerance = least
        case .allNear(let want, let most):
            color = want
            tolerance = most
        }
        var farthest = color
        var farthestDistance = -1
        for row in first...last {
            for across in column...lastColumn {
                let offset = row * context.bytesPerRow + across * 4
                let seen = Shade(red: Int(bytes[offset]), green: Int(bytes[offset + 1]), blue: Int(bytes[offset + 2]))
                let distance = seen.distance(to: color)
                if distance > farthestDistance {
                    farthestDistance = distance
                    farthest = seen
                }
            }
        }
        switch run {
        case .someAwayFrom:
            return (farthestDistance >= tolerance, farthest)
        case .allNear:
            return (farthestDistance <= tolerance, farthest)
        }
    }
}

extension Bitmap {
    /// The lightness of one pixel, as the eye weighs red, green and blue.
    func lightness(column: Int, row: Int) -> Double? {
        guard let memory = context.data, column >= 0, column < width, row >= 0, row < height else {
            return nil
        }
        let bytes = memory.assumingMemoryBound(to: UInt8.self)
        let offset = row * context.bytesPerRow + column * 4
        return 0.2126 * Double(bytes[offset]) + 0.7152 * Double(bytes[offset + 1]) + 0.0722 * Double(bytes[offset + 2])
    }

    /// The first and the last ink of a line of text in a box, in points: the columns whose
    /// ink covers at least half, between the box's ground (its middle shade) and its ink
    /// (its farthest shade from the ground), each edge found to a fraction of a pixel where
    /// the cover crosses one half. Nil when the box holds no ink or leaves the picture.
    func inkExtent(_ line: InkLine) -> (first: Double, last: Double)? {
        let scale = Double(width) / windowPointsAcross
        let top = Int((line.top * scale).rounded())
        let bottom = Int((line.bottom * scale).rounded())
        let left = Int((line.left * scale).rounded())
        let right = Int((line.right * scale).rounded())
        guard top >= 0, bottom <= height, top < bottom, left >= 1, right < width - 1, left < right else {
            return nil
        }
        var shades: [Double] = []
        for row in top..<bottom {
            for column in left..<right {
                if let seen = lightness(column: column, row: row) {
                    shades.append(seen)
                }
            }
        }
        shades.sort()
        guard !shades.isEmpty else {
            return nil
        }
        let ground = shades[shades.count / 2]
        let ink = ground > 128 ? shades[0] : shades[shades.count - 1]
        if abs(ground - ink) < 1 {
            return nil
        }
        // How much of a column the ink covers at its most, 0 to 1.
        func cover(_ column: Int) -> Double {
            var most = 0.0
            for row in top..<bottom {
                if let seen = lightness(column: column, row: row) {
                    most = max(most, (ground - seen) / (ground - ink))
                }
            }
            return most
        }
        var firstColumn: Int?
        var lastColumn: Int?
        for column in left..<right where cover(column) >= 0.5 {
            if firstColumn == nil {
                firstColumn = column
            }
            lastColumn = column
        }
        guard let firstInk = firstColumn, let lastInk = lastColumn else {
            return nil
        }
        let inside = cover(firstInk)
        let before = cover(firstInk - 1)
        let firstEdge = Double(firstInk) - (inside - 0.5) / max(0.000001, inside - before)
        let lastInside = cover(lastInk)
        let after = cover(lastInk + 1)
        let lastEdge = Double(lastInk + 1) - (0.5 - after) / max(0.000001, lastInside - after)
        return (firstEdge / scale, lastEdge / scale)
    }
}

extension Bitmap {
    /// The shade in a box, in points, farthest from the box's color in some channel; nil when
    /// the box leaves the picture.
    func farthestShade(in box: ShadeBox) -> Shade? {
        let scale = Double(width) / windowPointsAcross
        let top = Int((box.top * scale).rounded())
        let bottom = Int((box.bottom * scale).rounded())
        let left = Int((box.left * scale).rounded())
        let right = Int((box.right * scale).rounded())
        guard let memory = context.data, top >= 0, bottom <= height, top < bottom, left >= 0, right <= width, left < right else {
            return nil
        }
        let bytes = memory.assumingMemoryBound(to: UInt8.self)
        var farthest: Shade?
        for row in top..<bottom {
            for column in left..<right {
                let offset = row * context.bytesPerRow + column * 4
                let seen = Shade(red: Int(bytes[offset]), green: Int(bytes[offset + 1]), blue: Int(bytes[offset + 2]))
                if farthest.map({ seen.distance(to: box.from) > $0.distance(to: box.from) }) ?? true {
                    farthest = seen
                }
            }
        }
        return farthest
    }
}

extension Shade {
    /// How much light it gives, 0 to 1 (WCAG's relative luminance).
    var light: Double {
        func part(_ channel: Int) -> Double {
            let share = Double(channel) / 255
            return share <= 0.04045 ? share / 12.92 : pow((share + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * part(red) + 0.7152 * part(green) + 0.0722 * part(blue)
    }

    /// The contrast of the two, 1 to 21.
    func contrast(with other: Shade) -> Double {
        (max(light, other.light) + 0.05) / (min(light, other.light) + 0.05)
    }
}

extension Bitmap {
    /// Every shade of a box, in points; nil when the box leaves the picture.
    func shades(in box: CGRect) -> [Shade]? {
        let scale = Double(width) / windowPointsAcross
        let (left, right) = (Int((box.minX * scale).rounded()), Int((box.maxX * scale).rounded()))
        let (top, bottom) = (Int((box.minY * scale).rounded()), Int((box.maxY * scale).rounded()))
        guard let memory = context.data, top >= 0, bottom <= height, top < bottom, left >= 0, right <= width, left < right else {
            return nil
        }
        let bytes = memory.assumingMemoryBound(to: UInt8.self)
        return (top..<bottom).flatMap { row in
            (left..<right).map { column in
                let offset = row * context.bytesPerRow + column * 4
                return Shade(red: Int(bytes[offset]), green: Int(bytes[offset + 1]), blue: Int(bytes[offset + 2]))
            }
        }
    }

    /// The glyph's middle shade, and of all the glass beside it the shade it stands out from least.
    func readable(_ tab: TabGlyph) -> (ink: Shade, ground: Shade, contrast: Double)? {
        guard let inks = shades(in: tab.ink)?.sorted(by: { $0.light < $1.light }) else {
            return nil
        }
        let ink = inks[inks.count / 2]
        let grounds = tab.grounds.compactMap { shades(in: $0) }
        guard grounds.count == tab.grounds.count, let ground = grounds.joined().min(by: { $0.contrast(with: ink) < $1.contrast(with: ink) }) else {
            return nil
        }
        return (ink, ground, ink.contrast(with: ground))
    }
}

/// Reads every picture under the folder. Returns the status to end with.
func readPictures(under folder: String) -> Int32 {
    let found = (try? FileManager.default.subpathsOfDirectory(atPath: folder)) ?? []
    let pictures = found.filter { $0.hasSuffix(".png") }.sorted()
    if pictures.isEmpty {
        print("no picture under " + folder)
        return 1
    }
    if placesMeasuredHere {
        print("the tab bar's and the tiles' places were measured on " + measuredOn + ": judged here")
    } else {
        print("the tab bar's and the tiles' places were measured on " + measuredOn + ", not on " + device + ": printed, not judged")
    }
    var wrong = 0
    for relative in pictures {
        let path = folder + "/" + relative
        let name = URL(fileURLWithPath: path).deletingPathExtension().lastPathComponent
        let points = namedPoints(for: name)
        if points.isEmpty {
            print(name + " has no named point WRONG")
            wrong += 1
            continue
        }
        guard let picture = loadPicture(atPath: path), let bitmap = Bitmap(picture) else {
            print(name + " could not be read WRONG")
            wrong += 1
            continue
        }
        for point in points {
            if let end = point.runTo, let run = point.run {
                var place = String(point.x) + "% " + String(point.y) + "-" + String(end) + "%"
                if let across = point.runAcrossTo {
                    place = "x " + String(point.x) + "-" + String(across) + "% y " + String(point.y) + "-" + String(end) + "%"
                }
                guard let found = bitmap.run(xPercent: point.x, fromPercent: point.y, toPercent: end, run: run, xToPercent: point.runAcrossTo) else {
                    print([name, place, "could not be read", "WRONG"].joined(separator: " "))
                    wrong += 1
                    continue
                }
                // A negative sample is right when the run does not hold.
                let right = point.mustFail ? !found.holds : found.holds
                var verdict = right ? "ok" : "WRONG"
                if !point.judged {
                    verdict = right ? "yes" : "no"
                } else if !right {
                    wrong += 1
                }
                print([name, place, found.telling.hex, point.what, verdict].joined(separator: " "))
                continue
            }
            let place = String(point.x) + "% " + String(point.y) + "%"
            guard let seen = bitmap.shade(xPercent: point.x, yPercent: point.y) else {
                print([name, place, "could not be read", "WRONG"].joined(separator: " "))
                wrong += 1
                continue
            }
            let holds = point.expect.holds(for: seen)
            var verdict = holds ? "ok" : "WRONG"
            if !point.judged {
                verdict = holds ? "yes" : "no"
            } else if !holds {
                wrong += 1
            }
            print([name, place, seen.hex, point.what, verdict].joined(separator: " "))
        }
        for line in inkLines(for: name) {
            let box = "ink x " + twoDecimals(line.left) + "-" + twoDecimals(line.right) + " y " + twoDecimals(line.top) + "-" + twoDecimals(line.bottom) + " pt"
            let judgedHere = placesMeasuredHere && line.judged
            guard let found = bitmap.inkExtent(line) else {
                print([name, box, "no ink found", line.what, judgedHere ? "WRONG" : "no"].joined(separator: " "))
                if judgedHere {
                    wrong += 1
                }
                continue
            }
            var holds = abs(found.first - line.first) <= line.firstWithin && abs(found.last - line.last) <= line.lastWithin
            var want = "draft " + twoDecimals(line.first) + " to " + twoDecimals(line.last) + " within " + twoDecimals(line.firstWithin) + " and " + twoDecimals(line.lastWithin)
            if let wide = line.wide {
                holds = found.last - found.first >= wide
                want = "ink at least " + twoDecimals(wide) + " pt wide"
            }
            var verdict = holds ? "ok" : "WRONG"
            if !judgedHere {
                verdict = holds ? "yes" : "no"
            } else if !holds {
                wrong += 1
            }
            let seen = twoDecimals(found.first) + " to " + twoDecimals(found.last) + " (" + twoDecimals(found.last - found.first) + " wide)"
            print([name, box, seen, line.what + ",", want, verdict].joined(separator: " "))
        }
        for box in shadeBoxes(for: name) {
            let place = "box x " + twoDecimals(box.left) + "-" + twoDecimals(box.right) + " y " + twoDecimals(box.top) + "-" + twoDecimals(box.bottom) + " pt"
            let judgedHere = placesMeasuredHere && box.judged
            guard let farthest = bitmap.farthestShade(in: box) else {
                print([name, place, "could not be read", box.what, judgedHere ? "WRONG" : "no"].joined(separator: " "))
                if judgedHere {
                    wrong += 1
                }
                continue
            }
            let holds = box.holds(for: farthest)
            var verdict = holds ? "ok" : "WRONG"
            if !judgedHere {
                verdict = holds ? "yes" : "no"
            } else if !holds {
                wrong += 1
            }
            print([name, place, farthest.hex, box.what, verdict].joined(separator: " "))
        }
        if let tab = chosenTab(for: name) {
            let what = "the chosen tab's glyph against the glass beside it, at least " + twoDecimals(tab.least) + " to 1"
            let found = bitmap.readable(tab)
            let holds = found.map { $0.contrast >= tab.least } ?? false
            if placesMeasuredHere && !holds {
                wrong += 1
            }
            let seen = found.map { $0.ink.hex + " on " + $0.ground.hex + ", " + twoDecimals($0.contrast) + " to 1" } ?? "could not be read"
            print([name, seen, what, placesMeasuredHere ? (holds ? "ok" : "WRONG") : (holds ? "yes" : "no")].joined(separator: " "))
        }
    }
    return wrong == 0 ? 0 : 1
}

let arguments = CommandLine.arguments
if arguments.count != 2 {
    print("usage: pixels <folder of pictures>")
    exit(3)
}
exit(readPictures(under: arguments[1]))
