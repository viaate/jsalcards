import Foundation

// The card a tap on the map opens (lead R37): the school's name, its town and its district, what is
// known of its day, and what can be done with it. What it says of the day is what My School would
// say of the same school at the same moment (`mySchoolModel`), so a card, a light and the school's
// own page never differ: its posted status where it has one for the day the map shows, else its
// chance, else its other posted day, else that nothing is on file.
//
// The school is known by its place in the directory. Its record is a row of the school details'
// shards, which stand in the directory's order, 256 schools each (Files/DetailsFiles.swift), so the
// one shard that holds it is read: the files My School's own record is read from, and no other.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What a card is made from, besides the school's record.
public struct MapCardInput: Sendable {
    let closings: ClosingsFile?
    let predictions: PredictionsFile?
    let viewerZone: String?
    /// The moment it is made for, on the wall clock.
    public let now: Int64
    let settled: Bool
    let saysNothing: Bool
    /// What the phone's copies may say where this launch's reads have brought none, and the moment on the
    /// clock that only moves forward.
    let kept: KeptPages?
    let forward: Int64
    /// Whether the chances of the predictions file are over by the clock that only moves forward: its schools'
    /// clocks are still told from it.
    let chanceIsOver: Bool
    /// What the schools that said they are open have said (`RootedRun.opens`); nil for nothing read.
    public var opens: OpensWord?
    /// The weather outside, for a saved school's row and a school's page; the card itself says none.
    public var weather: OutsideWeather = OutsideWeather()
    /// What has been read of the past, for a school's page.
    public var past: PastFiles = PastFiles()

    /// `zone` is the phone's zone as the bytes of its name (the kit's DeviceClock); `settled`
    /// whether the first reads of the live files have ended; `saysNothing` whether what is held may say
    /// that nothing is on file (State/FilesFromBefore.swift); `kept` the phone's copies (State/KeptPages.swift), told
    /// at `now` and at `forward`, the same moment on the clock that only moves forward; `chanceIsOver` whether the
    /// predictions file's chances are over by the run's own count (`LiveRun.chanceIsOver`).
    public init(closings: ClosingsFile?, predictions: PredictionsFile?, zone: Data, now: Int64, settled: Bool, saysNothing: Bool = true,
                kept: KeptPages? = nil, forward: Int64 = 0, chanceIsOver: Bool = false) {
        self.closings = closings
        self.predictions = predictions
        self.viewerZone = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        self.now = now
        self.settled = settled
        self.saysNothing = saysNothing
        self.kept = kept
        self.forward = forward
        self.chanceIsOver = chanceIsOver
    }

    init(closings: ClosingsFile?, predictions: PredictionsFile?, viewerZone: String?, now: Int64, settled: Bool, saysNothing: Bool = true,
         kept: KeptPages? = nil, forward: Int64 = 0, chanceIsOver: Bool = false) {
        self.closings = closings
        self.predictions = predictions
        self.viewerZone = viewerZone
        self.now = now
        self.settled = settled
        self.saysNothing = saysNothing
        self.kept = kept
        self.forward = forward
        self.chanceIsOver = chanceIsOver
    }

    /// The predictions file a chance may be told from: none while no closings file has come (`LiveHold.input`).
    var chances: PredictionsFile? {
        return chanceIsOver || closings == nil ? nil : predictions
    }

    /// The school's own clock, from the predictions file read or, where there is none of its directory, the
    /// phone's copy or one held before, as for My School (`LiveHold.input`).
    func clock(of record: SchoolRecord) -> String? {
        return toldSchoolZone([predictions].compactMap { $0 } + (kept?.clocks ?? []), record: record)
    }

    /// My School's model of any school, from these files alone.
    func model(of record: SchoolRecord) -> MySchoolModel {
        var input = MySchoolInput(
            closings: closings,
            predictions: chances,
            season: nil,
            school: record.index,
            record: record,
            schoolZone: clock(of: record),
            viewerZone: viewerZone,
            now: now
        )
        input.opens = opens
        input.weather = weather
        input.past = past
        return mySchoolModel(input)
    }

    /// What My School leads with, as far as it may be said yet: until the first reads have ended only a
    /// posted status is, as there (State/LiveRun.swift), and not that nothing is on file while what is
    /// held is of before the app was away.
    func lead(of model: MySchoolModel) -> MySchoolModel.Lead {
        switch model.lead {
        case .posted:
            return model.lead
        case .nothing:
            return settled && saysNothing ? model.lead : MySchoolModel.Lead.loading
        case .other, .chance, .cantReach, .loading, .held:
            return settled ? model.lead : MySchoolModel.Lead.loading
        }
    }

