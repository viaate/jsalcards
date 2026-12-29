"""What the proof alone changes in the app: a made-up address of the phone. Nothing of it is in the tree the app is built from."""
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
