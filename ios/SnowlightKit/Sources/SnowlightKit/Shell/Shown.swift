// The one place that turns a ShownText into drawn text.
//
// Every string the app draws, says or shares goes through one of the things in this file. It is the
// only file in SnowlightKit or the app that makes a text view, and the only one that
// reads a ShownText's characters, so no other view can draw words of its own or hand
// characters to a control that takes a plain string: controls are given the text view
// below, or a label built from ShownLabel, and a UIKit view is given its VoiceOver label
// by a function (the map view's, M3 2.4). One more says one aloud (sayAloud), two hand one to the
// system's share sheet (ShareSheetButton, and ShareCardButton and SharePictureButton with a picture), one gives the app's one notice its words (Shell/ThisInstall.swift), one gives a live
// update's message the words under its picture (Text/CardMessage.swift), and one lists the saved schools in the
// Home Screen widget's editor.

import LinkPresentation
import Messages
import SnowlightCore
import SwiftUI
import UIKit
import UserNotifications

/// Draws one `ShownText`.
struct ShownLabel: View {
    private let shown: ShownText

    init(_ text: ShownText) {
        shown = text
    }

    var body: some View {
        shown.text
    }
}

extension ShownText {
    /// For the system calls that want a text view: a search prompt, a navigation title,
    /// a tab's label, an accessibility label, value or hint.
    var text: Text {
        Text(verbatim: drawnString)
    }
}

extension ShownText {
    /// How wide one line of it is, for the one view that sets its words by their width (ios/Widget/HomeViews.swift).
    func width(in font: UIFont, tracking: CGFloat) -> CGFloat {
        NSAttributedString(string: drawnString, attributes: [.font: font, .kern: tracking]).size().width
    }

    /// Takes one line of it out of the drawing under way, by that drawing's own blend mode, with its baseline there: words cut
    /// out of the snow, on a tinted Home Screen (ios/Widget/HillViews.swift).
    func cut(_ font: UIFont, tracking: CGFloat, at start: CGPoint) {
        NSAttributedString(string: drawnString, attributes: [.font: font, .kern: tracking]).draw(at: CGPoint(x: start.x, y: start.y - font.ascender))
    }

    /// For the system's own editor of a widget, which draws a list of schools by itself and keeps the line chosen
    /// (ios/Widget/HomeWidget.swift).
    var choice: String {
        drawnString
    }
}

extension View {
    /// What VoiceOver says after an element's name, where there is something to say.
    @ViewBuilder func spokenValue(_ words: ShownText?) -> some View {
        if let words {
            accessibilityValue(words.text)
        } else {
            self
        }
    }
}

/// Draws a school's name as one text, stronger where it matched what was typed (Pick,
/// Search): approved draft 3 draws the matched letters at weight 600 and the rest at 400.
struct NameLabel: View {
    private let runs: [NameRun]

    init(_ runs: [NameRun]) {
        self.runs = runs
    }

    var body: some View {
        line
    }

    private var line: Text? {
        var drawn: Text?
        for run in runs {
            let piece: Text = run.text.text.fontWeight(run.strong ? Font.Weight.semibold : Font.Weight.regular)
            if let before = drawn {
                drawn = before + piece
            } else {
                drawn = piece
            }
        }
        return drawn
    }
}

/// What the app hands to the system's share sheet, made whole by SnowlightCore: a school's message and link
/// (`SchoolShare`), or a pick of the Call it game with no link and no title (`PickShare`).
protocol SharedWords {
    var title: ShownText? { get }
    var text: ShownText { get }
}

extension SchoolShare: SharedWords {}

/// The invitation to a group of friends: one sentence and its link.
extension FriendInvite: SharedWords {
    var title: ShownText? { nil }
}

extension PickShare: SharedWords {
    var title: ShownText? { nil }
}

/// How easily a school closes: the site's own message and the link to the school.
extension HabitShare: SharedWords {}

/// A button that opens the system's share sheet over one of those, one plain text: whatever app a person
/// picks gets all of it, and the sheet asks no network for a picture of a link. The app sends nothing itself,
/// and hears nothing of what was picked.
struct ShareSheetButton<Label: View>: View {
    private let share: any SharedWords
    private let label: Label

