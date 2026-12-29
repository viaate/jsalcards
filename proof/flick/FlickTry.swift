// A try, on one branch only: what the app hears of a finger on a row and what becomes of the row, moment by moment, written to a file of
// the test's, with every change of the phone's look and every time the list is drawn; and, on request, such a change or a drawing of the
// whole page anew at a set moment after the finger went down.

#if DEBUG

import ObjectiveC
import SwiftUI
import UIKit

@MainActor
enum FlickTry {
    /// Where it writes: where the proof says, and for the app's own test of the flick, which says nothing, a file of the Mac's.
    static let out: String? = ProcessInfo.processInfo.environment["FLICK_OUT"]
        ?? (UserDefaults.standard.string(forKey: "tour.name") == "ui-schools-flick" ? "/tmp/flick-heard.txt" : nil)
    private static var state = -1
    private static var lines: [String] = []
    private static var states: [ObjectIdentifier: Int] = [:]
    private static var watched: [UIGestureRecognizer] = []
    private static var shown: [ObjectIdentifier: String] = [:]
    private static var looks: [ObjectIdentifier: Int] = [:]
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
        note("the app starts")
        for name in [UIApplication.willResignActiveNotification, UIApplication.didBecomeActiveNotification, UIApplication.didEnterBackgroundNotification] {
            _ = NotificationCenter.default.addObserver(forName: name, object: nil, queue: OperationQueue.main) { _ in
                MainActor.assumeIsolated {
                    FlickTry.note("the app is told: " + name.rawValue)
                }
            }
        }
    }

    /// Whether the list is held to be the same while its rows are.
    nonisolated static let equal: Bool = ProcessInfo.processInfo.environment["FLICK_EQUAL"] == "1"

    /// What the test asked for, so many thousandths after a finger went down: "look 100" the other look, "page 100" the page drawn anew
    /// though nothing in it changed, "pages 100" that over and over for two seconds.
    static func ask() {
        guard let out = out, let asked = try? String(contentsOfFile: out + ".ask", encoding: .utf8) else {
            return
        }
        let words: [Substring] = asked.split(separator: " ")
        guard words.count == 2, let many = Double(words[1]) else {
            return
        }
        let what = String(words[0])
        for turn in 0..<(what == "pages" ? max(1, Int(2000 / max(many, 1))) : 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(turn + 1) * many / 1000) {
                MainActor.assumeIsolated {
                    FlickTry.change(what)
                }
            }
        }
    }

    private static func change(_ what: String) {
        note("asked: " + what)
        guard what == "look" else {
            ThisInstall.shared.objectWillChange.send()
            return
        }
        for scene in UIApplication.shared.connectedScenes {
            for window in (scene as? UIWindowScene)?.windows ?? [] {
                window.overrideUserInterfaceStyle = window.traitCollection.userInterfaceStyle == .dark ? .light : .dark
            }
        }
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

    static func hands() {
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
        hands()
        if UIApplication.shared.applicationState.rawValue != state {
            state = UIApplication.shared.applicationState.rawValue
            note("the app's state is \(state)")
        }
        for scene in UIApplication.shared.connectedScenes {
            guard let windows = (scene as? UIWindowScene)?.windows else {
                continue
            }
            for window in windows {
                let look: Int = window.traitCollection.userInterfaceStyle.rawValue
                if looks[ObjectIdentifier(window)] != look {
                    looks[ObjectIdentifier(window)] = look
                    note("the look of \(type(of: window)) is \(look == 2 ? "dark" : "light")")
                }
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
            FlickTry.hands()
            if (event.allTouches ?? []).contains(where: { $0.phase == UITouch.Phase.began }) {
                FlickTry.ask()
            }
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

struct FlickStage: ViewModifier {
    func body(content: Content) -> some View {
        content
            .onAppear {
                FlickTry.start()
            }
    }
}

extension SavedSchoolsList: Equatable {
    nonisolated static func == (one: SavedSchoolsList, other: SavedSchoolsList) -> Bool {
        FlickTry.equal && one.section == other.section
    }
}

#endif
