// The one shared map view (M3 2.4, lead ruling MV-1). The root view holds one MapHost
// (Shell/RootView.swift), and the host makes the one map view, once, with
// init(frame:styleJSON:) and the style text of Map/MapStyles.swift. The map is shown inside
// the Map tab's page: MapSlot below is a small container that adds that same view as its
// subview, filling the slot, and the Map tab's page (Map/MapScreen.swift) places the slot
// under .ignoresSafeArea(), so the map fills the window under the system's tab bar. The
// view is never made again: not on a tab switch, a look switch or a fold. A slot made later
// takes the same view (M3 part 2's map window on My School is a second slot).
//
// Debug builds only, all of it (rule map.host: MapHost( and SnowlightMapView( are refused
// outside #if DEBUG in every kit file). In M3 the app has no data, so only a launch of the
// debug tour that asks for a map makes it (-tour.camera, or -tour.thenTab map), and a
// release build holds none of it: it makes no map view and sends no request. The step that
// lets a release build make the map, with the guard that goes with it, is M5's.
//
// What the host sets on the view, before the view's first layout:
//
//   - the content inset held at zero (automaticallyAdjustsContentInset off), so the camera
//     sits at the window's middle, where SnowlightCore's home view puts it (2.4, "Where the
//     camera sits"); the site's viewLimits takes the insets into the home view itself;
//   - no rotation and no pitch, as the site's map options (2.2 row 11);
//   - the compass, the logo and the attribution button off (2.1);
//   - the delegate below.
//
// What VoiceOver finds (M3 2.6 U7's fallback, lead ruling MV-2): the map view and everything
// under it are hidden from accessibility, and the one element is a clear view over the map,
// with the same frame, that takes no touches, so gestures reach the map
// (Map/SnowlightMapView.swift).
//
// Once the Map tab has measured its window and insets and the view has its size: the screen
// model for them (SnowlightCore's mapModel(_:)), and from it the zoom limits, the area the
// screen stays inside (maximumScreenBounds, which sets the engine's bounds and its screen
// constrain mode) and the camera: the home view the first time, the nearest allowed camera
// after a change of window. The one element's VoiceOver label is the model's mapLabel, set
// through Shell/Shown.swift. When a gesture ends the camera is set to the model's nearest
// allowed one if it differs (the site applies constrainView on every frame; RD-M16, ruled).
//
// What the picture tour needs from the map goes to it (Tour/Tour.swift): when the view is
// made, when the camera is set, when the map has rendered and when it has gone idle.

#if DEBUG

import CoreLocation
import MapLibre
import SnowlightCore
import SwiftUI
import UIKit

/// The one map view, made once, and what it is set to.
final class MapHost {
    /// The addresses of the school archive and the street tiles.
    private let sources: MapSources
    private let watch = MapHostWatch()
    /// The view every slot shows: the map view and the one element over it, filling it.
    private var holder: UIView?

    init(sources: MapSources) {
        self.sources = sources
    }

    /// The view a slot shows: made the first time, for the look then resolved, and the same
    /// view every time after. If the style text does not read, it is an empty view. On the
    /// main actor, as the views are.
    @MainActor
    func view(appearance: ResolvedAppearance) -> UIView {
        if let holder = holder {
            return holder
        }
        let holder = UIView(frame: CGRect.zero)
        self.holder = holder
        watch.appearance = appearance
        // The engine's log level and handler, and the network guard, before the first view.
        Tour.prepareMapEngine()
        let look = mapLook(for: appearance, pairing: Pairing.standard)
        guard let text = MapStyles.text(for: look, sources: sources) else {
            Tour.noteMapStyleUnread(look)
            return holder
        }
        let fill: UIView.AutoresizingMask = [UIView.AutoresizingMask.flexibleWidth, UIView.AutoresizingMask.flexibleHeight]
        let map = SnowlightMapView(frame: holder.bounds, styleJSON: text)
        map.autoresizingMask = fill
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
        // The one element VoiceOver finds, over the map with the same frame; it takes no
        // touches, so they reach the map.
        let element = MapElement(frame: holder.bounds)
        element.autoresizingMask = fill
        element.isUserInteractionEnabled = false
        watch.map = map
        watch.element = element
        holder.addSubview(map)
        holder.addSubview(element)
        Tour.noteMapMade(map, element: element)
        return holder
    }

    /// The Map tab's window and insets, measured (Map/MapScreen.swift).
    @MainActor
    func measured(_ layout: MapLayout) {
        watch.wanted = layout
        watch.apply()
    }
}

/// A place the one map view is shown: it adds the host's view as its subview, filling it.
struct MapSlot: UIViewRepresentable {
    let host: MapHost

    func makeUIView(context: Context) -> MapSlotView {
        let slot = MapSlotView(frame: CGRect.zero)
        slot.take(host.view(appearance: MapSlot.appearance(context)))
        return slot
    }

    func updateUIView(_ slot: MapSlotView, context: Context) {
        slot.take(host.view(appearance: MapSlot.appearance(context)))
    }

    /// The look the app resolves to here.
    private static func appearance(_ context: Context) -> ResolvedAppearance {
        context.environment.colorScheme == ColorScheme.dark ? ResolvedAppearance.dark : ResolvedAppearance.light
    }
}

/// The slot's own view: what it holds fills it.
final class MapSlotView: UIView {
    /// Holds the host's view, if it is not already here.
    func take(_ view: UIView) {
        if view.superview !== self {
            view.frame = bounds
            addSubview(view)
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        for view in subviews {
            view.frame = bounds
        }
    }
}

/// The map view's delegate, and what the map has been set to.
final class MapHostWatch: NSObject, MLNMapViewDelegate {
    /// The map view, once made.
    weak var map: SnowlightMapView?
    /// The one element over it, which VoiceOver finds.
    weak var element: UIView?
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
        if let element = element {
            giveVoiceOverLabel(to: element, from: made.mapLabel)
        }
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
