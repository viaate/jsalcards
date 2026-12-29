// The lights of the app's one map: the site's own light (Map/GlowPainter.swift) in a layer of the app's own, or, where the
// phone's graphics cannot draw it, the circles the styles have for the same schools. Which of the two is drawn is decided in one
// place (`choose`), and there is always one, but for the moment the programs take to be made: then neither, and the
// circles after all where that moment gets long.
//
// The light's layer stands right over the circles' own, which is where the site has its light in each look: by night over the
// lines and the country's names, by day under them, and in both over the roads and under the names of streets and places. A
// second one lies right over the plain dots and covers those of the lit schools: covered from the light's own layer, by night a
// city's name would have a hole at every school. Both belong to a style as every layer does, so each style loaded gets its own;
// the painter stays.
//
// A map at rest asks for no frame. New lights ask for one, and a school that has just closed for those of its one pulse, which
// a person who asked for less motion is not shown.

import CoreLocation
import Foundation
import MapLibre
import Metal
import SnowlightCore

/// The layer the engine draws the light with. It is made by its name alone, as the engine makes its own.
final class GlowLayer: MLNCustomStyleLayer {
    var painter: GlowPainter?
    /// The look of the style it is in.
    var look = MapLook.dark

    override func preDraw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        guard let painter = painter, let commands = commandBuffer, let pass = renderPassDesc, let surface = GlowSurface(pass),
              let picture = pass.colorAttachments[0].texture, context.size.width > 0, context.size.height > 0 else {
            return
        }
        let map: MLNMatrix4 = context.projectionMatrix
        let world = GlowMatrix(
            x: SIMD4(map.m00, map.m01, map.m02, map.m03), y: SIMD4(map.m10, map.m11, map.m12, map.m13),
            z: SIMD4(map.m20, map.m21, map.m22, map.m23), w: SIMD4(map.m30, map.m31, map.m32, map.m33)
        )
        let view = GlowView(
            size: SIMD2(Double(context.size.width), Double(context.size.height)),
            ratio: Double(picture.width) / Double(context.size.width),
            zoom: context.zoomLevel,
            matrix: world.ofTheWorld(zoom: context.zoomLevel),
            center: MapPlace(lat: context.centerCoordinate.latitude, lon: context.centerCoordinate.longitude)
        )
        painter.gather(view, look: look, on: surface, in: commands)
    }

    override func draw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        guard let painter = painter, let encoder = renderEncoder, let picture = renderPassDesc?.colorAttachments[0].texture else {
            return
        }
        painter.lay(with: encoder, width: picture.width, height: picture.height)
        if painter.isMoving {
            setNeedsDisplay()
        }
    }
}

/// The layer that covers the lit schools' plain dots, right over those: the site leaves them out. What it covers was gathered
/// for the light's own layer, for which the engine asks before it draws any.
final class GlowCovers: MLNCustomStyleLayer {
    var painter: GlowPainter?

    override func draw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        guard let painter = painter, let encoder = renderEncoder, let picture = renderPassDesc?.colorAttachments[0].texture else {
            return
        }
        painter.cover(with: encoder, width: picture.width, height: picture.height)
    }
}

/// What the map's lights are drawn with, and what they are.
final class MapGlow {
    private enum Stand {
        /// The programs are being made; `isLong` once that takes longer than a person waits for a light.
        case making(isLong: Bool)
        case light
        case circles
    }

    private var stand = Stand.circles
    private var painter: GlowPainter?
    /// What hears that the phone needs room.
    private var room: (any DispatchSourceMemoryPressure)?
    private var making: Task<Void, Never>?
    /// What begins the making at the latest, until it has begun.
    private var starting: Task<Void, Never>?
    /// What shows the circles for as long as the programs are not made, once that takes longer than a person waits for a light.
    private var waiting: Task<Void, Never>?
    private var packing: Task<Void, Never>?
    /// The style now loaded, and the light's layer in it.
    private weak var style: MLNStyle?
    private var layer: GlowLayer?
    private var covers: GlowCovers?
    /// The schools whose plain dots have no soft light in the style now loaded.
    private var bare: Set<Int> = []
    private var live = MapLive.empty
    /// The schools lit last, against which a new one is told.
    private var lit: GlowLit?

    /// Whether the person asked for less motion.
    var isStill = false {
        didSet {
            painter?.pulses = !isStill
        }
    }

    /// The engine compiles programs too, on the main thread, for its first picture, and the graphics make one after the other: while
    /// the light's were under way the map stood still under a finger. So the engine has its first picture before, but no longer
    /// than this, or a map that waits for the network would have no light.
    private static let head = Duration.seconds(1)

