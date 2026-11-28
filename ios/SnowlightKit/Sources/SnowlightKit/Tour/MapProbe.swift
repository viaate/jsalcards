// The map engine's probe (M3 part 1, step 1b; PLAN M0c): one screen of the picture tour
// that answers a question about the machine, not about the app. Debug builds only, and
// reachable only through the tour (a launch with -tour.screen map-probe). It stands in
// place of the shell, as the Metal probe does (MetalProbe.swift): no tab bar, no tab.
// It is removed when the app's own map view comes in (step 3a2).
//
// The question: does MapLibre Native draw in a picture of the simulator's screen on a
// hosted Mac? What the screen holds is one MLNMapView over the whole window, made with
// init(frame:styleJSON:) (rule map.view) from a style written here:
//
//   - a background layer, #12a594 (the probe teal the Metal probe clears its view to);
//   - one circle layer, #ffffff, radius 24 pt, from three points in a shape source: the
//     middle one at the camera's center (lon 0, lat 0, zoom 1), the other two 100 pt to its
//     left and right (zoom 1 draws the world 1024 pt wide, so 100 pt is 35.15625 degrees of
//     longitude, the same everywhere along the equator).
//
// Before the view is made the tour sets the engine's log level and its handler and puts its
// network guard in place (Tour.prepareMapEngine), and the view's content inset is held at
// zero (automaticallyAdjustsContentInset off, contentInset zero), so the camera sits at the
// window's middle.
//
// When the map has rendered in full and then gone idle, or after 20 s, the tour writes the
// picture's facts file (Documents/tour/<picture>.facts.txt: the views made, the requests,
// idle or not, the seconds to idle, the window, the content inset, the framework's
// version and every message the engine logged; Tour.mapFactLines) and then its words
// file, which is empty: the probe shows no word. Whether the teal and the white show in
// the picture is not something the app can know: ios/tools/pixels.swift reads them and
// prints yes or no, never as a failure.

#if DEBUG

import Foundation
import MapLibre
import SwiftUI
import UIKit

/// The map probe screen. It stands in place of the shell on the one launch that asks for it.
struct MapProbeScreen: View {
    let plan: TourPlan

    var body: some View {
        MapProbeSurface(plan: plan)
            .ignoresSafeArea()
            .onAppear {
                guard Tour.begin() else {
                    return
                }
                UIView.setAnimationsEnabled(false)
                Tour.note("showing " + plan.screenName + " for the picture " + plan.name)
            }
    }
}

/// The map view, as SwiftUI holds it. Made once.
struct MapProbeSurface: UIViewRepresentable {
    let plan: TourPlan

    func makeCoordinator() -> MapProbeWatch {
        MapProbeWatch(plan: plan)
    }

    func makeUIView(context: Context) -> MLNMapView {
        // The engine's log level and handler, and the network guard, before the first view.
        Tour.prepareMapEngine()
        let map = MLNMapView(frame: .zero, styleJSON: MapProbe.style)
        map.automaticallyAdjustsContentInset = false
        map.contentInset = UIEdgeInsets.zero
        map.prefetchesTiles = false
        map.delegate = context.coordinator
        context.coordinator.made(map)
        return map
    }

    func updateUIView(_ map: MLNMapView, context: Context) {
        // Nothing changes after the view is made.
    }
}

/// Watches the one map view: when it has rendered in full and gone idle, or when the limit
/// has passed, the facts and the words file are written, once.
final class MapProbeWatch: NSObject, MLNMapViewDelegate {
    private let plan: TourPlan
    private var started: TimeInterval = 0
    private var fullyRendered = false
    private var written = false

    init(plan: TourPlan) {
        self.plan = plan
        super.init()
    }

    /// Called once, right after the view is made.
    func made(_ map: MLNMapView) {
        Tour.mapViewsMade += 1
        started = ProcessInfo.processInfo.systemUptime
        Tour.note("made the map view, with the probe's style")
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(MapProbe.limit)) { [weak self, weak map] in
            guard let self = self, let map = map else {
                return
            }
            if !self.written {
                Tour.note("the map did not go idle after a full render within " + String(MapProbe.limit) + " s")
            }
            self.finish(map, idle: false)
        }
    }

    func mapViewDidFinishRenderingMap(_ mapView: MLNMapView, fullyRendered: Bool) {
        if fullyRendered {
            self.fullyRendered = true
        }
    }

    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {
        if fullyRendered {
            finish(mapView, idle: true)
        }
    }

    func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
        Tour.note("the map did not load: " + String(describing: error))
    }

    /// Writes the facts, then the empty words file, once. What comes later changes nothing.
    private func finish(_ map: MLNMapView, idle: Bool) {
        if written {
            return
        }
        written = true
        let seconds: TimeInterval? = idle ? ProcessInfo.processInfo.systemUptime - started : nil
        Tour.writeMapFacts(Tour.mapFactLines(map: map, idle: idle, seconds: seconds, limit: MapProbe.limit), for: plan)
        Tour.write([], for: plan)
    }
}

/// The probe's style and its limit.
enum MapProbe {
    /// How long the tour waits for the map to go idle before it writes the facts anyway.
    static let limit = 20

    /// The probe's style: the teal ground and the three white circles.
    static let style = #"""
    {
      "version": 8,
      "name": "map-probe",
      "center": [0, 0],
      "zoom": 1,
      "sources": {
        "probe": {
          "type": "geojson",
          "data": {
            "type": "FeatureCollection",
            "features": [
              {"type": "Feature", "properties": {}, "geometry": {"type": "Point", "coordinates": [-35.15625, 0]}},
              {"type": "Feature", "properties": {}, "geometry": {"type": "Point", "coordinates": [0, 0]}},
              {"type": "Feature", "properties": {}, "geometry": {"type": "Point", "coordinates": [35.15625, 0]}}
            ]
          }
        }
      },
      "layers": [
        {"id": "probe-ground", "type": "background", "paint": {"background-color": "#12a594"}},
        {"id": "probe-circles", "type": "circle", "source": "probe", "paint": {"circle-color": "#ffffff", "circle-radius": 24}}
      ]
    }
    """#
}

#endif
