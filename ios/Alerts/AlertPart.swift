// The part of the app that iOS hands an alert to, for up to 30 seconds, before it shows it. For now it hands each one back
// as it came.

import UserNotifications

@objc(AlertPart)
final class AlertPart: UNNotificationServiceExtension {
    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        contentHandler(request.content)
    }
}