    /// What the phone's copies say of a school now, and when that changes by the clock alone.
    func copy(of record: SchoolRecord) -> (page: MySchoolModel?, turn: Int64?) {
        return kept?.said(of: record, viewerZone: viewerZone, weather: weather, past: past, at: LiveMoment(wall: now, monotonic: forward)) ?? (page: nil, turn: nil)
    }

    /// When Snowlight last got through, as far as the phone's copy of the closings file says.
    var lastTime: ShownText? {
        return kept?.lastTime(viewerZone: viewerZone, at: LiveMoment(wall: now, monotonic: forward))
    }

    /// A school's day, as a row or a card tells it.
    struct Told {
        let model: MySchoolModel
        let lead: MySchoolModel.Lead
        /// How old what it says is, "Offline · Updated 6:50 AM", where the phone's copies say it: said beside
        /// it, since no update line stands under a row or a card (`KeptRules`, rule 4). Nil for this launch's reads.
        let age: ShownText?
        /// The next instant it changes with no new file; nil for none.
        let nextChange: Int64?
    }

    /// What My School would say of a school at this moment, the phone's copies first where they may speak, as
    /// there (State/LiveRun.swift).
    func told(of record: SchoolRecord) -> Told {
        let copy = self.copy(of: record)
        if let page = copy.page {
            return Told(model: page, lead: page.lead, age: page.update, nextChange: copy.turn)
        }
        let own = model(of: record)
        return Told(model: own, lead: lead(of: own), age: nil, nextChange: earlier(own.nextChange, copy.turn))
    }
}

/// The card of a school tapped on the map.
public struct MapCard: Equatable, Sendable {
    /// The school's name and its campus, as My School shows them; nil until its record is read, and
    /// where the record has none.
    public let name: ShownText?
    public let campus: ShownText?
    /// "Sampleton, IN · Synthetic District One": its town, and its district or, for a
    /// school with none, what it is.
    public let place: ShownText?
    public let says: Says
    /// The school as a row the search would have found, to save it or make it the home school; nil
    /// until its record is read.
    public let row: PickRow?
    /// The next instant the card changes with no new file; nil for none.
    public let nextChange: Int64?

    /// What the card says of the school's day.
    public enum Says: Equatable, Sendable {
        /// Its record or the live files are on their way: shapes, read as "Loading".
        case loading
        /// They could not be had; they are asked for again.
        case cantReach(ShownText)
        /// A posted status: the site's line ("Closed today"), what is known of a late start or an
        /// early dismissal, and the day with when it was posted.
        case posted(StatusKey, line: ShownText, fact: ShownText?, day: ShownText)
        /// The chance of no school, and the day it is for.
        case chance(MySchoolModel.Chance, day: ShownText?)
        /// Nothing is on file, and the day that is said of.
        case nothing(ShownText, day: ShownText)
        /// Nothing can be said of the day.
        case unsaid
    }

    /// The card of a school whose record is not had: on its way, or `failed`.
    public static func waiting(failed: Bool) -> MapCard {
        return MapCard(name: nil, campus: nil, place: nil, says: failed ? Says.cantReach(AppWords.cantReach) : Says.loading, row: nil, nextChange: nil)
    }

    /// What VoiceOver says once the school's name is had: the card's words in one; nil before.
    public var spoken: ShownText? {
        guard let called = name else {
            return nil
        }
        var words: [ShownText?] = [called, campus, place]
        switch says {
        case .posted(_, let line, let fact, let day):
            words += [line, fact, day]
        case .chance(let chance, let day):
            words += [chance.spoken, chance.meaning, chance.delay, day]
        case .nothing(let line, let day):
            words += [line, day]
        case .cantReach(let line):
            words.append(line)
        case .loading, .unsaid:
            break
        }
        return SiteFormat.dotted(words.compactMap { $0 })
    }

    /// What VoiceOver is to say of this card, which stood before as `last`: its words once the school's
    /// name is had, and once more where what is known of its day comes after the name. Nil for any
    /// other change: a card that is renewed while it is open does not talk again.
    public func aloud(after last: MapCard) -> ShownText? {
        if last.name != name {
            return spoken
        }
        let hadNoDay: Bool = last.says == Says.loading && says != Says.loading
        return hadNoDay && spoken != last.spoken ? spoken : nil
    }

