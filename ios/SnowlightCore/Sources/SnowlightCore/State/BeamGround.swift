import Foundation

// The ground of the look "Light beams" (ios/Widget/BeamViews.swift): the night map's own roads and schools, seen from low over the
// ground. The app draws that map once for each size, as it draws the night map's (the kit's Map/NightPictures.swift), but
// only for the sizes that stand on this phone's Home Screen in this look. This file says from where it is seen, and where on the picture each
// school around then stands.
//
// The camera is the map engine's: it stands one and a half times the picture's height from its middle and looks down on
// it, tilted by 60 degrees. So how large a thing is grows evenly from the picture's top to its bottom, 1 in the middle.
// The far end fades into the black, where the words or the light's upper end stand.
//
// It looks the way in which the most other schools stand before it, so that a school at a town's edge has the town in view.

/// How one size is seen.
public struct BeamView: Sendable {
    /// The picture's size, in points, and where the school stands on it.
    public let width: Double
    public let height: Double
    public let home: NightSpot
    /// How high over the school the light of a sure thing would end.
    public let tall: Double
    /// The map is black above the first of these heights and whole below the second.
    public let far: Double
    public let clear: Double
    /// Where it is darkened besides.
    public let shades: [NightShade]
    /// How much larger the marks are than on the medium one.
    public let mark: Double
    /// How far the map is out, as `NightSize.farthest`.
    let farthest: Double
    /// How high another school's light goes in the middle of the picture, and the most of them.
    let beam: Double
    let most: Int
    /// No other light goes over this height left of this line, where the words stand.
    let words: Double
    let wordsEnd: Double
    /// No other school stands under this height left of this line, where the school's name is; none on the small one.
    let name: NightSpot?
}

/// Where one line of words stands on the picture.
public struct BeamLine: Sendable {
    let left: Double
    let right: Double
    let top: Double
    let bottom: Double

    public init(left: Double, right: Double, top: Double, bottom: Double) {
        self.left = left
        self.right = right
        self.top = top
        self.bottom = bottom
    }
}

extension NightSize {
    public var beams: BeamView {
        switch self {
        case .small:
            return BeamView(
                width: width, height: height, home: NightSpot(x: 149, y: 141), tall: 112, far: 88, clear: 108, shades: [], mark: 1,
                farthest: 7.9, beam: 40, most: 40, words: 104, wordsEnd: 132, name: nil
            )
        case .medium:
            return BeamView(
                width: width, height: height, home: NightSpot(x: 262, y: 138), tall: 114, far: 58, clear: 84,
                shades: [NightShade(x: 40, y: 92, across: 168, down: 140, strength: 1)], mark: 1, farthest: 8.35, beam: 50, most: 90, words: 116, wordsEnd: 205, name: NightSpot(x: 205, y: 134)
            )
        case .large:
            return BeamView(
                width: width, height: height, home: NightSpot(x: 290, y: 318), tall: 280, far: 172, clear: 226,
                shades: [NightShade(x: 30, y: 366, across: 190, down: 60, strength: 0.9)], mark: 1.15, farthest: 8.45, beam: 48, most: 110, words: 180, wordsEnd: 250, name: NightSpot(x: 205, y: 336)
            )
        }
    }
}

extension BeamView {
    /// How far the camera is tilted, in degrees: the most the map engine can.
    public static let pitch: Double = 60
    private static let tilt: Double = pitch * Double.pi / 180
    /// How near a dot may come to another, and to the school's own mark.
    private static let apart = 3.4
    private static let clearance = 15.0
    private static let closer = 3.0
    /// The ways it may look, in degrees from north.
    private static let turns: [Double] = stride(from: 0, to: 360, by: 30).map { Double($0) }

    /// From the picture's middle to the camera.
    private var reach: Double {
        return 1.5 * height
    }

    /// How large a thing at this height of the picture is: 1 in the middle.
    public func near(_ y: Double) -> Double {
        return 1 + (y - height / 2) * tan(BeamView.tilt) / reach
    }

