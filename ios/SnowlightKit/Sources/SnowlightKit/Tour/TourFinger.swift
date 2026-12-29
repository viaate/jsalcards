// For a UI test with a quick finger: how long the app took to hear that the finger was on its way. Debug builds only.
//
//     -tour.finger told   a clear point in the window's corner, "tour-finger" to a UI test, whose value says how many fingers the
//                         app has heard and, of the last, the seconds from the moment it went down, by its touch's own time,
//                         until the app heard of it ten points from there, or heard that it was up again: "3 0.071".
//                         The notes tell each finger's whole story: where, when made, when heard, and what took it
//
// A row that can be held and dragged to its place, and drawn aside to its Delete button, is held once a finger has rested on it for 0.35
// seconds. For the system a finger rests until the app has heard of its moves, and a busy Mac's app hears of them late, all at once:
// then the row was held before the flick that was over long ago was read, and it stays where it is. So Apple's own list does too. A test
// that says what a flick does has to know whether the app was told of one in time (SchoolsTapTests).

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
    /// The finger's own story for the notes: where it was, when its touch was made and when the app heard of it, and what had taken it by then.
    private var story: [String] = []
    private var start: TimeInterval = 0
    private var taken = ""

    func listen(in window: UIWindow) {
        cancelsTouchesInView = false
        delaysTouchesEnded = false
        delegate = self
        window.addGestureRecognizer(self)
        point.isUserInteractionEnabled = false
        point.backgroundColor = .clear
        point.isAccessibilityElement = true
        point.accessibilityIdentifier = "tour-finger"
        point.accessibilityValue = "0 0"
        window.insertSubview(point, at: 0)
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
            story = []
            taken = ""
            start = touch.timestamp
            keep("down", touch)
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first {
            keep("moved", touch)
            let now: CGPoint = touch.location(in: nil)
            if let from = down?.place, hypot(now.x - from.x, now.y - from.y) >= TourEar.rest {
                tell()
            }
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        close("up", touches.first)
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        close("taken back", touches.first)
        state = .failed
    }

    /// Once for each finger.
    private func tell() {
        guard let made = down?.made else {
            return
        }
        down = nil
        fingers += 1
        let took: TimeInterval = ProcessInfo.processInfo.systemUptime - made
        point.accessibilityValue = "\(fingers) \(took)"
        Tour.note("finger \(fingers) was heard on its way, or up, after \(Int(took * 1000)) ms")
    }

    private func keep(_ word: String, _ touch: UITouch) {
        let place: CGPoint = touch.location(in: nil)
        let made = Int((touch.timestamp - start) * 1000)
        let heard = Int((ProcessInfo.processInfo.systemUptime - start) * 1000)
        story.append("\(word) \(Int(place.x)),\(Int(place.y)) made \(made) heard \(heard)")
        // State 1 is begun, 2 changed, 3 ended, 4 cancelled.
        let others: [UIGestureRecognizer] = (touch.gestureRecognizers ?? []).filter { one in
            one !== self && (1...4).contains(one.state.rawValue)
        }
        let now: String = others.map { one in "\(type(of: one)) \(one.state.rawValue)" }.joined(separator: " + ")
        if now != taken {
            taken = now
            story.append("[\(now.isEmpty ? "nothing" : now)]")
        }
    }

    /// The whole story at the finger's end, and whether a row stands open then, half a second and two seconds later.
    private func close(_ word: String, _ touch: UITouch?) {
        if let last = touch {
            keep(word, last)
        }
        let number = fingers
        let look: String = view?.traitCollection.userInterfaceStyle == .dark ? "dark" : "light"
        Tour.note("finger \(number)'s story, in ms, in the \(look) look: " + story.joined(separator: ", "))
        for later in [0, 500, 2000] {
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(later)) { [weak self] in
                MainActor.assumeIsolated {
                    if let window = self?.view {
                        Tour.note("finger \(number), \(later) ms on: \(TourEar.opened(in: window)) rows open")
                    }
                }
            }
        }
    }

    /// How many rows of the lists under a view are drawn aside to their buttons.
    private static func opened(in view: UIView) -> Int {
        if let list = view as? UICollectionView {
            return list.visibleCells.filter { cell in cell.configurationState.isSwiped }.count
        }
        return view.subviews.reduce(0) { sum, child in sum + opened(in: child) }
    }
}

#endif
