// What alerts ask of iOS: whether the app may show any, Apple's address of this phone, and what happens as one comes or is
// tapped. iOS asks the person once, and only after they tapped "Turn on alerts" and were found old enough (Alerts/AlertsDesk.swift).
//
// The app's own object for iOS (`SnowlightPhone`) is made by the app's entry point (App/SnowlightApp.swift).
//
// tools/check-ios.mjs lets this file and two others name iOS's notices, each in the forms written there (rule alerts.notices).

import SnowlightCore
import UIKit
import UserNotifications

@MainActor
enum PhoneNotices {
    /// Whether iOS lets the app show alerts: it asks the person the first time, and never again.
    static func ask() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true
    }

    /// Whether it does, with nobody asked; nil where the person never was.
    static func isAllowed() async -> Bool? {
        let word: UNAuthorizationStatus = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        switch word {
        case .notDetermined:
            return nil
        case .denied:
            return false
        default:
            return true
        }
    }

    /// Asks Apple for this phone's address, which `SnowlightPhone` hears.
    static func register() {
        UIApplication.shared.registerForRemoteNotifications()
    }

    /// From here on Apple hands this phone no alert, whatever a server still has.
    static func unregister() {
        UIApplication.shared.unregisterForRemoteNotifications()
    }

    /// What stands in the place of an alert's words on a Lock Screen that hides them.
    static func name() {
        let school = UNNotificationCategory(
            identifier: "SCHOOL", actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: giveNoticeName(AlertsModel.hidden), options: []
        )
        UNUserNotificationCenter.current().setNotificationCategories([school])
    }
}

/// What iOS tells the app of its alerts.
public final class SnowlightPhone: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        AlertsDesk.shared.wake()
        return true
    }

    public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        AlertsDesk.shared.hear(address: deviceToken)
    }

    public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
        AlertsDesk.shared.hear(address: nil)
    }

    /// One comes while the app is open: it shows all the same, and the files are read again. The phone's own notice does not,
    /// as before there was any other.
    public func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        guard AlertPicture.school(of: notification.request.content) != nil else {
            completionHandler([])
            return
        }
        AlertsDesk.shared.cameIn()
        completionHandler([.banner, .list, .sound])
    }

    /// A tap opens its school.
    public func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if let school = AlertPicture.school(of: response.notification.request.content) {
            AlertsDesk.shared.open(school)
        }
        completionHandler()
    }
}
