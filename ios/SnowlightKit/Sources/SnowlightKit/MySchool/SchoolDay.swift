// A school's own day, from its name down: the lines over it, the name, the other posted days, what
// leads, the cards and the update line, as the approved drawings lay them out (MySchoolScreen.swift
// says which drawing gives which part). It is what stands inside My School's panel, and what the
// page of any other school stands on, so the two can never say or draw a day in two ways.
//
// "How cooked are you" (MySchool/HabitCard.swift) stands right under what leads, above what explains it. Its row is a file of its own:
// where that is not in a second after the day is on the page, the block stands under the cards for as long as the page shows the school.
//
// The cards stand in one order on every page (the Closed screen's plan): the other posted days, the next
// day's chance or when it shows, this school year, the schools around. The last is My School's alone, since a
// tap on it lets the panel down from the map, which stands at the home school.
//
// It draws the model it is given and holds nothing: the panel, the scrolling, the map behind and
// the chance's Why page belong to the screen it stands on, which `openWhy` asks for that page.

import SnowlightCore
import SwiftUI

struct SchoolDay: View {
    let model: MySchoolModel
    /// The lines that stand over the school, each on its own: when this copy of the app stops opening, the
    /// saved schools it is shown in place of, which the site's directory no longer has, and the one taken off a full list for it.
    var lost: [ShownText] = []
    /// The room kept free at the end of the top row, for the buttons that the page of a school in the system's
    /// sheet has there, the share button among them; nil where the day has the share button itself.
    var corner: CGFloat?
    /// The schools around, on My School alone; nil where no light stands near.
    var nearby: Nearby?
    /// Lets the panel down, so the map is to be seen.
    var openMap: () -> Void = {}
    /// Asks for the chance's Why page.
    let openWhy: () -> Void

    @Environment(\.dynamicTypeSize) private var textSize
    /// Whether "How cooked are you" is on the page now, and whether it came too late for its place under the day's answer.
    @State private var hasHabit = false
    @State private var habitIsLate = false
    /// How long its place is kept free for it (web/src/ui/habit-place.svelte.ts `HABIT_WAIT_MS`).
    private static let habitWait: Duration = Duration.seconds(1)

