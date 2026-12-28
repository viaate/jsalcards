// The piece of map over a page's panel, as fingers find it. On a phone My School's panel and Call it's lie in
// the system's scroll view, which fills the window, and its empty top is what a finger on the map meets, not
// the map view behind it. So that piece is this clear view, and the map hears its fingers here: the engine's
// own recognizers, and the app's tap (Map/MapTaps.swift), are handed to it as a finger comes down
// (MapHost.hear), so a drag, a pinch and a double tap do just what they do on the map itself.
//
// A finger that starts here is the map's to the end: no drag of the scroll view, nor of the panel
// (Panel/PanelDrag.swift), may begin with it. One that starts on the panel never meets this view.
//
// The pad's top leading corner is the page's, and the map's too while the page is not scrolled. VoiceOver
// passes over it, as over the map.

import SnowlightCore
import SwiftUI
import UIKit

struct MapPad: UIViewRepresentable {
    let host: MapHost
    /// What a tap where no school is does; nil for nothing.
    let tapped: (() -> Void)?
    /// Lets the panel down, as the map begins to move under a hand; nil where it stays.
    var letsDown: (() -> Void)?
    /// Has the map fill the window, before the finger that has just come down moves anything; nil where it does or need not.
    var opens: (() -> Void)?

    func makeUIView(context: Context) -> MapPadView {
        let pad = MapPadView(frame: CGRect.zero)
        pad.isMultipleTouchEnabled = true
        updateUIView(pad, context: context)
        return pad
    }

    func updateUIView(_ pad: MapPadView, context: Context) {
        pad.host = host
        pad.tapped = tapped
        pad.letsDown = letsDown
        pad.opens = opens
    }
}

final class MapPadView: UIView {
    weak var host: MapHost?
    var tapped: (() -> Void)?
    var letsDown: (() -> Void)?
    var opens: (() -> Void)?

    /// Asked as a finger comes down, before anything is told of it.
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit: UIView? = super.hitTest(point, with: event)
        if hit === self {
            host?.hear(on: self)
            host?.finger = MapFinger(act: tapped, letsDown: letsDown)
            if event?.type == UIEvent.EventType.touches, let act = opens {
                // Nothing may be published while a hit is looked for.
                Task { @MainActor in
                    act()
                }
            }
        }
        return hit
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        host?.touchesBegan(touches, with: event)
    }

    /// Asked of the view under the finger before any drag that would take the finger away may begin, also one of
    /// a view it lies in.
    override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        if gestureRecognizer.view !== self && gestureRecognizer is UIPanGestureRecognizer {
            return false
        }
        return super.gestureRecognizerShouldBegin(gestureRecognizer)
    }
}
