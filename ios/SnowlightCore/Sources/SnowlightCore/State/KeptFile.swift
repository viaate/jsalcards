import Foundation

// A copy the phone keeps of a public file (lead ruling R39, which lifts LR-7), as it is written and
// read again: which file it is, the file's own bytes as they came, and beside them the four things
// State/KeptRules.swift asks of it: the moment the app first held it, when it was made, the tag its host
// gave it and the root that host is. Nothing of the person: no list of schools, no place, and no time
// but the one above.
//
//   - A copy is one of the three live files read for every school, one of the files of how easily schools close that a
//     saved school's row is in, or the details shard a saved school's record is in, kept
//     by that school's id: the shard's bytes as they came, 256 schools, read again by the one reader
//     of shards (Files/DetailsFiles.swift), so a kept record is checked as a read one is.
//   - The copy ends with nothing of its own and begins with a few short lines. The second of them is a
//     sum over everything after it: a copy cut short, or with one byte turned, does not read, and is
//     then deleted and as none. JSON alone would not tell: a digit turned is another day or another
//     school, and reads.
//   - Nothing is read or written here. The kit's Net/KeptFiles.swift moves the bytes, whole or not at
//     all; the names of the folder and of each file are made here, from nothing but the file's own and an id
//     that passed the site's check.

/// What the phone may keep a copy of.
public enum KeptItem: Hashable, Sendable {
    /// One of the three live files read for every school, or one of how easily schools close, by its number. A day's own
    /// file is never kept: it is read once, and what it says is kept as a settled pick.
    case live(LiveFile)
    /// The record of a saved school.
    case record(HomeSchool)

    /// The live files kept, in the order they are read from the phone.
    public static let files: [KeptItem] = [KeptItem.live(.closings), KeptItem.live(.season), KeptItem.live(.predictions)]

    private static let recordStart = "record-"
    private static let partStart = "part-"
    private static let habitsStart = "habits-"

    /// The copy's name.
    var name: String {
        switch self {
        case .live(.closings):
            return "closings"
        case .live(.predictions):
            return "predictions"
        case .live(.season):
            return "season"
        case .live(.opens):
            return "opens"
        case .live(.weatherNow):
            return "weather-now"
        case .live(.busHour):
            return "bus-hour"
        case .live(.habits(let part)):
            return KeptItem.habitsStart + String(part.number)
        case .live(.standing(let stamp)):
            return "standing-" + stamp.text
        case .live(.day(let day)):
            return "day-" + day.text
        case .live(.part(let part)):
            return KeptItem.partStart + String(part.number)
        case .record(let school):
            return KeptItem.recordStart + school.id
        }
    }

    /// The folder the copies are in, below the app's own.
    public static func folder(in support: URL) -> URL {
        return support.appendingPathComponent("Kept", isDirectory: true)
    }

    /// The copy's file, in that folder.
    public func file(in folder: URL) -> URL {
        return folder.appendingPathComponent(name, isDirectory: false)
    }

    /// The copy a file of the folder is; nil for a file that is none.
    public init?(file: URL) {
        let name = file.lastPathComponent
        if let known = LiveFile.always.first(where: { KeptItem.live($0).name == name }) {
            self = KeptItem.live(known)
            return
        }
        if name.hasPrefix(KeptItem.partStart), let part = Int(name.dropFirst(KeptItem.partStart.count)).flatMap({ LivePart(number: $0) }),
           KeptItem.live(.part(part)).name == name {
            self = KeptItem.live(.part(part))
            return
        }
        if name.hasPrefix(KeptItem.habitsStart), let part = Int(name.dropFirst(KeptItem.habitsStart.count)).flatMap({ LivePart(number: $0) }),
           KeptItem.live(.habits(part)).name == name {
            self = KeptItem.live(.habits(part))
            return
        }
        guard name.hasPrefix(KeptItem.recordStart),
              let school = HomeSchool.from(Data(name.dropFirst(KeptItem.recordStart.count).utf8)),
              KeptItem.record(school).name == name else {
            return nil
        }
        self = KeptItem.record(school)
    }
}

/// A copy: a file's own bytes, and what is kept beside them.
public struct KeptCopy: Equatable, Sendable {
    public let item: KeptItem
    /// The moment the app first held the file, on the phone's wall clock.
    let held: Int64
    /// When the file was made, as it says itself; nil for a shard, which does not.
    let made: Int64?
    /// The tag its host gave it, and the root that host is; nil where it gave none.
    let tag: KeptTag?
    let body: Data

    /// The same copy as one of another item: a part of the predictions file is that file to the run of the reads.
    func named(_ other: KeptItem) -> KeptCopy {
        return KeptCopy(item: other, held: held, made: made, tag: tag, body: body)
    }

    /// The bytes to write.
    public func sealed() -> Data {
        var rest = Data(KeptCopy.lines([
            item.name, String(held), made.map { String($0) } ?? KeptCopy.none,
            tag?.root.text ?? KeptCopy.none, tag.map { $0.value.base64EncodedString() } ?? KeptCopy.none,
        ]).utf8)
        rest.append(body)
        var all = Data(KeptCopy.lines([KeptCopy.form, KeptCopy.sum(rest)]).utf8)
        all.append(rest)
        return all
    }