    /// How much of what stands there the dark leaves: 0 at the far end to 1.
    public func seen(_ x: Double, _ y: Double) -> Double {
        let spot = NightSpot(x: x, y: y)
        let dark = shades.map { $0.dark(over: spot) }.max() ?? 0
        return min(1, max(0, (y - far) / (clear - far))) * (1 - dark)
    }

    /// How high the light of another school goes that stands there: never into the words.
    public func rise(_ x: Double, _ y: Double) -> Double {
        let whole = beam * near(y)
        return x < wordsEnd ? min(whole, max(0, y - words)) : whole
    }

    /// The view for "Pick a school", whose plus is larger than a school's mark: it stands away from the picture's right edge.
    public var picking: BeamView {
        let inside = NightSpot(x: min(home.x, width - 34), y: home.y)
        return BeamView(
            width: width, height: height, home: inside, tall: tall, far: far, clear: clear, shades: shades, mark: mark, farthest: farthest, beam: beam, most: most,
            words: words, wordsEnd: wordsEnd, name: name
        )
    }

    /// How much of a light shows there, 0 to 1, with these lines of words over the picture: none on a line or within a few points of one.
    public static func clear(_ x: Double, _ y: Double, of lines: [BeamLine]) -> Double {
        let away = lines.map { hypot(max($0.left - x, x - $0.right, 0), max($0.top - y, y - $0.bottom, 0)) }.min() ?? Double.infinity
        return min(1, max(0, (away - 4) / 8))
    }

    /// How high the light of another school goes that stands under a line of words: it ends below that.
    public func rise(_ x: Double, _ y: Double, under lines: [BeamLine]) -> Double {
        let over = lines.filter { $0.left - 5 < x && x < $0.right + 5 && $0.bottom <= y }.map { $0.bottom }.max()
        return min(rise(x, y), over.map { max(0, y - $0 - 4) } ?? Double.infinity)
    }

    /// Where a place on the ground is seen, by its way from the school in points of the middle, to the right and toward the camera.
    func spot(right: Double, down: Double) -> NightSpot? {
        let school = ground(home)
        let x = right + school.right
        let y = down + school.down
        let depth = reach - y * sin(BeamView.tilt)
        guard depth > reach / 20 else {
            return nil
        }
        return NightSpot(x: width / 2 + x * reach / depth, y: height / 2 + y * cos(BeamView.tilt) * reach / depth)
    }

    /// Which place on the ground is seen there, from the middle.
    private func ground(_ spot: NightSpot) -> (right: Double, down: Double) {
        let x = spot.x - width / 2
        let y = spot.y - height / 2
        let down = y * reach / (reach * cos(BeamView.tilt) + y * sin(BeamView.tilt))
        return (right: x * (reach - down * sin(BeamView.tilt)) / reach, down: down)
    }

    /// Turned as the camera is: a way on the map, north up, from one on the ground before it, and back with the other sign.
    private static func turned(_ right: Double, _ down: Double, by degrees: Double) -> (right: Double, down: Double) {
        let angle = degrees * Double.pi / 180
        return (right: right * cos(angle) - down * sin(angle), down: right * sin(angle) + down * cos(angle))
    }

    /// The way from the school to what stands in the picture's middle, on the flat world, north up, in points of the middle.
    func middle(turn: Double) -> (right: Double, down: Double) {
        let school = ground(home)
        return BeamView.turned(-school.right, -school.down, by: turn)
    }

