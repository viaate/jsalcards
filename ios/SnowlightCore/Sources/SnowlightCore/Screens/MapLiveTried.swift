// A try, on one branch only (Tour/TourSights.swift): a map with made-up lights.

extension MapLive {
    /// Lights at places of the caller's, by the numbers the lights are drawn by: 0 to 3 a status's in the closings file, 4 to 6 a
    /// chance's. Each with its school's position in the directory.
    public static func tried(_ lists: [[(school: Int, place: MapPlace)]]) -> MapLive {
        var made = MapLive.empty
        made.chances = ChanceStep.allCases.compactMap { step in
            let list = lists[4 + step.rawValue]
            return list.isEmpty ? nil : Chances(step: step, places: list.map { $0.place }, schools: list.map { $0.school })
        }
        let order: [StatusKey] = [.earlyDismissal, .remote, .delayed, .closed]
        return made.lighting(order.compactMap { status in
            let list = lists[status.light]
            return list.isEmpty ? nil : Lights(status: status, places: list.map { $0.place }, schools: list.map { $0.school })
        })
    }
}

extension SchoolPoints {
    /// Every school's place, in the directory's order.
    public var each: [MapPlace] {
        return (0..<count).compactMap { place(of: $0) }
    }
}

/// The try's own: the light as it was before the app had rules for few lights (State/GlowFew.swift), for a picture of each.
public enum GlowTried {
    nonisolated(unsafe) public static var asTheSite = false
}
