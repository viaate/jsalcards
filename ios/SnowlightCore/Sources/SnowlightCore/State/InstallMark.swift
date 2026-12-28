// Whether this copy of the app has run on this phone before, for the keys it keeps (SnowlightKit's Shell/PhoneKeys.swift).
// iOS deletes the settings store with the app and leaves what is in the Keychain. So a store without this mark is a fresh
// install, whose keys are of an app that is gone: they are forgotten before one is read, and the mark is set.

import Foundation

public enum InstallMark {
    /// The key of the settings store it is kept under.
    static let storeKey = "keysAreMine"

    /// Whether the store has no mark, and so the keys there are of a copy deleted since.
    public static func isFresh(_ store: UserDefaults) -> Bool {
        return store.string(forKey: InstallMark.storeKey) == nil
    }

    /// Sets it.
    public static func set(in store: UserDefaults) {
        store.set("yes", forKey: InstallMark.storeKey)
    }
}
