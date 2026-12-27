// Alerts, as the app holds them while it runs: whether a person turned them on, what they want to be told, and what goes to the
// app's server for it. When something goes, and what, is SnowlightCore's to say (State/PhoneBook.swift); this file asks iOS, holds
// the settings store and the key, and sends.
//
// Turning them on goes in one order, each step only after the one before: the tap, the age (Age/AgeSheet.swift), iOS's own
// question, Apple's address of this phone, and then the server. Where one of them says no, alerts are off and that is said.
//
// Without the part of the app that alerts need (`ThisApp.hasAlerts`) nothing here does anything: no switch is shown, iOS is
// asked nothing and nothing is sent. A launch of the picture tour asks and sends nothing either, and shows the state it names.

import Combine
import Foundation
import SnowlightCore
import UIKit

@MainActor
final class AlertsDesk: ObservableObject {
    static let shared = AlertsDesk()

    @Published private(set) var model: AlertsModel
    @Published private(set) var choices: AlertChoices
    /// Whether My School offers them: not once they are on, nor once a person put it off.
    @Published private(set) var isOffered = false
    /// The school of the alert that was tapped, until the root view has opened it.
    @Published private(set) var tapped: HomeSchool?
    /// Goes up with each alert that comes while the app is open.
    @Published private(set) var arrived = 0

    private var book: PhoneBook
    private var schools: [AlertSchool]?
    private var isAsking = false
    private var hasAsked = false
    private var isAllowed: Bool?
    private var hasNoAddress = false
    private var isFront = false
    private var isSending = false
    private var sendsAgain = false
    private var soon: Task<Void, Never>?

    private let store: UserDefaults = .standard

