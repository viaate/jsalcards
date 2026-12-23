// The on-screen words of the Map tab, read (M3 6.2; PLAN 5 lock 4), as MySchoolTextTests.swift
// reads My School's.
//
// It starts the app once with dark-map-national-quiet's launch arguments (the Map tab, the one
// map view in it at the site's home view), in the dark look, and reads the label and the
// value of every element the app shows, as VoiceOver and the system's other readers are given
// them. Every one it reads is printed, one line each, starting "ui-read".
//
// What it holds them to, all from its own bundle, by path (tools/tour-words is one folder
// reference in the test bundle, ios/project.yml):
//
// - tour-words/ui/dark-map-national-quiet.txt, the grouping file: one line per element: the
//   four tab names and the map's VoiceOver label, "Map of weather school closings" (the
//   site's copy.map.label, the Map model's mapLabel). Each line must be read once. If the
//   map engine's own label leaked ("Map", MLNMapView.mm:701 at ios-v7.1.0), "Map" would be
//   read twice, the tab's and the map view's, and the test fails.
// - tour-words/dark-map-national-quiet.txt, the model's words: a label or value that holds a
//   model word but is no line fails.
// - The map engine's own words (M3 2.1), as examples: a label or value equal to "Zoom",
//   "Compass", "N", "About this map" or "Mapbox", or that starts with "Zoom ", "Places
//   visible" or "Shows credits", or ends with "road(s) visible." or "annotation(s) visible.",
//   fails, whatever else holds. The list is not whole; the real guard is the map view hidden
//   from accessibility with everything under it, and the one element over it with its nil
//   value and its 0 children (Map/SnowlightMapView.swift, M3 U7's fallback, lead ruling MV-2;
//   held by the tour's facts line), and from M3 step 3b2 the strict read below.
// - tour-words/system/map.txt, the words iOS itself draws on this screen. Until it names the
//   joiner (M3 step 3b2 writes it from this test's printed lines, as M1's step 9b wrote
//   myschool.txt), a label that holds no model word is printed only. Once it does, every
//   label and value read must also be a line or a listed word of the system.
//
// The application's own element, the root of what is read, is left out: its label is the
// app's name from its settings file. Elements are walked as MySchoolTextTests walks them:
// nothing under a text or a button that has a label is read again. The snapshot lists a
// view's label whether or not VoiceOver can stop on it, so it is the tour's facts line,
// "element true", that shows VoiceOver has an element to stop on (M3 2.4 item 1).

import XCTest

final class MapTextTests: XCTestCase {
    @MainActor
    func testDarkMapNationalQuiet() throws {
        try readMap(picture: "dark-map-national-quiet", look: XCUIDevice.Appearance.dark)
    }
}

/// One element read off the screen.
private struct MapRead {
    let label: String
    let value: String
    let type: UInt
    let depth: Int
}

extension MapTextTests {
    /// How many times the screen is read before the test gives up on a line: once a second.
    private static let tries = 60
    /// Words of the map engine that equal a whole label or value (M3 2.1: examples).
    private static let engineWords = ["Zoom", "Compass", "N", "About this map", "Mapbox"]
    /// Starts of the map engine's words (its zoom, places and credits button hint).
    private static let engineStarts = ["Zoom ", "Places visible", "Shows credits"]
    /// Ends of the map engine's words (its roads and annotations).
    private static let engineEnds = ["road(s) visible.", "annotation(s) visible."]

    /// Starts the app as the tour does for the picture, reads the screen and holds what it
    /// reads to the picture's files.
    @MainActor
    private func readMap(picture: String, look: XCUIDevice.Appearance) throws {
        let groups = try lines(of: picture, in: "tour-words/ui").map { line in
            line.components(separatedBy: "\t")
        }
        let modelWords = try lines(of: picture, in: "tour-words")
            .map { word in word.trimmingCharacters(in: CharacterSet.whitespaces) }
            .filter { word in !word.isEmpty }
        let (joiner, systemWords) = try systemList()
        XCTAssertFalse(groups.isEmpty, "\(picture): the grouping file has no line")
        let used = joiner ?? ", "
        let expected = groups.map { parts in parts.joined(separator: used) }

        XCUIDevice.shared.appearance = look
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "map", "-tour.name", picture, "-tour.camera", "national"]
        app.launchAndDraw()

        var reads: [MapRead] = []
        for attempt in 1...MapTextTests.tries {
            reads = try readAll(app)
            let all = expected.allSatisfy { line in
                reads.contains { read in read.label == line }
            }
            if all || attempt == MapTextTests.tries {
                break
            }
            Thread.sleep(forTimeInterval: 1)
        }
        app.terminate()