    /// The copy in a file's bytes; nil for bytes that are not one, whole, of this item.
    public static func open(_ data: Data, as item: KeptItem) -> KeptCopy? {
        guard let head = lines(of: data, from: data.startIndex, count: 2), head.said[0] == form,
              head.said[1] == sum(data.suffix(from: head.end)),
              let beside = lines(of: data, from: head.end, count: 5), beside.said[0] == item.name,
              let held = Int64(beside.said[1]) else {
            return nil
        }
        var made: Int64?
        if beside.said[2] != none {
            guard let told = Int64(beside.said[2]) else {
                return nil
            }
            made = told
        }
        var tag: KeptTag?
        if let root = LiveRoot(served: beside.said[3]), let value = Data(base64Encoded: beside.said[4]) {
            tag = KeptTag(value, from: root)
        }
        return KeptCopy(item: item, held: held, made: made, tag: tag, body: Data(data.suffix(from: beside.end)))
    }

    /// What the file says, checked as a read of it is; nil for bytes that are not the file.
    public func decode() -> KeptBrought? {
        switch item {
        case .live(.closings):
            return ClosingsFile.decode(body).map { KeptBrought(copy: self, what: .closings($0)) }
        case .live(.predictions):
            return PredictionsFile.decode(body).map { KeptBrought(copy: self, what: .predictions($0)) }
        case .live(.season):
            return SeasonFile.decode(body).map { KeptBrought(copy: self, what: .season($0)) }
        case .live(.part(let part)):
            return PredictionsFile.decode(body).flatMap { part.holds($0) ? KeptBrought(copy: self, what: .predictions($0)) : nil }
        case .live(.habits(let part)):
            return HabitFile.decode(body, part: part).map { KeptBrought(copy: self, what: .habits($0)) }
        case .live(.day), .live(.opens), .live(.weatherNow), .live(.busHour), .live(.standing):
            return nil
        case .record(let school):
            return parseShard(JSONValue.read(body))?.record(of: school.id).map { KeptBrought(copy: self, what: .record($0)) }
        }
    }

    // The form --------------------------------------------------------------------------------

    private static let form = "snowlight copy 1"
    private static let none = "-"
    private static let lineEnd: UInt8 = 0x0A
    /// The longest line a copy begins with: longer than any it writes.
    private static let longest = 1_024

    private static func lines(_ said: [String]) -> String {
        return said.map { $0 + "\n" }.joined()
    }

    /// The first lines from a place on, and where what follows them begins.
    private static func lines(of data: Data, from start: Data.Index, count: Int) -> (said: [String], end: Data.Index)? {
        var said: [String] = []
        var at = start
        while said.count < count {
            let rest = data.suffix(from: at).prefix(longest)
            guard let end = rest.firstIndex(of: lineEnd), let line = String(data: rest.prefix(upTo: end), encoding: .utf8) else {
                return nil
            }
            said.append(line)
            at = data.index(after: end)
        }
        return (said, at)
    }

    /// A sum over bytes, as text (FNV-1a, 64 bits): another for a copy cut short or with a byte turned.
    private static func sum(_ bytes: Data) -> String {
        var sum: UInt64 = 0xCBF2_9CE4_8422_2325
        for byte in [UInt8](bytes) {
            sum = (sum ^ UInt64(byte)) &* 0x0000_0100_0000_01B3
        }
        return String(sum, radix: 16)
    }
}

/// A kept file's tag: the host's own text, with the root it came from, the one place it goes back to.
struct KeptTag: Equatable, Sendable {
    let value: Data
    let root: LiveRoot

    /// Nil for bytes that are no tag a header may carry: none, too long, or anything but the letters,
    /// digits and signs of ASCII.
    init?(_ value: Data, from root: LiveRoot) {
        guard !value.isEmpty, value.count <= 256, value.allSatisfy({ $0 > 0x20 && $0 < 0x7F }) else {
            return nil
        }
        self.value = value
        self.root = root
    }
}

/// What a copy brought, read and checked off the main thread.
public struct KeptBrought: Equatable, Sendable {
    enum What: Equatable, Sendable {
        case closings(ClosingsFile)
        case predictions(PredictionsFile)
        case season(SeasonFile)
        case record(SchoolRecord)
        case habits(HabitFile)
    }

    let copy: KeptCopy
    let what: What

    /// The directory it is of; nil for a file that names districts by their own numbers.
    var directory: DirectoryStamp? {
        switch what {
        case .closings(let file):
            return file.directory
        case .season(let file):
            return file.directory
        case .predictions(let file):
            return file.directory
        case .record(let record):
            return record.directory
        case .habits:
            return nil
        }
    }

    /// The tag its host gave it, for the kit to send again; nil for none.
    public var tag: Data? {
        return copy.tag?.value
    }
}