    /// The panel's content, top to bottom (M1 2.6; route step 8).
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(lost.indices, id: \.self) { index in
                ShownLabel(textSize.isAccessibilitySize ? lost[index].loose : lost[index])
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 6)
            }
            if loading || cantReach != nil {
                WaitingDay(model: model, corner: corner ?? 0)
                if !loading {
                    // This school's day cannot be told; another's may be. A row that cannot tell its own either
                    // would only say this page's line again.
                    OtherSchoolDays(toldAlone: true)
                    // When Snowlight last got through, where the phone keeps what came then.
                    if let last = model.update {
                        UpdateLine(line: last)
                    }
                }
            } else {
                if let header = model.header {
                    SchoolHeader(header: header, share: corner == nil ? model.share : nil, corner: corner ?? 0)
                }
                if let line = model.unposted {
                    ShownLabel(line)
                        .typeStyle(.dayBand)
                        .foregroundStyle(Color.token(.ink2))
                        .fixedSize(horizontal: false, vertical: true)
                }
                ForEach(model.bands.indices, id: \.self) { index in
                    OtherDayBand(band: model.bands[index])
                }
                if let shown = posted {
                    StatusBlock(posted: shown)
                } else if let shown = other {
                    OtherDayBlock(other: shown)
                } else if let shown = nothing {
                    NothingBlock(nothing: shown)
                } else if let chance = model.leadingChance {
                    ChanceBlock(chance: chance, freshness: model.freshness, habit: habitIsLate ? nil : model.habit, text: model.text, openWhy: openWhy)
                }
                if model.leadingChance == nil, !habitIsLate {
                    habit
                }
                // Under a status or the line that nothing is on file; the chance has it under its own lines.
                if model.leadingChance == nil, TextUpdateButton.isOffered(model.text) {
                    TextUpdateButton(text: model.text)
                        .padding(.top, CGFloat(Bands.length(Band.cardGap)))
                }
                // The switch for alerts, on My School alone.
                if corner == nil {
                    AlertsOffer()
                }
                // At the accessibility text sizes the top row is the district's alone.
                if let handed = model.share, corner == nil, textSize.isAccessibilitySize {
                    ShareButton(share: handed)
                        .padding(.top, CGFloat(Bands.length(Band.cardGap)))
                }
                if hasCards {
                    cards
                        .padding(.top, CGFloat(Bands.length(cardGap)))
                }
                // Come late, it pushes down nothing that is being read or is about to be tapped.
                if habitIsLate {
                    habit
                }
                if !model.facts.isEmpty {
                    SchoolFacts(facts: model.facts)
                }
                // The other saved schools' days, on My School alone (Schools/SavedDaysList.swift).
                OtherSchoolDays()
                // Where the chance leads, the line stands under it instead (ChanceBlock).
                if let update = model.update, model.leadingChance == nil {
                    UpdateLine(line: update)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .onChange(of: model.habit != nil, initial: true) { _, isIn in
            hasHabit = isIn
        }
        // From the moment the school's day is on the page.
        .task(id: loading || cantReach != nil ? nil : model.header?.school) {
            habitIsLate = false
            do {
                try await Task.sleep(for: SchoolDay.habitWait)
            } catch {
                return
            }
            habitIsLate = !hasHabit
        }
    }

    /// How easily the school closes next to those nearby; nothing, and no gap, where that is not known.
    @ViewBuilder private var habit: some View {
        if let block = model.habit {
            HabitCard(habit: block)
                .padding(.top, CGFloat(HabitBands.gap))
        }
    }

    /// The posted status the panel draws, or nil.
    private var posted: MySchoolModel.Posted? {
        if case .posted(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// The other of today and tomorrow where it leads (route step 12), or nil.
    private var other: MySchoolModel.OtherDay? {
        if case .other(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// What the panel says where nothing is posted (route step 9), or nil.
    private var nothing: MySchoolModel.Nothing? {
        if case .nothing(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// The line that says the data cannot be reached, where it leads (route step 8), or nil.
    private var cantReach: ShownText? {
        if case .cantReach(let line) = model.lead {
            return line
        }
        return nil
    }

    /// True while the first reads are on their way (route step 8).
    private var loading: Bool {
        model.lead == MySchoolModel.Lead.loading
    }

    /// True where the panel has a card under what leads.
    private var hasCards: Bool {
        !model.cards.isEmpty || model.chanceCard != nil || model.waitCard != nil || model.season != nil || nearby != nil
    }

    /// The panel's cards, 10 apart (H:37).
    private var cards: some View {
        VStack(alignment: .leading, spacing: CGFloat(Bands.length(Band.draftCardToCard))) {
            ForEach(model.cards.indices, id: \.self) { index in
                OtherDayCard(card: model.cards[index])
            }
            if let card = model.chanceCard, let chance = model.chance {
                OtherChanceCard(card: card, chance: chance, openWhy: openWhy)
            } else if let card = model.waitCard {
                WaitingChanceCard(card: card)
            }
            if let season = model.season {
                SeasonCard(season: season, strip: model.strip)
            }
            if let around = nearby {
                NearbyCard(nearby: around, openMap: openMap)
            }
        }
    }

    /// The gap above the cards: 17 under the day row, 14 under a grey line below it.
    private var cardGap: Band {
        let lines: [ShownText?] = [posted?.note, posted?.details, other?.note, other?.details, nothing?.wait]
        let underALine: Bool = lines.contains { line in line != nil }
        return underALine ? Band.cardGapAfterDetails : Band.cardGap
    }
}

extension MySchoolModel {
    /// The chance where it leads the page (route step 6), or nil.
    var leadingChance: MySchoolModel.Chance? {
        lead == MySchoolModel.Lead.chance ? chance : nil
    }

    /// The chance the page draws, where it leads or in its card, or nil: the one whose Why can be opened.
    var drawnChance: MySchoolModel.Chance? {
        leadingChance ?? (chanceCard == nil ? nil : chance)
    }
}
