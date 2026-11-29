// The one shared map view behind the tab bar (M3 2.4). The root view holds it and draws it
// behind the system's TabView, in a ZStack (Shell/RootView.swift); it is made once, with
// init(frame:styleJSON:) and the style text of Map/MapStyles.swift, and never made again on
// a tab switch, a look switch or a fold. The Map tab leaves its page clear over it
// (Map/MapScreen.swift); every other tab covers it with its page color.
//
// Debug builds only, all of it (rule map.host: MapHost( and SnowlightMapView( are refused
// outside #if DEBUG in every kit file). In M3 the app has no data, so only a launch of the
// debug tour that asks for a map makes it (-tour.camera, or -tour.thenTab map), and a
// release build holds none of it: it makes no map view and sends no request. The step that
// lets a release build make the map, with the guard that goes with it, is M5's.
//
// What it sets on the view, before the view's first layout:
//
//   - the content inset held at zero (automaticallyAdjustsContentInset off), so the camera
//     sits at the window's middle, where SnowlightCore's home view puts it (2.4, "Where the
//     camera sits"); the site's viewLimits takes the insets into the home view itself;
//   - no rotation and no pitch, as the site's map options (2.2 row 11);
//   - the compass, the logo and the attribution button off (2.1);
//   - the delegate below.
//
// Once the Map tab has measured its window and insets and the view has its size: the screen
// model for them (SnowlightCore's mapModel(_:)), and from it the zoom limits, the area the
// screen stays inside (maximumScreenBounds, which sets the engine's bounds and its screen
// constrain mode) and the camera: the home view the first time, the nearest allowed camera
// after a change of window. The view's VoiceOver label is the model's mapLabel, set through
// Shell/Shown.swift. When a gesture ends the camera is set to the model's nearest allowed
// one if it differs (the site applies constrainView on every frame; RD-M16, ruled).
//
// What the picture tour needs from the map goes to it (Tour/Tour.swift): when the view is
// made, when the camera is set, when the map has rendered and when it has gone idle.

#if DEBUG

import CoreLocation
import MapLibre
import SnowlightCore
import SwiftUI
import UIKit

struct MapHost: UIViewRepresentable {
    /// The Map tab's window and insets, once measured; nil until then.
    let layout: MapLayout?
    /// The addresses of the school archive and the street tiles.
    let sources: MapSources

    func makeCoordinator() -> MapHostWatch {
        MapHostWatch()
    }

    /// The view SwiftUI holds: the map view fills it, once its style text has been read.
    func makeUIView(context: Context) -> UIView {
        let holder = UIView(frame: CGRect.zero)
        let watch = context.coordinator
        watch.appearance = context.environment.colorScheme == ColorScheme.dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        // The engine's log level and handler, and the network guard, before the first view.
        Tour.prepareMapEngine()
        let look = mapLook(for: watch.appearance, pairing: Pairing.standard)
        guard let text = MapStyles.text(for: look, sources: sources) else {
            Tour.noteMapStyleUnread(look)
            return holder
        }
        let map = SnowlightMapView(frame: holder.bounds, styleJSON: text)
        map.autoresizingMask = [UIView.AutoresizingMask.flexibleWidth, UIView.AutoresizingMask.flexibleHeight]
        map.automaticallyAdjustsContentInset = false
        map.contentInset = UIEdgeInsets.zero
        map.isRotateEnabled = false
        map.isPitchEnabled = false
        map.compassView.isHidden = true
        map.logoView.isHidden = true
        map.attributionButton.isHidden = true
        map.delegate = watch
        map.laidOut = { [weak watch] in
            watch?.apply()
        }
        watch.map = map
        holder.addSubview(map)
        Tour.noteMapMade(map)
        return holder
    }

    func updateUIView(_ holder: UIView, context: Context) {
        context.coordinator.wanted = layout
        context.coordinator.apply()
    }
}

/// The map view's delegate, and what the map has been set to.
final class MapHostWatch: NSObject, MLNMapViewDelegate {
    /// The map view, once made.
    weak var map: SnowlightMapView?
    /// The app's look, resolved, when the view was made.
    var appearance = ResolvedAppearance.dark
    /// The window and insets the Map tab last measured.
    var wanted: MapLayout?
    /// The window and insets the map was last set for, and the model made for them.
    private var applied: MapLayout?
    private var model: MapModel?

    /// Sets the map for the measured window, once the view has its size: the model, the zoom
    /// limits, the area and the camera; the home view the first time.
    func apply() {
        guard let map = map, let layout = wanted, layout != applied, map.bounds.width > 0, map.bounds.height > 0 else {
            return
        }
        let made = mapModel(MapInput(appearance: appearance, pairing: Pairing.standard, layout: layout))
        let first = applied == nil
        applied = layout
        model = made
        map.minimumZoomLevel = made.limits.minZoom
        map.maximumZoomLevel = made.limits.maxZoom
        map.maximumScreenBounds = MLNCoordinateBounds(
            sw: CLLocationCoordinate2D(latitude: made.area.south, longitude: made.area.west),
            ne: CLLocationCoordinate2D(latitude: made.area.north, longitude: made.area.east)
        )
        let camera = first ? made.home : made.constrained(MapHostWatch.camera(of: map))
        map.setCenter(CLLocationCoordinate2D(latitude: camera.lat, longitude: camera.lon), zoomLevel: camera.zoom, animated: false)
        giveVoiceOverLabel(to: map, from: made.mapLabel)
        Tour.noteMapCamera(map, model: made)
    }

    /// The camera the map shows.
    private static func camera(of map: MLNMapView) -> MapView {
        MapView(lat: map.centerCoordinate.latitude, lon: map.centerCoordinate.longitude, zoom: map.zoomLevel)
    }

    /// When a gesture ends: the nearest allowed camera, if the map is not at it.
    func mapView(_ mapView: MLNMapView, regionDidChangeWith reason: MLNCameraChangeReason, animated: Bool) {
        if reason.contains(MLNCameraChangeReason.programmatic) {
            return
        }
        guard let model = model else {
            return
        }
        let seen = MapHostWatch.camera(of: mapView)
        let allowed = model.constrained(seen)
        if allowed != seen {
            mapView.setCenter(CLLocationCoordinate2D(latitude: allowed.lat, longitude: allowed.lon), zoomLevel: allowed.zoom, animated: true)
        }
    }

    func mapViewDidFinishRenderingMap(_ mapView: MLNMapView, fullyRendered: Bool) {
        Tour.noteMapRendered(fully: fullyRendered)
    }

    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {
        Tour.noteMapIdle()
    }

    func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
        Tour.noteMapFailed(error)
    }
}

#endif
