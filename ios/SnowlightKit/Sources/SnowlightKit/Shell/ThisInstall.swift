// The one place that knows when this copy of the app stops opening, and that has the phone say so the
// day before (lead R39).
//
// iOS keeps the signing profile an app was put on the phone with inside the app. Its bytes go to
// SnowlightCore's InstallEnd, which finds the one date in them and nothing else; no byte of it goes
// anywhere else. The simulator's app holds none, so no picture and no test says an end, but the one
// launch of the picture tour that names a made-up one (Tour/TourInstall.swift).
//
// The notice is the phone's own, made here and shown by iOS: nothing is sent, and no server knows of
// it. iOS asks the person once, after a tap on the button in Settings and never before. There is one
// notice, for one moment, and it does not repeat. The app may be put on the phone again before it is
// due, with a later end: each time the app comes to the front, a notice that is set is set again for
// the end of the copy that is here, and one the phone has shown for the copy before is taken away.
//
// tools/check-ios.mjs lets this file, and no other of the kit or the app, read the profile, make a
// notice and ask whether the phone is set to 24 hours, each in the one form below (rule phone.install);
// every other rule of a view holds in it.

import Combine
import Foundation
import SnowlightCore
import UserNotifications

@MainActor
final class ThisInstall: ObservableObject {
    static let shared = ThisInstall()

    /// The foot of Settings.
    @Published private(set) var foot: SettingsFoot
    /// The same line for the top of My School, in this copy's last two days.
    @Published private(set) var lastDays: ShownText?

    private let end: InstallEnd?
    private var reminder = InstallReminder.none
    /// Counts the starts and the ends of what a tap asks for, so that a look at the phone's notices that
    /// began before one of them changes nothing.
    private var turns = 0

    private init() {
        let known = ThisInstall.readEnd()
        let clock = ThisInstall.clock()
        end = known
        foot = SettingsFoot(end: known, clock: clock, reminder: InstallReminder.none)
        lastDays = known?.lastDaysLine(clock)
    }

    /// The app came to the front: the day may be another, and so may the phone's zone and its notices.
    func look() {
        say()
        guard end != nil, ThisInstall.asksThePhone else {
            return
        }
        // This copy's own notice is still to come, so one that is there was the copy before's.
        if end?.remindsIn(ThisInstall.clock()) != nil {
            notices.removeDeliveredNotifications(withIdentifiers: [ThisInstall.notice])
        }
        Task {
            await hear()
        }
    }

    /// The button: sets the notice, after iOS has asked, or takes it back.
    func remind() {
        guard ThisInstall.asksThePhone else {
            return
        }
        turns += 1
        Task {
            if reminder == InstallReminder.set {
                notices.removePendingNotificationRequests(withIdentifiers: [ThisInstall.notice])
                reminder = InstallReminder.none
            } else if await isAllowed() {
                await setNotice()
            } else {
                reminder = InstallReminder.refused
            }
            turns += 1
            say()
        }
    }

    // The phone's notices.

    /// The one notice's own name among this app's.
    private static let notice = "install.end"

    private var notices: UNUserNotificationCenter {
        UNUserNotificationCenter.current()
    }

    /// Whether iOS lets the app show a notice: it asks the person the first time, and never again.
    private func isAllowed() async -> Bool {
        let allowed: Bool? = try? await notices.requestAuthorization(options: [.alert, .sound])
        return allowed == true
    }

    /// Sets the notice for this copy's end, in the place of any that was set; takes that one away where
    /// the time for it is past.
    private func setNotice() async {
        guard let wait = end?.remindsIn(ThisInstall.clock()) else {
            notices.removePendingNotificationRequests(withIdentifiers: [ThisInstall.notice])
            reminder = InstallReminder.none
            return
        }
        let content = UNMutableNotificationContent()
        giveNoticeWords(to: content, from: InstallEnd.notice)
        content.sound = UNNotificationSound.default
        let due = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
        let request = UNNotificationRequest(identifier: ThisInstall.notice, content: content, trigger: due)
        do {
            try await notices.add(request)
            reminder = InstallReminder.set
        } catch {
            reminder = InstallReminder.none
        }
    }

    /// Whether the notice is still set, asked of iOS each time, since only iOS keeps it.
    private func hear() async {
        let turn = turns
        let waiting: [UNNotificationRequest] = await notices.pendingNotificationRequests()
        let isSet: Bool = waiting.contains { one in one.identifier == ThisInstall.notice }
        let isRefused: Bool = await notices.notificationSettings().authorizationStatus == UNAuthorizationStatus.denied
        guard turn == turns else {
            return
        }
        if isSet && isRefused {
            // Set, and since then turned off for the app in iOS Settings: it would not be shown.
            reminder = InstallReminder.refused
        } else if isSet {
            await setNotice()
        } else if reminder != InstallReminder.refused || !isRefused {
            reminder = InstallReminder.none
        }
        say()
    }

    // This copy, and the phone it is on.

    private func say() {
        let clock = ThisInstall.clock()
        let next = SettingsFoot(end: end, clock: clock, reminder: reminder)
        if next != foot {
            foot = next
        }
        let line: ShownText? = end?.lastDaysLine(clock)
        if line != lastDays {
            lastDays = line
        }
    }

    /// Whether this launch asks the phone anything: every one but the picture tour's.
    private static var asksThePhone: Bool {
        #if DEBUG
        return TourPlan.ofThisLaunch == nil
        #else
        return true
        #endif
    }

    private static func readEnd() -> InstallEnd? {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return TourInstall.end
        }
        #endif
        guard let place = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let bytes = try? Data(contentsOf: place) else {
            return nil
        }
        return InstallEnd(profile: bytes)
    }

    private static func clock() -> InstallClock {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return TourInstall.clock
        }
        #endif
        return InstallClock(now: DeviceClock.wall(), zone: DeviceClock.zone(), hours24: ThisInstall.hours24)
    }

    /// Whether the phone writes 23:19 where another writes 11:19 PM.
    private static var hours24: Bool {
        let cycle: Locale.HourCycle = Locale.autoupdatingCurrent.hourCycle
        return cycle == Locale.HourCycle.zeroToTwentyThree || cycle == Locale.HourCycle.oneToTwentyFour
    }
}