    /// Makes ready to draw: called once, as the map is made.
    func begin() {
        guard painter == nil, let painter = GlowPainter() else {
            return
        }
        self.painter = painter
        #if DEBUG
        TouchWatch.begin()
        #endif
        painter.pulses = !isStill
        painter.refused = { [weak self] in
            self?.giveUp()
        }
        painter.turned = { [weak self] surface in
            Task { @MainActor in
                self?.make(for: surface)
            }
        }
        let room = DispatchSource.makeMemoryPressureSource(eventMask: [.warning, .critical], queue: DispatchQueue.main)
        room.setEventHandler { [weak self] in
            self?.rest()
        }
        room.activate()
        self.room = room
        if let kept = MapGlow.kept {
            make(for: kept.surface)
        } else {
            wait()
            starting = Task { @MainActor [weak self] in
                try? await Task.sleep(for: MapGlow.head)
                self?.rested()
            }
            #if DEBUG
            if TouchWatch.how != "app" {
                rested()
            }
            #endif
        }
        show(live)
    }

    /// The map has drawn all it has: now the light's programs are made, if they are not yet.
    func rested() {
        guard starting != nil else {
            return
        }
        starting?.cancel()
        starting = nil
        make(for: GlowSurface.usual)
    }

    /// Neither the light nor the circles for two seconds; then the circles, until the programs are made.
    private func wait() {
        stand = Stand.making(isLong: false)
        waiting?.cancel()
        waiting = Task { @MainActor [weak self] in
            try? await Task.sleep(for: Duration.seconds(2))
            if !Task.isCancelled, let self = self, case .making = self.stand {
                self.stand = Stand.making(isLong: true)
                self.choose()
            }
        }
    }

    /// Gives the light's pictures back, where the phone needs the room or the app is not seen; the next frame makes them anew.
    func rest() {
        painter?.rest()
    }

    /// The programs made last, for every map of the app.
    private static var kept: GlowWorks?

    #if DEBUG
    /// The try's own: the circles after all, as on a phone that refuses the light, or the light again.
    func tried(circles: Bool) {
        guard circles != isCircles, circles || painter?.works != nil else {
            return
        }
        stand = circles ? Stand.circles : Stand.light
        choose()
    }

    /// The try's own: which of the two is drawn, and whether that is settled.
    var triedStand: String {
        switch stand {
        case .making(let isLong):
            return isLong ? "circles until the programs are made" : "nothing yet"
        case .light:
            return "light"
        case .circles:
            return "circles"
        }
    }
    #endif

    /// Compiles the programs, off the main thread.
    private func make(for surface: GlowSurface) {
        guard let painter = painter else {
            return
        }
        if let kept = MapGlow.kept, kept.surface == surface {
            painter.works = kept
            stand = Stand.light
            choose()
            return
        }
        painter.works = nil
        if case .making = stand {
        } else {
            wait()
        }
        making?.cancel()
        let device: any MTLDevice = painter.device
        making = Task { @MainActor [weak self] in
            let made: GlowWorks? = await MapGlow.works(on: device, for: surface)
            guard !Task.isCancelled, let self = self else {
                return
            }
            self.waiting?.cancel()
            MapGlow.kept = made ?? MapGlow.kept
            self.painter?.works = made
            self.stand = made == nil ? Stand.circles : Stand.light
            self.choose()
        }
        choose()
    }

    /// Nil where the phone's graphics refuse one of the programs. They are made behind all a person waits for; a task's own priority
    /// would not do, which is raised to the main thread's as soon as something there waits for the task.
    private static func works(on device: any MTLDevice, for surface: GlowSurface) async -> GlowWorks? {
        #if DEBUG
        if TouchWatch.how == "never" {
            return nil
        }
        if TouchWatch.how == "user" {
            return await Task.detached(priority: TaskPriority.userInitiated) {
                works(device, surface)
            }.value
        }
        #endif
        return await withCheckedContinuation { (made: CheckedContinuation<GlowWorks?, Never>) in
            DispatchQueue.global(qos: .utility).async {
                made.resume(returning: works(device, surface))
            }
        }
    }

