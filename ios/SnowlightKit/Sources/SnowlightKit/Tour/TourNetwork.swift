// The tour's network guard (M3 2.4 item 4). Debug builds only, and used only by the tour's
// map launches. The one tour file that may name the network's types (check-ios.mjs,
// rule tour.network).
//
// No map picture may make a request: every source a tour map reads is a file. So, before
// the first map view is made, the tour puts a counting class in front of every way the app
// could reach the network:
//
//   - first in the protocol classes of MapLibre's session configuration
//     (MLNNetworkConfiguration.sharedManager.sessionConfiguration), which MapLibre makes its
//     own session from when it is handed none;
//   - in the session the configuration's delegate hands MapLibre, made from that same
//     configuration: MapLibre makes every request through the delegate's session when there
//     is one (platform/darwin/core/http_file_source.mm at ios-v7.1.0, :276-289);
//   - registered with URLProtocol, which puts it in front of the shared session too.
//
// The class takes every request, counts it once, when it starts loading, and fails it. No
// other session exists: view code and SnowlightCore refuse every network type, and tour
// code may name one only here (and in LiveTour.swift, M3 part 2). A file:// read goes
// through the engine's own file source and is not a request.

#if DEBUG

import Foundation
import MapLibre

/// Takes every request, counts it and fails it.
final class TourNetwork: URLProtocol {
    private static let lock = NSLock()
    private static var started = 0

    /// The made-up invitation of a group of friends that TourFriends.swift opens: an address that asks nobody anything.
    static let invitation = URL(string: "snowlight://join/K7QM2XWD9FTR.000000000002")

    /// How many requests have started loading since the guard was put in place.
    static var requests: Int {
        lock.lock()
        defer { lock.unlock() }
        return started
    }

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        TourNetwork.lock.lock()
        TourNetwork.started += 1
        TourNetwork.lock.unlock()
        let address = request.url?.absoluteString ?? "no address"
        Tour.note("a network request was refused: " + address)
        client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
    }

    override func stopLoading() {
        // Nothing is loading: the request failed when it started.
    }

    /// The session the configuration's delegate hands MapLibre, made once the guard is in.
    private static var session: URLSession?
    /// The configuration's delegate. MapLibre holds its delegate weakly, so it is kept here.
    private static let handOver = TourSessionHandOver()

    /// Puts the guard in place, once, on the main thread, before the first map view is made.
    static func guardTheNetwork() {
        if session != nil {
            return
        }
        URLProtocol.registerClass(TourNetwork.self)
        let network = MLNNetworkConfiguration.sharedManager
        let configuration: URLSessionConfiguration = network.sessionConfiguration
        var classes: [AnyClass] = [TourNetwork.self]
        classes += configuration.protocolClasses ?? []
        configuration.protocolClasses = classes
        network.sessionConfiguration = configuration
        let made = URLSession(configuration: configuration)
        session = made
        handOver.guarded = made
        network.delegate = handOver
        Tour.note("the network guard is in place: MapLibre's configuration, its delegate's session and the shared session count and fail every request")
    }
}

/// MapLibre's network delegate: hands it the guarded session. MapLibre asks from threads of
/// its own; the session is set once, on the main thread, before any map view is made.
final class TourSessionHandOver: NSObject, MLNNetworkConfigurationDelegate, @unchecked Sendable {
    var guarded: URLSession?

    func session(for configuration: MLNNetworkConfiguration) -> URLSession {
        guarded ?? URLSession(configuration: configuration.sessionConfiguration)
    }
}

#endif
