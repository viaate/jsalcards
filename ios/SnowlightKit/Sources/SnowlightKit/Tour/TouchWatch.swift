// A try, on one branch only: whether the light's programs, while they are compiled, hold up the first finger on the map.
//
//     -tour.touches <name>        what the main thread did from the map's making to some seconds after the first touch goes to
//                                 Documents/touches/<name>.txt
//     -tour.programs <how>        user: as the app has it, in a task of the priority of what a person waits for; low: on a queue of
//                                 its own with a low one; later: the same once the map has drawn all it has; never: not at all
//     -tour.anew YES              the first touch on the map starts another compiling of the same programs, so that the two fall
//                                 together for certain

#if DEBUG

import Foundation
import Metal
import UIKit

enum TouchWatch {
    static let name: String? = UserDefaults.standard.string(forKey: "tour.touches")
    static let how: String = UserDefaults.standard.string(forKey: "tour.programs") ?? "user"
    static let anew: Bool = UserDefaults.standard.bool(forKey: "tour.anew")
    /// The light's programs are not found again by the graphics if a number in each of them is another one.
    static let isFresh: Bool = name != nil

    private static let lock = NSLock()
    nonisolated(unsafe) private static var lines: [String] = []
    nonisolated(unsafe) private static var waits: [(at: Double, late: Double)] = []
    nonisolated(unsafe) private static var began = 0.0
    nonisolated(unsafe) private static var touched = 0.0
    nonisolated(unsafe) private static var wasWhole = false
    nonisolated(unsafe) private static var isOver = false
    static let low = DispatchQueue(label: "com.snowlightmap.glow.programs", qos: .utility)

    private static func now() -> Double {
        ProcessInfo.processInfo.systemUptime
    }

    static func mark(_ words: String) {
        guard name != nil else {
            return
        }
        lock.lock()
        lines.append(String(format: "%.1f ", (now() - began) * 1000) + words)
        lock.unlock()
    }

    /// Asks the main thread again and again whether it hears.
    static func begin() {
        guard name != nil, began == 0 else {
            return
        }
        began = now()
        let thread = Thread {
            while !isOver {
                let asked = now()
                let heard = DispatchSemaphore(value: 0)
                DispatchQueue.main.async {
                    heard.signal()
                }
                heard.wait()
                let late = now() - asked
                lock.lock()
                waits.append((at: asked - began, late: late))
                lock.unlock()
                usleep(1500)
                if touched > 0, asked - touched > 4 || asked - began > 25 {
                    isOver = true
                }
            }
            write()
        }
        thread.qualityOfService = .userInteractive
        thread.start()
    }

    static func whole() {
        if !wasWhole {
            wasWhole = true
            mark("the map has drawn all it has")
        }
    }

    static func waitForTheMap() async {
        while !wasWhole {
            try? await Task.sleep(for: Duration.milliseconds(5))
        }
    }

    static func frame(encoding: Double, rendering: Double) {
        if encoding + rendering > 0.012 {
            mark(String(format: "a frame of the engine took the main thread %.1f + %.1f ms", encoding * 1000, rendering * 1000))
        }
    }

    static func touch(made: TimeInterval) {
        guard name != nil else {
            return
        }
        let isFirst = touched == 0
        mark(String(format: "a finger is down, heard %.1f ms late", (now() - made) * 1000))
        if isFirst {
            touched = now()
            if anew, how != "never" {
                if how == "user" {
                    Task.detached(priority: TaskPriority.userInitiated) {
                        again()
                    }
                } else {
                    low.async {
                        again()
                    }
                }
            }
        }
    }

    private static func again() {
        guard let device = MTLCreateSystemDefaultDevice(), let numbers = MapResources.styleText(at: MapNames.glowNumbers), let programs = MapResources.styleText(at: MapNames.glowPrograms) else {
            return
        }
        mark("ANEW begins")
        _ = try? GlowWorks.made(device, for: GlowSurface.usual, text: fresh(numbers + programs))
        mark("ANEW ends")
    }

    /// The same programs with other numbers in the seventh place.
    static func fresh(_ text: String) -> String {
        let whole = NSRange(text.startIndex..., in: text)
        let number = String(format: "0.50000%05d", Int.random(in: 1...99999))
        return (try? NSRegularExpression(pattern: "(?<![0-9.])0\\.5(?![0-9])"))?.stringByReplacingMatches(in: text, range: whole, withTemplate: number) ?? text
    }

    private static func write() {
        lock.lock()
        defer {
            lock.unlock()
        }
        let first = touched - began
        func said(_ some: [(at: Double, late: Double)]) -> String {
            let sorted = some.map { $0.late * 1000 }.sorted()
            guard let most = sorted.last else {
                return "nothing"
            }
            return String(format: "most %.0f ms; over 16: %d; over 50: %d; over 100: %d; all over 16 together %.0f ms", most, sorted.filter { $0 > 16 }.count, sorted.filter { $0 > 50 }.count, sorted.filter { $0 > 100 }.count, sorted.filter { $0 > 16 }.reduce(0, +))
        }
        var all = ["\(name ?? "") programs \(how), anew \(anew)"]
        all.append("the main thread was late, before the touch: " + said(waits.filter { $0.at < first }))
        all.append("the main thread was late, in the 3 s after it: " + said(waits.filter { $0.at >= first && $0.at < first + 3 }))
        all.append(contentsOf: lines)
        all.append("late by more than 16 ms, at:")
        all.append(contentsOf: waits.filter { $0.late > 0.016 }.map { String(format: "%.1f %.1f", $0.at * 1000, $0.late * 1000) })
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("touches", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? Data((all.joined(separator: "\n") + "\n").utf8).write(to: folder.appendingPathComponent((name ?? "none") + ".txt"), options: .atomic)
    }
}

#endif
