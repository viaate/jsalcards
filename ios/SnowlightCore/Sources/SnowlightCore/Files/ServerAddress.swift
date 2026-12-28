import Foundation

// The one server the app may send anything to, and every call it can make there: the site's own Worker, at the address
// the site's list for other programs names (web/src/pages/site-files.ts, "Search by name"). Its two parts for the app
// are the phones that get alerts (/v1/phones) and the friends of Call it (/v1/friends); api/README.md has both.
//
// A `ServerCall` is made in this file and nowhere else, so what the app can ask of a server is the list below: a method,
// an address below that one root, a body of our own bytes and the key the server gave this phone, or the phone made
// itself. No other file makes such an address, and the kit's Net/ServerFetcher.swift, which sends them, takes nothing
// else (tools/check-ios.mjs, rules core.server and net.server). A key is taken only in the form the server knows, so
// nothing else can stand in the header it is sent in.
//
// Nothing is sent by the app unless a person turned alerts on or joined a group of friends.

/// The server's root, for the app's two parts of it.
private let serverRoot = "https://snowlight-api.claudette-speaking.workers.dev/v1/"

/// One call to the server.
public struct ServerCall: Equatable, Sendable {
    /// What is done there.
    public enum Method: Equatable, Sendable, CaseIterable {
        case get
        case post
        case put
        case delete
    }

    public let method: Method
    public let address: URL
    /// The body, which is JSON; nil for none.
    public let body: Data?
    /// The key sent with it; nil for none.
    public let key: Data?

    private init?(_ method: Method, _ path: String, body: Data? = nil, key: Data? = nil) {
        guard let address = URL(string: serverRoot + path) else {
            return nil
        }
        self.method = method
        self.address = address
        self.body = body
        self.key = key
    }

    // The phone that gets alerts. Its key is the id and the secret the server gave it: "<22>.<43>".

    /// This phone asks for alerts.
    static func phoneNew(_ body: Data) -> ServerCall? {
        return ServerCall(.post, "phones", body: body)
    }

    /// Its schools, its choices or its address changed, or it is still here.
    static func phoneChange(_ body: Data, key: Data) -> ServerCall? {
        guard isPhoneKey(key) else {
            return nil
        }
        return ServerCall(.put, "phones/me", body: body, key: key)
    }

    /// Alerts are off: the server forgets the phone.
    static func phoneGone(key: Data) -> ServerCall? {
        guard isPhoneKey(key) else {
            return nil
        }
        return ServerCall(.delete, "phones/me", key: key)
    }

    // The friends of Call it. The key is 43 letters that the phone makes itself.

    /// A new group.
    static func friendsNew(_ body: Data, key: Data) -> ServerCall? {
        return friends(.post, "friends", body: body, key: key)
    }

    /// Joins the group a code is of.
    static func friendsJoin(_ body: Data, key: Data) -> ServerCall? {
        return friends(.post, "friends/join", body: body, key: key)
    }

    /// The group, on a day.
    static func friends(on day: LiveDay, key: Data) -> ServerCall? {
        return friends(.get, "friends?day=" + day.text, body: nil, key: key)
    }

    /// The person's own pick and counts.
    static func friendsMe(_ body: Data, key: Data) -> ServerCall? {
        return friends(.put, "friends/me", body: body, key: key)
    }

    /// The name the others know the person by.
    static func friendsName(_ body: Data, key: Data) -> ServerCall? {
        return friends(.put, "friends/name", body: body, key: key)
    }

    /// Looks at the others' picks, which locks the person's own.
    static func friendsLook(_ body: Data, key: Data) -> ServerCall? {
        return friends(.post, "friends/look", body: body, key: key)
    }

    /// A new code to invite with.
    static func friendsCode(key: Data) -> ServerCall? {
        return friends(.post, "friends/code", body: nil, key: key)
    }

    /// Takes one of the others out of the group, by the name the server has for them.
    static func friendsRemove(_ ref: String, key: Data) -> ServerCall? {
        guard isFriendRef(ref) else {
            return nil
        }
        return friends(.delete, "friends/members/" + ref, body: nil, key: key)
    }

    /// Leaves the group: the server forgets the person.
    static func friendsLeave(key: Data) -> ServerCall? {
        return friends(.delete, "friends/me", body: nil, key: key)
    }

    private static func friends(_ method: Method, _ path: String, body: Data?, key: Data) -> ServerCall? {
        guard isFriendKey(key) else {
            return nil
        }
        return ServerCall(method, path, body: body, key: key)
    }
}

/// What the server said when it took a call for nothing: the body of any answer but a good one.
public struct ServerRefusal: Equatable, Sendable {
    /// Its word for it ("slow_down"), as api/ writes it; never shown.
    let error: String
    /// How many seconds it asks to be left alone for.
    let retryAfter: Int64?
    /// Made-up names still free, where the one asked for is taken.
    let free: [String]

    /// Nil for bytes that are no such answer, as a page of the network's own.
    public init?(_ body: Data) {
        guard let fields = JSONValue.read(body)?.fields, case .string(let error)? = fields["error"] else {
            return nil
        }
        self.error = error
        retryAfter = ServerRefusal.whole(fields["retry_after"]).map { Int64($0) }
        if case .array(let names)? = fields["free"] {
            free = names.compactMap { name in
                guard case .string(let text) = name else {
                    return nil
                }
                return text
            }
        } else {
            free = []
        }
    }

    /// A whole number of 0 to a year of seconds.
    private static func whole(_ value: JSONValue?) -> Int? {
        guard case .number(let number)? = value, number >= 0, number <= 31_622_400, number == number.rounded() else {
            return nil
        }
        return Int(number)
    }
}

/// The letters a key made on the phone is sent in.
public enum ServerKey {
    /// Bytes as the server writes them: base64 with "-" and "_", and no "=" at its end.
    public static func letters(of bytes: Data) -> Data {
        let letters = bytes.base64EncodedData().filter { $0 != 0x3D }
        return Data(letters.map { $0 == 0x2B ? 0x2D : ($0 == 0x2F ? 0x5F : $0) })
    }
}

/// `[A-Za-z0-9_-]`: the letters of a key.
private func isKeyLetter(_ byte: UInt8) -> Bool {
    return (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5A) || (byte >= 0x61 && byte <= 0x7A) || byte == 0x5F || byte == 0x2D
}

/// `^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$` (api/src/phones.ts `BEARER`).
func isPhoneKey(_ key: Data) -> Bool {
    let bytes = [UInt8](key)
    return bytes.count == 66 && bytes[22] == 0x2E && bytes[..<22].allSatisfy(isKeyLetter) && bytes[23...].allSatisfy(isKeyLetter)
}

/// `^[A-Za-z0-9_-]{43}$` (api/src/friends.ts `BEARER`).
func isFriendKey(_ key: Data) -> Bool {
    return key.count == 43 && key.allSatisfy(isKeyLetter)
}

/// `^[2-9bcdfghjkmnpqrstvwxyz]{6}$` (api/src/friends.ts `REF`).
func isFriendRef(_ text: String) -> Bool {
    let letters = Array("23456789bcdfghjkmnpqrstvwxyz".utf8)
    let bytes = Array(text.utf8)
    return bytes.count == 6 && bytes.allSatisfy { letters.contains($0) }
}
