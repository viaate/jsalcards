import Foundation

// A map fixture of the picture tour, read into the map's live input: one JSON object with these
// keys, as ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/tour-map-lights.json holds
// them, every school of it made up:
//
//   now          the moment, a UtcInstant;
//   viewer_zone  the phone's zone: a zone name;
//   places       every school's longitude and latitude in millionths of a degree, one after the
//                other, in the directory's order (none has a district);
//   record       the chosen school: { index, row }, its details row in recordOf's order;
//   closings     live/closings.json as an object, whose directory stamp is the places';
//   predictions  predictions/latest.json as an object, or null for none.
//
// A closings file the site would refuse is had as none, as the site has it.

extension MapLiveInput {
    /// The input a fixture holds, or nil where it does not read.
    public static func decode(_ fixture: Data) -> MapLiveInput? {
        return decode(read: JSONValue.read(fixture))
    }

    /// What the card of a school tapped on the fixture's map is made from.
    public var forCard: MapCardInput {
        return MapCardInput(closings: closings, predictions: predictions, viewerZone: viewerZone, now: now, settled: true)
    }

    /// The input a fixture's JSON holds, once its bytes are read.
    static func decode(read value: JSONValue?) -> MapLiveInput? {
        guard let fields = value?.fields,
              let now = parseInstant(fields["now"]),
              let zone = fields["viewer_zone"]?.text,
              let closings = fields["closings"],
              let directory = parseStamp(closings.fields?["directory"]),
              let numbers = fields["places"]?.items, numbers.count == 2 * directory.schools,
              let chosen = fields["record"]?.fields,
              let index = indexValue(chosen["index"]),
              let record = recordOf(chosen["row"], index: index, directory: directory, shown: nil, districtShown: nil) else {
            return nil
        }
        var longitudes: [Int32] = []
        var latitudes: [Int32] = []
        for (at, number) in numbers.enumerated() {
            guard let value = number.numeric, let whole = Int32(exactly: value) else {
                return nil
            }
            if at % 2 == 0 {
                longitudes.append(whole)
            } else {
                latitudes.append(whole)
            }
        }
        let points = SchoolPoints(
            directory: directory,
            longitudes: longitudes,
            latitudes: latitudes,
            districts: Array(repeating: -1, count: longitudes.count)
        )
        return MapLiveInput(
            closings: parseClosings(closings),
            predictions: parsePredictions(fields["predictions"]),
            points: points,
            record: record,
            zone: Data(zone.utf8),
            now: now,
            online: true,
            heldMs: 0
        )
    }
}
