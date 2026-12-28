// What the server has of this phone, what it should have, and so what is sent next: the whole of when alerts send anything
// (docs/accounts.md, "Phones and friends"; api/src/phones.ts answers).
//
//   - Nothing at all until a person turned alerts on, and Apple gave this phone an address.
//   - On, with a school saved: a new phone, once. Then the whole of it again when a school, a choice or an address is another
//     than the server last took, and once in 7 days, so that it knows the phone is still here.
//   - Off, or no school left: the server forgets the phone. The key stays until it has, since without it nobody could; with no
//     network that is tried again each time the app opens.
//   - A server that asks to be left alone is, for as long as it says.
//
// The key itself is in the phone's Keychain and only passes through here. What is kept is in the app's settings store.

import Foundation

public struct PhoneBook: Equatable, Sendable {
    /// Which of Apple's two services gave the address: everybody's, or the one of an app built by hand.
    public enum Service: Sendable {
        case production
        case sandbox
    }

    /// How the server answered.
    public enum Reply: Equatable, Sendable {
        case done(Data)
        case refused(Int, ServerRefusal?)
        case silent
    }

    /// What becomes of the key the phone keeps.
    public enum Key: Equatable, Sendable {
        case stays
        case isNow(Data)
        case goes
    }

    private struct Kept: Equatable, Codable, Sendable {
        var isOn = false
        /// Alerts were just asked for, and the server has not taken the phone yet.
        var isNew = false
        /// Apple's addresses of this phone, for alerts and to start a storm card.
        var token: String?
        var start: String?
        /// The body the server last took, and when.
        var said: Data?
        var saidAt: Int64 = 0
        /// Nothing goes before this.
        var wait: Int64 = 0
        /// The last thing sent was not taken.
        var failed = false
        /// The server was to forget the phone and could not be told.
        var owes = false
        /// The offer on My School was put off.
        var isPutOff = false
    }

    private var kept = Kept()

    /// Once in so long the server hears that the phone is still here.
    static let stillHere: Int64 = 7 * dayMs
    /// A server that gives no time of its own is left alone for this long, and none for longer than a day.
    static let pause: Int64 = 10 * minuteMs

    static let storeKey = "alerts.phone"

    public init() {}

    public static func kept(in store: UserDefaults) -> PhoneBook {
        var book = PhoneBook()
        if let data = store.data(forKey: storeKey), let found = try? JSONDecoder().decode(Kept.self, from: data) {
            book.kept = found
            // The app was left while it asked: that is over.
            if found.isNew {
                book.kept.isOn = false
                book.kept.isNew = false
            }
            if !book.isOn {
                book.kept.failed = false
            }
        }
        return book
    }

    public func keep(in store: UserDefaults) {
        store.set(try? JSONEncoder().encode(kept), forKey: PhoneBook.storeKey)
    }

    /// Whether the person has alerts on. It is true while they are being turned on too.
    public var isOn: Bool {
        return kept.isOn
    }

    /// Whether the server has not taken the phone for the first time yet.
    public var isNew: Bool {
        return kept.isOn && kept.isNew
    }

    /// Whether what was last sent was not taken.
    public var hasFailed: Bool {
        return kept.failed
    }

    /// Whether the server still has a phone it was to forget.
    public var owes: Bool {
        return kept.owes
    }

    /// Whether My School offers alerts no more: the person said "Not now", or turned them off.
    public var isPutOff: Bool {
        return kept.isPutOff
    }

    public mutating func putOff() {
        kept.isPutOff = true
    }

    /// Whether Apple has given an address since alerts were turned on.
    public var hasAddress: Bool {
        return kept.token != nil
    }

    public mutating func turnOn() {
        if !kept.isOn {
            kept.isOn = true
            kept.isNew = true
            kept.failed = false
            kept.owes = false
            kept.token = nil
            // A phone the server was still to forget is sent whole again.
            kept.said = nil
        }
    }

    public mutating func turnOff() {
        kept.isOn = false
        kept.isNew = false
        kept.failed = false
    }

    /// Alerts could not be turned on: they are off, and that is said.
    public mutating func giveUp() {
        turnOff()
        kept.failed = true
    }

    /// Nothing more is to be sent now. Where alerts were just asked for and could not be, as while the server asks to be left
    /// alone, they are off again.
    public mutating func settle() {
        if isNew, hasAddress {
            giveUp()
        }
    }

    /// Apple's address for alerts.
    public mutating func hear(address: Data) {
        if let text = PhoneBook.hex(address, most: 200) {
            kept.token = text
        }
    }

    /// Apple's address to start a storm card; nil where iOS shows the app's cards no more.
    public mutating func hear(start: Data?) {
        kept.start = start.flatMap { PhoneBook.hex($0, most: 512) }
    }

    /// What to send now; nil for nothing.
    public func next(at now: Int64, key: Data?, schools: [AlertSchool], choices: AlertChoices, service: Service) -> ServerCall? {
        guard kept.isOn, !schools.isEmpty else {
            return key.flatMap { ServerCall.phoneGone(key: $0) }
        }
        // A clock that was set back makes no wait longer than a day.
        guard let token = kept.token, now >= kept.wait || kept.wait - now > dayMs else {
            return nil
        }
        guard let body = PhoneBody(token: token, service: service, schools: schools, choices: choices, start: kept.start).bytes else {
            return nil
        }
        guard let own = key else {
            return ServerCall.phoneNew(body)
        }
        let isDue = kept.said != body || now - kept.saidAt >= PhoneBook.stillHere || now < kept.saidAt
        return isDue ? ServerCall.phoneChange(body, key: own) : nil
    }

