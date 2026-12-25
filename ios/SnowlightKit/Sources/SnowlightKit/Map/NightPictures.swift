// The pictures under the Home Screen's widget, the night map (ios/Widget/HomeViews.swift). A widget cannot run a map, so the
// app draws one for it: the roads and the water around each saved school, once for each size, with the map engine it has.
// It leaves them in the folder the two share (Net/NightFiles.swift), with the places of the schools around (SnowlightCore's
// NightGround), and has the widgets drawn anew. No light, no school and no word is ever in a picture.
//
// It draws only while the app is in front and online, one picture after another, the home school's first, a few seconds
// after there is something to draw, and never one that is there already. A picture is thrown away where the school would
// not stand on its place in it, or where hardly a road is in it, as when the street tiles did not come: it is tried again
// later, and until then the widget has its lights on black.
//
// Only an app built with the widgets has that folder; in any other nothing here does anything.

import MapLibre
import SnowlightCore
import UIKit

@MainActor
final class NightPictures {
    private static let first = Duration.seconds(3)
    private static let wait = Duration.seconds(60)

    /// The saved schools whose records are had, home first, and all that are saved.
    private var records: [SchoolRecord] = []
    private var saved: [HomeSchool] = []
    private var points: SchoolPoints?
    /// How many of the phone's dots make a point: 2 or 3.
    private var scale = 3
    private var inFront = false
    private var online = true
    private var work: Task<Void, Never>?
    /// The maker of the picture on its way: it stops where nobody holds it.
    private var maker: MLNMapSnapshotter?
    /// Who waits for it, and its number: a maker that was stopped may say nothing more, or say it too late.
    private var waiting: CheckedContinuation<UIImage?, Never>?
    private var number = 0
    /// Whether what is known has all been drawn.
    private var isDone = false

    func see(_ next: [SchoolRecord], of schools: [HomeSchool], points: SchoolPoints?, scale: Int, online: Bool) {
        if next != records || schools != saved || points != self.points || scale != self.scale {
            records = next
            saved = schools
            self.points = points
            self.scale = scale
            isDone = false
        }
        self.online = online
        go()
    }

    func front(_ now: Bool) {
        inFront = now
        if !now {
            work?.cancel()
            work = nil
            maker?.cancel()
            came(nil, number)
        }
        go()
    }

    private func go() {
        guard LockWidgets.isThere, inFront, online, !isDone, work == nil, points != nil, !records.isEmpty else {
            return
        }
        work = Task { [weak self] in
            try? await Task.sleep(for: NightPictures.first)
            while !Task.isCancelled {
                await self?.drawAll()
                guard !Task.isCancelled, let self, !self.isDone, self.online else {
                    break
                }
                try? await Task.sleep(for: NightPictures.wait)
            }
            if !Task.isCancelled {
                self?.work = nil
            }
        }
    }

    /// Draws what is missing for each school.
    private func drawAll() async {
        guard let points = points else {
            return
        }
        let records: [SchoolRecord] = self.records
        let saved: [HomeSchool] = self.saved
        let scale: Int = self.scale
        var grounds: [NightGround] = []
        var isWhole = true
        for record in records {
            guard let made = await NightPictures.ground(of: record, points: points), !Task.isCancelled else {
                isWhole = false
                continue
            }
            var isNew: Bool = made.isNew
            for size in NightSize.allCases {
                guard let place = made.ground.place(size), !NightFiles.has(place, of: made.ground, scale: scale) else {
                    continue
                }
                let picture: Data? = await draw(made.ground, place, scale: scale)
                guard !Task.isCancelled else {
                    return
                }
                if let data = picture {
                    NightFiles.keep(data, place, of: made.ground, scale: scale)
                    isNew = true
                } else {
                    isWhole = false
                }
            }
            grounds.append(made.ground)
            if isNew {
                LockWidgets.drawnTheMap()
            }
        }
        if grounds.count == saved.count {
            NightFiles.keepOnly(grounds, of: saved, scale: scale)
        }
        // Asked for something else meanwhile: that is still to be drawn.
        isDone = isWhole && records == self.records && saved == self.saved && points == self.points
    }

    /// The school's ground, the one kept where it still stands; made off the main thread, over every school there is.
    private static func ground(of record: SchoolRecord, points: SchoolPoints) async -> (ground: NightGround, isNew: Bool)? {
        let task = Task<(ground: NightGround, isNew: Bool)?, Never>.detached(priority: .utility) {
            if let kept = NightFiles.ground(of: record.home), kept.stands(for: record, points: points) {
                return (ground: kept, isNew: false)
            }
            guard let made = NightGround.made(of: record, points: points) else {
                return nil
            }
            NightFiles.keep(made, of: record.home)
            return (ground: made, isNew: true)
        }
        return await task.value
    }

