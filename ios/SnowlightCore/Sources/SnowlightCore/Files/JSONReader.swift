import Foundation

// A published file's bytes read into a JSONValue in one pass, first byte to last (route step 3,
// LEAD-RULINGS R30). It takes the place of JSONDecoder, which decoded a JSONValue by trying four
// kinds in turn on every value (`try?` on a Bool, a Double, a String, a list), and took 1.3 to
// 2.0 s on Linux for a predictions file of today's size (4.4 MB, 18,227 districts).
//
// It takes and refuses exactly what that JSONDecoder took and refused, and gives the same value
// (Foundation's own JSON reader, the swift-foundation one that Linux's Swift 6.4.3 and Apple's
// systems since 2023 both have), so every model made from it is the same; the tests hold the two
// readers equal on every golden family, every fixture, a file of today's size and a seeded set of
// made and mutated files (JSONReadTests, with the old reader kept there alone). What it takes, as
// that reader took it:
//
//   - The file's encoding by its first four bytes, as RFC 4627 says: a UTF-8 byte order mark is
//     dropped; UTF-16 and UTF-32, with or without their mark, are turned into UTF-8 first by
//     Foundation's own String(bytes:encoding:). Anything else is UTF-8.
//   - The JSON grammar of RFC 8259, with one comma allowed after the last item of a list or an
//     object (`[1,]`, which that reader took and JSON.parse refuses), at most 512 lists and
//     objects one inside another, and any value at the top.
//   - A number as the C library's strtod reads its digits, correctly rounded; refused where it
//     is too large for a Double, and where it reads as zero but that reader's check of its bytes
//     (`isTrueZero`, below) did not call it zero.
//   - Text that is UTF-8 (a lone surrogate escaped, `\ud800`, is refused), with no control
//     character (below 0x20) unescaped.
//   - The first of two keys that Swift calls the same (the same text, or text Unicode deems
//     equal), with its value. The value of a later one was never decoded, only passed over by
//     Foundation's scanner, so it is passed over here as that scanner passed it: its lists,
//     objects and words whole, its text only to its closing quote and its numbers only as a run
//     of the bytes a number may hold, whatever they say.
//
// Where this differs from the site's read (`response.json()`), the app keeps the reading it
// had; see ios/README.md, "The port".
//
// It reads with no recursion: the lists and objects open around the place reached are kept in
// an array of its own, so no depth of nesting can use up a thread's stack, and every read of a
// byte is checked against the file's end first. A file it cannot read is nil, never a crash.
//
// Its speed is the Debug build's as much as the Release one's, since the tour's measure is a
// Debug build: the place reached and the list or object being filled are kept in the read's own
// variables, not in a structure's fields, and only the lists and objects around that one go
// into the array, as each opens and closes.

/// One pass over a file's bytes, into a JSONValue.
enum JSONReader {
    /// The most lists and objects one inside another (JSONDecoder's limit).
    static let deepest = 512

    /// A list or object that holds the one being read: its kind, what it holds so far and, in
    /// an object, the key of the value being read.
    private struct Around {
        let isObject: Bool
        let items: [JSONValue]
        let fields: [String: JSONValue]
        let key: String
    }

    /// 10 to the power of each place, 0 to 15; each one exact as a Double.
    private static let tens: [Double] = [1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15]

    /// A file's bytes as JSON, or nil where they are not JSON as JSONDecoder read it.
    ///
    /// The quick reading takes the value of a key an object has already as it takes any other,
    /// and keeps the first; where that reading refuses the file, it is read again the careful
    /// way, which passes such a value over as JSONDecoder did (`passValue`). The two agree on
    /// every file the quick one takes: a value either takes is one the scanner passed, to the
    /// same byte. So a file is read twice only where it is refused, or has a key twice and a
    /// value of it that JSONDecoder never read.
    static func read(_ data: Data) -> JSONValue? {
        guard let utf8 = utf8Bytes(data) else {
            return nil
        }
        if let value = document(utf8, careful: false) {
            return value
        }
        return document(utf8, careful: true)
    }

    /// The careful reading alone, for the tests.
    static func readCarefully(_ data: Data) -> JSONValue? {
        guard let utf8 = utf8Bytes(data) else {
            return nil
        }
        return document(utf8, careful: true)
    }