    private init() {
        let kept: PhoneBook = PhoneBook.kept(in: store)
        book = kept
        choices = AlertChoices.kept(in: store)
        model = AlertsModel(AlertsModel.Stage.off, book: kept)
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            choices = TourAlerts.choices
        }
        #endif
        say()
    }

    /// Whether the switch is there.
    static var isThere: Bool {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return TourAlerts.stage != nil
        }
        #endif
        return ThisApp.hasAlerts
    }

    /// Whether this launch asks iOS and the server anything.
    private static var isReal: Bool {
        #if DEBUG
        return TourPlan.ofThisLaunch == nil && ThisApp.hasAlerts
        #else
        return ThisApp.hasAlerts
        #endif
    }

    // What the person does.

    /// The answer to the age, after a tap on "Turn on alerts". It may come once more, as too young, where iOS said so late: what
    /// was turned on since goes off again.
    func turnOn(_ age: AgeAnswer) {
        guard AlertsDesk.isReal, age != AgeAnswer.unknown else {
            return
        }
        hasAsked = true
        guard age == AgeAnswer.old else {
            if book.isOn {
                stop()
            }
            say()
            return
        }
        guard !isAsking else {
            return
        }
        isAsking = true
        say()
        Task {
            await askAll()
            isAsking = false
            keep()
        }
    }

    func turnOff() {
        guard AlertsDesk.isReal else {
            return
        }
        hasAsked = false
        book.putOff()
        stop()
    }

    private func stop() {
        book.turnOff()
        PhoneNotices.unregister()
        keep()
        send()
    }

    /// "Not now", on My School.
    func putOff() {
        book.putOff()
        keep()
    }

    /// One choice: shown at once, and sent once a person has made the last of a few.
    func choose(_ change: (inout AlertChoices) -> Void) {
        var next = choices
        change(&next)
        guard next != choices else {
            return
        }
        choices = next
        guard AlertsDesk.isReal else {
            return
        }
        next.keep(in: store)
        StormCards.set(isOn: book.isOn && next.storm)
        soon?.cancel()
        soon = Task {
            try? await Task.sleep(for: Duration.seconds(1))
            if !Task.isCancelled {
                send()
            }
        }
    }

    // What the app tells it.

    /// The app starts, also where Apple started it for a storm card.
    func wake() {
        guard AlertsDesk.isReal else {
            return
        }
        PhoneNotices.name()
        StormCards.set(isOn: book.isOn && choices.storm)
        StormCards.watch { [weak self] in
            self?.hearStart()
        }
        if book.isOn {
            // Apple may have given this phone another address since.
            PhoneNotices.register()
        }
    }

    /// The saved schools, home first.
    func see(_ chosen: ChosenSchools) {
        let next: [AlertSchool] = chosen.alertSchools
        guard next != schools else {
            return
        }
        schools = next
        send()
    }

    func front(_ inFront: Bool) {
        guard AlertsDesk.isReal, inFront != isFront else {
            return
        }
        isFront = inFront
        guard inFront else {
            if soon != nil {
                send()
            }
            return
        }
        Task {
            isAllowed = await PhoneNotices.isAllowed()
            hearStart()
        }
    }

    // What iOS tells it.

    func hear(address: Data?) {
        guard let bytes = address else {
            hasNoAddress = true
            return
        }
        book.hear(address: bytes)
        keep()
        if !isAsking {
            send()
        }
    }

    func cameIn() {
        arrived += 1
    }

    func open(_ school: HomeSchool) {
        tapped = school
    }

    /// The root view has opened it.
    func opened() {
        if tapped != nil {
            tapped = nil
        }
    }

    private func hearStart() {
        book.hear(start: StormCards.start)
        keep()
        if !isAsking {
            send()
        }
    }

    // Asking and sending.

    private func askAll() async {
        let allowed: Bool = await PhoneNotices.ask()
        isAllowed = allowed
        // Found too young while iOS asked: no.
        guard allowed, Ages.answer == AgeAnswer.old else {
            return
        }
        book.turnOn()
        book.hear(start: StormCards.start)
        hasNoAddress = false
        PhoneNotices.register()
        // Apple's address comes in a moment, or with no network never.
        for _ in 0..<60 where book.isOn && !book.hasAddress && !hasNoAddress {
            try? await Task.sleep(for: Duration.milliseconds(250))
        }
        await sendAll()
        while isSending {
            try? await Task.sleep(for: Duration.milliseconds(100))
        }
        if book.isNew {
            book.giveUp()
        }
        if !book.isOn {
            PhoneNotices.unregister()
        }
    }

    private func send() {
        guard AlertsDesk.isReal else {
            return
        }
        soon?.cancel()
        soon = nil
        Task {
            await sendAll()
        }
    }

    /// One call at a time, until there is none left to make or one was not taken.
    private func sendAll() async {
        guard !isSending else {
            sendsAgain = true
            return
        }
        isSending = true
        repeat {
            sendsAgain = false
            // Forget, make anew, change: never more than these in one go.
            for _ in 0..<4 {
                guard let there = schools, let call = book.next(at: DeviceClock.wall(), key: PhoneKey.phone.read(), schools: there, choices: choices, service: AlertsDesk.service) else {
                    break
                }
                await send(call)
                if book.hasFailed || book.owes {
                    break
                }
            }
        } while sendsAgain
        isSending = false
        keep()
    }

    private func send(_ call: ServerCall) async {
        let answer: PhoneBook.Reply = await AlertsDesk.reply(to: call)
        switch book.hear(answer, to: call, at: DeviceClock.wall()) {
        case .stays:
            break
        case .goes:
            PhoneKey.phone.forget()
        case .isNow(let key):
            if !PhoneKey.phone.keep(key) {
                // Nobody could turn it off again, so it is not turned on.
                book.giveUp()
                if let gone = PhoneBook.gone(key: key) {
                    _ = await ServerFetcher.shared.send(gone)
                }
            }
        }
        keep()
    }

    private static func reply(to call: ServerCall) async -> PhoneBook.Reply {
        switch await ServerFetcher.shared.send(call) {
        case .ok(let answer):
            return PhoneBook.Reply.done(answer)
        case .refused(let status, let why):
            return PhoneBook.Reply.refused(status, ServerRefusal(Data(why.utf8)))
        case .unreachable:
            return PhoneBook.Reply.silent
        }
    }

    /// Which of Apple's services gives this build its address (project-alerts.yml, SNOWLIGHT_PUSH).
    private static var service: PhoneBook.Service {
        #if DEBUG
        return PhoneBook.Service.sandbox
        #else
        return PhoneBook.Service.production
        #endif
    }

    private func keep() {
        if AlertsDesk.isReal {
            book.keep(in: store)
            StormCards.set(isOn: book.isOn && choices.storm)
        }
        say()
    }

    private func say() {
        var stage = AlertsModel.Stage(book, isAsking: isAsking, isAllowed: isAllowed, asked: hasAsked, age: Ages.answer)
        #if DEBUG
        if let shown = TourAlerts.stage {
            stage = shown
        }
        #endif
        let next = AlertsModel(stage, book: book)
        if next != model {
            model = next
        }
        // Somebody too young hears so once, where they tapped, and is offered nothing after that.
        let offers: Bool = AlertsDesk.isThere && stage != AlertsModel.Stage.on && !book.isPutOff && (stage != AlertsModel.Stage.young || hasAsked)
        if offers != isOffered {
            isOffered = offers
        }
    }
}
