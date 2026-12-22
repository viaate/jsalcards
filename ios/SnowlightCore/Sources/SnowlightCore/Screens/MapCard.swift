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

    /// `zone` is the phone's zone as the bytes of its name (the kit's DeviceClock); `settled`
    /// whether the first reads of the live files have ended; `saysNothing` whether what is held may say
    /// that nothing is on file (State/FilesFromBefore.swift).
    public init(closings: ClosingsFile?, predictions: PredictionsFile?, zone: Data, now: Int64, settled: Bool, saysNothing: Bool = true) {
        self.closings = closings
        self.predictions = predictions
        self.viewerZone = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        self.now = now
        self.settled = settled
        self.saysNothing = saysNothing
    }

    init(closings: ClosingsFile?, predictions: PredictionsFile?, viewerZone: String?, now: Int64, settled: Bool, saysNothing: Bool = true) {
        self.closings = closings
        self.predictions = predictions
        self.viewerZone = viewerZone
        self.now = now
        self.settled = settled
        self.saysNothing = saysNothing
    }

    /// My School's model of any school, from these files alone.
    func model(of record: SchoolRecord) -> MySchoolModel {
        return mySchoolModel(MySchoolInput(
            closings: closings,
            predictions: predictions,
            season: nil,
            school: record.index,
            record: record,
            schoolZone: toldSchoolZone(predictions, record: record),
            viewerZone: viewerZone,
            now: now
        ))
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
/// ("Save this school", lead ruling R38: the card is of one school, already found). With no school picked yet, or with every saved one lost from the directory, Pick is
/// what is seen and the first one saved would be the home school, so only that is offered.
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
    let model = input.model(of: record)
    return MapCard(
        name: named?.name,
        campus: named?.campus,
        place: SchoolLines.townAndDistrict(record),
        says: says(model, input.lead(of: model)),
        row: PickLines.row(record, at: place),
        nextChange: model.nextChange
    )
}

/// What My School leads with, as the card says it.
private func says(_ model: MySchoolModel, _ lead: MySchoolModel.Lead) -> MapCard.Says {
    switch lead {
    case .posted(let shown):
        return posted(shown.status, shown.spoken, shown.fact, shown.day, shown.posted)
    case .other(let shown):
        return posted(shown.status, shown.line, shown.fact, shown.day, shown.posted)
    case .chance:
        guard let chance = model.chance else {
            return MapCard.Says.unsaid
        }
        return MapCard.Says.chance(chance, day: try? AppFormat.dayLine(chance.day))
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

private func posted(_ status: StatusKey, _ line: ShownText, _ fact: ShownText?, _ day: ShownText, _ at: ShownText?) -> MapCard.Says {
    let when = SiteFormat.dotted([day, at].compactMap { $0 }) ?? day
    return MapCard.Says.posted(status, line: line, fact: fact, day: when)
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
