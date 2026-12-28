import Foundation

// data/files.json: the plain-named list of the hashed files the site serves
// (route-to-phone.md part 3, S1; written by the site's build). The site publishes the files that
// change only with a new directory under a name with their content's hash in it
// ("schools/points.0123456789.bin", web/src/data/paths.ts) and compiles the list of those
// names into its own page; this file is the same list for a reader that is not the page:
//
//   {"schema_version": 1, "directory": <stamp>,
//    "files": {"<plain path>": "<published path>", ...}, "live": {...}}
//
// The app reads four files of it, each by its plain name, and takes a published path only
// where it is that plain name, or the plain name with ten hex digits before its ending, letter
// for letter. A shard of the school details is not on the list: the details index names it
// (Files/DetailsFiles.swift), and its name is held to the site's own pattern (details-format.ts
// `SHARD_FILE`). So no text a server sends can name an address outside the site's data folder,
// or a file of it the app does not know.
//
// `live` names the roots the site's own page reads its live files from: the first and the second,
// or null for one it was not built with. Files/LiveAddress.swift says which of them the app takes.
//
// This file makes an address in one form, below the one folder written here (rule core.address;
// Files/LiveAddress.swift makes the live files'). It reads nothing from it: only the kit's Net/
// does.

/// The folder the site serves its data files from.
private let siteDataFolder = "https://snowlightmap.com/data/"

/// The digits of the content hash in a published name (paths.ts `HASH_LENGTH`).
private let hashDigits = 10

/// A file the site publishes, by its whole address: made only here, from the list's own name
/// or from a path that passed one of the two patterns below.
public struct SiteFileName: Equatable, Hashable, Sendable {
    /// The file's address, below the site's data folder.
    public let address: URL

    fileprivate init?(path: String) {
        guard let address = URL(string: siteDataFolder + path) else {
            return nil
        }
        self.address = address
    }

    /// The published file for a plain path: the plain path itself, or with a content hash
    /// before its ending (paths.ts `plainPath` gives the plain one back); nil for any other.
    fileprivate init?(_ published: String, of plain: String) {
        guard isPublishedName(Array(published.utf8), of: Array(plain.utf8)) else {
            return nil
        }
        self.init(path: published)
    }

    /// A shard of the school details, by the name the details index gives it (details-format.ts
    /// `SHARD_FILE`: digits, then maybe a content hash, then ".json"), in the index's folder;
    /// nil for any other text.
    init?(shard name: String) {
        guard isShardName(Array(name.utf8)) else {
            return nil
        }
        self.init(path: detailsFolder + name)
    }
}

/// The folder of the details index and its shards (details-format.ts `DETAILS_INDEX_PATH`).
private let detailsFolder = "schools/details/"

/// Whether a byte is 0 to 9.
private func isDigitByte(_ byte: UInt8) -> Bool {
    return byte >= 0x30 && byte <= 0x39
}

/// Whether bytes are a content hash: ten digits or small letters a to f.
private func isHash(_ bytes: ArraySlice<UInt8>) -> Bool {
    return bytes.count == hashDigits && bytes.allSatisfy { isDigitByte($0) || ($0 >= 0x61 && $0 <= 0x66) }
}

/// Whether `published` is `plain`, or `plain` with "." and a content hash put before its
/// ending (paths.ts `hashedPath`).
private func isPublishedName(_ published: [UInt8], of plain: [UInt8]) -> Bool {
    if published == plain {
        return true
    }
    guard let dot = plain.lastIndex(of: 0x2E), published.count == plain.count + hashDigits + 1 else {
        return false
    }
    let hashStart = dot + 1
    let hashEnd = hashStart + hashDigits
    return published[..<dot] == plain[..<dot]
        && published[dot] == 0x2E
        && isHash(published[hashStart..<hashEnd])
        && published[hashEnd...].elementsEqual(plain[dot...])
}

/// Whether bytes are a shard's file name (`/^\d+(?:\.[0-9a-f]{10})?\.json$/`).
private func isShardName(_ name: [UInt8]) -> Bool {
    let digits = name.prefix(while: isDigitByte)
    guard digits.count > 0 else {
        return false
    }
    let ending = Array(".json".utf8)
    let rest = name.dropFirst(digits.count)
    if rest.elementsEqual(ending) {
        return true
    }
    guard rest.count == 1 + hashDigits + ending.count, rest.first == 0x2E else {
        return false
    }
    let hash = rest.dropFirst(1).prefix(hashDigits)
    return isHash(hash) && rest.dropFirst(1 + hashDigits).elementsEqual(ending)
}

/// data/files.json, checked: the published names of the files the app reads, for one
/// directory.
public struct SiteFiles: Equatable, Sendable {
    /// The directory the named files are for (their own stamps say so too, and are checked
    /// against each other where they are read).
    let directory: DirectoryStamp
    /// The school search index, a gzip file ("search-index.bin"); nil where the site has none.
    public let searchIndex: SiteFileName?
    /// Every school's place and kind ("schools/points.bin").
    public let points: SiteFileName?
    /// The map's school tiles ("schools/schools.pmtiles").
    public let schoolTiles: SiteFileName?
    /// The index of the school details' shards ("schools/details/index.json").
    public let detailsIndex: SiteFileName?
    /// The roots of the live files, as the site's page was built with them; nil where the list
    /// names no first one the app takes, and then the app's own stand.
    let live: LiveRootPair?

    /// The list itself, by its one address: it is never cached under a hashed name.
    public static let list: SiteFileName? = SiteFileName(path: "files.json")

    /// The list in a file's bytes; nil for bytes that are not the list (a page in its place,
    /// half a file, another version of it).
    public static func decode(_ data: Data) -> SiteFiles? {
        return parseSiteFiles(JSONValue.read(data))
    }
}

/// data/files.json, checked; nil for anything else. A file the list does not name, or names
/// with a path that is not that file's, is had as none: the rest of the list still stands.
func parseSiteFiles(_ value: JSONValue?) -> SiteFiles? {
    guard let file = value?.fields,
          file["schema_version"] == JSONValue.number(1),
          let directory = parseStamp(file["directory"]),
          let names = file["files"]?.fields else {
        return nil
    }
    func named(_ plain: String) -> SiteFileName? {
        guard let published = names[plain]?.text else {
            return nil
        }
        return SiteFileName(published, of: plain)
    }
    return SiteFiles(
        directory: directory,
        searchIndex: named("search-index.bin"),
        points: named("schools/points.bin"),
        schoolTiles: named("schools/schools.pmtiles"),
        detailsIndex: named(detailsFolder + "index.json"),
        live: LiveRootPair(root: file["live"]?.fields?["root"]?.text, fallback: file["live"]?.fields?["fallback"]?.text)
    )
}