    init(_ share: any SharedWords, @ViewBuilder label: () -> Label) {
        self.share = share
        self.label = label()
    }

    var body: some View {
        ShareLink(item: share.text.drawnString, subject: share.title?.text) {
            label
        }
    }
}

// The card of a school's page ------------------------------------------------------------

extension ShownText {
    /// What one line of it measures in a font: its advance, and how far its ink reaches from its origin to each side.
    func box(in font: UIFont) -> CardFaceBox {
        let line: CTLine = CTLineCreateWithAttributedString(NSAttributedString(string: drawnString, attributes: [.font: font]))
        let advance: Double = CTLineGetTypographicBounds(line, nil, nil, nil)
        let ink: CGRect = CTLineGetBoundsWithOptions(line, CTLineBoundsOptions.useGlyphPathBounds)
        guard !ink.isNull, ink.width > 0 else {
            return CardFaceBox(advance: advance, left: 0, right: advance)
        }
        return CardFaceBox(advance: advance, left: -Double(ink.minX), right: Double(ink.maxX))
    }

    /// Draws one line of it into the drawing under way, its baseline there.
    func draw(_ font: UIFont, _ color: UIColor, at start: CGPoint) {
        NSAttributedString(string: drawnString, attributes: [.font: font, .foregroundColor: color]).draw(at: CGPoint(x: start.x, y: start.y - font.ascender))
    }
}

/// Draws a school's card in a shape; nil where it has none.
typealias ShareDrawing = @MainActor (SchoolShare, ShareShape) -> UIImage?

/// A button that opens the system's share sheet over a school's card: its picture, made here and now (Share/CardPicture.swift),
/// then today's message with its link. Every app gets the post's shape but those that take a story (`StoryApps`). Where the
/// page says nothing of the school's day there is no picture, and the link goes alone. The page hands it the drawing, since
/// the widgets and the live card are built with this file too, and draw no share card.
struct ShareCardButton<Label: View>: View {
    private let share: SchoolShare
    private let drawing: ShareDrawing
    private let label: Label
    @State private var spot = ShareSpot()

    init(_ share: SchoolShare, drawing: @escaping ShareDrawing, @ViewBuilder label: () -> Label) {
        self.share = share
        self.drawing = drawing
        self.label = label()
    }

    var body: some View {
        if share.hasCard {
            Button {
                spot.open(share, drawing)
            } label: {
                label
            }
            .accessibilityLabel(SchoolShare.button.text)
            .background {
                // Named before it, and hidden: a name given to both was read twice.
                ShareSpotView(spot: spot)
                    .accessibilityHidden(true)
            }
        } else {
            ShareSheetButton(share) {
                label
            }
            .accessibilityLabel(SchoolShare.button.text)
        }
    }
}

/// A button that opens the same sheet over the one picture it is for (MySchool/HabitCard.swift), whatever app is picked. The picture
/// may still be drawn as it is tapped: then the sheet opens as soon as it is there, once.
struct SharePictureButton<Label: View>: View {
    private let share: HabitShare
    private let picture: () async -> UIImage
    private let label: Label
    @State private var spot = ShareSpot()
    @State private var isWaiting = false

    init(_ share: HabitShare, picture: @escaping () async -> UIImage, @ViewBuilder label: () -> Label) {
        self.share = share
        self.picture = picture
        self.label = label()
    }

    var body: some View {
        Button {
            guard !isWaiting else {
                return
            }
            isWaiting = true
            Task { @MainActor in
                let made: UIImage = await picture()
                isWaiting = false
                spot.open(share, post: made, story: made)
            }
        } label: {
            label
        }
        .background {
            ShareSpotView(spot: spot)
                .accessibilityHidden(true)
        }
    }
}

/// Where a share button stands: the sheet opens from there, in a bubble on an iPad.
@MainActor private final class ShareSpot {
    let view = UIView()

