// A tap on a map view: one finger, once, on a map that stands still (lead R37). The system's own
// recognizer tells a tap from a drag or a pinch, as it tells the map engine's. It waits until the
// engine's double tap, and its tap and hold, which zoom the map, have failed, as the engine's own
// single tap does (MLNMapView.mm:955-960 at ios-v7.1.0), so neither opens a school on its way. And a
// touch that stops a map still gliding after a drag is the end of that drag (SnowlightCore's
// MapMarks): the finger's touch is timed as it lands, before the map view hears of it.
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
    private let tell: (MapPlace, Double) -> Void
    /// Whether the map stood still as the last touch began.
    private var wasStill = true

    init(on map: SnowlightMapView, lastMoved: @escaping () -> Int64?, tell: @escaping (MapPlace, Double) -> Void) {
        self.map = map
        self.lastMoved = lastMoved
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
    }

    @objc private func tapped(_ recognizer: UITapGestureRecognizer) {
        guard recognizer.state == UIGestureRecognizer.State.ended, wasStill, let map = map else {
            return
        }
        let spot: CLLocationCoordinate2D = map.convert(recognizer.location(in: map), toCoordinateFrom: map)
        tell(MapPlace(lat: spot.latitude, lon: spot.longitude), map.zoomLevel)
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        wasStill = MapMarks.wasStill(touched: DeviceClock.forward(), moved: lastMoved())
        return true
    }
}
