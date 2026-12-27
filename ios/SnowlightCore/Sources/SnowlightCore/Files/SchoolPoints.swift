import Foundation

// schools/points.bin, read as the site reads it (web/src/data/directory.ts `parsePoints`):
// where the directory puts each school, and the district each belongs to. Every other
// published file names a school by its position here.
//
// Little-endian: a header of 16 bytes ("SLPT", the format's version, the size of a record, how
// many schools and how many districts), then one record of 13 bytes a school: its longitude and
// latitude in millionths of a degree, its district's position (0xFFFFFFFF for none) and its
// kind, which the app's map does not read.
//
// The file holds no stamp of its own but its two counts. The site's list of files
// (Files/SiteFiles.swift) says which directory it is, so the points are kept with that stamp,
// and are read only beside a file stamped for the same directory.

private let pointsHeaderBytes = 16
private let pointsRecordBytes = 13
private let pointsVersion = 1
private let noDistrict: UInt32 = 0xFFFF_FFFF
private let microdegrees = 1e-6

/// Where the directory puts each school.
public struct SchoolPoints: Equatable, Sendable {
    /// The directory the positions are of.
    let directory: DirectoryStamp
    /// Each school's longitude and latitude, in millionths of a degree.
    let longitudes: [Int32]
    let latitudes: [Int32]
    /// Each school's district, by its position; -1 for none.
    let districts: [Int32]

    /// How many schools the directory holds.
    var count: Int {
        return longitudes.count
    }

    /// The points in the file's bytes, for the directory the site's list names; nil for bytes
    /// that are not points, or not that directory's.
    public static func decode(_ data: Data, of site: SiteFiles) -> SchoolPoints? {
        return parsePoints([UInt8](data), directory: site.directory)
    }

    /// Whether a live file's schools are these: one of another directory names other schools by
    /// the same positions, so the points are read again for it.
    public func areFor(_ closings: ClosingsFile) -> Bool {
        return sameStamp(directory, closings.directory)
    }

    /// Whether the site's list names the places of these: then its file is this one, already read.
    public func areFor(_ site: SiteFiles) -> Bool {
        return sameStamp(directory, site.directory)
    }

    /// Every place that has a school, once: what the map draws a dot at. Schools under one roof have one place, and a
    /// dot drawn twice there would be a brighter one, as if it said something. In the directory's order.
    public var places: [MapPlace] {
        var seen = Set<UInt64>(minimumCapacity: count)
        var places: [MapPlace] = []
        places.reserveCapacity(count)
        for (longitude, latitude) in zip(longitudes, latitudes)
        where seen.insert(UInt64(UInt32(bitPattern: longitude)) << 32 | UInt64(UInt32(bitPattern: latitude))).inserted {
            places.append(MapPlace(lat: Double(latitude) * microdegrees, lon: Double(longitude) * microdegrees))
        }
        return places
    }

    /// A school's place, or nil where the directory has no such position.
    func place(of school: Int) -> MapPlace? {
        guard school >= 0, school < longitudes.count else {
            return nil
        }
        return MapPlace(lat: Double(latitudes[school]) * microdegrees, lon: Double(longitudes[school]) * microdegrees)
    }
}

/// A place on the map, in degrees.
public struct MapPlace: Equatable, Hashable, Sendable {
    public let lat: Double
    public let lon: Double

    public init(lat: Double, lon: Double) {
        self.lat = lat
        self.lon = lon
    }
}

/// points.bin, checked as directory.ts `parsePoints` checks it against the directory it is of;
/// nil for anything else.
func parsePoints(_ bytes: [UInt8], directory: DirectoryStamp) -> SchoolPoints? {
    func short(_ at: Int) -> Int {
        return Int(bytes[at]) | Int(bytes[at + 1]) << 8
    }
    func long(_ at: Int) -> UInt32 {
        return UInt32(bytes[at]) | UInt32(bytes[at + 1]) << 8 | UInt32(bytes[at + 2]) << 16 | UInt32(bytes[at + 3]) << 24
    }
    guard bytes.count >= pointsHeaderBytes,
          bytes[0] == 0x53, bytes[1] == 0x4C, bytes[2] == 0x50, bytes[3] == 0x54,
          short(4) == pointsVersion, short(6) == pointsRecordBytes else {
        return nil
    }
    let count = Int(long(8))
    let districts = long(12)
    guard count == directory.schools, Int(districts) == directory.districts,
          bytes.count == pointsHeaderBytes + pointsRecordBytes * count else {
        return nil
    }
    var longitudes: [Int32] = []
    var latitudes: [Int32] = []
    var districtOf: [Int32] = []
    longitudes.reserveCapacity(count)
    latitudes.reserveCapacity(count)
    districtOf.reserveCapacity(count)
    var at = pointsHeaderBytes
    for _ in 0..<count {
        let x = Int32(bitPattern: long(at))
        let y = Int32(bitPattern: long(at + 4))
        let district = long(at + 8)
        guard abs(Double(x) * microdegrees) <= 180, abs(Double(y) * microdegrees) <= 90,
              district == noDistrict || district < districts else {
            return nil
        }
        longitudes.append(x)
        latitudes.append(y)
        districtOf.append(district == noDistrict ? -1 : Int32(truncatingIfNeeded: district))
        at += pointsRecordBytes
    }
    return SchoolPoints(directory: directory, longitudes: longitudes, latitudes: latitudes, districts: districtOf)
}
