// What stands on the map of the whole country behind "Pick your school" and Search on the open
// iPhone Duo (lead ruling R36f; duo/NOTES.md, "Open display: the other tabs": "the map shows the
// results' pins"): a pin at each school found, and at the one picked the school's marker with its
// name over it, in the drawing's own parts (duo/html/closed-pick-light.html).
//
// The places are the search index's own (SearchRecord), which the rows hold already: nothing is
// read for them. The map behind a panel is moved by no hand and stands at the country's home view, or
// where a tap has zoomed it in from there (Screens/MapZoomed.swift), so where a school is in the window
// is worked out from that view alone. A school that would stand outside the country's room (Alaska,
// Hawaii and the territories lie under the panel or past the controls there) has no pin, and none has
// one that would lie on another's: a town's schools are one pin from this far. One picked so far north that its name would lie on the lines over the map
// (above the keyboard, the country starts right under them) has its marker alone: its row says it.

/// The pins of the schools found, and the marker of the one picked.
public struct PickMap: Equatable, Sendable {
    /// A point of the window, in points from its top leading corner.
    public struct Point: Equatable, Hashable, Sendable {
        public let x: Double
        public let y: Double
    }

    /// The schools found but the one picked, best first.
    public let pins: [Point]
    /// The school picked, and its name over it; nil with none, or none in the room.
    public let picked: Point?
    public let callout: MySchoolModel.Callout?

    /// The drawing's pin (`.rpin`: 14 round in a ring of 2.5).
    public static let pin: Double = 14.0
    public static let pinRing: Double = 2.5

    /// What is found and picked, on the country at its place, or where a tap has zoomed the map in.
    public init(_ state: PickState, on place: CountryPlace, zoomed: MapZoomed? = nil) {
        let view = zoomed?.to ?? viewLimits(place.layout).home
        func point(of row: PickRow) -> Point? {
            guard let spot = row.spot else {
                return nil
            }
            let at = pointOf(spot, in: view, width: place.layout.width, height: place.layout.height)
            let inside = at.x >= place.leading && at.x <= place.trailing
                && at.y >= place.layout.top && at.y <= place.layout.height - place.layout.bottom
            return inside ? Point(x: at.x, y: at.y) : nil
        }
        let taken = state.chosen.flatMap { row in point(of: row) }
        var pins: [Point] = []
        for row in state.found.rows where row.school != state.chosen?.school {
            guard let at = point(of: row) else {
                continue
            }
            let covers = (pins + [taken].compactMap { $0 }).contains { other in
                let dx = other.x - at.x
                let dy = other.y - at.y
                return dx * dx + dy * dy < PickMap.pin * PickMap.pin
            }
            if !covers {
                pins.append(at)
            }
        }
        self.pins = pins
        picked = taken
        let over = Bands.length(Band.calloutLift) + Bands.length(Band.calloutHeight)
        let clears = taken.map { at in at.y - over >= place.layout.top - FloatingPlace.beside } ?? false
        callout = !clears ? nil : state.chosen.map { row in
            MySchoolModel.Callout(name: row.whole, chip: nil, form: MySchoolModel.CalloutForm.unlit)
        }
    }
}
