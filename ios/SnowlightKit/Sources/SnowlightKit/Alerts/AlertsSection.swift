// Settings' section on alerts, after Saved schools: the button that turns them on, over one short line of what the server keeps
// for it, and once they are on what a person wants to be told. It says at all times what is so (SnowlightCore's AlertsModel). No
// drawing has it: its heading, its rows and its links are the page's own.

import SnowlightCore
import SwiftUI

struct AlertsSection: View {
    @ObservedObject private var desk = AlertsDesk.shared
    @State private var asksAge = false

    var body: some View {
        if AlertsDesk.isThere {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 0) {
                    SectionHeading(title: desk.model.title, aside: nil)
                    if !desk.model.more.isEmpty {
                        MoreWords(name: desk.model.moreName, words: desk.model.more)
                            .padding(.trailing, -HelpMark.reach)
                    }
                }
                // The round button's own height is not the heading's.
                .padding(.vertical, desk.model.more.isEmpty ? 0 : -10)
                .padding(.bottom, desk.model.rows == nil ? 0 : 4)
                if let line = desk.model.line {
                    AlertsLine(text: line)
                        .padding(.top, 8)
                }
                if let settings = desk.model.openSettings {
                    OpensSettings(title: settings)
                }
                if let title = desk.model.turnOn {
                    AlertsRow(title: title, symbol: SymbolName.bell, isBusy: asksAge || desk.model.stage == AlertsModel.Stage.asking) {
                        asksAge = true
                    }
                }
                if let note = desk.model.note {
                    AlertsLine(text: note)
                        .padding(.bottom, 8)
                }
                if let rows = desk.model.rows {
                    AlertsChoiceRows(rows: rows, desk: desk)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, 13)
            .padding(.bottom, 8)
            .asksAge(isAsking: $asksAge) { answer in
                desk.turnOn(answer)
            }
        }
    }
}

/// A grey line of the section, as many lines long as it needs.
struct AlertsLine: View {
    let text: ShownText

    var body: some View {
        ShownLabel(text)
            .typeStyle(.sub)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// "Open Settings": the app's own page in iPhone Settings.
struct OpensSettings: View {
    let title: ShownText
    @Environment(\.openURL) private var openURL

    var body: some View {
        AlertsRow(title: title, symbol: nil, isBusy: false) {
            if let page = PhoneSettings.page {
                openURL(page)
            }
        }
    }
}

/// A button over the whole width, as the foot of Settings has one.
struct AlertsRow: View {
    let title: ShownText
    let symbol: SymbolName?
    /// Something is waited for: it turns, and takes no tap.
    let isBusy: Bool
    let tap: () -> Void

    var body: some View {
        Button {
            tap()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                if let drawn = symbol {
                    drawn.image
                        .font(.system(size: 17, weight: .medium))
                        .frame(width: 22)
                        .accessibilityHidden(true)
                }
                ShownLabel(title)
                    .typeStyle(.textStrong)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if isBusy {
                    ProgressView()
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(isBusy)
    }
}

/// What a person can choose while alerts are on.
private struct AlertsChoiceRows: View {
    let rows: AlertsModel.Rows
    @ObservedObject var desk: AlertsDesk
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            toggle(rows.posted, \.posted)
            Hairline()
            toggle(rows.chance, \.chance)
            if desk.choices.chance {
                AlertsPick(title: rows.reach, spoken: rows.reachSpoken, picked: Binding { desk.choices.step } set: { step in desk.choose { $0.step = step } }) {
                    ForEach(rows.steps, id: \.step) { one in
                        ShownLabel(one.text).tag(one.step)
                    }
                }
            }
            Hairline()
            toggle(rows.evening, \.evening)
            if desk.choices.evening {
                times(rows.sendAt, rows.sendAt, rows.evenings, desk.choices.eveningAt) { $0.setEvening($1) }
            }
            if desk.choices.chance || desk.choices.evening {
                Hairline()
                quiet
            }
            Hairline()
            toggle(rows.storm, \.storm)
            AlertsLine(text: rows.stormNote)
                .padding(.bottom, 12)
            Hairline()
            AlertsRow(title: rows.turnOff, symbol: nil, isBusy: false) {
                desk.turnOff()
            }
        }
    }

    /// "Quiet hours" over its two times.
    @ViewBuilder private var quiet: some View {
        ShownLabel(rows.quiet)
            .typeStyle(.textStrong)
            .foregroundStyle(Color.token(.ink))
            .padding(.top, 13)
            .padding(.bottom, 4)
        times(rows.quietFrom, rows.quietFromSpoken, rows.hours, desk.choices.quietFrom) { $0.setQuiet(from: $1) }
        times(rows.quietTo, rows.quietToSpoken, rows.hours, desk.choices.quietTo) { $0.setQuiet(to: $1) }
    }

    private func toggle(_ title: ShownText, _ choice: WritableKeyPath<AlertChoices, Bool>) -> some View {
        Toggle(isOn: Binding { desk.choices[keyPath: choice] } set: { isOn in desk.choose { $0[keyPath: choice] = isOn } }) {
            ShownLabel(title)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
        }
        // The light look's blue in both: the dark one's is too near the knob's white.
        .tint(Color.fixed(Tokens.color(.closed, in: .light)))
        // Lines of the largest text fill the row's height themselves.
        .padding(.vertical, textSize.isAccessibilitySize ? 12 : 0)
        .frame(minHeight: 52)
    }

    private func times(_ title: ShownText, _ spoken: ShownText, _ times: [AlertsModel.Time], _ picked: Int, set: @escaping (inout AlertChoices, Int) -> Void) -> some View {
        AlertsPick(title: title, spoken: spoken, picked: Binding { picked } set: { minute in desk.choose { set(&$0, minute) } }) {
            ForEach(times, id: \.minute) { one in
                ShownLabel(one.text).tag(one.minute)
            }
        }
    }
}

/// One of a few to pick, in the system's own menu.
private struct AlertsPick<Value: Hashable, Rows: View>: View {
    let title: ShownText
    let spoken: ShownText
    let picked: Binding<Value>
    @ViewBuilder let rows: Rows

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 0) {
                name
                menu
            }
            .padding(.vertical, 6)
        } else {
            HStack(alignment: .center, spacing: 12) {
                name
                Spacer(minLength: 0)
                menu
            }
            .frame(minHeight: 44)
        }
    }

    private var name: some View {
        ShownLabel(title)
            .typeStyle(.meta)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityHidden(true)
    }

    private var menu: some View {
        Picker(selection: picked) {
            rows
        } label: {
            ShownLabel(spoken)
        }
        .pickerStyle(.menu)
        .labelsHidden()
        .tint(Color.token(.ink))
        // The menu's own words begin with a margin.
        .padding(.trailing, textSize.isAccessibilitySize ? 0 : -12)
        .padding(.leading, textSize.isAccessibilitySize ? -12 : 0)
    }
}
