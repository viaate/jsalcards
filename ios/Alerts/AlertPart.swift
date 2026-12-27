// The part of the app that iOS hands an alert to, for up to 30 seconds, before it shows it. It puts the school's own picture beside
// the words where the person added one (SnowlightKit's Alerts/AlertPicture.swift), and hands every other alert back as it came. It
// reads one file and asks no network, so it is done at once.

import UserNotifications

@objc(AlertPart)
final class AlertPart: UNNotificationServiceExtension {
    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        contentHandler(AlertPicture.added(to: request.content))
    }
}
