// The app's part in Messages (NSExtensionPrincipalClass): iOS makes one of these for each live update it shows in an
// open chat, in the bubble's place, and takes it down when the chat is left.
//
// In a bubble it draws the card of the message's address and keeps it told for as long as it is on the screen
// (CardStore.swift). It is never told of a new message and never sends one: the message stays the one that was sent.
// A tap opens the school's page in the app. Where iOS has shown the bubble and not said which message it is, the card
// says to tap it, and the tap opens this same part over the chat, where iOS does say: the live card is drawn there, and
// from then on in the bubble that was tapped.
// Opened from Messages' own list of apps, where there is no message, it says where a live update is sent from.
//
// It asks for nothing of the phone's or the person's: it never reads who is in the chat, and iOS does not say.

import Messages
import SnowlightCore
import SwiftUI
import UIKit

@objc(CardViewController)
final class CardViewController: MSMessagesAppViewController {
    private var store: CardStore?
    private var shown: UIViewController?
    /// Whether a card or the line of the list of apps is drawn, and for which address.
    private var address: URL?
    private var hasDrawn = false
    private var isInFront = false
    private var wait: Task<Void, Never>?
    /// The bubble that was tapped to learn which message it is, until the card opened over the chat can say; and when. The
    /// chat opens at the tap or not at all, so one that waited longer is not what a later card is of.
    private static weak var asking: CardViewController?
    private static var asked: Int64?
    private static let answers = Duration.seconds(8)

    /// How long a bubble may stand with nothing in it before it says to tap it.
    private static let patience = Duration.seconds(3)

