// Every school there is, a dot each, from about a whole state in to the street; further out, and so over the whole country,
// there is none, as on the site. The places are the app's own (SnowlightCore's SchoolPoints, the site's points.bin); from
// which zoom there are dots, how big and how bright is the site's rule (web/src/map/basemap/dots.ts), which the styles
// hold: one layer right under the archive's dots (ios/tools/export-style.mjs, row 7).
//
// The engine takes the places as one source with one shape for all of them and not a hundred thousand, and sorts them
// into its tiles as the source is made: most of the work, and none of it on the main thread. Of one tile it draws about
// the first 33,000 dots. The fullest at zoom 5, where the layer begins, has 19,416 (SchoolDotsTests holds that to a country
// of as many schools), and none further out is drawn. The style has an empty source of the same name; the full one is put
// in its place in one turn of the main thread, so nothing is ever drawn half (Map/MapHost.swift). It is made again for
// each view and each time a style is loaded, since a source belongs to one style.

import CoreLocation
import Foundation
import MapLibre
import SnowlightCore

enum SchoolDots {
    /// How far in the source has tiles of its own, as the archive has: closer up its dots stay within half a point of
    /// the archive's, which lie over them.
    private static let closest = 14

    /// The source with every school in it. Off the main thread, whoever asks.
    nonisolated static func source(of points: SchoolPoints) async -> MLNShapeSource {
        let spots: [CLLocationCoordinate2D] = points.places.map { place in
            CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
        }
        let shape: MLNPointCollectionFeature = MLNPointCollectionFeature(coordinates: spots, count: UInt(spots.count))
        // A dot is drawn whole by the tile its middle is in, so no tile needs its neighbors' edges.
        let options: [MLNShapeSourceOption: Any] = [
            MLNShapeSourceOption.maximumZoomLevel: NSNumber(value: SchoolDots.closest),
            MLNShapeSourceOption.buffer: NSNumber(value: 0),
        ]
        return MLNShapeSource(identifier: MapNames.everySchool, shape: MLNShapeCollectionFeature(shapes: [shape]), options: options)
    }

    /// Puts that source where the style's empty one is, under the layer that draws it. On the main thread, in one turn.
    @MainActor
    static func put(_ source: MLNShapeSource, in style: MLNStyle) {
        guard let layer = style.layer(withIdentifier: MapNames.everySchool),
              let over = style.layer(withIdentifier: MapNames.overEverySchool),
              let empty = style.source(withIdentifier: MapNames.everySchool) else {
            return
        }
        style.removeLayer(layer)
        style.removeSource(empty)
        style.addSource(source)
        style.insertLayer(layer, below: over)
    }
}