    /// Takes the answer to it.
    public mutating func hear(_ reply: Reply, to call: ServerCall, at now: Int64) -> Key {
        switch (call.method, reply) {
        case (.post, .done(let answer)):
            guard let key = PhoneBook.key(in: answer) else {
                giveUp()
                return .stays
            }
            took(call, at: now)
            return .isNow(key)
        case (.put, .done):
            took(call, at: now)
            return .stays
        case (.delete, .done):
            return forgotten()
        case (_, .refused(404, let why)) where why?.error == "no_phone":
            // It does not know this phone any more: another is made, where alerts are on.
            return forgotten()
        case (.delete, _):
            kept.owes = true
            return .stays
        case (_, .refused(let status, let why)):
            let own = why?.retryAfter.map { min($0 * 1000, dayMs) }
            // A body it refuses as wrong is not sent at every opening.
            kept.wait = now + (own ?? (status == 400 ? dayMs : PhoneBook.pause))
            fail()
            return .stays
        case (_, .silent), (.get, _):
            fail()
            return .stays
        }
    }

    /// The phone would not keep the key: what it is of cannot stay on.
    public static func gone(key: Data) -> ServerCall? {
        return ServerCall.phoneGone(key: key)
    }

    private mutating func took(_ call: ServerCall, at now: Int64) {
        kept.said = call.body
        kept.saidAt = now
        kept.wait = 0
        kept.failed = false
        kept.isNew = false
    }

    private mutating func forgotten() -> Key {
        kept.said = nil
        kept.saidAt = 0
        kept.failed = false
        kept.owes = false
        if !kept.isOn {
            kept.token = nil
            kept.start = nil
        }
        return .goes
    }

    /// The first time, alerts are then off; later they stay on, and it is sent again.
    private mutating func fail() {
        if kept.isNew {
            giveUp()
        } else {
            kept.failed = true
        }
    }

    /// "<id>.<secret>" of the server's answer; nil for an answer of another form.
    private static func key(in answer: Data) -> Data? {
        guard let fields = JSONValue.read(answer)?.fields, let id = fields["id"]?.text, let secret = fields["secret"]?.text else {
            return nil
        }
        let key = Data((id + "." + secret).utf8)
        return isPhoneKey(key) ? key : nil
    }

    /// An address in the letters the server takes: 64 or more, two a byte.
    private static func hex(_ bytes: Data, most: Int) -> String? {
        let digits = Array("0123456789abcdef".unicodeScalars)
        var text = String()
        for byte in bytes {
            text.unicodeScalars.append(digits[Int(byte >> 4)])
            text.unicodeScalars.append(digits[Int(byte & 15)])
        }
        return text.utf8.count >= 64 && text.utf8.count <= most ? text : nil
    }
}

/// A school a phone gets alerts of: its id, and the name an alert has over it.
public struct AlertSchool: Equatable, Sendable, Codable {
    let id: String
    let name: String

    /// The longest name the server takes, in UTF-16 units.
    static let longest = 120
}

extension ChosenSchools {
    /// The schools alerts are of: the saved ones, home first, and none that is no longer listed.
    public var alertSchools: [AlertSchool] {
        return listed.map { school in
            // No line break and no other sign that is none.
            var name = String(String.UnicodeScalarView((said(of: school)?.name ?? String()).unicodeScalars.filter { $0.value >= 0x20 && !(0x7F ... 0x9F).contains($0.value) }))
            while name.utf16.count > AlertSchool.longest {
                name.removeLast()
            }
            return AlertSchool(id: school.id, name: name.isEmpty ? AppWords.yourSchool.drawnString : name)
        }
    }
}

/// The whole of what the server gets of a phone, each time (api/test/phones-golden.json).
struct PhoneBody: Encodable {
    let token: String
    let service: PhoneBook.Service
    let schools: [AlertSchool]
    let choices: AlertChoices
    let start: String?

    private enum Part: String, CodingKey {
        case token
        case env
        case schools
        case settings
        case card
    }

    private struct Settings: Encodable {
        let status: Bool
        let chance: Bool
        let threshold: Int
        let night_before: Bool
        let night_time: String
        let quiet_from: String
        let quiet_to: String
    }

    private enum CardPart: String, CodingKey {
        case on
        case start = "start_token"
    }

    /// Always the same bytes for the same phone, by which a change is known.
    var bytes: Data? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        return try? encoder.encode(self)
    }

    func encode(to encoder: Encoder) throws {
        var whole = encoder.container(keyedBy: Part.self)
        try whole.encode(token, forKey: .token)
        try whole.encode(service == .production ? "production" : "sandbox", forKey: .env)
        try whole.encode(schools, forKey: .schools)
        try whole.encode(
            Settings(
                status: choices.posted, chance: choices.chance, threshold: choices.step.rawValue, night_before: choices.evening,
                night_time: PhoneBody.time(choices.eveningAt), quiet_from: PhoneBody.time(choices.quietFrom), quiet_to: PhoneBody.time(choices.quietTo)
            ),
            forKey: .settings
        )
        var card = whole.nestedContainer(keyedBy: CardPart.self, forKey: .card)
        try card.encode(choices.storm, forKey: .on)
        // Off, no address goes: nobody can then start a card.
        try card.encode(choices.storm ? start : nil, forKey: .start)
    }

    /// "20:00".
    private static func time(_ minute: Int) -> String {
        func two(_ number: Int) -> String {
            return number < 10 ? "0\(number)" : "\(number)"
        }
        return two(minute / 60) + ":" + two(minute % 60)
    }
}
