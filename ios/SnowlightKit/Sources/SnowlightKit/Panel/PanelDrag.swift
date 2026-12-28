// How a finger moves a panel over the map: every panel that draws a grabber follows it between its
// heights and settles on one when it is let go. What the heights are, whose a drag is, and where the
// panel comes to rest is SnowlightCore's arithmetic (State/PanelHeights.swift); this file hands it
// the finger and does what it says.
//
// The drag is a pan of UIKit's own, the kind a scroll view's is, so the two are never at work
// together: it is asked at the drag's first points whether it takes it, and the scroll in the panel
// waits for that answer (`shouldBeRequiredToFailBy`). A drag it does not take, or one that runs
// across, is the scroll's, or a row's swipe, as if there were no panel. A drag it takes ends the
// touch on what is under it, so no button goes off with it. The speed it tells at the end may be that of
// the finger's last move, also where the finger has stood still since; so the pan keeps when that was
// (`FingerPan`), and only a finger still on its way throws the panel.
//
// The grabber is a button too: a tap, or VoiceOver's double tap, takes the panel down, and from its
// lowest place up. For a person who asked for less motion the panel is where it settles at once.

import SnowlightCore
import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass

/// UIKit's pan, which also says how long its finger had stood still when it let go.
final class FingerPan: UIPanGestureRecognizer {
    /// When the finger last moved, by its touch's own time, not the time it is heard of here: a busy
    /// app hears of both late.
    private var lastMove: TimeInterval = 0
    /// How many seconds it had stood still when it let go.
    private(set) var stood: TimeInterval = 0

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first {
            lastMove = touch.timestamp
            #if DEBUG
            Tour.noteTouch(down: true, at: touch.location(in: nil), made: touch.timestamp)
            #endif
        }
        super.touchesBegan(touches, with: event)
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        // Also called where only the finger's weight has changed.
        if let touch = touches.first(where: { one in one.location(in: nil) != one.previousLocation(in: nil) }) {
            lastMove = touch.timestamp
        }
        super.touchesMoved(touches, with: event)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first {
            stood = touch.timestamp - lastMove
            #if DEBUG
            Tour.noteTouch(down: false, at: touch.location(in: nil), made: touch.timestamp)
            #endif
        }
        super.touchesEnded(touches, with: event)
    }

    #if DEBUG
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        Tour.noteTouch(down: false, at: nil, made: event.timestamp)
        super.touchesCancelled(touches, with: event)
    }
    #endif
}

/// The drag that moves a panel.
struct PanelPan: UIGestureRecognizerRepresentable {
    /// Whether a drag that begins now is the panel's: down or up, and where in the window the finger
    /// went down.
    let takes: (Bool, CGFloat) -> Bool
    /// The finger is this far below where it took the panel; above it, less than 0.
    let moved: (CGFloat) -> Void
    /// It let go there, moving down at so many points a second; 0 where it had stood still.
    let ended: (CGFloat, CGFloat) -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator {
        Coordinator(takes: takes)
    }

    func makeUIGestureRecognizer(context: Context) -> FingerPan {
        let pan = FingerPan(target: nil, action: nil)
        pan.maximumNumberOfTouches = 1
        pan.delegate = context.coordinator
        return pan
    }

    func updateUIGestureRecognizer(_ recognizer: FingerPan, context: Context) {
        context.coordinator.takes = takes
    }

    func handleUIGestureRecognizerAction(_ recognizer: FingerPan, context: Context) {
        switch recognizer.state {
        case .began:
            // From here on, and not from where the finger went down: the panel does not jump.
            recognizer.setTranslation(CGPoint.zero, in: nil)
            moved(0)
        case .changed:
            moved(recognizer.translation(in: nil).y)
        case .ended:
            let way: CGFloat = recognizer.translation(in: nil).y
            let speed: CGFloat = recognizer.velocity(in: nil).y
            #if DEBUG
            Tour.noteDrag(way: way, speed: speed, stood: recognizer.stood)
            #endif
            ended(way, CGFloat(PanelHeights.thrown(at: Double(speed), stood: recognizer.stood)))
        case .cancelled:
            ended(recognizer.translation(in: nil).y, 0)
        case .possible, .failed:
            // One that never began is not the panel's.
            break
        @unknown default:
            break
        }
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        var takes: (Bool, CGFloat) -> Bool

        init(takes: @escaping (Bool, CGFloat) -> Bool) {
            self.takes = takes
            super.init()
        }

        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let pan = gestureRecognizer as? UIPanGestureRecognizer else {
                return false
            }
            let speed: CGPoint = pan.velocity(in: nil)
            // One that runs across is a row's swipe.
            guard abs(speed.y) > abs(speed.x) else {
                return false
            }
            let start: CGFloat = pan.location(in: nil).y - pan.translation(in: nil).y
            return takes(speed.y > 0, start)
        }

        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer,
            shouldBeRequiredToFailBy otherGestureRecognizer: UIGestureRecognizer
        ) -> Bool {
            otherGestureRecognizer is UIPanGestureRecognizer && otherGestureRecognizer.view is UIScrollView
        }
    }
}

