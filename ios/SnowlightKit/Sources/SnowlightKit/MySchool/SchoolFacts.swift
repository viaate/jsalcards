// The school's phone and address at the foot of its page (lead R39): two of the facts the site has under its
// panel (web/src/app/school.ts `factsOf`), each only where the directory gives it. No drawing has them, so
// they are the page's own rows, as the chance's are (ChanceBlock.swift; CSS:318-325): a small drawing, the
// site's word for the fact, and what it is, with the draft's hairline over each.
//
// A tap on the phone asks iOS to call; iOS says the number and asks first, and the app hears nothing back.
// The address is read, not tapped. VoiceOver reads each row as one: "Phone, (404) 555-0100", a button;
// "Address", its lines.

import SnowlightCore
import SwiftUI

struct SchoolFacts: View {
    let facts: [MySchoolModel.Fact]

    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(facts.indices, id: \.self) { index in
                ChanceRule()
                    .padding(.leading, index > 0 ? CGFloat(ChanceBands.rowLineStart) : 0)
                switch facts[index].kind {
                case .phone(let call):
                    Button {
                        openURL(call.address)
                    } label: {
                        FactRow(fact: facts[index], symbol: SymbolName.phone)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                case .address:
                    FactRow(fact: facts[index], symbol: SymbolName.address)
                        .accessibilityElement(children: .combine)
                }
            }
        }
        .padding(.top, CGFloat(ChanceBands.rowsGap))
    }
}

/// One fact: a line of its own at the row's end where it is one line, else its lines under its name.
private struct FactRow: View {
    let fact: MySchoolModel.Fact
    let symbol: SymbolName

    var body: some View {
        HStack(alignment: .center, spacing: CGFloat(ChanceBands.rowGap)) {
            symbol.image
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Color.token(.ink))
                .frame(width: CGFloat(ChanceBands.rowIcon))
                .accessibilityHidden(true)
            if isPhone, let number = fact.lines.first {
                WordsAndValue(alignment: VerticalAlignment.center) {
                    title
                } value: {
                    number.text
                        .fontWeight(.bold)
                        .typeStyle(.panelLine)
                        .foregroundStyle(Color.token(.ink))
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    title
                    ForEach(fact.lines.indices, id: \.self) { index in
                        ShownLabel(fact.lines[index])
                            .typeStyle(.sub)
                            .foregroundStyle(Color.token(.ink2))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .padding(.vertical, CGFloat(ChanceBands.rowPadding))
        .frame(maxWidth: .infinity, minHeight: CGFloat(ChanceBands.rowHeight), alignment: .leading)
    }

    private var title: some View {
        ShownLabel(fact.title)
            .typeStyle(.counts)
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
    }

    private var isPhone: Bool {
        if case .phone = fact.kind {
            return true
        }
        return false
    }
}