        for read in reads {
            print("ui-read\t\(picture)\tdepth \(read.depth)\ttype \(read.type)\tlabel \(quotedText(read.label))\tvalue \(quotedText(read.value))")
        }
        let strict = joiner != nil
        print("ui-read\t\(picture)\t\(strict ? "strict: tour-words/system/map.txt names the joiner" : "not strict yet: tour-words/system/map.txt names no joiner")")

        for line in expected {
            let times = reads.filter { read in read.label == line }.count
            if times != 1 {
                XCTFail("\(picture): the line \(quotedText(line)) was read \(times) times, not once")
            }
        }
        for read in reads {
            for said in [read.label, read.value] where !said.isEmpty {
                if MapTextTests.isEngineWord(said) {
                    XCTFail("\(picture): a word of the map engine was read: \(quotedText(said))")
                    continue
                }
                if expected.contains(said) && said == read.label {
                    continue
                }
                if systemWords.contains(said) {
                    continue
                }
                if let word = modelWords.first(where: { word in said.contains(word) }) {
                    XCTFail("\(picture): \(quotedText(said)) holds the model's word \(quotedText(word)) but is no line of tour-words/ui/\(picture).txt")
                } else if strict {
                    XCTFail("\(picture): \(quotedText(said)) is neither a line nor a word of tour-words/system/map.txt")
                } else {
                    print("ui-read\t\(picture)\tnot a model word, not checked until the system's words are listed: \(quotedText(said))")
                }
            }
        }
    }

    /// True for a label or value that is one of the map engine's words (M3 2.1's examples).
    private static func isEngineWord(_ said: String) -> Bool {
        if engineWords.contains(said) {
            return true
        }
        if engineStarts.contains(where: { start in said.hasPrefix(start) }) {
            return true
        }
        return engineEnds.contains(where: { end in said.hasSuffix(end) })
    }

    /// Every element of the app with a label or a value, the application's own left out.
    @MainActor
    private func readAll(_ app: XCUIApplication) throws -> [MapRead] {
        var reads: [MapRead] = []
        let root = try app.snapshot()
        for child in root.children {
            collect(child, depth: 1, into: &reads)
        }
        return reads
    }

    /// One element and, unless it is a text or a button with a label, what lies under it.
    @MainActor
    private func collect(_ node: any XCUIElementSnapshot, depth: Int, into reads: inout [MapRead]) {
        let value: String
        if let text = node.value as? String {
            value = text
        } else if let other = node.value {
            value = String(describing: other)
        } else {
            value = ""
        }
        if !node.label.isEmpty || !value.isEmpty {
            reads.append(MapRead(label: node.label, value: value, type: node.elementType.rawValue, depth: depth))
        }
        let whole = node.elementType == XCUIElement.ElementType.staticText || node.elementType == XCUIElement.ElementType.button
        if whole && !node.label.isEmpty {
            return
        }
        for child in node.children {
            collect(child, depth: depth + 1, into: &reads)
        }
    }

    /// The joiner and the words iOS itself draws on the Map screen:
    /// tour-words/system/map.txt. Lines that start with # are notes; a line
    /// `joiner<TAB>"<joiner>"` gives the joiner; every other line is one word of the system.
    private func systemList() throws -> (String?, [String]) {
        var joiner: String?
        var words: [String] = []
        for line in try lines(of: "map", in: "tour-words/system") where !line.hasPrefix("#") {
            let key = "joiner\t\""
            if line.hasPrefix(key) && line.hasSuffix("\"") && line.count > key.count {
                joiner = String(line.dropFirst(key.count).dropLast())
            } else {
                words.append(line)
            }
        }
        return (joiner, words)
    }

    /// The lines of a .txt file of the test bundle, by its path there; none that is empty.
    private func lines(of name: String, in folder: String) throws -> [String] {
        let bundle = Bundle(for: MapTextTests.self)
        guard let url = bundle.url(forResource: name, withExtension: "txt", subdirectory: folder) else {
            XCTFail("there is no \(folder)/\(name).txt in the test bundle")
            return []
        }
        return try String(contentsOf: url, encoding: String.Encoding.utf8)
            .components(separatedBy: "\n")
            .filter { line in !line.isEmpty }
    }
}

/// A text in quotes, so its spaces show.
private func quotedText(_ text: String) -> String {
    "\"" + text + "\""
}
