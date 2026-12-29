// A try, on one branch only: what the app hears of a finger on a row and what becomes of the row, moment by moment, written to a file of
// the test's; a standstill of the main thread on request; and two of Apple's own plain lists to hold the app's against.

#if DEBUG

import ObjectiveC
import SwiftUI
import UIKit

@MainActor
enum FlickTry {
    static let out: String? = ProcessInfo.processInfo.environment["FLICK_OUT"]
    private static var lines: [String] = []
    private static var states: [ObjectIdentifier: Int] = [:]
    private static var watched: [UIGestureRecognizer] = []
    private static var shown: [ObjectIdentifier: String] = [:]
    private static var before: TimeInterval = 0
    private static var eye: FlickEye?

    static var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    static func note(_ words: String) {
        guard out != nil else {
            return
        }
        lines.append(String(format: "%.3f ", now) + words)
    }

    /// A word from inside a view's body.
    nonisolated static func drawn(_ what: String) {
        MainActor.assumeIsolated {
            note(what)
        }
    }

    static func start() {
        guard out != nil, eye == nil else {
            return
        }
        if let old = class_getInstanceMethod(UIWindow.self, #selector(UIWindow.sendEvent(_:))),
           let new = class_getInstanceMethod(UIWindow.self, #selector(UIWindow.flickSendEvent(_:))) {
            method_exchangeImplementations(old, new)
        }
        eye = FlickEye()
    }

    /// The main thread stands still for so many thousandths, as the test asked: "down 300" after the finger is down, "each 100" after every word of it.
    static func stall(_ isDown: Bool) {
        guard let out = out, let asked = try? String(contentsOfFile: out + ".stall", encoding: .utf8) else {
            return
        }
        let words: [Substring] = asked.split(separator: " ")
        guard words.count == 2, let many = Double(words[1]), many > 0, words[0] == "each" || isDown else {
            return
        }
        Thread.sleep(forTimeInterval: many / 1000)
    }

    static func hears(_ event: UIEvent) {
        for touch in event.allTouches ?? [] {
            let place: CGPoint = touch.location(in: nil)
            note(String(format: "touch %d made %.3f at %.1f %.1f", touch.phase.rawValue, touch.timestamp, place.x, place.y))
            if touch.phase == UITouch.Phase.began {
                watched = touch.gestureRecognizers ?? []
                states = [:]
            } else if watched.isEmpty {
                watched = touch.gestureRecognizers ?? []
            }
        }
    }

    static func looks() {
        for one in watched {
            let id = ObjectIdentifier(one)
            let state: Int = one.state.rawValue
            if state != states[id] ?? 0 {
                states[id] = state
                note("hand \(type(of: one)) on \(one.view.map { String(describing: type(of: $0)) } ?? "nothing") is \(state)")
            }
        }
    }

    static func frame() {
        let time: TimeInterval = now
        if before > 0, time - before > 0.1 {
            note(String(format: "no frame for %.3f", time - before))
        }
        before = time
        looks()
        for scene in UIApplication.shared.connectedScenes {
            guard let windows = (scene as? UIWindowScene)?.windows else {
                continue
            }
            for window in windows {
                rows(window)
            }
        }
        if !lines.isEmpty, let out = out {
            let text: String = lines.joined(separator: "\n") + "\n"
            lines = []
            if let file = FileHandle(forWritingAtPath: out) {
                file.seekToEndOfFile()
                file.write(Data(text.utf8))
                try? file.close()
            } else {
                try? text.write(toFile: out, atomically: false, encoding: .utf8)
            }
        }
    }

    private static func rows(_ view: UIView) {
        if let list = view as? UICollectionView {
            for cell in list.visibleCells {
                let place: CGRect = (cell.layer.presentation() ?? cell.layer).frame
                let aside: CGFloat = min(place.minX, 0)
                var words: String = "row \(Int(cell.frame.midY)) aside \(Int((aside / 10).rounded()) * 10)"
                words += cell.configurationState.isSwiped ? " swiped" : ""
                words += list.hasActiveDrag ? " list drags" : ""
                words += cell.configurationState.cellDragState == .none ? "" : " lifted"
                let id = ObjectIdentifier(cell)
                if shown[id] != words {
                    shown[id] = words
                    note(words)
                }
            }
            return
        }
        for child in view.subviews {
            rows(child)
        }
    }
}

extension UIWindow {
    @objc func flickSendEvent(_ event: UIEvent) {
        let isTouch: Bool = event.type == UIEvent.EventType.touches
        if isTouch {
            FlickTry.hears(event)
        }
        // The two are changed over: this is the window's own.
        flickSendEvent(event)
        if isTouch {
            FlickTry.looks()
            FlickTry.stall((event.allTouches ?? []).contains { $0.phase == UITouch.Phase.began })
        }
    }
}

@MainActor
final class FlickEye: NSObject {
    private var link: CADisplayLink?

    override init() {
        super.init()
        let link = CADisplayLink(target: self, selector: #selector(FlickEye.frame(_:)))
        link.add(to: RunLoop.main, forMode: RunLoop.Mode.common)
        self.link = link
    }

    @objc private func frame(_ link: CADisplayLink) {
        FlickTry.frame()
    }
}

/// Over the app where the test asks for one of Apple's lists, and nothing on any other launch.
struct FlickStage: ViewModifier {
    func body(content: Content) -> some View {
        content
            .onAppear {
                FlickTry.start()
            }
            .overlay {
                if let kind = UserDefaults.standard.string(forKey: "flick.list") {
                    FlickPlainList(moves: kind == "moves")
                }
            }
    }
}

/// A list as Apple's own guide writes it: rows of a word, a swipe to delete and, in one of the two, a row held and dragged to its place.
struct FlickPlainList: View {
    let moves: Bool
    @State private var rows: [String] = ["Plain one", "Plain two", "Plain three", "Plain four"]

    private func put(_ places: IndexSet, at target: Int) {
        rows.move(fromOffsets: places, toOffset: target)
    }

    var body: some View {
        List {
            ForEach(rows, id: \.self) { row in
                Text(verbatim: row)
                    .frame(height: 58)
            }
            .onMove(perform: moves ? put : nil)
            .onDelete { places in
                rows.remove(atOffsets: places)
            }
        }
        .listStyle(.plain)
        .background(Color(uiColor: UIColor.systemBackground))
    }
}

#endif
