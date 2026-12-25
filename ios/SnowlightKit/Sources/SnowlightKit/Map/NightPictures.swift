// The pictures under the Home Screen's widget, the night map (ios/Widget/HomeViews.swift). A widget cannot run a map, so the
// app draws one for it: the roads and the water around each saved school, once for each size, with the map engine it has.
// It leaves them in the folder the two share (Net/NightFiles.swift), with the places of the schools around (SnowlightCore's
// NightGround), and has the widgets drawn anew. The look "Light beams" has the same map seen from low over the ground: that one is drawn for
// the sizes it is in use in alone, and thrown away where it no longer is. No light, no school and no word is ever in a picture.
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
    /// The sizes of the look "Light beams" it was drawn for.
    private var beams: Set<NightSize> = []
    /// Looks again whether a widget has another look now.
    private var looks: Task<Void, Never>?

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
            looks?.cancel()
            maker?.cancel()
            came(nil, number)
        } else {
            // A widget may have been given another look meanwhile. It says so itself, and may still be about to.
            looks?.cancel()
            looks = Task { [weak self] in
                for wait in [0, 5, 20] {
                    try? await Task.sleep(for: Duration.seconds(wait))
                    let next: Set<NightSize> = await LockWidgets.beams()
                    guard !Task.isCancelled, let self else {
                        return
                    }
                    if next != self.beams {
                        self.isDone = false
                        self.go()
                    }
                }
            }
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
        let beams: Set<NightSize> = await LockWidgets.beams()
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
                let picture: Data? = await draw(Shot(place, of: made.ground), scale: scale)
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
            let low = await drawLow(made.ground, beams, scale: scale)
            guard !Task.isCancelled else {
                return
            }
            isNew = isNew || low.isNew
            isWhole = isWhole && low.isWhole
            grounds.append(made.ground)
            if isNew {
                LockWidgets.drawnTheMap()
            }
        }
        // A widget may still show a school that is no longer saved. Its night map is there; the light beams' may not be.
        for ground in NightFiles.unsaved(saved) {
            let low = await drawLow(ground, beams, scale: scale)
            guard !Task.isCancelled else {
                return
            }
            isWhole = isWhole && low.isWhole
            if low.isNew {
                LockWidgets.drawnTheMap()
            }
        }
        if grounds.count == saved.count {
            NightFiles.keepOnly(grounds, of: saved, beams: beams, scale: scale)
        }
        self.beams = beams
        // Asked for something else meanwhile: that is still to be drawn.
        isDone = isWhole && records == self.records && saved == self.saved && points == self.points
    }

    /// Draws what is missing for the look "Light beams", in these sizes.
    private func drawLow(_ ground: NightGround, _ sizes: Set<NightSize>, scale: Int) async -> (isNew: Bool, isWhole: Bool) {
        var isNew = false
        var isWhole = true
        for size in NightSize.allCases where sizes.contains(size) {
            guard let place = ground.beams(size), !NightFiles.has(place, of: ground, scale: scale) else {
                continue
            }
            let picture: Data? = await draw(Shot(place, of: ground), scale: scale)
            guard !Task.isCancelled else {
                break
            }
            if let data = picture {
                NightFiles.keep(data, place, of: ground, scale: scale)
                isNew = true
            } else {
                isWhole = false
            }
        }
        return (isNew: isNew, isWhole: isWhole)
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

    /// What is to be drawn: the map around this place, so near, seen from there.
    private struct Shot {
        let size: CGSize
        let middle: MapPlace
        let zoom: Double
        var pitch: Double = 0
        var turn: Double = 0
        /// The school, and where it has to stand on the picture.
        let home: MapPlace
        let spot: NightSpot
        let shades: [NightShade]
        /// Black above the first, clear below the second.
        var far: (from: Double, to: Double)?

        init(_ place: NightGround.Place, of ground: NightGround) {
            size = CGSize(width: place.size.width, height: place.size.height)
            middle = ground.middle(place)
            zoom = place.zoom
            home = ground.home
            spot = place.size.home
            shades = place.size.shades
        }

        init(_ place: NightGround.Beams, of ground: NightGround) {
            let view: BeamView = place.size.beams
            size = CGSize(width: view.width, height: view.height)
            middle = ground.middle(place)
            zoom = place.zoom
            pitch = BeamView.pitch
            turn = place.turn
            home = ground.home
            spot = view.home
            shades = view.shades
            far = (from: view.far, to: view.clear)
        }
    }

    private func draw(_ shot: Shot, scale: Int) async -> Data? {
        guard let style = MapStyles.night().flatMap({ NightFiles.style($0) }) else {
            return nil
        }
        MapEngine.prepare()
        let size: CGSize = shot.size
        let options = MLNMapSnapshotOptions(
            styleURL: style,
            camera: MLNMapCamera(lookingAtCenter: CLLocationCoordinate2D(latitude: shot.middle.lat, longitude: shot.middle.lon), altitude: 0, pitch: CGFloat(shot.pitch), heading: shot.turn),
            size: CGSize(width: size.width * NightPictures.twice, height: size.height * NightPictures.twice)
        )
        options.zoomLevel = shot.zoom + 1
        options.scale = CGFloat(scale) / NightPictures.twice
        options.showsLogo = false
        options.showsAttribution = false
        let maker = MLNMapSnapshotter(options: options)
        self.maker = maker
        number += 1
        let own: Int = number
        let home: MapPlace = shot.home
        let spot: NightSpot = shot.spot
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
        return NightPictures.darkened(taken, to: size, shot, scale: scale)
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

    /// The picture at its own size, dark where the words stand. It is kept in gray, as the night's roads are: a widget has little memory, and so
    /// it takes a quarter of it.
    private static func darkened(_ map: UIImage, to size: CGSize, _ shot: Shot, scale: Int) -> Data? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = CGFloat(scale)
        format.opaque = true
        format.preferredRange = .standard
        let steps = 16
        let colored: UIImage = UIGraphicsImageRenderer(size: size, format: format).image { drawing in
            let context: CGContext = drawing.cgContext
            context.setFillColor(gray: 0, alpha: 1)
            context.fill([CGRect(origin: .zero, size: size)])
            context.interpolationQuality = .high
            map.draw(in: CGRect(origin: .zero, size: size))
            if let far = shot.far, let fade = CGGradient(colorSpace: CGColorSpaceCreateDeviceGray(), colorComponents: [0, 1, 0, 0], locations: [0, 1], count: 2) {
                context.drawLinearGradient(fade, start: CGPoint(x: 0, y: far.from), end: CGPoint(x: 0, y: far.to), options: [.drawsBeforeStartLocation])
            }
            for shade in shot.shades {
                let places: [CGFloat] = (0 ... steps).map { CGFloat($0) / CGFloat(steps) }
                let parts: [CGFloat] = places.flatMap { [0, CGFloat(shade.dark(at: Double($0)))] }
                guard let fade = CGGradient(colorSpace: CGColorSpaceCreateDeviceGray(), colorComponents: parts, locations: places, count: places.count) else {
                    continue
                }
                context.saveGState()
                context.translateBy(x: shade.x, y: shade.y)
                context.scaleBy(x: shade.across, y: shade.down)
                context.drawRadialGradient(fade, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
                context.restoreGState()
            }
        }
        guard let image = colored.cgImage, let gray = CGContext(
            data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0
        ) else {
            return nil
        }
        gray.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        return gray.makeImage().flatMap { UIImage(cgImage: $0).pngData() }
    }
}
