// An alert of the server's, as the app and the part of it that iOS hands each alert to first (ios/Alerts) read it: which school it
// is of, and that school's own picture beside its words, where the person added one. Without one, which is the normal case, or
// where anything of it fails, the alert is shown just as it came. No network is asked for anything.
//
// tools/check-ios.mjs holds this file whole (rule alerts.notices).

import Foundation
import SnowlightCore
import UserNotifications

enum AlertPicture {
    /// The school an alert is of; nil for a notice of the phone's own.
    static func school(of content: UNNotificationContent) -> HomeSchool? {
        guard JSONSerialization.isValidJSONObject(content.userInfo), let body = try? JSONSerialization.data(withJSONObject: content.userInfo) else {
            return nil
        }
        return PhoneAlert(body)?.school
    }

    /// The same alert with the school's own picture, a square at its right.
    static func added(to content: UNNotificationContent) -> UNNotificationContent {
        guard let school = AlertPicture.school(of: content), let picture = SharedPlace.picture(of: school),
              let changed = content.mutableCopy() as? UNMutableNotificationContent else {
            return content
        }
        // iOS moves the file it is given to a place of its own.
        let file: URL = FileManager.default.temporaryDirectory.appending(component: "school.png")
        guard (try? picture.write(to: file, options: .atomic)) != nil, let shown = try? UNNotificationAttachment(identifier: "school", url: file) else {
            return content
        }
        changed.attachments = [shown]
        return changed
    }
}