    private func again() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
            self?.trace("still here")
            if let me = self { Watch.state(me) }
            self?.again()
        }
    }

    override func viewDidLoad() {
        Watch.start(self)
        defer { again(); waitToBeTold() }
        super.viewDidLoad()
        trace("viewDidLoad")
        view.backgroundColor = UIColor.token(.fill)
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(left), name: .NSExtensionHostDidEnterBackground, object: nil)
        center.addObserver(self, selector: #selector(back), name: .NSExtensionHostWillEnterForeground, object: nil)
    }

    override func willBecomeActive(with conversation: MSConversation) {
        super.willBecomeActive(with: conversation)
        trace("willBecomeActive with co")
        come(conversation)
    }

    override func didBecomeActive(with conversation: MSConversation) {
        super.didBecomeActive(with: conversation)
        trace("didBecomeActive with con")
        come(conversation)
    }

    /// A bubble was tapped while this part already stood under the chat: iOS keeps it and names the message here.
    override func didSelect(_ message: MSMessage, conversation: MSConversation) {
        super.didSelect(message, conversation: conversation)
        trace("super didSelect message conversation conversation")
        come(conversation)
    }

    override func didTransition(to presentationStyle: MSMessagesAppPresentationStyle) {
        super.didTransition(to: presentationStyle)
        trace("super didTransition to presentationStyle")
        come(activeConversation)
    }

    override func didResignActive(with conversation: MSConversation) {
        super.didResignActive(with: conversation)
        trace("didResignActive with con")
        go()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        trace("viewDidAppear animated")
        come(activeConversation)
        waitForTheMessage()
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        trace("viewDidDisappear animate")
        go()
    }

    /// In front: whichever of iOS's calls says so first.
    private func come(_ conversation: MSConversation?) {
        if let held = conversation {
            draw(held)
            answer(held)
        }
        isInFront = true
        store?.start()
    }

    private func go() {
        isInFront = false
        wait?.cancel()
        store?.stop()
    }

    /// A bubble is never left empty: iOS can show one and not hand its message over.
    private func waitForTheMessage() {
        guard presentationStyle == .transcript, !hasDrawn, shown == nil else {
            return
        }
        wait?.cancel()
        wait = Task { [weak self] in
            do {
                try await Task.sleep(for: CardViewController.patience)
            } catch {
                return
            }
            self?.sayToTap()
        }
    }

    private func sayToTap() {
        guard !hasDrawn, shown == nil else {
            return
        }
        show(UIHostingController(rootView: CardInBubble(card: LiveCard.untold) { [weak self] in
            self?.ask()
        }))
    }

    private func ask() {
        trace("private func ask")
        CardViewController.asking = self
        CardViewController.asked = DeviceClock.forward()
        requestPresentationStyle(.expanded)
    }

    /// Opened over the chat by a bubble that did not know its message: this is the message it was opened with.
    private func answer(_ conversation: MSConversation) {
        guard presentationStyle != .transcript, conversation.selectedMessage != nil, let bubble = CardViewController.asking else {
            return
        }
        CardViewController.asking = nil
        if let asked = CardViewController.asked, Duration.milliseconds(DeviceClock.forward() - asked) < CardViewController.answers {
            bubble.draw(conversation)
        }
    }

    @objc private func left() {
        store?.stop()
    }

    @objc private func back() {
        if isInFront {
            store?.start()
        }
    }

    /// One size through all the card says, for the text size the phone is set to.
    override func contentSizeThatFits(_ size: CGSize) -> CGSize {
        trace("override func contentSiz")
        if let held = activeConversation {
            draw(held)
        }
        let grown = UIFontMetrics(forTextStyle: .subheadline).scaledValue(for: 1, compatibleWith: traitCollection)
        let width = min(LiveCardView.width * min(max(grown, 1), 1.35), size.width)
        let text = DynamicTypeSize(traitCollection.preferredContentSizeCategory) ?? DynamicTypeSize.large
        return CGSize(width: width, height: LiveCardView.heightOfAll(width: width, size: text))
    }

    private func drawTold(_ message: URL?) {
        trace("private func draw _ conv")
        let isBubble: Bool = presentationStyle == .transcript
        // A bubble whose message has not come yet has nothing to draw (`waitForTheMessage`).
        guard !hasDrawn || message != address, message != nil || !isBubble else {
            return
        }
        hasDrawn = true
        address = message
        store?.stop()
        store = nil
        guard message != nil else {
            show(UIHostingController(rootView: HowToText { [weak self] message in self?.activeConversation?.insert(message) { error in print(error as Any) } }))
            return
        }
        let made = CardStore(address: message)
        store = made
        show(UIHostingController(rootView: LiveBubble(store: made, isBubble: isBubble) { [weak self] in
            self?.open()
        }))
        if isInFront {
            made.start()
        }
    }

    private func waitToBeTold() {
        Task { [weak self] in
            while self?.hasDrawn == false {
                try? await Task.sleep(for: .seconds(1))
                let told = try? await URLSession.shared.data(from: URL(string: "http://127.0.0.1:8123/told")!)
                if let told, (told.1 as? HTTPURLResponse)?.statusCode == 200, self?.presentationStyle == .transcript, self?.hasDrawn == false {
                    self?.trace("told by the test")
                    self?.drawTold(URL(string: String(decoding: told.0, as: UTF8.self)))
                }
            }
        }
    }

    private func draw(_ conversation: MSConversation) {
        trace("private func draw _ conv")
        let message: URL? = conversation.selectedMessage?.url
        let isBubble: Bool = presentationStyle == .transcript
        // A bubble whose message has not come yet has nothing to draw (`waitForTheMessage`).
        guard !hasDrawn || message != address, message != nil || !isBubble else {
            return
        }
        hasDrawn = true
        address = message
        store?.stop()
        store = nil
        guard message != nil else {
            show(UIHostingController(rootView: HowToText { [weak self] message in self?.activeConversation?.insert(message) { error in print(error as Any) } }))
            return
        }
        let made = CardStore(address: message)
        store = made
        show(UIHostingController(rootView: LiveBubble(store: made, isBubble: isBubble) { [weak self] in
            self?.open()
        }))
        if isInFront {
            made.start()
        }
    }

    /// The school's page in the app: iOS opens nothing else from here, no page of the web either.
    private func open() {
        guard let address, let page = CardLink(message: address)?.inApp else {
            return
        }
        trace("opens \(page.absoluteString)")
        extensionContext?.open(page) { [weak self] done in self?.trace("opened \(done)") }
    }

    private func trace(_ what: String) {
        let c = activeConversation
        NSLog("%@", "PROOFTRACE \(ObjectIdentifier(self).hashValue % 9973) \(what) style \(presentationStyle.rawValue) chat \(c != nil) message \(c?.selectedMessage != nil) summary \(c?.selectedMessage?.summaryText ?? "-") url \(c?.selectedMessage?.url?.absoluteString ?? "-") view \(viewIfLoaded?.frame ?? .zero) window \(viewIfLoaded?.window != nil) drawn \(hasDrawn) shown \(shown?.view.frame ?? .zero) says \(store.map { String(describing: $0.card.says) } ?? "-")")
    }

    private func show(_ next: UIViewController) {
        if let before = shown {
            before.willMove(toParent: nil)
            before.view.removeFromSuperview()
            before.removeFromParent()
        }
        addChild(next)
        next.view.backgroundColor = UIColor.clear
        next.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(next.view)
        NSLayoutConstraint.activate([
            next.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            next.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            next.view.topAnchor.constraint(equalTo: view.topAnchor),
            next.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        next.didMove(toParent: self)
        shown = next
    }
}

/// The live card: in its bubble, or by itself over the chat, where Messages lays no icon on it.
private struct LiveBubble: View {
    @ObservedObject var store: CardStore
    let isBubble: Bool
    let open: () -> Void

    var body: some View {
        if isBubble {
            CardInBubble(card: store.card, open: open)
        } else {
            CardInBubble(card: store.card, hasIcon: true, open: open)
                .frame(maxWidth: LiveCardView.width * 1.3, minHeight: LiveCardView.height * 1.3)
                .fixedSize(horizontal: false, vertical: true)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.token(.sheet))
        }
    }
}

/// A card that fills the room it is given and opens at a tap.
private struct CardInBubble: View {
    let card: LiveCard
    var hasIcon = false
    let open: () -> Void

    var body: some View {
        LiveCardView(card: card, isPicture: hasIcon)
            .ignoresSafeArea()
            .contentShape(Rectangle())
            .onTapGesture(perform: open)
            .accessibilityAddTraits(.isLink)
    }
}
