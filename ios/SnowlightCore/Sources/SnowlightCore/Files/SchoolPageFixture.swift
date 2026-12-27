import Foundation

// A My School fixture of the picture tour as the page of a school that is not the home school: the
// tour's pictures of that page stand on the same made-up files as My School's (MySchoolFixture.swift).

extension MySchoolInput {
    /// The school the fixture is of.
    public var shownSchool: HomeSchool {
        return HomeSchool(id: record.id)
    }

    /// Its record, as if it had been read.
    public var shownRecord: SchoolRecord {
        return record
    }

    /// The fixture's files, as if just read.
    public var forPage: SchoolPageInput {
        var files = MapCardInput(closings: closings, predictions: predictions, viewerZone: viewerZone, now: now, settled: true)
        files.opens = opens
        files.weather = weather
        files.past = past
        return SchoolPageInput(
            files: files,
            season: season,
            online: true,
            heldMs: 0
        )
    }
}

extension MapLiveInput {
    /// The same for a school of the made-up storm's map.
    public var forPage: SchoolPageInput {
        return SchoolPageInput(files: forCard, season: nil, online: online, heldMs: heldMs)
    }

    /// The callout of the storm's own school, whose record has its name as the directory writes it alone: what My School
    /// has over the marker, with the light the map gives it.
    public var homeName: MySchoolModel.Callout? {
        guard let own = record, let name = PickLines.kept(own.name) else {
            return nil
        }
        let light = litStatus(closings, directory: own.directory, school: own.index, zone: nil, now: now)
        var callout = MySchoolModel.Callout(
            name: name,
            chip: light.map { SiteWords.status($0) },
            form: mapLive(self).school?.status.map { MySchoolModel.CalloutForm.status($0) } ?? .unlit
        )
        callout.day = light == nil ? nil : .today
        callout.school = HomeSchool(id: own.id)
        return callout
    }
}

extension SchoolPageInput {
    /// The same files, with what is outside the schools now.
    public func with(_ weather: OutsideWeather) -> SchoolPageInput {
        var known = files
        known.weather = weather
        return SchoolPageInput(files: known, season: season, online: online, heldMs: heldMs, isTrying: isTrying)
    }
}

extension SchoolRecord {
    /// The records of a shard of the school details, by their places in the directory, each with the row
    /// the search would have found; none for bytes that are not a shard.
    public static func made(in shard: Data, at places: [Int]) -> [(record: SchoolRecord, row: PickRow)] {
        guard let read = parseShard(JSONValue.read(shard)) else {
            return []
        }
        return places.compactMap { place in
            guard let record = read.record(at: place), let row = PickLines.row(record, at: nil) else {
                return nil
            }
            return (record: record, row: row)
        }
    }
}
