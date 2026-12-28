// The one place the app asks where the phone is: after a tap on "Use my location", once, while
// the app is in front. The reading ranks the schools on the phone (SchoolFinder.schools(near:)). It is
// held in memory while the search is open (Pick/SchoolSearch.swift), so that a name typed after it is
// looked for around the person, and is then gone: it is never sent and never written anywhere. A
// kilometre is near enough to rank schools by, so no more is asked for.
//
// iOS asks the person first, with the app's own sentence (project.yml,
// NSLocationWhenInUseUsageDescription), and only the first time: a no, then or before, and location
// turned off for the whole phone or not the person's to turn on, are told apart from a phone that
// cannot say where it is now, so that the screen can say so (lead R37). None is asked about twice.
//
// tools/check-ios.mjs lets this file, and no other of the kit or the app, turn location on or
// import CoreLocation (rule map.location), and holds it to the one reading (`requestLocation`)
// and the one permission (`requestWhenInUseAuthorization`).

import CoreLocation
import Foundation
import SnowlightCore

/// What a reading of where the phone is came to.
enum PhoneReading: Sendable {
    case place(PhonePlace)
    /// The app may not have it.
    case refused
    /// The phone cannot say now, or a newer reading took this one's place.
    case none
}

final class PhoneLocation: NSObject, CLLocationManagerDelegate {
    private var manager: CLLocationManager?
    private var waiting: CheckedContinuation<PhoneReading, Never>?

    /// Whether the app may not have it, as the phone's settings now are. It asks for nothing.
    @MainActor static var isRefused: Bool {
        switch CLLocationManager().authorizationStatus {
        case .denied, .restricted:
            return true
        case .notDetermined, .authorizedAlways, .authorizedWhenInUse:
            return false
        @unknown default:
            return false
        }
    }

    /// Where the phone is, read once. A newer read ends an older one.
    @MainActor func read() async -> PhoneReading {
        end(with: PhoneReading.none)
        return await withCheckedContinuation { (continuation: CheckedContinuation<PhoneReading, Never>) in
            waiting = continuation
            let made = CLLocationManager()
            made.desiredAccuracy = kCLLocationAccuracyKilometer
            manager = made
            // The manager tells its delegate at once whether the app may ask (below).
            made.delegate = self
        }
    }

    private func end(with reading: PhoneReading) {
        manager?.delegate = nil
        manager = nil
        let continuation = waiting
        waiting = nil
        continuation?.resume(returning: reading)
    }

    // The manager was made on the main thread, so it calls these there.

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            manager.requestLocation()
        case .denied, .restricted:
            end(with: PhoneReading.refused)
        @unknown default:
            end(with: PhoneReading.none)
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let last = locations.last,
              let place = PhonePlace(latitude: last.coordinate.latitude, longitude: last.coordinate.longitude) else {
            end(with: PhoneReading.none)
            return
        }
        end(with: PhoneReading.place(place))
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        end(with: PhoneReading.none)
    }
}
