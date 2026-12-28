import Foundation

// The site stores its search index gzip-compressed inside the file itself (web/src/search/
// format.ts), so the bytes read are a gzip file. Foundation on the phone inflates a raw
// deflate stream (`NSData.decompressed(using: .zlib)`), with no gzip header or trailer: this
// file takes them off (RFC 1952). The inflating itself is the kit's (SnowlightCore is one
// package on Linux too, where that call is not there); what comes out is checked whole by the
// index's own reader (SearchFile.swift).

/// The raw deflate body of a gzip file, or nil: the header (with its optional extra field,
/// name, comment and header checksum) and the 8 byte trailer taken off. Nil for anything that
/// is not one gzip file: another first two bytes, a method other than deflate, a reserved flag,
/// or a header or trailer that runs past the end.
public func gzipBody(_ data: Data) -> Data? {
    let start = data.startIndex
    let count = data.count
    /// The fixed header, 10 bytes, and the trailer, 8 (the checksum and the size).
    guard count >= 18, data[start] == 0x1F, data[start + 1] == 0x8B, data[start + 2] == 8 else {
        return nil
    }
    let flags = data[start + 3]
    guard flags & 0xE0 == 0 else {
        return nil
    }
    let end = count - 8
    var at = 10
    if flags & 0x04 != 0 {
        guard at + 2 <= end else {
            return nil
        }
        at += 2 + Int(data[start + at]) + Int(data[start + at + 1]) * 256
    }
    // The file's name (0x08) and a comment (0x10), each ended by a zero byte.
    for flag: UInt8 in [0x08, 0x10] where flags & flag != 0 {
        while at < end, data[start + at] != 0 {
            at += 1
        }
        at += 1
    }
    if flags & 0x02 != 0 {
        at += 2
    }
    guard at < end else {
        return nil
    }
    return data.subdata(in: (start + at)..<(start + end))
}

/// Whether bytes are a gzip file's: its first two (web/src/search/server.ts `fetchIndex` tells
/// a compressed index from one a server already inflated the same way).
public func isGzip(_ data: Data) -> Bool {
    let start = data.startIndex
    return data.count >= 2 && data[start] == 0x1F && data[start + 1] == 0x8B
}
