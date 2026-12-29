// A tap on a map view: one finger, once, on a map that stands still (lead R37). The system's own
// recognizer tells a tap from a drag or a pinch, as it tells the map engine's. It waits until the
// engine's double tap, and its tap and hold, which zoom the map, have failed, as the engine's own
// single tap does (MLNMapView.mm:955-960 at ios-v7.1.0), so neither opens a school on its way. And a
// touch that stops a map still gliding after a drag is the end of that drag (SnowlightCore's
// MapMarks): the finger's touch is timed as it lands, before the map view hears of it. A tap that did
// nothing but stop a flight of the app's has it go on to where it was going, as the site does: the
// engine stops one at any touch (MLNMapView.mm:2144-2155). And the second tap of a double, where the
// engine's own double tap does not take the two, is left out, as the site leaves it out: the first has
// moved the map from under the finger.
//
// What is told is where on the map the finger was, and how close the map is: this file names no
// school and knows none.

import CoreLocation
import MapLibre
import SnowlightCore
import UIKit

@MainActor
final class MapTaps: NSObject, UIGestureRecognizerDelegate {
    private weak var map: SnowlightMapView?
    /// When the map last moved, on the clock that only moves forward.
    private let lastMoved: () -> Int64?
    /// Told of a tap on a map that moved as the finger landed.
    private let stopped: () -> Void
    private let tell: (MapPlace, Double) -> Void
    /// When the last touch began, on the same clock, and whether the map stood still then.
    private var touched: Int64 = 0
    private var wasStill = true
    /// The last tap told of: when its touch began, and where on the view it was.
    private var last: (touched: Int64, at: CGPoint)?

    init(
        on map: SnowlightMapView,
        lastMoved: @escaping () -> Int64?,
        stopped: @escaping () -> Void,
        tell: @escaping (MapPlace, Double) -> Void
    ) {
        self.map = map
        self.lastMoved = lastMoved
        self.stopped = stopped
        self.tell = tell
        super.init()
        let tap = UITapGestureRecognizer(target: self, action: #selector(MapTaps.tapped(_:)))
        tap.delegate = self
        for other in map.gestureRecognizers ?? [] {
            let isDouble: Bool = ((other as? UITapGestureRecognizer)?.numberOfTapsRequired ?? 0) > 1
            let isTapAndHold: Bool = ((other as? UILongPressGestureRecognizer)?.numberOfTapsRequired ?? 0) > 0
            if isDouble || isTapAndHold {
                tap.require(toFail: other)
            }
        }
        map.addGestureRecognizer(tap)
        #if DEBUG
        // Beside the engine's own ear, which it heard first: only told, for a test whose drag did nothing.
        for case let pan as UIPanGestureRecognizer in map.gestureRecognizers ?? [] where pan.maximumNumberOfTouches == 1 {
            pan.addTarget(self, action: #selector(MapTaps.dragged(_:)))
        }
        #endif
    }

    #if DEBUG
    @objc private func dragged(_ recognizer: UIPanGestureRecognizer) {
        Tour.noteMapDrag(recognizer)
    }
    #endif

    @objc private func tapped(_ recognizer: UITapGestureRecognizer) {
        guard recognizer.state == UIGestureRecognizer.State.ended, let map = map else {
            return
        }
        guard wasStill else {
            stopped()
            return
        }
        let at: CGPoint = recognizer.location(in: map)
        if let last = last {
            let dx = Double(at.x - last.at.x)
            let dy = Double(at.y - last.at.y)
            if MapMarks.isSecond(touched: touched, before: last.touched, dx: dx, dy: dy) {
                return
            }
        }
        last = (touched: touched, at: at)
        let spot: CLLocationCoordinate2D = map.convert(at, toCoordinateFrom: map)
        tell(MapPlace(lat: spot.latitude, lon: spot.longitude), map.zoomLevel)
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        touched = DeviceClock.forward()
        wasStill = MapMarks.wasStill(touched: touched, moved: lastMoved())
        #if DEBUG
        Tour.noteMapTouch(at: touch.location(in: nil), made: touch.timestamp)
        TouchWatch.touch(made: touch.timestamp)
        #endif
        return true
    }
}