/// Lets a finger move the panel it is put on.
struct MovesPanel: ViewModifier {
    let heights: PanelHeights
    /// Where the panel's top edge is while no finger has it, from the window's top.
    let standing: CGFloat
    /// How far what the panel holds is scrolled.
    let kept: KeptScroll
    /// Whether the panel's top edge, where its grabber is, stays where it is as its content scrolls.
    let holdsGrabber: Bool
    /// Where the finger has it; nil while none does.
    @Binding var dragged: CGFloat?
    /// Called with the height it settles on.
    let settle: (Double) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .gesture(
                PanelPan(
                    takes: { down, place in
                        heights.takes(
                            down: down,
                            from: grabberStands ? Double(place) : Double.infinity,
                            at: Double(standing),
                            scrolled: Double(kept.offset),
                            more: Double(kept.more)
                        )
                    },
                    moved: { way in
                        kept.isHeld = true
                        dragged = CGFloat(heights.held(Double(standing + way)))
                    },
                    ended: { way, speed in
                        let top: Double = heights.settled(Double(standing + way), speed: Double(speed))
                        withAnimation(MovesPanel.settling(reduceMotion)) {
                            dragged = nil
                            settle(top)
                        }
                        // Once this touch is over for whatever else heard it.
                        Task { @MainActor in
                            kept.isHeld = false
                        }
                    }
                )
            )
            // A fold under the finger takes this panel away, and the drag's own end may go with it: what
            // outlives the panel, the page's `kept` and Pick's `dragged`, is let go of here.
            .onAppear {
                letGo()
            }
            .onDisappear {
                letGo()
            }
    }

    /// Whether the grabber is at the panel's top edge now: where it goes up with the page, only while no
    /// scroll can lift it, which is at the lowest place, or with nothing to scroll.
    private var grabberStands: Bool {
        holdsGrabber || Double(standing) >= heights.lowest || (kept.offset <= 0.5 && kept.more <= 0.5)
    }

    private func letGo() {
        kept.isHeld = false
        dragged = nil
    }

    /// How a panel let go comes to rest; nil, at once, for less motion.
    static func settling(_ reduceMotion: Bool) -> Animation? {
        reduceMotion ? nil : Animation.spring(response: 0.35, dampingFraction: 0.86)
    }
}

/// A panel's grabber: the drawing's own mark, which a finger drags and which a tap turns over. Drawn
/// only on a panel that moves.
struct PanelGripButton<Mark: View>: View {
    /// Whether a tap takes the panel down.
    let lowers: Bool
    let kept: KeptScroll
    let turn: () -> Void
    private let mark: Mark

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// How wide the button is, and how far down the panel it reaches: over the mark and the empty
    /// ground under it, and no word of the panel's first row.
    static var width: CGFloat { 120 }
    static var height: CGFloat { CGFloat(PanelHeights.handle) }

    init(lowers: Bool, kept: KeptScroll, turn: @escaping () -> Void, @ViewBuilder mark: () -> Mark) {
        self.lowers = lowers
        self.kept = kept
        self.turn = turn
        self.mark = mark()
    }

    var body: some View {
        Button {
            #if DEBUG
            Tour.noteGrabberTap(lowers: lowers, isHeld: kept.isHeld)
            #endif
            // The end of a drag that began on the grabber is no tap on it.
            if kept.isHeld {
                return
            }
            withAnimation(MovesPanel.settling(reduceMotion)) {
                turn()
            }
        } label: {
            mark
                .frame(width: PanelGripButton.width, height: PanelGripButton.height, alignment: Alignment.top)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(PanelGrip.label(lowers: lowers).text)
    }
}

/// Where the scroll that lifts a panel off its rest comes to a stop: at the rest, or with the panel
/// at the top of the screen; past that its page scrolls freely.
struct SettlesPanel: ScrollTargetBehavior {
    let kept: KeptScroll
    /// How far the panel's top edge is from its rest to the top of the screen.
    let reach: CGFloat

    func updateTarget(_ target: inout ScrollTarget, context: TargetContext) {
        target.rect.origin.y = CGFloat(
            PanelHeights.landing(
                from: Double(kept.offset),
                to: Double(target.rect.minY),
                top: Double(min(reach, kept.more))
            )
        )
    }
}