    /// Both shapes are drawn at the tap: what iOS asks for later may be asked from anywhere.
    func open(_ share: SchoolShare, _ drawing: ShareDrawing) {
        if let post = drawing(share, ShareShape.post) {
            open(share, post: post, story: drawing(share, ShareShape.story) ?? post)
        }
    }

    /// The system's share sheet over a picture, in the shape an app that takes a story gets and in every other's, and its message.
    func open(_ share: any SharedWords, post: UIImage, story: UIImage) {
        guard var top = view.window?.rootViewController else {
            return
        }
        while let next = top.presentedViewController, !next.isBeingDismissed {
            top = next
        }
        let sheet = UIActivityViewController(activityItems: [SharedCard(share: share, post: post, story: story), share.text.drawnString], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = view.bounds
        top.present(sheet, animated: true)
    }
}

private struct ShareSpotView: UIViewRepresentable {
    let spot: ShareSpot

    func makeUIView(context: Context) -> UIView {
        spot.view.isUserInteractionEnabled = false
        return spot.view
    }

    func updateUIView(_ view: UIView, context: Context) {}
}

/// A picture as the share sheet asks for it: the post to show and to hand over, the story to an app that takes one, and
/// the school's name over the sheet and as a mail's subject. It asks no network for anything.
private final class SharedCard: NSObject, UIActivityItemSource {
    private let share: any SharedWords
    private let post: UIImage
    private let story: UIImage

    init(share: any SharedWords, post: UIImage, story: UIImage) {
        self.share = share
        self.post = post
        self.story = story
    }

    func activityViewControllerPlaceholderItem(_ sheet: UIActivityViewController) -> Any {
        post
    }

    func activityViewController(_ sheet: UIActivityViewController, itemForActivityType activity: UIActivity.ActivityType?) -> Any? {
        StoryApps.has(activity) ? story : post
    }

    func activityViewController(_ sheet: UIActivityViewController, subjectForActivityType activity: UIActivity.ActivityType?) -> String {
        share.title.map { $0.drawnString } ?? share.text.drawnString
    }

    func activityViewControllerLinkMetadata(_ sheet: UIActivityViewController) -> LPLinkMetadata? {
        let shown = LPLinkMetadata()
        shown.title = share.title?.drawnString
        shown.imageProvider = NSItemProvider(object: post)
        return shown
    }
}

/// Has VoiceOver say a `ShownText`'s characters, where it is on: the words of a card that has just
/// had them (Map/MapCardView.swift), and that the phone keeps its place to itself, at each tap that asks
/// for it (Pick/SchoolSearch.swift). Without VoiceOver it does nothing.
@MainActor func sayAloud(_ text: ShownText) {
    UIAccessibility.post(notification: UIAccessibility.Notification.announcement, argument: text.drawnString)
}

/// Sets a UIKit view's VoiceOver label from a `ShownText`'s characters: the map view's,
/// from its screen model's label (Map/MapHost.swift). It takes any view, so this file names
/// no type of the map engine.
func giveVoiceOverLabel(to view: UIView, from text: ShownText) {
    view.accessibilityLabel = text.drawnString
}

/// Gives a notice of the phone's own a `ShownText`'s characters: the one that says this copy of the app
/// stops opening tomorrow (Shell/ThisInstall.swift). iOS writes the app's name over it.
func giveNoticeWords(to content: UNMutableNotificationContent, from text: ShownText) {
    content.body = text.drawnString
}

/// What iOS writes on a Lock Screen that hides what alerts say (Alerts/PhoneNotices.swift).
func giveNoticeName(_ text: ShownText) -> String {
    text.drawnString
}

/// Gives a live update's message the words of a `LiveText`: under the picture, the school with what is true of the day,
/// then when it was so and where the latest is; in the list of chats, the same; and for VoiceOver, the card's own line.
func giveCardWords(to message: MSMessage, _ layout: MSMessageTemplateLayout, from text: LiveText) {
    layout.caption = text.line.drawnString
    layout.subcaption = text.latest.drawnString
    message.summaryText = text.summary.drawnString
    message.accessibilityLabel = text.card.spoken.drawnString
}