    private static func works(_ device: any MTLDevice, _ surface: GlowSurface) -> GlowWorks? {
        guard let numbers = MapResources.styleText(at: MapNames.glowNumbers), let programs = MapResources.styleText(at: MapNames.glowPrograms) else {
            return nil
        }
        var text = numbers + programs
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "tour.refuse") {
            text += "this is no program"
        }
        if TouchWatch.isFresh {
            text = TouchWatch.fresh(text)
        }
        TouchWatch.mark("the programs begin")
        let start = ProcessInfo.processInfo.systemUptime
        defer {
            TouchWatch.mark("the programs are made")
            Tour.note(String(format: "the light's programs took %.0f ms", (ProcessInfo.processInfo.systemUptime - start) * 1000))
        }
        #endif
        do {
            return try GlowWorks.made(device, for: surface, text: text)
        } catch {
            #if DEBUG
            Tour.noteNoLight(error)
            #endif
            return nil
        }
    }

    /// No light from now on, also where the programs are still being made. The engine is drawing when the painter says it, so
    /// the style is changed after.
    private func giveUp() {
        starting?.cancel()
        starting = nil
        waiting?.cancel()
        making?.cancel()
        painter?.works = nil
        stand = Stand.circles
        Task { @MainActor [weak self] in
            self?.choose()
        }
    }

    /// Another style is loaded: its light's layers go in, and they draw what the ones before drew.
    func dress(_ style: MLNStyle, look: MapLook) {
        self.style = style
        layer = nil
        covers = nil
        bare = []
        if let own = style.layer(withIdentifier: MapNames.lights) as? GlowLayer {
            layer = own
        } else if let painter = painter, let over = MapNames.circles.last.flatMap({ style.layer(withIdentifier: $0) }) {
            let layer = GlowLayer(identifier: MapNames.lights)
            layer.painter = painter
            layer.look = look
            style.insertLayer(layer, above: over)
            self.layer = layer
        }
        if let own = style.layer(withIdentifier: MapNames.covers) as? GlowCovers {
            covers = own
        } else if let painter = painter, let dots = style.layer(withIdentifier: MapNames.archiveDots) {
            let covers = GlowCovers(identifier: MapNames.covers)
            covers.painter = painter
            style.insertLayer(covers, above: dots)
            self.covers = covers
        }
        choose()
    }

    private var isCircles: Bool {
        switch stand {
        case .making(let isLong):
            return isLong
        case .light:
            return false
        case .circles:
            return true
        }
    }

    /// The one switch: the light, or the circles, or for a moment neither.
    private func choose() {
        guard let style = style else {
            return
        }
        let circles: Bool = isCircles
        for name in MapNames.circles {
            style.layer(withIdentifier: name)?.isVisible = circles
        }
        // Their source is only filled for them: sorting some thousand points into tiles is work for nothing under the light.
        (style.source(withIdentifier: MapNames.lights) as? MLNShapeSource)?.shape = MLNShapeCollectionFeature(shapes: circles ? live.drawn.map { MapGlow.circles($0) } : [])
        if case .light = stand {
            layer?.isVisible = true
        } else {
            layer?.isVisible = false
        }
        covers?.isVisible = layer?.isVisible == true
        clear()
        layer?.setNeedsDisplay()
        #if DEBUG
        Tour.noteMapLights(circles: circles, light: layer?.isVisible == true)
        #endif
    }

    /// Close up a plain dot has a soft light of its own, white by night and gray by day, and round a lit school it would be a
    /// rim that the site does not have: the site leaves it out there, and so does the light. The circles keep it.
    private func clear() {
        let lit: Set<Int> = isCircles ? [] : live.everyLit
        guard lit != bare, let soft = style?.layer(withIdentifier: MapNames.overEverySchool) as? MLNVectorStyleLayer else {
            return
        }
        bare = lit
        #if DEBUG
        let start = ProcessInfo.processInfo.systemUptime
        defer {
            Tour.note(String(format: "the soft light is left out under %d schools: %.1f ms", lit.count, (ProcessInfo.processInfo.systemUptime - start) * 1000))
        }
        #endif
        let isLit = NSComparisonPredicate(
            leftExpression: NSExpression.featureIdentifierVariable, rightExpression: NSExpression(forConstantValue: Array(lit)), modifier: .direct, type: .in, options: []
        )
        soft.predicate = lit.isEmpty ? nil : NSCompoundPredicate(notPredicateWithSubpredicate: isLit)
    }

    /// The lights from now on. They are packed off the main thread and shown in one turn of it.
    func show(_ live: MapLive) {
        self.live = live
        guard let painter = painter else {
            choose()
            return
        }
        if isCircles {
            choose()
        }
        let before: GlowLit? = lit
        let now: Double = painter.now
        let device: any MTLDevice = painter.device
        packing?.cancel()
        packing = Task { @MainActor [weak self] in
            let packed = await MapGlow.packed(live, after: before, now: now, on: device)
            guard !Task.isCancelled, let self = self else {
                return
            }
            guard packed.plates.count == packed.scene.sheets.count else {
                self.giveUp()
                return
            }
            self.lit = packed.scene.lit
            self.painter?.show(packed.plates, stillFrom: packed.scene.stillFrom)
            self.clear()
            self.layer?.setNeedsDisplay()
            #if DEBUG
            Tour.noteMapLights(circles: self.isCircles, light: self.layer?.isVisible == true)
            #endif
        }
    }

    private static func packed(_ live: MapLive, after before: GlowLit?, now: Double, on device: any MTLDevice) async -> (scene: GlowScene, plates: [GlowPlate]) {
        await Task.detached(priority: TaskPriority.userInitiated) {
            let scene = GlowScene(live, after: before, now: now)
            let plates: [GlowPlate] = scene.sheets.compactMap { sheet in
                GlowPlate(sheet, isOver: scene.sheets.count > 1 && sheet.kind == GlowSheet.Kind.lights, on: device)
            }
            return (scene: scene, plates: plates)
        }.value
    }

    /// One group of the lights as the circles have it.
    private static func circles(_ group: MapLive.Drawn) -> MLNPointCollectionFeature {
        let spots: [CLLocationCoordinate2D] = group.places.map { place in
            CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
        }
        let shape: MLNPointCollectionFeature = MLNPointCollectionFeature(coordinates: spots, count: UInt(spots.count))
        shape.attributes = [MapNames.light: NSNumber(value: group.light), MapNames.near: NSNumber(value: group.near)]
        return shape
    }
}
