// My School: the school's panel over the map, as approved draft 3 draws "My School, closed"
// (design/app/premium/d3t/myschool-closed-light.html and its details form), band for band.
// Each length is a band of SnowlightCore's Bands.swift, each color a token or a line of its
// Shadows.swift, each word a ShownText of the screen's model (MySchoolModel). What stands beside the big
// word, in the next day's card, under the season's counts and under them all is the Closed screen's renders'
// (Dec 25, 2026), each with a true value the app's own files hold, or not drawn at all. Left out are the
// crests and the snowfall (M1 section 3).
//
// The map behind the panel is the one map view made for it (Map/MapHost.swift), at the school's own streets and
// nothing further, until the panel is let down to one row: by a hand on the map, a tap on it, or one on the card of the
// schools around (Panel/PanelStand.swift). Then it is the whole map: there is no other page of a school's map.
//
// The screen is laid out from the room the window gives and nothing about the device
// (README rule 10). From that room, the kept Outside screen choice and the width class,
// SnowlightCore's PanelPlace gives the panel's rest, the marker's place, the margins, the
// grabber and the callout's limits (M1 2.0), and Panel/PanelStage.swift draws the panel there
// over the map: at the window's foot under the tab bar, or, on a window wide enough for it (the
// open iPhone Duo on its side), floating at the left. The places are from the window's top
// leading corner, so the screen lays itself out over the whole window (Panel/WindowRoom.swift).
//
// The chance's Why page, of a chance that leads and of one in its card, opens over the whole screen, and on the wide window inside the panel; a
// fold while it is open moves it from the one to the other. It closes by itself where the day has
// no why any more.
//
// The model is the live school's (Net/LiveSchool.swift), or on a launch of the debug tour the
// fixture's (Shell/RootView.swift).
//
// What the panel holds is MySchool/SchoolDay.swift, which any school's own page stands on too. What
// it draws is what leads (route-to-phone LR-5): a posted status (M1's drawing of a closing;
// from route step 9 a delay, remote learning and an early dismissal, sheet D's D2, each under a
// marker and a chip in its own color, lead R39), the line that nothing is posted (step 9, D3:
// MySchool/NothingBlock.swift), the other of today and tomorrow where only it is posted (step 12,
// D4d: MySchool/OtherDayBlock.swift), or the chance (route step 6, sheet D's D1 and D1b: ChanceBlock, under the chance's own marker and
// chip, with no season card, as the approved chance page draws none, R27 Q2 (b): the model
// hands none there). The other days stand in cards under what leads, a posted one before a chance
// (step 12, D1c, D4a and D4b), or as lines under the name where the chance leads (D4c:
// MySchool/DayCards.swift). From route
// step 8 it also draws the first read on its way and the line that says the data cannot be
// reached (sheet D's D5: MySchool/FirstRead.swift; the name only where its record is had, no marker, no
// callout, at the status page's rest), and the update line at the foot of the panel, where D6 draws it, on
// every page that draws the school but the chance's, where it stands under the chance (ChanceBlock). A held lead (a day nothing can be said of) is D3's page
// without its line and its day: the school's name, its season card and the update line, so the
// tab is never empty.

import SnowlightCore
import SwiftUI

struct MySchoolScreen: View {
    let model: MySchoolModel
    /// The plain tab, shown in a window the panel has no place in.
    let plain: PlainScreenModel
    /// The schools around this one, from the map's own lights (SnowlightCore's Screens/Nearby.swift); nil where
    /// there are none, and until the lights are there.
    let nearby: Nearby?
    /// What it has over the map besides its page.
    let one: OneScreen
    @ObservedObject var days: SchoolDays
    /// The lines over the school, none on most days: when this copy of the app stops opening, in its last two
    /// days (Shell/ThisInstall.swift), and the names of the saved schools this one is shown in place of, which
    /// the site's directory no longer has (SnowlightCore's ChosenSchools).
    var lost: [ShownText] = []
    /// The line that names the school taken off a full list for this one, just made the home school
    /// (Shell/SchoolStore.swift); nil at any other time.
    var takenOff: ShownText? = nil

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// How far the page is scrolled, and its Why page, kept over a fold.
    @State private var kept = KeptScroll()
    @State private var keptWhy = KeptScroll()
    /// Whether the page of a school is open over the tabs (Schools/SchoolPageSheet.swift): Why makes way
    /// for it.
    @Environment(\.schoolPageIsOpen) private var schoolPageIsOpen
    /// Whether the chance's Why page is open.
    @State private var showsWhy = false
    /// True once the Why page that covers the screen has the room for the panel to float: the cover
    /// then makes way for the page in the panel. The page says so, not this screen's own window:
    /// what is under a cover may be out of the window, and hears of a fold only when it is back.
    @State private var whyMoves = false
    /// Counts the times the page is to be seen from its first line.
    @State private var start = 0

