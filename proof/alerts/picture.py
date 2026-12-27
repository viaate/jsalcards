"""What the proof alone changes in the app: a made-up address of the phone, and three more ways to put a picture beside an alert, with
what iOS kept of the last ones written down at the next start. Nothing of it is in the tree the app is built from."""
KIT = "ios/SnowlightKit/Sources/SnowlightKit/"


def change(path, old, new):
    text = open(KIT + path).read()
    assert text.count(old) == 1, (path, old)
    open(KIT + path, "w").write(text.replace(old, new))


change("Alerts/PhoneNotices.swift", "        UIApplication.shared.registerForRemoteNotifications()\n", """        UIApplication.shared.registerForRemoteNotifications()
        Task {
            try? await Task.sleep(for: .seconds(3))
            AlertsDesk.shared.hear(address: Data(repeating: 0x77, count: 32))
        }
""")
change("Tour/TourAlerts.swift", "await notice(hasPicture: state == \"picture\")", "await notice(hasPicture: state != \"plain\", way: state)")
change("Tour/TourAlerts.swift", "private static func notice(hasPicture: Bool) async {\n        let center = UNUserNotificationCenter.current()\n", """private static func notice(hasPicture: Bool, way: String) async {
        let center = UNUserNotificationCenter.current()
        for had in await center.deliveredNotifications() {
            for one in had.request.content.attachments {
                let opens = one.url.startAccessingSecurityScopedResource()
                let size = (try? Data(contentsOf: one.url))?.count ?? -1
                Tour.note("iOS kept a picture of the notice " + had.request.identifier + ": " + one.type + ", opens " + String(opens) + ", bytes " + String(size) + ", " + one.url.lastPathComponent)
            }
            Tour.note("iOS showed the notice " + had.request.identifier + " with " + String(had.request.content.attachments.count) + " pictures")
        }
""")
change("Tour/TourAlerts.swift", "        let shown = AlertPicture.added(to: content)\n", """        var shown = AlertPicture.added(to: content)
        // Not by the app's own code: a file with a name of its own in the caches, as a JPEG, and as a PNG whose kind is said.
        if way == "jpeg" || way == "typed", let other = content.mutableCopy() as? UNMutableNotificationContent {
            let file = URL.cachesDirectory.appending(component: UUID().uuidString + (way == "jpeg" ? ".jpg" : ".png"))
            do {
                try (way == "jpeg" ? drawing().jpegData(compressionQuality: 0.9) : drawing().pngData())?.write(to: file)
                other.attachments = [try UNNotificationAttachment(identifier: UUID().uuidString, url: file, options: way == "jpeg" ? nil : [UNNotificationAttachmentOptionsTypeHintKey: "public.png"])]
                shown = other
            } catch {
                Tour.note("no picture that way: " + String(describing: error))
            }
        }
""")
change("Tour/TourAlerts.swift", "UNNotificationRequest(identifier: id,", "UNNotificationRequest(identifier: id + way,")
