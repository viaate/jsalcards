// The two keys that let this phone, and no other, change or delete what the server keeps for it: the one of its alerts,
// which the server gave it, and the one of its group of friends, which the phone made itself.
//
// They are in the phone's Keychain, on this device only: no backup and no other device of the person's has them. They can be
// read once the phone was unlocked after a start, so that a change can be sent then. iOS keeps what is in the Keychain when
// the app is deleted, so on a fresh install both are forgotten before one is read (SnowlightCore's InstallMark): the new
// copy has turned nothing on. The server drops a phone or a friend it does not hear of.
//
// tools/check-ios.mjs lets this file alone name the Keychain, in these forms (rule phone.keys).

import Foundation
import Security
import SnowlightCore

/// One of the app's keys.
enum PhoneKey: CaseIterable {
    /// Of this phone's alerts: "<id>.<secret>".
    case phone
    /// Of this phone's place in a group of friends.
    case friends

    /// The key; nil for none, and where the Keychain cannot be read.
    func read() -> Data? {
        PhoneKey.forgetTheLastInstalls()
        var asked = place
        asked[kSecReturnData] = true
        asked[kSecMatchLimit] = kSecMatchLimitOne
        var found: CFTypeRef?
        guard SecItemCopyMatching(asked as CFDictionary, &found) == errSecSuccess else {
            return nil
        }
        return found as? Data
    }

    /// Keeps a key in the place of any there was. False where the phone would not: then what it is of cannot stay on,
    /// since nobody could turn it off.
    func keep(_ key: Data) -> Bool {
        PhoneKey.forgetTheLastInstalls()
        SecItemDelete(place as CFDictionary)
        var item = place
        item[kSecValueData] = key
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    /// Forgets it.
    func forget() {
        SecItemDelete(place as CFDictionary)
    }

    /// A key for a group of friends: 32 random bytes of the system's own, in the 43 letters the server takes.
    static func made() -> Data {
        ServerKey.letters(of: Data((0..<32).map { _ in UInt8.random(in: UInt8.min...UInt8.max) }))
    }

    /// Where it is among the app's own items of the Keychain.
    private var place: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "snowlight", kSecAttrAccount: self == PhoneKey.phone ? "phone" : "friends"]
    }

    private static func forgetTheLastInstalls() {
        let store: UserDefaults = .standard
        guard InstallMark.isFresh(store) else {
            return
        }
        for key in PhoneKey.allCases {
            key.forget()
        }
        InstallMark.set(in: store)
    }
}
