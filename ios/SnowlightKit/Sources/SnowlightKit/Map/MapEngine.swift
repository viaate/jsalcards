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
// A piece of a file is asked for as it lies in the file, never zipped (`PlainRanges`): the phone's own
// session says of every request that it may come zipped, and the site's host then cuts the piece out of
// the zipped file. The archive's first 127 bytes came as 118 that no one can read, and no dot was ever
// drawn on a phone. The street tiles, whole files, still travel zipped.
//
// This file alone of Map/ may name the session's settings, in the forms below (rule map.engine).

import Foundation
import MapLibre

enum MapEngine {
    /// Before the first map view; the same settings every time after.
    static func prepare() {
        _ = MapEngine.prepared
    }

    /// What each request passes through. The engine holds it weakly, so it is kept here, as long as the app runs.
    private static let plain = PlainRanges()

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
        MLNNetworkConfiguration.sharedManager.delegate = MapEngine.plain
        return true
    }()
}

/// Has every piece of a file come as it lies in the file. The engine asks it of each request, on a thread of its own:
/// it holds nothing, and changes only the request it is handed.
final class PlainRanges: NSObject, MLNNetworkConfigurationDelegate, Sendable {
    func willSend(_ request: NSMutableURLRequest) -> NSMutableURLRequest {
        guard let piece = request.value(forHTTPHeaderField: "Range") else {
            return request
        }
        request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        if piece.hasPrefix("bytes=0-") {
            // The archive's first piece is asked for whole, never "only if it is new": a phone that had an app from
            // before this one keeps the zipped piece in the engine's store, and the host would say that it still holds.
            request.setValue(nil, forHTTPHeaderField: "If-None-Match")
            request.setValue(nil, forHTTPHeaderField: "If-Modified-Since")
        }
        return request
    }
}