    /// The file's bytes as UTF-8, its encoding told from its first four bytes as JSONDecoder
    /// told it (RFC 4627, section 3): a byte order mark first, then where the zero bytes fall.
    private static func utf8Bytes(_ data: Data) -> [UInt8]? {
        let all = [UInt8](data)
        var encoding = String.Encoding.utf8
        var mark = 0
        switch (element(all, 0), element(all, 1), element(all, 2), element(all, 3)) {
        case (0, 0, 0xFE, 0xFF):
            encoding = .utf32BigEndian
            mark = 4
        case (0xFE, 0xFF, 0, 0):
            encoding = .utf32LittleEndian
            mark = 4
        case (0xFE, 0xFF, _, _):
            encoding = .utf16BigEndian
            mark = 2
        case (0xFF, 0xFE, _, _):
            encoding = .utf16LittleEndian
            mark = 2
        case (0xEF, 0xBB, 0xBF, _):
            mark = 3
        case (0, 0, 0, .some(let last)) where last != 0:
            encoding = .utf32BigEndian
        case (0, .some(let second), 0, .some(let last)) where second != 0 && last != 0:
            encoding = .utf16BigEndian
        case (.some(let lead), 0, 0, 0) where lead != 0:
            encoding = .utf32LittleEndian
        case (.some(let lead), 0, .some(let third), 0) where lead != 0 && third != 0:
            encoding = .utf16LittleEndian
        case (0, .some(let second), nil, nil) where second != 0:
            encoding = .utf16BigEndian
        case (.some(let lead), 0, nil, nil) where lead != 0:
            encoding = .utf16LittleEndian
        default:
            break
        }
        let rest = all.dropFirst(mark)
        if encoding == .utf8 {
            return mark == 0 ? all : [UInt8](rest)
        }
        guard let text = String(bytes: rest, encoding: encoding) else {
            return nil
        }
        return [UInt8](text.utf8)
    }

    /// Past space, tab, line feed and carriage return: JSON's only space.
    private static func space(_ bytes: [UInt8], _ at: inout Int) {
        let end = bytes.count
        while at < end {
            let byte = bytes[at]
            guard byte == 0x20 || byte == 0x0A || byte == 0x0D || byte == 0x09 else {
                return
            }
            at += 1
        }
    }

