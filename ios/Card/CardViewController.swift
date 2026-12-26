// The app's part in Messages (NSExtensionPrincipalClass): iOS makes one of these for each live update it shows in an
// open chat, in the bubble's place, and takes it down when the chat is left.
//
// In a bubble it draws the card of the message's address and keeps it told for as long as it is on the screen
// (CardStore.swift). It is never told of a new message and never sends one: the message stays the one that was sent.
// A tap opens the school's page in the app. Until iOS says which message a bubble is, the card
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
    /// Whether a message's card is drawn, and for which address.
    private var address: URL?
    private var hasDrawn = false
    /// Whether what is drawn is drawn for a bubble; nil until anything is.
    private var isOfBubble: Bool?
    private var isInFront = false
    /// After a tap, the wait for the app to come.
    private var leaving: Task<Void, Never>?
    /// The bubble that was tapped to learn which message it is, until the card opened over the chat can say; and when. The
    /// chat opens at the tap or not at all, so one that waited longer is not what a later card is of.
    private static weak var asking: CardViewController?
    private static var asked: Int64?
    private static let answers = Duration.seconds(8)

    /// How long after a tap the app may take to come before the card is opened over the chat instead.
    private static let patience = Duration.seconds(2)

    override func viewDidLoad() {
        super.viewDidLoad()
        // The night the card stands in before it is told anything.
        view.backgroundColor = UIColor.fixed(HillInk.of(Night.Light.plain).sky[0])
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(left), name: .NSExtensionHostDidEnterBackground, object: nil)
        center.addObserver(self, selector: #selector(back), name: .NSExtensionHostWillEnterForeground, object: nil)
        sayFirst()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        sayFirst()
    }

    /// Before anything is laid out, whatever iOS has called by then, and again where it says only now that this is a bubble.
    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        sayFirst()
    }

    override func willBecomeActive(with conversation: MSConversation) {
        super.willBecomeActive(with: conversation)
        come(conversation)
    }

    override func didBecomeActive(with conversation: MSConversation) {
        super.didBecomeActive(with: conversation)
        come(conversation)
    }

    /// A bubble was tapped while this part already stood under the chat: iOS keeps it and names the message here.
    override func didSelect(_ message: MSMessage, conversation: MSConversation) {
        super.didSelect(message, conversation: conversation)
        come(conversation)
    }

    override func didTransition(to presentationStyle: MSMessagesAppPresentationStyle) {
        super.didTransition(to: presentationStyle)
        come(activeConversation)
    }

    override func didResignActive(with conversation: MSConversation) {
        super.didResignActive(with: conversation)
        go()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        come(activeConversation)
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        go()
    }

    /// In front: whichever of iOS's calls says so first.
    private func come(_ conversation: MSConversation?) {
        if let held = conversation {
            draw(held)
            answer(held)
        }
        sayFirst()
        isInFront = true
        store?.start()
    }

    private func go() {
        isInFront = false
        leaving?.cancel()
        store?.stop()
    }

    /// This part is never empty, not for a moment: iOS can show a bubble and never hand its message over, on the sender's
    /// phone and on the receiver's. The card takes the place of these words as soon as iOS does. Where iOS says late that this is a
    /// bubble, its words take the place of those of the list of apps.
    private func sayFirst() {
        // Loading the view says the first words by itself (viewDidLoad): only one of the two may.
        loadViewIfNeeded()
        let isBubble: Bool = presentationStyle == .transcript
        guard !hasDrawn, isBubble != isOfBubble else {
            return
        }
        isOfBubble = isBubble
        guard isBubble else {
            show(UIHostingController(rootView: HowToText()))
            return
        }
        show(UIHostingController(rootView: CardInBubble(card: LiveCard.untold) { [weak self] in
            self?.ask()
        }))
    }

    private func ask() {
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
        leaving?.cancel()
        store?.stop()
    }

    @objc private func back() {
        if isInFront {
            store?.start()
        }
    }

    /// One size through all the card says, for the text size the phone is set to.
    override func contentSizeThatFits(_ size: CGSize) -> CGSize {
        if let held = activeConversation {
            draw(held)
        }
        sayFirst()
        // iOS rounds what it gives, so it is asked for a hundred times as much.
        let grown: CGFloat = UIFontMetrics(forTextStyle: .subheadline).scaledValue(for: 100, compatibleWith: traitCollection) / 100
        return LiveCardView.size(in: size.width, grown: grown)
    }

    private func draw(_ conversation: MSConversation) {
        let message: URL? = conversation.selectedMessage?.url
        let isBubble: Bool = presentationStyle == .transcript
        guard isBubble || conversation.selectedMessage != nil else {
            // Messages' own list of apps: no card, and the words that say where one is sent from.
            if hasDrawn {
                forget()
            }
            sayFirst()
            return
        }
        // A bubble whose message has not come, or came with no address, keeps what it says: a card, or the words that say to
        // tap it. Over the chat such a message is one this copy of the app cannot read, and its card says so.
        guard message != nil || !isBubble else {
            return
        }
        guard !hasDrawn || message != address || isBubble != isOfBubble else {
            return
        }
        forget()
        hasDrawn = true
        isOfBubble = isBubble
        address = message
        let made = CardStore(address: message)
        store = made
        show(UIHostingController(rootView: LiveBubble(store: made, isBubble: isBubble) { [weak self] in
            self?.open()
        }))
        if isInFront {
            made.start()
        }
    }

    /// The card there was is over; what it drew stands until the next takes its place.
    private func forget() {
        store?.stop()
        store = nil
        address = nil
        hasDrawn = false
        isOfBubble = nil
    }

    /// The school's page in the app: iOS opens nothing else from here, no page of the web either. A tap in the bubble
    /// that iOS leaves without an answer opens the card over the chat, so a tap always does something.
    private func open() {
        guard let address, let page = CardLink(message: address)?.inApp else {
            return
        }
        extensionContext?.open(page) { @Sendable [weak self] isOpen in
            Task { @MainActor in
                if isOpen {
                    self?.leaving?.cancel()
                }
            }
        }
        guard presentationStyle == .transcript else {
            return
        }
        leaving?.cancel()
        leaving = Task { [weak self] in
            do {
                try await Task.sleep(for: CardViewController.patience)
            } catch {
                return
            }
            self?.ask()
        }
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

    /// The phone's own text size, as `LiveCardView` has it.
    @ScaledMetric(relativeTo: .subheadline) var setting: CGFloat = 100

    var body: some View {
        if isBubble {
            CardInBubble(card: store.card, open: open)
        } else {
            GeometryReader { room in
                let own: CGSize = LiveCardView.size(in: min(room.size.width - 48, CGFloat(CardPlan.usualWidth * CardPlan.broadest)), grown: max(CGFloat(CardPlan.broadest), setting / 100))
                CardInBubble(card: store.card, hasIcon: true, open: open)
                    .frame(width: own.width, height: min(own.height, max(room.size.height - 48, 0)))
                    .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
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

/// What stands in Messages' own list of apps.
private struct HowToText: View {
    var body: some View {
        VStack(spacing: 12) {
            GlyphName.appIcon.decorative
                .resizable()
                .frame(width: 48, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
            ShownLabel(LiveTextHelp.line)
                .font(.system(.body))
                .foregroundStyle(Color.token(.ink))
                .multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.token(.sheet))
    }
}
