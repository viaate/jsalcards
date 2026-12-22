// The one place the app asks where the phone is: after a tap on "Use my location", once, while
// the app is in front. The reading ranks the schools on the phone (SearchEngine.schools(near:))
// and is then gone: it is never kept, never sent and never written anywhere. A kilometre is near
// enough to rank schools by, so no more is asked for.
//
// iOS asks the person first, with the app's own sentence (project.yml,
// NSLocationWhenInUseUsageDescription). A no, or a phone that cannot say where it is, gives nil.
//
// tools/check-ios.mjs lets this file, and no other of the kit or the app, turn location on or
// import CoreLocation (rule map.location), and holds it to the one reading (`requestLocation`)
// and the one permission (`requestWhenInUseAuthorization`).

import CoreLocation
import Foundation
import SnowlightCore

final class PhoneLocation: NSObject, CLLocationManagerDelegate {
    private var manager: CLLocationManager?
    private var waiting: CheckedContinuation<PhonePlace?, Never>?

    /// Where the phone is, read once; nil where it does not say. A newer read ends an older one.
    @MainActor func read() async -> PhonePlace? {
        end(with: nil)
        return await withCheckedContinuation { (continuation: CheckedContinuation<PhonePlace?, Never>) in
            waiting = continuation
            let made = CLLocationManager()
            made.desiredAccuracy = kCLLocationAccuracyKilometer
            manager = made
            // The manager tells its delegate at once whether the app may ask (below).
            made.delegate = self
        }
    }

    private func end(with place: PhonePlace?) {
        manager?.delegate = nil
        manager = nil
        let continuation = waiting
        waiting = nil
        continuation?.resume(returning: place)
    }

    // The manager was made on the main thread, so it calls these there.

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            manager.requestLocation()
        case .denied, .restricted:
            end(with: nil)
        @unknown default:
            end(with: nil)
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let last = locations.last else {
            end(with: nil)
            return
        }
        end(with: PhonePlace(latitude: last.coordinate.latitude, longitude: last.coordinate.longitude))
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        end(with: nil)
    }
}
