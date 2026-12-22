// Whether the phone is online, as the system says: the app's form of the site's
// `navigator.onLine` and its `online` event. SnowlightCore's run of the reads hears it
// (State/LiveRun.swift): the update line says "Offline", and what was never read is read the
// moment the phone is back online.
//
// It watches the system's own word on the phone's network (Apple's NWPathMonitor). It makes no
// request, asks for no permission and tells nothing else of the network: a yes or a no.
// tools/check-ios.mjs lets this file, and no other of the kit or the app, name Apple's Network
// framework, and of it the one monitor below (rule net.online).

import Foundation
import Network

enum PhoneOnline {
    /// The system's word now and at each change, for as long as it is listened to.
    static func changes() -> AsyncStream<Bool> {
        AsyncStream<Bool> { continuation in
            let monitor = NWPathMonitor()
            monitor.pathUpdateHandler = { path in
                continuation.yield(path.status != .unsatisfied)
            }
            continuation.onTermination = { _ in
                monitor.cancel()
            }
            // A queue that takes one change after another: the last word heard is the last said.
            monitor.start(queue: DispatchQueue.main)
        }
    }
}
