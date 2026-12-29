// For a UI test with a quick finger: how long the app took to hear that the finger was on its way, and whether iOS let the app have it.
// Debug builds only.
//
//     -tour.finger told   a clear point in the window's corner, "tour-finger" to a UI test, whose value says how many fingers the
//                         app has heard and, of the last, the seconds from the moment it went down, by its touch's own time,
//                         until the app heard of it ten points from there, or heard that it was up again, and what iOS did with it,
//                         free, kept or unsaid: "3 0.071 free"
//
// A row that can be held and dragged to its place, and drawn aside to its Delete button, is held once a finger has rested on it for 0.35
// seconds. For the system a finger rests until the app has heard of its moves, and a busy Mac's app hears of them late, all at once:
// then the row was held before the flick that was over long ago was read, and it stays where it is. So Apple's own list does too.
//
// And iOS looks at every finger first, for a gesture of its own. It has a gate on each window for that: until the gate lets go of the
// finger no swipe of the app's gets it, though the app hears of its moves, and where the gate keeps it, none ever does. A Mac that is
// busy enough now and then has it keep a flick in the middle of the page. Of 219 flicks that were written down on iOS 26 and 27 it let
// go of 216 for certain, and each of them uncovered Delete; it kept one, which did not.
//
// A test that says what a flick does has to know both of the finger it made (SchoolsTapTests).

#if DEBUG

import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass

extension Tour {
    /// True on a launch that asks for it.
    static let tellsFinger: Bool = TourPlan.ofThisLaunch != nil && UserDefaults.standard.string(forKey: "tour.finger") == "told"
}

/// Put behind the shell. It draws nothing and takes no touch.
struct TourFinger: UIViewRepresentable {
    func makeUIView(context: Context) -> TourFingerView {
        let view = TourFingerView(frame: CGRect.zero)
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        return view
    }

    func updateUIView(_ view: TourFingerView, context: Context) {}
}

/// The view behind `TourFinger`: it has its window hear every finger, once, and stands the point a test reads in it, behind the app.
final class TourFingerView: UIView {
    private let ear = TourEar(target: nil, action: nil)

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if let window = window, ear.view == nil {
            ear.listen(in: window)
        }
    }
}

/// It hears every finger beside whatever else does, wherever it goes, to its end, and takes none.
final class TourEar: UIGestureRecognizer, UIGestureRecognizerDelegate {
    /// How far the system lets a finger stray that rests.
    private static let rest: CGFloat = 10
    /// What a UI test reads.
    let point = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
    private var down: (place: CGPoint, made: TimeInterval)?
    private var fingers = 0
    private var took: TimeInterval = 0
    /// iOS's own gates that have the last finger too, and what they did with it.
    private var gates: [UIGestureRecognizer] = []
    private var way = Way.unsaid

    private enum Way: String {
        case free, kept, unsaid
    }

    /// The one that listens, on a launch that asks for it.
    fileprivate static weak var shared: TourEar?

    func listen(in window: UIWindow) {
        TourEar.shared = self
        cancelsTouchesInView = false
        delaysTouchesEnded = false
        delegate = self
        window.addGestureRecognizer(self)
        point.isUserInteractionEnabled = false
        point.backgroundColor = .clear
        point.isAccessibilityElement = true
        point.accessibilityIdentifier = "tour-finger"
        say()
        window.insertSubview(point, at: 0)
        // A gate says what it did for a moment only: it is asked at every turn of the app.
        let every = CFRunLoopActivity.allActivities.rawValue
        let look = CFRunLoopObserverCreateWithHandler(nil, every, true, 0) { _, _ in
            MainActor.assumeIsolated {
                TourEar.shared?.askGates()
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), look, CFRunLoopMode.commonModes)
    }

    /// The gates among all that hear this finger. With none of that name iOS keeps no finger, as far as anybody can say.
    private func findGates(of touch: UITouch) {
        gates = ((touch.gestureRecognizers ?? []) + (view?.gestureRecognizers ?? [])).filter { one in
            String(describing: type(of: one)).contains("SystemGestureGate")
        }
        if gates.isEmpty {
            way = Way.free
        }
    }

    private func askGates() {
        guard way == Way.unsaid, !gates.isEmpty else {
            return
        }
        if gates.contains(where: { gate in gate.state == UIGestureRecognizer.State.ended }) {
            way = Way.kept
        } else if gates.contains(where: { gate in gate.state == UIGestureRecognizer.State.failed }) {
            way = Way.free
        } else {
            return
        }
        say()
        Tour.note("iOS's own gate: finger " + way.rawValue)
    }

    // A recognizer hears no more of a finger once another has taken it, as a list's pan takes one that draws a row aside: unless
    // it goes on beside the other. This one does, beside every other, and holds none back.
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
        false
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
        false
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        true
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first {
            down = (touch.location(in: nil), touch.timestamp)
            way = Way.unsaid
            findGates(of: touch)
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first, let from = down?.place {
            let now: CGPoint = touch.location(in: nil)
            if hypot(now.x - from.x, now.y - from.y) >= TourEar.rest {
                tell()
            }
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        state = .failed
    }

    /// Once for each finger.
    private func tell() {
        guard let made = down?.made else {
            return
        }
        down = nil
        fingers += 1
        took = ProcessInfo.processInfo.systemUptime - made
        say()
        Tour.note("finger \(fingers) was heard on its way, or up, after \(Int(took * 1000)) ms")
    }

    private func say() {
        point.accessibilityValue = "\(fingers) \(took) " + way.rawValue
    }
}

#endif
