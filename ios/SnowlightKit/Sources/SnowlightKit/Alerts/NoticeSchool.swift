// Which school an alert of the server's is of, as the app reads it when one shows or is tapped. The alert itself is shown just as it
// came: its words alone, with no picture.
//
// tools/check-ios.mjs holds this file whole (rule alerts.notices).

import Foundation
import SnowlightCore
import UserNotifications

enum NoticeSchool {
    /// The school; nil for a notice of the phone's own.
    static func of(_ content: UNNotificationContent) -> HomeSchool? {
        guard JSONSerialization.isValidJSONObject(content.userInfo), let body = try? JSONSerialization.data(withJSONObject: content.userInfo) else {
            return nil
        }
        return PhoneAlert(body)?.school
    }
}