    /// The close button's VoiceOver label: the site's own for its map's popup.
    public static var close: ShownText {
        return SiteWords.mapClosePopup
    }

    /// What VoiceOver reads for the shapes.
    public static var loading: ShownText {
        return AppWords.loading
    }
}

/// What a card offers for its school: the home school opens My School; any other can be made the home
/// school, in Search's own words, and saved while it is not and there is room, in the card's own
/// ("Save this school", lead ruling R38: the card is of one school, already found). With no school picked yet, or with every saved one lost from the directory, the first
/// one saved would be the home school, so only that is offered.
public struct MapCardOffers: Equatable, Sendable {
    /// Opens My School: the school is the home school.
    public let opens: ShownText?
    /// Makes it the home school.
    public let asHome: ShownText?
    /// "Save this school".
    public let asSaved: ShownText?

    public init(_ card: MapCard, in schools: ChosenSchools) {
        self.init(card.row?.school, in: schools)
    }

    /// The same, for the school whose page is open (Screens/SchoolPage.swift).
    init(_ school: HomeSchool?, in schools: ChosenSchools) {
        guard let school = school else {
            opens = nil
            asHome = nil
            asSaved = nil
            return
        }
        let home = schools.allLost ? nil : schools.home
        let isHome = school == home
        opens = isHome ? AppWords.mySchool : nil
        asHome = isHome ? nil : SearchModel.asHome
        asSaved = isHome || home == nil || schools.holds(school) || schools.isFull ? nil : AppWords.saveThisSchool
    }
}

/// The card of a school whose record is had.
public func mapCard(_ record: SchoolRecord, at place: MapPlace, _ input: MapCardInput) -> MapCard {
    let named = SchoolLines.schoolName(record)
    let told = input.told(of: record)
    return MapCard(
        name: named?.name,
        campus: named?.campus,
        place: SchoolLines.townAndDistrict(record),
        says: says(told),
        row: PickLines.row(record, at: place),
        nextChange: told.nextChange
    )
}

/// What My School leads with, as the card says it; from a copy of the phone's, its age after the day.
private func says(_ told: MapCardInput.Told) -> MapCard.Says {
    switch told.lead {
    case .posted(let shown):
        return posted(shown.status, shown.spoken, shown.fact, [shown.day, shown.posted, told.age])
    case .other(let shown):
        return posted(shown.status, shown.line, shown.fact, [shown.day, shown.posted, told.age])
    case .chance:
        guard let chance = told.model.chance else {
            return MapCard.Says.unsaid
        }
        return MapCard.Says.chance(chance, day: SiteFormat.dotted([try? AppFormat.dayLine(chance.day), told.age].compactMap { $0 }))
    case .nothing(let shown):
        return MapCard.Says.nothing(shown.line, day: shown.day)
    case .cantReach(let line):
        return MapCard.Says.cantReach(line)
    case .loading:
        return MapCard.Says.loading
    case .held:
        return MapCard.Says.unsaid
    }
}

private func posted(_ status: StatusKey, _ line: ShownText, _ fact: ShownText?, _ when: [ShownText?]) -> MapCard.Says {
    guard let day = SiteFormat.dotted(when.compactMap { $0 }) else {
        return MapCard.Says.unsaid
    }
    return MapCard.Says.posted(status, line: line, fact: fact, day: day)
}

extension TappedSchool {
    /// The tapped school's record in its shard's bytes; nil for bytes that are not that shard's.
    public func record(in data: Data) -> SchoolRecord? {
        guard let shard = parseShard(JSONValue.read(data)), sameStamp(shard.directory, directory) else {
            return nil
        }
        return shard.record(at: index)
    }
}

/// The index of the school details' shards, for a school known by its place in the directory.
public struct SchoolShards: Equatable, Sendable {
    let index: DetailsIndex

    /// The index in a file's bytes; nil for bytes that are not it.
    public static func decode(_ data: Data) -> SchoolShards? {
        return parseShardIndex(JSONValue.read(data)).map { SchoolShards(index: $0) }
    }

    /// The file that holds a tapped school; nil where the index is of another directory.
    public func file(of school: TappedSchool) -> SiteFileName? {
        guard sameStamp(index.directory, school.directory) else {
            return nil
        }
        return index.shard(at: school.index)
    }
}
