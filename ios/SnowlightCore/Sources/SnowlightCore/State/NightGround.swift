import Foundation

// The ground of the Home Screen's widget, the night map: where the school stands on the picture of each size, how much
// of the country that shows, where it is darkened for the words, and which other schools have a place on it.
//
// A widget cannot run a map. So the app draws the roads and the water around a school once, as a picture for each size
// (the kit's Map/NightPictures.swift), and leaves them in the folder the two share, with this file beside them: the
// other schools' places on each picture and their positions in the directory. A picture holds no light, no word and
// no school; the widget draws those itself, by the files it reads.
//
// Every place here is a real school's, from the site's own file of them (Files/SchoolPoints.swift). Which of them is
// lit is said by the closings file alone, read by position, so a ground made for another edition of the directory
// lights nothing (Screens/Night.swift) until the app has made it again.

/// The three sizes, by what the design gives each. A widget is a little smaller than its picture on most phones.
public enum NightSize: Int, CaseIterable, Codable, Sendable {
    case small
    case medium
    case large

    /// The picture's size, in points.
    public var width: Double {
        return self == .small ? 170 : 364
    }

    public var height: Double {
        return self == .large ? 382 : 170
    }

    /// Where the school stands on it, from its top left corner.
    public var home: NightSpot {
        switch self {
        case .small:
            return NightSpot(x: 116, y: 46)
        case .medium:
            return NightSpot(x: 236, y: 72)
        case .large:
            return NightSpot(x: 222, y: 158)
        }
    }

    /// Where it is darkened, so that the words stand on black: ovals, black in the middle by `strength`, clear at the rim.
    public var shades: [NightShade] {
        switch self {
        case .small:
            return [NightShade(x: 40, y: 126, across: 138, down: 72, strength: 1)]
        case .medium:
            return [NightShade(x: 62, y: 109, across: 179, down: 137, strength: 1)]
        case .large:
            return [NightShade(x: 77, y: 24, across: 144, down: 46, strength: 0.8), NightShade(x: 90, y: 321, across: 280, down: 121, strength: 1)]
        }
    }

    /// How far the map is out where schools are as thick as around a middling town: some 50 miles across the wide ones.
    var farthest: Double {
        switch self {
        case .small:
            return 7.75
        case .medium:
            return 8.25
        case .large:
            return 8.05
        }
    }

    /// Its name in a picture's file.
    var name: String {
        switch self {
        case .small:
            return "small"
        case .medium:
            return "medium"
        case .large:
            return "large"
        }
    }

    /// The most other schools on it.
    var most: Int {
        switch self {
        case .small:
            return 56
        case .medium:
            return 90
        case .large:
            return 132
        }
    }
}

/// A place on a picture, in points from its top left corner.
public struct NightSpot: Equatable, Sendable {
    public let x: Double
    public let y: Double
}

/// One dark oval.
public struct NightShade: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let across: Double
    public let down: Double
    public let strength: Double

    /// How much of what stands there it takes away, 0 to 1; `out` is how far from the middle, 1 at the rim.
    public func dark(at out: Double) -> Double {
        let near = max(0, 1 - out * out)
        return strength * near * near * (3 - 2 * near)
    }

    func dark(over spot: NightSpot) -> Double {
        let right = (spot.x - x) / across
        let low = (spot.y - y) / down
        return dark(at: (right * right + low * low).squareRoot())
    }
}

/// What the app leaves for a widget beside the pictures of one school.
public struct NightGround: Codable, Equatable, Sendable {
    /// The look of the pictures: another number has the app draw them again.
    static let look = 1
    /// How far around is "nearby", in metres: 15 miles, the same for each size.
    static let nearMetres: Double = 24_140.16

    /// A school on a picture, by its position in the directory.
    public struct Dot: Codable, Equatable, Sendable {
        public let x: Double
        public let y: Double
        public let school: Int
    }

    /// One size's picture.
    public struct Place: Codable, Equatable, Sendable {
        public let size: NightSize
        public let zoom: Double
        public let dots: [Dot]
    }