    /// The whole file: one value, with nothing after it but space. Careful, the value of a key
    /// the object has already is passed over unread; quick, it is read and dropped.
    private static func document(_ bytes: [UInt8], careful: Bool) -> JSONValue? {
        let end = bytes.count
        var at = 0
        // The lists and objects open, and the innermost: its kind, its items or fields so far,
        // and in an object the key of the value being read. Those around it are in `around`.
        var depth = 0
        var isObject = false
        var items: [JSONValue] = []
        var fields: [String: JSONValue] = [:]
        var key = ""
        var around: [Around] = []
        values: while true {
            // A value starts here: a list or an object opens, or a value with no inside is read.
            guard at < end else {
                return nil
            }
            var byte = bytes[at]
            if byte <= 0x20 {
                space(bytes, &at)
                guard at < end else {
                    return nil
                }
                byte = bytes[at]
            }
            var value: JSONValue
            if byte == 0x5B || byte == 0x7B {
                // [ or {
                guard depth < deepest else {
                    return nil
                }
                at += 1
                if at < end, bytes[at] <= 0x20 {
                    space(bytes, &at)
                }
                // The closing ] or } is the opening one plus two.
                if at < end, bytes[at] == byte + 2 {
                    at += 1
                    value = byte == 0x7B ? .object([:]) : .array([])
                } else {
                    if depth > 0 {
                        around.append(Around(isObject: isObject, items: items, fields: fields, key: key))
                    }
                    depth += 1
                    isObject = byte == 0x7B
                    items = []
                    // Room for three fields, as most objects of a predictions file hold.
                    fields = isObject ? Dictionary(minimumCapacity: 3) : [:]
                    if isObject {
                        guard let first = keyAndColon(bytes, &at) else {
                            return nil
                        }
                        key = first
                    }
                    continue values
                }
            } else if byte == 0x22 {
                guard let made = text(bytes, &at) else {
                    return nil
                }
                value = .string(made)
            } else if byte == 0x2D || (byte >= 0x30 && byte <= 0x39) {
                guard let made = number(bytes, &at) else {
                    return nil
                }
                value = .number(made)
            } else if byte == 0x74, word(bytes, &at, [0x74, 0x72, 0x75, 0x65]) {
                value = .bool(true)
            } else if byte == 0x66, word(bytes, &at, [0x66, 0x61, 0x6C, 0x73, 0x65]) {
                value = .bool(false)
            } else if byte == 0x6E, word(bytes, &at, [0x6E, 0x75, 0x6C, 0x6C]) {
                value = .null
            } else {
                return nil
            }
            // A value is read: it goes into the list or object around it, and each that closes
            // after it is itself a value read.
            while true {
                guard depth > 0 else {
                    space(bytes, &at)
                    return at == end ? value : nil
                }
                if isObject {
                    if careful {
                        // A key the object does not have yet (each is looked up as it is read).
                        fields[key] = value
                    } else if let earlier = fields.updateValue(value, forKey: key) {
                        // The first of two same keys keeps its value (and its spelling).
                        fields[key] = earlier
                    }
                    // Then a comma and the next field, or the closing }.
                    fields: while true {
                        guard at < end else {
                            return nil
                        }
                        var next = bytes[at]
                        if next <= 0x20 {
                            space(bytes, &at)
                            guard at < end else {
                                return nil
                            }
                            next = bytes[at]
                        }
                        at += 1
                        if next == 0x7D {
                            break fields
                        }
                        guard next == 0x2C else {
                            return nil
                        }
                        if at < end, bytes[at] <= 0x20 {
                            space(bytes, &at)
                        }
                        if at < end, bytes[at] == 0x7D {
                            // A comma after the last field.
                            at += 1
                            break fields
                        }
                        guard let following = keyAndColon(bytes, &at) else {
                            return nil
                        }
                        if careful, fields[following] != nil {
                            // A key the object has already: JSONDecoder never decoded its value.
                            guard passValue(bytes, &at, depth) else {
                                return nil
                            }
                            continue fields
                        }
                        key = following
                        continue values
                    }
                    value = .object(fields)
                } else {
                    items.append(value)
                    guard at < end else {
                        return nil
                    }
                    var next = bytes[at]
                    if next <= 0x20 {
                        space(bytes, &at)
                        guard at < end else {
                            return nil
                        }
                        next = bytes[at]
                    }
                    at += 1
                    if next == 0x2C {
                        // , then the next item, or the closing ] (a comma after the last item).
                        if at < end, bytes[at] <= 0x20 {
                            space(bytes, &at)
                        }
                        guard at < end, bytes[at] == 0x5D else {
                            continue values
                        }
                        at += 1
                    } else {
                        guard next == 0x5D else {
                            return nil
                        }
                    }
                    value = .array(items)
                }
                // The list or object closed; the one around it, if any, is filled next.
                depth -= 1
                if let outer = around.popLast() {
                    isObject = outer.isObject
                    items = outer.items
                    fields = outer.fields
                    key = outer.key
                }
            }
        }
    }

    /// An object's key, its quote first, and the colon after it.
    private static func keyAndColon(_ bytes: [UInt8], _ at: inout Int) -> String? {
        guard at < bytes.count, bytes[at] == 0x22, let key = text(bytes, &at) else {
            return nil
        }
        if at < bytes.count, bytes[at] <= 0x20 {
            space(bytes, &at)
        }
        guard at < bytes.count, bytes[at] == 0x3A else {
            return nil
        }
        at += 1
        return key
    }

    /// Whether the bytes here spell `letters` (true, false or null); past them where they do.
    private static func word(_ bytes: [UInt8], _ at: inout Int, _ letters: [UInt8]) -> Bool {
        guard bytes.count - at >= letters.count else {
            return false
        }
        for letter in letters {
            guard bytes[at] == letter else {
                return false
            }
            at += 1
        }
        return true
    }