    /// The schools around as this size shows them: `steps` are their ways from the school on the flat world, 0 to 1.
    func place(_ size: NightSize, _ steps: [(index: Int, right: Double, down: Double)]) -> NightGround.Beams {
        func dots(_ zoom: Double, _ turn: Double) -> [NightGround.Dot] {
            let world = NightGround.world(zoom)
            return steps.compactMap { step in
                let way = BeamView.turned(step.right * world, step.down * world, by: -turn)
                guard let spot = spot(right: way.right, down: way.down), (-6 ... width + 6).contains(spot.x), (far ... height + 12).contains(spot.y),
                      seen(spot.x, spot.y) > 0.1, shades.allSatisfy({ $0.dark(over: spot) <= 0.55 }) else {
                    return nil
                }
                if let name = name, spot.x < name.x, spot.y > name.y {
                    return nil
                }
                let right = spot.x - home.x
                let down = (spot.y - home.y) * 1.6
                guard (right * right + down * down).squareRoot() >= BeamView.clearance else {
                    return nil
                }
                return NightGround.Dot(x: (spot.x * 10).rounded() / 10, y: (spot.y * 10).rounded() / 10, school: step.index)
            }
        }
        /// How much of the picture has a school in it, by small fields: a hundred on one spot are no wider a town than one. What is
        /// beyond the school counts most: a town belongs behind its light, not between it and the camera.
        func filled(_ dots: [NightGround.Dot]) -> Int {
            func fields(_ some: [NightGround.Dot]) -> Int {
                return Set(some.map { Int($0.x / 12 + 1) * 1000 + Int($0.y / 7) }).count
            }
            return fields(dots.filter { $0.y < home.y }) * 6 + fields(dots.filter { $0.y >= home.y })
        }
        var turn = BeamView.turns[0]
        var found: [NightGround.Dot] = []
        var most = -1
        for one in BeamView.turns {
            let seen = dots(farthest, one)
            let fields = filled(seen)
            if fields > most {
                most = fields
                turn = one
                found = seen
            }
        }
        var zoom = farthest
        while found.count > self.most * 3 / 2, zoom < farthest + BeamView.closer {
            // A town some way off goes out of the picture as the camera comes closer: it stays where that town is still seen.
            let next = dots(zoom + 0.5, turn)
            guard next.count >= self.most else {
                break
            }
            zoom += 0.5
            found = next
        }
        // The nearest to the camera first; the far ones, which stand closer in the picture, are thinned as they look.
        found.sort { $0.y == $1.y ? ($0.x == $1.x ? $0.school < $1.school : $0.x < $1.x) : $0.y > $1.y }
        var gap = BeamView.apart
        var kept = thin(found, gap)
        while kept.count > self.most {
            gap *= 1.15
            kept = thin(found, gap)
        }
        // The farthest is drawn first.
        return NightGround.Beams(size: size, zoom: zoom, turn: turn, dots: Array(kept.reversed()))
    }

    private func thin(_ dots: [NightGround.Dot], _ gap: Double) -> [NightGround.Dot] {
        var kept: [NightGround.Dot] = []
        for dot in dots {
            let room = gap * near(dot.y)
            if !kept.contains(where: { ($0.x - dot.x) * ($0.x - dot.x) + ($0.y - dot.y) * ($0.y - dot.y) < room * room }) {
                kept.append(dot)
            }
        }
        return kept
    }
}

extension NightGround {
    /// One size of the look "Light beams": which way it looks, how near, and the schools it shows, the farthest first.
    public struct Beams: Codable, Equatable, Sendable {
        public let size: NightSize
        public let zoom: Double
        /// The way it looks, in degrees from north to the east.
        public let turn: Double
        public let dots: [Dot]
    }

    /// The look of these pictures: another number has the app draw them again.
    private static let beamLook = 1

    public func beams(_ size: NightSize) -> Beams? {
        return beams?.first { $0.size == size }
    }

    /// The place in the middle of the picture.
    public func middle(_ place: Beams) -> MapPlace {
        let way = place.size.beams.middle(turn: place.turn)
        return self.place(right: way.right / NightGround.world(place.zoom), down: way.down / NightGround.world(place.zoom))
    }

    /// The picture's file: its name says all it was drawn by, as the night map's does.
    public func picture(_ place: Beams, scale: Int, in folder: URL) -> URL {
        let parts = [NightGround.beamLook, scale, Int((place.zoom * 100).rounded()), Int((home.lat * 1e5).rounded()), Int((home.lon * 1e5).rounded()), Int(place.turn.rounded())]
        return folder.appendingPathComponent(school + "-beams" + place.size.name + parts.map { "_" + String($0) }.joined() + ".png", isDirectory: false)
    }
}
