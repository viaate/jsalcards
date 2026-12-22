import Foundation

// The school details: what the directory says about each school, in shards of 256 schools found
// through one index (web/src/data/details-format.ts; route step 7). Read as the site reads
// them: the index and a shard checked by web/src/data/details.ts `parseShardIndex` and
// `parseShard` (every row by details-format.ts `isDetailRow`), a school's shard found from the
// shards' first ids (`shardOf`), and its row turned into a record at its place in the
// directory (`recordOf`, Files/SchoolRecord.swift). Held to the site's own code by the golden
// family details-shards.
//
// Beside a shard's `rows` the site's build writes `shown` (server piece S3): for each row, in
// order, the name the site shows for the school and the one it shows for its district (null
// for none), which the site itself never reads here. A shard without the column, or with one
// that is not one entry a row, gives no shown name, and the app then shows none
// (MySchoolModel.HeldPart.name): never the directory's own spelling in its place.

/// Schools in a shard (details-format.ts `SCHOOLS_PER_SHARD`).
private let schoolsPerShard = 256
/// A row's columns (`DETAIL_COLUMNS`), and a nearby school's.
private let rowColumns = 16
private let nearbyEntryColumns = 6
/// The most nearby schools a row lists, and how far one may be, in metres (`NEARBY_COUNT`,
/// `NEARBY_MAX_METRES`).
private let nearbyCount = 4
private let nearbyMaxMetres: Double = 8047
/// The longest text a row may hold, in UTF-16 units (`TEXT_MAX`).
private let textMost = 200
/// The most students a row may give (`MAX_ENROLLMENT`).
private let enrollmentMost: Double = 1_000_000
/// The NCES grade codes (`GRADE_CODES`).
private let gradeCodes: Set<String> = ["PK", "TK", "KG", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13"]

/// schools/details/index.json, checked (details.ts `ShardIndex`).
struct DetailsIndex: Equatable {
    /// Each shard's first school id, in order.
    let firstIds: [String]
    /// Each shard's file, in the index's folder.
    let files: [SiteFileName]
    /// The directory the shards are for.
    let directory: DirectoryStamp

    /// The shard a school would be in; nil for an id before the first shard's.
    func shard(of id: String) -> SiteFileName? {
        return element(files, shardOf(firstIds, id))
    }

    /// The shard that holds the school at a place in the directory: they are in its order, each of
    /// 256 schools but the last.
    func shard(at index: Int) -> SiteFileName? {
        guard index >= 0, index < directory.schools else {
            return nil
        }
        return element(files, index / schoolsPerShard)
    }
}

/// The two names the site shows for a row (S3).
struct ShownNames: Equatable {
    let school: String
    let district: String?
}

/// schools/details/<n>.json, checked (details.ts `Shard`).
struct DetailsShard: Equatable {
    /// The place in the directory of its first school.
    let first: Int
    let rows: [JSONValue]
    let directory: DirectoryStamp
    /// Each row's shown names, in the rows' order; empty where the file gives none.
    let shown: [ShownNames?]

    /// The record of the school with this id; nil where the shard has none.
    func record(of id: String) -> SchoolRecord? {
        guard let at = rows.firstIndex(where: { sameText(element($0.items ?? [], 0)?.text, id) }) else {
            return nil
        }
        return record(row: at)
    }

    /// The record of the school at a place in the directory; nil where the shard is not its.
    func record(at index: Int) -> SchoolRecord? {
        guard index >= first, index - first < rows.count else {
            return nil
        }
        return record(row: index - first)
    }

    private func record(row at: Int) -> SchoolRecord? {
        let names = element(shown, at) ?? nil
        return recordOf(rows[at], index: first + at, directory: directory, shown: names?.school, districtShown: names?.district)
    }
}

/// Whether two texts are the same unit for unit, as JavaScript's `===` says.
private func sameText(_ a: String?, _ b: String) -> Bool {
    guard let text = a else {
        return false
    }
    return text.utf16.elementsEqual(b.utf16)
}

/// The order of the directory's ids (details-format.ts `compareSchoolIds`): public schools
/// first, then private ones (8 characters), each by id. Negative when `a` comes before `b`.
func compareSchoolIds(_ a: String, _ b: String) -> Int {
    let privateA = a.utf16.count == 8 ? 1 : 0
    let privateB = b.utf16.count == 8 ? 1 : 0
    if privateA != privateB {
        return privateA - privateB
    }
    if a.utf16.lexicographicallyPrecedes(b.utf16) {
        return -1
    }
    return b.utf16.lexicographicallyPrecedes(a.utf16) ? 1 : 0
}

/// The shard a school id would be in, from the shards' first ids; -1 before the first
/// (details-format.ts `shardOf`).
func shardOf(_ firstIds: [String], _ id: String) -> Int {
    var low = 0
    var high = firstIds.count
    // The last shard whose first id is at or before `id`.
    while low < high {
        let middle = (low + high) / 2
        if compareSchoolIds(element(firstIds, middle) ?? "", id) <= 0 {
            low = middle + 1
        } else {
            high = middle
        }
    }
    return low - 1
}

/// Whether a value is text a row may hold (`isText`): not blank, at most 200 units.
private func isRowText(_ value: JSONValue?) -> Bool {
    guard let text = value?.text else {
        return false
    }
    return text.utf16.count <= textMost && siteTrimmed(text).count > 0
}

private func isTextOrNull(_ value: JSONValue?) -> Bool {
    return value == JSONValue.null || isRowText(value)
}

private func isWholeOrNull(_ value: JSONValue?, _ most: Double) -> Bool {
    return value == JSONValue.null || isWhole(value, 0, most)
}

/// Whether a value is text of exactly `count` UTF-16 units, each one `takes` takes.
private func isText(_ value: JSONValue?, of count: Int, where takes: (UInt16) -> Bool) -> Bool {
    guard let units = value?.text?.utf16 else {
        return false
    }
    return units.count == count && units.allSatisfy(takes)
}

private func isDigitUnit(_ unit: UInt16) -> Bool {
    return unit >= 0x30 && unit <= 0x39
}

private func isGradeOrNull(_ value: JSONValue?) -> Bool {
    if value == JSONValue.null {
        return true
    }
    guard let code = value?.text else {
        return false
    }
    return isASCII(code) && gradeCodes.contains(code)
}

/// A nearby school's entry, checked (`isNearbyEntry`).
private func isNearbyEntry(_ value: JSONValue) -> Bool {
    guard let entry = value.items, entry.count == nearbyEntryColumns,
          isIndex(element(entry, 0)),
          let id = element(entry, 1)?.text, isSchoolId(id),
          isRowText(element(entry, 2)),
          isWhole(element(entry, 3), 0, nearbyMaxMetres),
          let lon = element(entry, 4)?.numeric, abs(lon) <= 180,
          let lat = element(entry, 5)?.numeric, abs(lat) <= 90 else {
        return false
    }
    return true
}

/// Whether a value is a row as the format writes it (details-format.ts `isDetailRow`).
func isDetailRow(_ value: JSONValue) -> Bool {
    guard let row = value.items, row.count == rowColumns else {
        return false
    }
    guard let id = element(row, 0)?.text, isSchoolId(id),
          isRowText(element(row, 1)),
          isWhole(element(row, 2), 0, 7),
          isWholeOrNull(element(row, 3), maxIndex) else {
        return false
    }
    // A district's id and name come with its position, or none of them do.
    if element(row, 3) == JSONValue.null {
        guard element(row, 4) == JSONValue.null, element(row, 5) == JSONValue.null else {
            return false
        }
    } else {
        guard isText(element(row, 4), of: 7, where: isDigitUnit), isRowText(element(row, 5)) else {
            return false
        }
    }
    let phone = element(row, 14)
    let zip = element(row, 9)
    guard isTextOrNull(element(row, 6)),
          isTextOrNull(element(row, 7)),
          isText(element(row, 8), of: 2, where: { $0 >= 0x41 && $0 <= 0x5A }),
          zip == JSONValue.null || isText(zip, of: 5, where: isDigitUnit),
          isTextOrNull(element(row, 10)),
          isGradeOrNull(element(row, 11)),
          isGradeOrNull(element(row, 12)),
          isWholeOrNull(element(row, 13), enrollmentMost),
          phone == JSONValue.null || (isText(phone, of: 10, where: isDigitUnit) && (phone?.text?.utf16.first ?? 0) >= 0x32),
          let nearby = element(row, 15)?.items, nearby.count <= nearbyCount,
          nearby.allSatisfy(isNearbyEntry) else {
        return false
    }
    return true
}

/// schools/details/index.json, checked (details.ts `parseShardIndex`); nil for anything else.
func parseShardIndex(_ value: JSONValue?) -> DetailsIndex? {
    guard let file = value?.fields,
          file["schema_version"] == JSONValue.number(1),
          let directory = parseStamp(file["directory"]),
          let ids = file["first_ids"]?.items,
          let names = file["files"]?.items,
          file["shards"] == JSONValue.number(Double(ids.count)),
          ids.count > 0, names.count == ids.count else {
        return nil
    }
    var firstIds: [String] = []
    var files: [SiteFileName] = []
    for (id, name) in zip(ids, names) {
        guard let first = id.text, let named = name.text, let file = SiteFileName(shard: named) else {
            return nil
        }
        firstIds.append(first)
        files.append(file)
    }
    return DetailsIndex(firstIds: firstIds, files: files, directory: directory)
}

/// A row's shown names, or nil for an entry that is not [name, district's name or null].
private func shownNames(_ value: JSONValue) -> ShownNames? {
    guard let entry = value.items, entry.count == 2,
          let school = element(entry, 0), isRowText(school), let name = school.text,
          let district = element(entry, 1), isTextOrNull(district) else {
        return nil
    }
    return ShownNames(school: name, district: district.text)
}

/// A shard, checked row by row (details.ts `parseShard`); nil for anything else. The shown
/// names beside the rows only add to them: a column that does not read never hides a school.
func parseShard(_ value: JSONValue?) -> DetailsShard? {
    guard let file = value?.fields,
          file["schema_version"] == JSONValue.number(1),
          let directory = parseStamp(file["directory"]),
          let first = indexValue(file["first"]), first % schoolsPerShard == 0,
          let rows = file["rows"]?.items, rows.count > 0, rows.count <= schoolsPerShard,
          first + rows.count <= directory.schools,
          rows.allSatisfy(isDetailRow) else {
        return nil
    }
    var shown: [ShownNames?] = []
    if let names = file["shown"]?.items, names.count == rows.count {
        shown = names.map(shownNames)
    }
    return DetailsShard(first: first, rows: rows, directory: directory, shown: shown)
}