    /// A number: `-`, then 0 or a digit 1 to 9 and digits, then `.` and digits, then `e` or `E`,
    /// a sign and digits, each part but the whole one only where it is there; read as strtod
    /// reads it, and refused where it is no finite Double or reads as zero where `isTrueZero`
    /// says it is not.
    ///
    /// A number of at most 15 digits and no exponent is worked out here, exactly as strtod
    /// rounds it: its digits make a whole number below 2^53, which a Double holds exactly, and
    /// so does 10 to the power of its places, so the one division rounds the true quotient once,
    /// to the nearest Double, as strtod rounds the decimal. Such a number, when zero, is always
    /// a zero to `isTrueZero` (it has no digit 1 to 9 and no exponent). Any other number is
    /// read by Swift's own `Double(_:)`, which rounds as strtod does.
    private static func number(_ bytes: [UInt8], _ at: inout Int) -> Double? {
        let start = at
        let end = bytes.count
        var place = at
        let negative = bytes[place] == 0x2D
        if negative {
            place += 1
        }
        guard place < end else {
            return nil
        }
        // The digits as a whole number, while there are at most 16 of them, and how many.
        var whole = 0
        var digits = 0
        let lead = bytes[place]
        if lead == 0x30 {
            place += 1
            digits = 1
        } else {
            guard lead >= 0x31, lead <= 0x39 else {
                return nil
            }
            while place < end {
                let byte = bytes[place]
                guard byte >= 0x30, byte <= 0x39 else {
                    break
                }
                if digits < 16 {
                    whole = whole * 10 + Int(byte - 0x30)
                }
                digits += 1
                place += 1
            }
        }
        var places = 0
        if place < end, bytes[place] == 0x2E {
            place += 1
            while place < end {
                let byte = bytes[place]
                guard byte >= 0x30, byte <= 0x39 else {
                    break
                }
                if digits < 16 {
                    whole = whole * 10 + Int(byte - 0x30)
                }
                digits += 1
                places += 1
                place += 1
            }
            guard places > 0 else {
                return nil
            }
        }
        var exponent = false
        if place < end, bytes[place] == 0x65 || bytes[place] == 0x45 {
            exponent = true
            place += 1
            if place < end, bytes[place] == 0x2B || bytes[place] == 0x2D {
                place += 1
            }
            let first = place
            while place < end, bytes[place] >= 0x30, bytes[place] <= 0x39 {
                place += 1
            }
            guard place > first else {
                return nil
            }
        }
        at = place
        if !exponent, digits <= 15, let ten = element(tens, places) {
            let value = places == 0 ? Double(whole) : Double(whole) / ten
            return negative ? -value : value
        }
        let digitBytes = bytes[start..<place]
        guard let value = Double(String(decoding: digitBytes, as: UTF8.self)), value.isFinite else {
            return nil
        }
        guard value != 0 || isTrueZero(digitBytes) else {
            return nil
        }
        return value
    }

    /// Whether a number that reads as zero is one, as JSONDecoder judged it (swift-foundation's
    /// `JSONDecoderImpl.isTrueZero`, which refuses a number too small for a Double that strtod
    /// rounds to zero): its bytes looked at four at a time from the first, a digit 1 to 9 saying
    /// no and an `e` or `E` saying yes, and the last one to three from the last back to the
    /// first. So `0e0` and `-0e1` are zero, but `0e1` and `-0.0e5` are not: there the 1 or 5
    /// after the `e` is met before the `e`, and that reader refused them.
    static func isTrueZero(_ digits: ArraySlice<UInt8>) -> Bool {
        var place = digits.startIndex
        let end = digits.endIndex
        while end - place >= 4 {
            for offset in 0..<4 {
                if let says = zeroSays(digits[place + offset]) {
                    return says
                }
            }
            place += 4
        }
        var last = end - 1
        while last >= place {
            if let says = zeroSays(digits[last]) {
                return says
            }
            last -= 1
        }
        return true
    }

    /// What one byte of a number says to `isTrueZero`: no (a digit 1 to 9), yes (an exponent
    /// mark) or nothing.
    private static func zeroSays(_ byte: UInt8) -> Bool? {
        if byte >= 0x31, byte <= 0x39 {
            return false
        }
        if byte == 0x65 || byte == 0x45 {
            return true
        }
        return nil
    }

    /// Text, its opening quote here: nil where it is not closed, holds a control character
    /// or an escape JSON does not have, or is not UTF-8.
    private static func text(_ bytes: [UInt8], _ at: inout Int) -> String? {
        let start = at + 1
        var place = start
        let end = bytes.count
        var ascii = true
        while place < end {
            let byte = bytes[place]
            if byte == 0x22 {
                at = place + 1
                let slice = bytes[start..<place]
                return ascii ? String(decoding: slice, as: UTF8.self) : utf8Text(slice)
            }
            if byte == 0x5C {
                at = place
                return escapedText(bytes, &at, start, ascii)
            }
            guard byte >= 0x20 else {
                return nil
            }
            if byte >= 0x80 {
                ascii = false
            }
            place += 1
        }
        return nil
    }