    // One picture ----------------------------------------------------------------------------------

    /// The map is drawn at twice the picture's size with half the dots a point, so that it shows the streets of one step
    /// closer, as the design does.
    private static let twice: CGFloat = 2

    private func draw(_ ground: NightGround, _ place: NightGround.Place, scale: Int) async -> Data? {
        guard let style = MapStyles.night().flatMap({ NightFiles.style($0) }) else {
            return nil
        }
        MapEngine.prepare()
        let middle: MapPlace = ground.middle(place)
        let size = CGSize(width: place.size.width, height: place.size.height)
        let options = MLNMapSnapshotOptions(
            styleURL: style,
            camera: MLNMapCamera(lookingAtCenter: CLLocationCoordinate2D(latitude: middle.lat, longitude: middle.lon), altitude: 0, pitch: 0, heading: 0),
            size: CGSize(width: size.width * NightPictures.twice, height: size.height * NightPictures.twice)
        )
        options.zoomLevel = place.zoom + 1
        options.scale = CGFloat(scale) / NightPictures.twice
        options.showsLogo = false
        options.showsAttribution = false
        let maker = MLNMapSnapshotter(options: options)
        self.maker = maker
        number += 1
        let own: Int = number
        let home: MapPlace = ground.home
        let spot: NightSpot = place.size.home
        let map: UIImage? = await withCheckedContinuation { continuation in
            waiting = continuation
            maker.start { [weak self] snapshot, _ in
                var image: UIImage?
                if let taken = snapshot {
                    // The lights are laid over it by the widget: the school has to be where they will be.
                    let stands: CGPoint = taken.point(for: CLLocationCoordinate2D(latitude: home.lat, longitude: home.lon))
                    let isRight: Bool = abs(stands.x / 2 - spot.x) < 1 && abs(stands.y / 2 - spot.y) < 1
                    image = isRight ? taken.image : nil
                }
                let made: UIImage? = image
                MainActor.assumeIsolated {
                    self?.came(made, own)
                }
            }
        }
        guard let taken = map, NightPictures.hasRoads(taken) else {
            return nil
        }
        return NightPictures.darkened(taken, to: size, place.size.shades, scale: scale)
    }

    private func came(_ map: UIImage?, _ which: Int) {
        guard which == number, let one = waiting else {
            return
        }
        waiting = nil
        maker = nil
        one.resume(returning: map)
    }

    /// Whether more is in it than black: one dot in some three hundred of a small gray copy.
    private static func hasRoads(_ map: UIImage) -> Bool {
        let side = 120
        guard let image = map.cgImage, let context = CGContext(
            data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0
        ) else {
            return false
        }
        context.interpolationQuality = .medium
        context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        guard let bytes = context.makeImage()?.dataProvider?.data as Data? else {
            return false
        }
        return bytes.filter { $0 > 14 }.count > side / 3
    }

    /// The picture at its own size, dark where the words stand. It is kept in grays, a quarter of the memory that colors take:
    /// a widget has little of it.
    private static func darkened(_ map: UIImage, to size: CGSize, _ shades: [NightShade], scale: Int) -> Data? {
        let across = Int(size.width) * scale
        let down = Int(size.height) * scale
        guard let image = map.cgImage, let grays = CGColorSpace(name: CGColorSpace.genericGrayGamma2_2), let context = CGContext(
            data: nil, width: across, height: down, bitsPerComponent: 8, bytesPerRow: across, space: grays, bitmapInfo: 0
        ) else {
            return nil
        }
        context.setFillColor(gray: 0, alpha: 1)
        context.fill([CGRect(x: 0, y: 0, width: across, height: down)])
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: across, height: down))
        // The shades are measured in points from the top.
        context.translateBy(x: 0, y: CGFloat(down))
        context.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
        let steps = 16
        for shade in shades {
            let places: [CGFloat] = (0 ... steps).map { CGFloat($0) / CGFloat(steps) }
            let parts: [CGFloat] = places.flatMap { [0, CGFloat(shade.dark(at: Double($0)))] }
            guard let fade = CGGradient(colorSpace: grays, colorComponents: parts, locations: places, count: places.count) else {
                continue
            }
            context.saveGState()
            context.translateBy(x: shade.x, y: shade.y)
            context.scaleBy(x: shade.across, y: shade.down)
            context.drawRadialGradient(fade, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
            context.restoreGState()
        }
        return context.makeImage().flatMap { UIImage(cgImage: $0).pngData() }
    }
}
