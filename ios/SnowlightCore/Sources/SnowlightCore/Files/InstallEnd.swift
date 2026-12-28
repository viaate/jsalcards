import Foundation

// The moment this copy of the app stops opening, read out of the bytes of the signing profile iOS
// keeps inside the app (lead R39). Apple ends a free account's profile 7 days after it is made, and
// the app with it.
//
// The profile is a signed envelope round a property list that is written in it as plain text. Two
// things are looked for in it: the key ExpirationDate and its date, and whether it has the key of a
// list of phones at all. Nothing else of it (it holds the team, its person's name and the phone's id)
// is read, kept or handed on. Where the first key is not there exactly once with a whole date after
// it, there is no end to tell and the app says nothing.
//
// Only a copy put on a phone by hand stops with its profile, and only such a profile lists phones. A
// profile for the App Store and TestFlight lists none (Apple's TN3125), and its date is not the day
// such a copy stops: so a copy from either never says it does.
//
// The kit's Shell/ThisInstall.swift hands the bytes over; this file reads nothing itself.

/// When this copy of the app stops opening.
public struct InstallEnd: Equatable, Sendable {
    /// The moment, as whole milliseconds since 1970 UTC.
    let at: Int64

    /// Nil unless the bytes hold the one end of a profile that lists its phones.
    public init?(profile: Data) {
        let bytes = [UInt8](profile)
        guard place(of: [UInt8]("<key>ProvisionedDevices</key>".utf8), in: bytes, from: 0) != nil else {
            return nil
        }
        let key = [UInt8]("<key>ExpirationDate</key>".utf8)
        guard let first = place(of: key, in: bytes, from: 0),
              place(of: key, in: bytes, from: first + key.count) == nil else {
            return nil
        }
        var next = first + key.count
        while next < bytes.count, isBlank(bytes[next]) {
            next += 1
        }
        let opens = [UInt8]("<date>".utf8)
        let closes = [UInt8]("</date>".utf8)
        let start = next + opens.count
        let end = start + 20
        guard end + closes.count <= bytes.count,
              Array(bytes[next..<start]) == opens,
              Array(bytes[end..<(end + closes.count)]) == closes,
              let text = String(bytes: bytes[start..<end], encoding: .utf8),
              let read = parseInstant(text) else {
            return nil
        }
        at = read
    }
}

/// Where a run of bytes first stands in others, at or after a place; nil where it does not.
private func place(of run: [UInt8], in bytes: [UInt8], from start: Int) -> Int? {
    guard let head = run.first, bytes.count >= run.count, start <= bytes.count - run.count else {
        return nil
    }
    for index in start...(bytes.count - run.count) where bytes[index] == head {
        if bytes[index..<(index + run.count)].elementsEqual(run) {
            return index
        }
    }
    return nil
}

/// The blanks a property list is laid out with: a space, a tab, a line's end.
private func isBlank(_ byte: UInt8) -> Bool {
    return byte == 0x20 || byte == 0x09 || byte == 0x0A || byte == 0x0D
}