    /// The text of UTF-8 bytes, or nil where they are not UTF-8: Swift's decoding puts a
    /// replacement character for each part that is not, so the text is the bytes' own only
    /// where its UTF-8 is the same bytes.
    private static func utf8Text(_ slice: ArraySlice<UInt8>) -> String? {
        let made = String(decoding: slice, as: UTF8.self)
        guard made.utf8.count == slice.count, made.utf8.elementsEqual(slice) else {
            return nil
        }
        return made
    }

    /// The rest of a text from its first backslash (at `at`), its bytes from `start` put
    /// together with each escape's own; `ascii` says whether those before it were all ASCII.
    /// What an escape makes is UTF-8 always, so the whole is checked only where a byte as it
    /// stands is not ASCII.
    private static func escapedText(_ bytes: [UInt8], _ at: inout Int, _ start: Int, _ ascii: Bool) -> String? {
        let end = bytes.count
        var spelled: [UInt8] = []
        spelled.reserveCapacity(at - start + 16)
        spelled.append(contentsOf: bytes[start..<at])
        var plain = ascii
        while at < end {
            // A run of bytes as they stand, to the next quote or backslash.
            let run = at
            while at < end {
                let byte = bytes[at]
                if byte == 0x22 || byte == 0x5C {
                    break
                }
                guard byte >= 0x20 else {
                    return nil
                }
                if byte >= 0x80 {
                    plain = false
                }
                at += 1
            }
            if at > run {
                spelled.append(contentsOf: bytes[run..<at])
            }
            guard at < end else {
                return nil
            }
            if bytes[at] == 0x22 {
                at += 1
                return plain ? String(decoding: spelled, as: UTF8.self) : utf8Text(spelled[...])
            }
            at += 1
            guard at < end else {
                return nil
            }
            let escape = bytes[at]
            at += 1
            switch escape {
            case 0x22, 0x5C, 0x2F:
                // \" \\ \/
                spelled.append(escape)
            case 0x62:
                spelled.append(0x08)
            case 0x66:
                spelled.append(0x0C)
            case 0x6E:
                spelled.append(0x0A)
            case 0x72:
                spelled.append(0x0D)
            case 0x74:
                spelled.append(0x09)
            case 0x75:
                guard let scalar = escapedScalar(bytes, &at) else {
                    return nil
                }
                spelled.append(contentsOf: String(Character(scalar)).utf8)
            default:
                return nil
            }
        }
        return nil
    }

    /// The character of a `\u` escape, its four hex digits here: a surrogate pair's two escapes
    /// make one; a surrogate alone is nil.
    private static func escapedScalar(_ bytes: [UInt8], _ at: inout Int) -> Unicode.Scalar? {
        guard let unit = hexUnit(bytes, &at) else {
            return nil
        }
        guard unit >= 0xD800, unit <= 0xDBFF else {
            return Unicode.Scalar(unit)
        }
        guard bytes.count - at >= 2, bytes[at] == 0x5C, bytes[at + 1] == 0x75 else {
            return nil
        }
        at += 2
        guard let low = hexUnit(bytes, &at), low >= 0xDC00, low <= 0xDFFF else {
            return nil
        }
        return Unicode.Scalar(0x10000 + ((unit - 0xD800) << 10) + (low - 0xDC00))
    }

    /// Four hex digits, either case, as a number.
    private static func hexUnit(_ bytes: [UInt8], _ at: inout Int) -> UInt32? {
        guard bytes.count - at >= 4 else {
            return nil
        }
        var unit: UInt32 = 0
        for _ in 0..<4 {
            let byte = bytes[at]
            var digit: UInt32
            if byte >= 0x30, byte <= 0x39 {
                digit = UInt32(byte - 0x30)
            } else if byte >= 0x61, byte <= 0x66 {
                digit = UInt32(byte - 0x61) + 10
            } else if byte >= 0x41, byte <= 0x46 {
                digit = UInt32(byte - 0x41) + 10
            } else {
                return nil
            }
            unit = unit * 16 + digit
            at += 1
        }
        return unit
    }

    // MARK: - A value passed over