    let look: Int
    let school: String
    /// Where it stands.
    let lat: Double
    let lon: Double
    /// The directory the positions are of.
    let made: String
    let schools: Int
    let districts: Int
    /// The other schools within 15 miles, in the directory's order.
    let near: [Int]
    let places: [Place]
    /// The same places as the look "Light beams" has them (State/BeamGround.swift); nil in a file from before that look.
    let beams: [Beams]?

    /// The school's ground, by its record; nil where the record is of another directory than the places.
    public static func made(of record: SchoolRecord, points: SchoolPoints) -> NightGround? {
        guard sameStamp(record.directory, points.directory) else {
            return nil
        }
        return NightGround(of: HomeSchool(id: record.id), at: record.index, points: points)
    }

    /// Whether it is what would be made of them now, but for the schools' own places, which only another directory moves.
    public func stands(for record: SchoolRecord, points: SchoolPoints) -> Bool {
        return look == NightGround.look && beams != nil && school == record.id && isFor(points.directory) && points.place(of: record.index) == MapPlace(lat: lat, lon: lon)
    }

    /// The school's ground; nil where the directory has no such position.
    init?(of school: HomeSchool, at index: Int, points: SchoolPoints) {
        guard let home = points.place(of: index) else {
            return nil
        }
        look = NightGround.look
        self.school = school.id
        lat = home.lat
        lon = home.lon
        made = points.directory.generatedOn
        schools = points.directory.schools
        districts = points.directory.districts
        // Nothing farther than this is on any picture or nearby: a first look over the whole country, without a root.
        var around: [(index: Int, place: MapPlace)] = []
        let tall = 0.9
        let wide = tall / max(0.2, cos(home.lat * Double.pi / 180))
        for other in 0 ..< points.count where other != index {
            if let place = points.place(of: other), abs(place.lat - home.lat) < tall, abs(place.lon - home.lon) < wide {
                around.append((index: other, place: place))
            }
        }
        near = around.filter { metres(home, $0.place) <= NightGround.nearMetres }.map { $0.index }
        places = NightSize.allCases.map { NightGround.place($0, home: home, among: around) }
        let middle = NightGround.flat(home)
        let steps: [(index: Int, right: Double, down: Double)] = around.map { one in
            let at = NightGround.flat(one.place)
            return (index: one.index, right: at.x - middle.x, down: at.y - middle.y)
        }
        beams = NightSize.allCases.map { $0.beams.place($0, steps) }
    }

    public static func decode(_ data: Data?) -> NightGround? {
        return data.flatMap { try? JSONDecoder().decode(NightGround.self, from: $0) }
    }

    public func bytes() -> Data? {
        return try? JSONEncoder().encode(self)
    }

    /// Where the school stands.
    public var home: MapPlace {
        return MapPlace(lat: lat, lon: lon)
    }

    /// Whether it is this school's.
    public func isOf(_ school: HomeSchool) -> Bool {
        return self.school == school.id
    }

    public func place(_ size: NightSize) -> Place? {
        return places.first { $0.size == size }
    }

    /// The middle of the map a size's picture shows: the school stands off it by as much as the design has it.
    public func middle(_ place: Place) -> MapPlace {
        let world = NightGround.world(place.zoom)
        let home = place.size.home
        return self.place(right: (place.size.width / 2 - home.x) / world, down: (place.size.height / 2 - home.y) / world)
    }

    /// The place this far from the school on the flat world.
    func place(right: Double, down: Double) -> MapPlace {
        let at = NightGround.flat(MapPlace(lat: lat, lon: lon))
        let x = at.x + right
        let y = at.y + down
        return MapPlace(lat: atan(sinh(Double.pi * (1 - 2 * y))) * 180 / Double.pi, lon: x * 360 - 180)
    }

    /// Whether its positions are those of a file of this directory.
    func isFor(_ directory: DirectoryStamp) -> Bool {
        return sameStamp(directory, DirectoryStamp(generatedOn: made, schools: schools, districts: districts))
    }

    // The files ----------------------------------------------------------------------------------

    /// The folder of all of it, in the shared one.
    public static func folder(in shared: URL) -> URL {
        return shared.appendingPathComponent("Night", isDirectory: true)
    }