    var body: some View {
        WindowRoom { size, insets in
            let shape = panelShape(outsideScreen: outsideScreen, widthClass: widthClass)
            if let place = placed(shape: shape, size: size, insets: insets) {
                drawn(place: place, shape: shape, size: size, insets: insets)
                #if DEBUG
                    .onChange(of: place, initial: true) {
                        Tour.notePanel(window: size, insets: insets, shape: shape, place: place)
                    }
                    .onChange(of: insets, initial: true) {
                        Tour.noteMapWindow(window: size, insets: insets)
                    }
                    .onChange(of: size) {
                        Tour.noteMapWindow(window: size, insets: insets)
                    }
                #endif
            } else {
                // The plain tab, given back the safe area this screen lays itself out over.
                EmptyTab(model: plain)
                    .safeAreaPadding(insets)
            }
        }
        .environment(\.pageStart, start)
        .onChange(of: model.rest, initial: true) {
            one.stand.now = model.rest
        }
        // Said where it is looked for: at the page's top, however far down the page was, and aloud.
        .onChange(of: takenOff, initial: true) {
            if takenOff != nil {
                showsWhy = false
                start += 1
            }
        }
        // Aloud a moment after the page has come: VoiceOver then reads what it finds on it, and a line said
        // before that is cut off by it. Left sooner, the page says nothing: the line is gone from it too.
        .task(id: takenOff) {
            guard let line = takenOff else {
                return
            }
            try? await Task.sleep(for: .seconds(1))
            if !Task.isCancelled {
                sayAloud(line)
            }
        }
        .onChange(of: model.drawnChance?.details?.why == nil) {
            if model.drawnChance?.details?.why == nil {
                showsWhy = false
            }
        }
        .onChange(of: schoolPageIsOpen) {
            if schoolPageIsOpen {
                showsWhy = false
            }
        }
        #if DEBUG
        .task {
            if Tour.opensWhy {
                showsWhy = true
            }
        }
        #endif
    }

    /// Where the panel goes in the window: floating over the map where it is wide enough, else
    /// where the draft rests it.
    private func placed(shape: PanelShape, size: CGSize, insets: EdgeInsets) -> PanelPlace? {
        if let floating = floatingPanel(sizeClass: sizeClass, window: size, insets: insets) {
            return floating
        }
        return panelPlace(
            shape: shape,
            rest: model.rest,
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom),
            safeWidth: Double(size.width - insets.leading - insets.trailing)
        )?.clear(ofTop: Double(insets.top))
    }

    private var listing: OneScreen {
        var one = self.one
        one.saved = days.days
        return one
    }

    private var widthClass: WidthClass {
        sizeClass == .regular ? WidthClass.regular : WidthClass.compact
    }

    /// The lines over the school: which one was taken off for it, and which are no longer listed.
    private var lines: [ShownText] {
        [takenOff].compactMap { line in line } + lost
    }

    private func drawn(place: PanelPlace, shape: PanelShape, size: CGSize, insets: EdgeInsets) -> some View {
        let why: ChanceDetails.Why? = showsWhy && !schoolPageIsOpen ? model.drawnChance?.details?.why : nil
        let pushed: ChanceDetails.Why? = place.floating == nil ? nil : why
        return ZStack(alignment: .topLeading) {
            PanelStage(
                place: place,
                shape: shape,
                size: size,
                insets: insets,
                callout: model.callout,
                marker: model.marker,
                kept: pushed == nil ? kept : keptWhy,
                endsAtBar: true,
                one: listing
            ) {
                if let page = pushed, let chance = model.drawnChance {
                    WhyPanel(why: page, chance: chance, close: { showsWhy = false })
                } else {
                    SchoolDay(model: model, lost: lines, nearby: nearby, openMap: { one.stand.lower() }) {
                        keptWhy = KeptScroll()
                        whyMoves = false
                        showsWhy = true
                    }
                }
            }
            if let alert = pushed?.alert, let chance = model.drawnChance, let floating = place.floating {
                // On the map beside the panel, level with the panel's own top row.
                let gap = CGFloat(FloatingPlace.beside)
                WhyAlert(alert: alert, fraction: chance.fraction, onMap: true)
                    .frame(maxWidth: min(CGFloat(floating.width), size.width - insets.trailing - CGFloat(floating.end) - 2 * gap))
                    .padding(.leading, CGFloat(floating.end) + gap)
                    .padding(.top, insets.top + gap)
            }
        }
        .fullScreenCover(isPresented: covers(floating: place.floating != nil)) {
            // Not `why`, which is gone the moment it is closed: the page is drawn until it is away.
            if let chance = model.drawnChance, let page = chance.details?.why {
                WhyPage(why: page, chance: chance, kept: keptWhy, widened: { whyMoves = true }, close: { showsWhy = false })
            }
        }
        // Folded again, the page covers the screen again.
        .onChange(of: place.floating == nil) {
            if place.floating == nil {
                whyMoves = false
            }
        }
    }

    /// Whether the Why page covers the screen: where it is open and the panel does not float. A
    /// fold takes the cover away without closing the page.
    private func covers(floating: Bool) -> Binding<Bool> {
        Binding(
            get: { showsWhy && !schoolPageIsOpen && !floating && !whyMoves },
            set: { shown in
                if !shown && !floating && !whyMoves {
                    showsWhy = false
                }
            }
        )
    }
}
