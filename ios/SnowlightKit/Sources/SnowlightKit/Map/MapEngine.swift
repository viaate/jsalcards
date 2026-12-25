// How the map engine reaches the network, set once before the first map view: every request it
// makes goes through one session that keeps nothing, sends and takes no cookie, and names
// neither the phone, its system's version nor its languages (README rule 5: the same as the
// app's own two readers in Net/). The engine keeps the tiles it reads in a store of its own on
// the phone, as a browser does, so a place looked at twice is read once.
//
// What it reads is what the style names (Map/MapStyles.swift), as the site's own map does: the
// street tiles' list and tiles, at tiles.openfreemap.org, from zoom 7 on, and the site's own
// school archive, by ranges. A tile's address says which part of the country is looked at,
// and nothing of who looks.
//
// This file alone of Map/ may name the session's settings, in the forms below (rule map.engine).

import Foundation
import MapLibre

enum MapEngine {
    /// Before the first map view; the same settings every time after.
    static func prepare() {
        _ = MapEngine.prepared
    }

    private static let prepared: Bool = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieStorage = nil
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.httpMaximumConnectionsPerHost = 8
        configuration.httpAdditionalHeaders = ["User-Agent": "Snowlight", "Accept-Language": "en"]
        MLNNetworkConfiguration.sharedManager.sessionConfiguration = configuration
        return true
    }()
}
