// The app's one map view (M3 2.4, 6.1): MapLibre's MLNMapView, hidden from accessibility, and
// the one element VoiceOver finds over it. The map view is made only by
// init(frame:styleJSON:), which it inherits and does not change (rule map.view): the style
// text it is handed is all it loads.
//
// Why the element is a view of its own (M3 2.6, U7's fallback, lead ruling MV-2): step 3a2's
// first run read the framework's hidden logo, "Mapbox", under the map view held to one
// element (MLNMapView.mm:811-817 at ios-v7.1.0). So the map view and everything under it are
// hidden from accessibility (accessibilityElementsHidden, on the map view and on each view
// under it, at every layout), and the one element is MapElement: a clear view over the map,
// with the same frame, that takes no touches (Map/MapHost.swift), so gestures reach the map.
//
// What VoiceOver finds on MapElement, as the site's map canvas is one labelled region a
// screen reader stops on (M3 6.1, lead ruling MC-B18, read for this element):
//
//   - one element: true from isAccessibilityElement, but behind a page that shows a strip of the map alone;
//   - its label, set from the screen model's mapLabel through Shell/Shown.swift
//     (Map/MapHost.swift);
//   - no value: nil from accessibilityValue;
//   - no children: 0 from accessibilityElementCount;
//   - one trait, allowsDirectInteraction: VoiceOver offers no swipe that zooms the map (the
//     framework's Adjustable is on the hidden map view only, :703-704, :3761-3769), and a
//     VoiceOver user can still move the map by touch.
//
// Each setter still passes its value on, so nothing else about the views changes; what is
// read is what the getters give.
//
// One more thing the map view does: it says when it has been laid out, so that the camera is
// set once the view has its size (Map/MapHost.swift; on a view of no size the engine does not
// keep the camera it is given, as step 1b's probe found).

import MapLibre
import UIKit

final class SnowlightMapView: MLNMapView {
    /// Called after each layout, once the view has been given its size.
    var laidOut: (() -> Void)?

    override func layoutSubviews() {
        super.layoutSubviews()
        SnowlightMapView.hideFromAccessibility(subviews)
        laidOut?()
    }

    /// Hides each view, and every view under it, from accessibility.
    private static func hideFromAccessibility(_ views: [UIView]) {
        for view in views {
            view.accessibilityElementsHidden = true
            hideFromAccessibility(view.subviews)
        }
    }

    override var accessibilityElementsHidden: Bool {
        get {
            true
        }
        set {
            super.accessibilityElementsHidden = newValue
        }
    }

    override var isAccessibilityElement: Bool {
        get {
            false
        }
        set {
            super.isAccessibilityElement = newValue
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

/// The one element VoiceOver finds on the map: a clear view over it.
final class MapElement: UIView {
    /// Whether it is to be found: not behind a page that shows only a strip of the map.
    var isOpen = true {
        didSet {
            super.accessibilityLabel = isOpen ? words : nil
            super.accessibilityElementsHidden = !isOpen
        }
    }
    /// The label it was given last, kept while it is not to be found.
    private var words: String?

    override var isAccessibilityElement: Bool {
        get {
            isOpen
        }
        set {
            super.isAccessibilityElement = newValue
        }
    }

    override var accessibilityLabel: String? {
        get {
            isOpen ? words : nil
        }
        set {
            words = newValue
            super.accessibilityLabel = isOpen ? newValue : nil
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
