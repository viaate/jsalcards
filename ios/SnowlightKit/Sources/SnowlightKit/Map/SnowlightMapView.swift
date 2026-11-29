// The app's one map view (M3 2.4, 6.1): MapLibre's MLNMapView, with the accessibility of one
// element. It is made only by init(frame:styleJSON:), which it inherits and does not change
// (rule map.view): the style text it is handed is all it loads.
//
// What VoiceOver finds on it, as the site's map canvas is one labelled region a screen reader
// stops on (M3 6.1, lead ruling MC-B18):
//
//   - one element: true from isAccessibilityElement. The framework leaves UIKit's default, NO
//     (its own line is commented out, MLNMapView.mm:694 at ios-v7.1.0), and serves its
//     compass, attribution button, annotations, places and roads as children instead;
//   - its label, set from the screen model's mapLabel through Shell/Shown.swift
//     (Map/MapHost.swift), after the framework's own "Map" (:701);
//   - no value: nil from accessibilityValue, where the framework's says the zoom and the
//     places in view (:3240);
//   - no children: 0 from accessibilityElementCount (:3346);
//   - one trait, allowsDirectInteraction, where the framework sets AllowsDirectInteraction |
//     Adjustable (:703-704): with Adjustable gone VoiceOver offers no swipe that zooms the map
//     (:3761-3769), and a VoiceOver user can still move it by touch.
//
// Each setter still passes the framework's value on, so nothing else about the view changes;
// what is read is what the getters give.
//
// One more thing it does: it says when it has been laid out, so that the camera is set once
// the view has its size (Map/MapHost.swift; on a view of no size the engine does not keep the
// camera it is given, as step 1b's probe found).

import MapLibre
import UIKit

final class SnowlightMapView: MLNMapView {
    /// Called after each layout, once the view has been given its size.
    var laidOut: (() -> Void)?

    override func layoutSubviews() {
        super.layoutSubviews()
        laidOut?()
    }

    override var isAccessibilityElement: Bool {
        get {
            true
        }
        set {
            super.isAccessibilityElement = newValue
        }
    }

    override var accessibilityTraits: UIAccessibilityTraits {
        get {
            UIAccessibilityTraits.allowsDirectInteraction
        }
        set {
            super.accessibilityTraits = newValue
        }
    }

    override var accessibilityValue: String? {
        get {
            nil
        }
        set {
            super.accessibilityValue = newValue
        }
    }

    override func accessibilityElementCount() -> Int {
        0
    }
}