    public static func file(of school: HomeSchool, in folder: URL) -> URL {
        return folder.appendingPathComponent(school.id + ".json", isDirectory: false)
    }

    /// Where the app writes the map's style for its picture maker, which takes a file alone.
    public static func style(in folder: URL) -> URL {
        return folder.appendingPathComponent("night.json", isDirectory: false)
    }

    /// A picture's file. Its name says all it was drawn by, so a school that moved, a town that grew and a new look each
    /// ask for another file, and none is ever taken for one it is not.
    public func picture(_ place: Place, scale: Int, in folder: URL) -> URL {
        let parts = [look, scale, Int((place.zoom * 100).rounded()), Int((lat * 1e5).rounded()), Int((lon * 1e5).rounded())]
        return folder.appendingPathComponent(school + "-" + place.size.name + parts.map { "_" + String($0) }.joined() + ".png", isDirectory: false)
    }

    // The map's own arithmetic --------------------------------------------------------------------

    /// The whole world's width in points: the map engine's.
    static func world(_ zoom: Double) -> Double {
        return 512 * pow(2, zoom)
    }

    /// A place on the flat world, 0 to 1 each way.
    private static func flat(_ place: MapPlace) -> (x: Double, y: Double) {
        let sine = sin(place.lat * Double.pi / 180)
        return (x: (place.lon + 180) / 360, y: 0.5 - log((1 + sine) / (1 - sine)) / (4 * Double.pi))
    }

    /// The closest the map comes: in the middle of the largest cities.
    private static let closer = 3.0
    /// How near a dot may come to the school's own mark, and to another.
    private static let clear = 14.0
    private static let apart = 3.4

    private static func place(_ size: NightSize, home: MapPlace, among around: [(index: Int, place: MapPlace)]) -> Place {
        let middle = flat(home)
        let steps: [(index: Int, right: Double, down: Double)] = around.map { one in
            let at = flat(one.place)
            return (index: one.index, right: at.x - middle.x, down: at.y - middle.y)
        }
        func dots(_ zoom: Double) -> [Dot] {
            let world = world(zoom)
            return steps.compactMap { step in
                let spot = NightSpot(x: size.home.x + step.right * world, y: size.home.y + step.down * world)
                guard (-6 ... size.width + 6).contains(spot.x), (-6 ... size.height + 6).contains(spot.y) else {
                    return nil
                }
                let off = ((spot.x - size.home.x) * (spot.x - size.home.x) + (spot.y - size.home.y) * (spot.y - size.home.y)).squareRoot()
                // None on the school's own mark, and none under the words.
                guard off >= clear, !size.shades.contains(where: { $0.dark(over: spot) > 0.55 }) else {
                    return nil
                }
                return Dot(x: (spot.x * 10).rounded() / 10, y: (spot.y * 10).rounded() / 10, school: step.index)
            }
        }
        // Where schools stand thicker than the picture has room for, the map comes closer.
        var zoom = size.farthest
        var found = dots(zoom)
        while found.count > size.most * 3 / 2, zoom < size.farthest + closer {
            zoom += 0.5
            found = dots(zoom)
        }
        found.sort { one, other in
            let a = (one.x - size.home.x) * (one.x - size.home.x) + (one.y - size.home.y) * (one.y - size.home.y)
            let b = (other.x - size.home.x) * (other.x - size.home.x) + (other.y - size.home.y) * (other.y - size.home.y)
            return a == b ? one.school < other.school : a < b
        }
        // Then those that would run into one another are left out, all over it alike.
        var gap = apart
        var kept = thin(found, gap)
        while kept.count > size.most {
            gap *= 1.15
            kept = thin(found, gap)
        }
        return Place(size: size, zoom: zoom, dots: kept)
    }

    private static func thin(_ dots: [Dot], _ gap: Double) -> [Dot] {
        var kept: [Dot] = []
        for dot in dots where !kept.contains(where: { ($0.x - dot.x) * ($0.x - dot.x) + ($0.y - dot.y) * ($0.y - dot.y) < gap * gap }) {
            kept.append(dot)
        }
        return kept
    }
}