    /// Past one value as Foundation's scanner passed it, reading nothing of it: the value of a
    /// key its object has already, which JSONDecoder held to that scanner's checks alone.
    /// `depth` is how many lists and objects are open around it. Its lists and objects must
    /// close, no more than 512 one inside another counting those around it, with their commas
    /// and colons where JSON has them; its keys and texts must close (`passText`); its words
    /// must be true, false or null; and a number is any run of digits, points, signs and
    /// exponent marks from a minus or a digit. False where those fail.
    private static func passValue(_ bytes: [UInt8], _ at: inout Int, _ depth: Int) -> Bool {
        let end = bytes.count
        // The lists (false) and objects (true) open inside the value, innermost last.
        var inside: [Bool] = []
        while true {
            // A value starts here.
            space(bytes, &at)
            guard at < end else {
                return false
            }
            let byte = bytes[at]
            if byte == 0x5B || byte == 0x7B {
                guard depth + inside.count < deepest else {
                    return false
                }
                at += 1
                space(bytes, &at)
                if at < end, bytes[at] == byte + 2 {
                    at += 1
                } else if byte == 0x7B {
                    guard passKeyAndColon(bytes, &at) else {
                        return false
                    }
                    inside.append(true)
                    continue
                } else {
                    inside.append(false)
                    continue
                }
            } else {
                guard passPlain(bytes, &at, byte) else {
                    return false
                }
            }
            // A value is passed: each list or object that closes after it is one too.
            closing: while true {
                guard let inObject = inside.last else {
                    return true
                }
                space(bytes, &at)
                guard at < end else {
                    return false
                }
                let next = bytes[at]
                at += 1
                let closer: UInt8 = inObject ? 0x7D : 0x5D
                if next == 0x2C {
                    space(bytes, &at)
                    if at < end, bytes[at] == closer {
                        at += 1
                        inside.removeLast()
                        continue closing
                    }
                    if inObject {
                        guard passKeyAndColon(bytes, &at) else {
                            return false
                        }
                    }
                    break closing
                }
                guard next == closer else {
                    return false
                }
                inside.removeLast()
            }
        }
    }

    /// Past a key and the colon after it, as the scanner passed them.
    private static func passKeyAndColon(_ bytes: [UInt8], _ at: inout Int) -> Bool {
        guard at < bytes.count, bytes[at] == 0x22, passText(bytes, &at) else {
            return false
        }
        space(bytes, &at)
        guard at < bytes.count, bytes[at] == 0x3A else {
            return false
        }
        at += 1
        return true
    }

    /// Past a value with no inside, starting with `byte`, as the scanner passed it.
    private static func passPlain(_ bytes: [UInt8], _ at: inout Int, _ byte: UInt8) -> Bool {
        switch byte {
        case 0x22:
            return passText(bytes, &at)
        case 0x74:
            return word(bytes, &at, [0x74, 0x72, 0x75, 0x65])
        case 0x66:
            return word(bytes, &at, [0x66, 0x61, 0x6C, 0x73, 0x65])
        case 0x6E:
            return word(bytes, &at, [0x6E, 0x75, 0x6C, 0x6C])
        case 0x2D, 0x30...0x39:
            // The first byte, then any run of 0-9 . + - e E.
            at += 1
            while at < bytes.count {
                let next = bytes[at]
                guard (next >= 0x30 && next <= 0x39) || next == 0x2E || next == 0x2B || next == 0x2D
                    || next == 0x65 || next == 0x45 else {
                    break
                }
                at += 1
            }
            return true
        default:
            return false
        }
    }

    /// Past a text, its opening quote here, as the scanner passed it: to the first quote not
    /// escaped, a backslash taking the byte after it, and `\u` the four after that, none of them
    /// a quote. Any other byte is passed, a control character or one that is not UTF-8 too.
    private static func passText(_ bytes: [UInt8], _ at: inout Int) -> Bool {
        at += 1
        let end = bytes.count
        while at < end {
            let byte = bytes[at]
            at += 1
            if byte == 0x22 {
                return true
            }
            guard byte == 0x5C else {
                continue
            }
            guard at < end else {
                return false
            }
            let escape = bytes[at]
            at += 1
            guard escape == 0x75 else {
                continue
            }
            guard end - at >= 4 else {
                return false
            }
            for offset in 0..<4 where bytes[at + offset] == 0x22 {
                return false
            }
            at += 4
        }
        return false
    }
}
