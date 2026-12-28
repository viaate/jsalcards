// The block "How cooked are you" and what its button hands over, made of a school's own row (Files/HabitFile.swift). The words are
// Words/HabitWords.swift's alone.
//
// Not public: no code outside SnowlightCore can name this table.

/// What "Show a friend" hands to the app a person picks: the picture of the shape chosen, and the site's own message with its link
/// to the school. The page draws none of it, so it holds no `ShownText` for the page's words to be read off (`shownTexts`).
public struct HabitShare: Equatable, Sendable {
    private let name: String
    private let owner: HabitOwner
    private let habit: Habit
    private let link: String

    fileprivate init(name: String, owner: HabitOwner, habit: Habit, link: String) {
        self.name = name
        self.owner = owner
        self.habit = habit
        self.link = link
    }

    /// The school's name: the subject of a mail.
    public var title: ShownText? {
        return ShownText(name)
    }

    /// The message and the link, one text.
    public var text: ShownText {
        return ShownText("\(HabitWords.message(habit.tier, owner, name)) \(link)")
    }

    /// The picture laid out in the face it is to be drawn in. It may be made off the main thread.
    public func picture(_ kind: HabitKind, face: @escaping (ShownText, CardWeight) -> CardFaceBox) -> HabitPicture {
        return HabitPictureLayout(
            name: name, owner: owner, habit: habit, host: CardWords.host, kind: kind, face: { face(ShownText($0), $1) }
        ).picture()
    }

    /// What the picture says, line for line, whatever face it is laid out in: for the picture tour's words.
    public func words(_ kind: HabitKind) -> [ShownText] {
        return picture(kind, face: { _, _ in CardFaceBox(advance: 40, left: 0, right: 40) }).runs.map { ShownText($0.text) }
    }
}

enum HabitLines {
    /// The block for a school's page; nil where its row is not known or there is no name to share it by.
    static func block(_ habit: Habit, _ place: HabitPlace, of record: SchoolRecord, isClosedToday: Bool) -> HabitBlock? {
        guard let name = SchoolLines.schoolName(record)?.name, let link = SchoolLink(school: record.id) else {
            return nil
        }
        let phrase = HabitWords.phrase(habit.tier, part: habit.part, closedToday: isClosedToday)
        let proof = HabitWords.proof(place.owner, habit)
        return HabitBlock(
            phrase: ShownText(phrase),
            isShort: phrase.utf16.count <= 16,
            proof: proof.map { sentence in
                HabitWords.parts(sentence).enumerated().filter { !$0.element.isEmpty }.map {
                    let isCount = $0.offset % 2 == 1
                    return HabitBlock.Piece(text: ShownText(isCount ? whole($0.element) : $0.element), isCount: isCount)
                }
            },
            less: ShownText(HabitWords.less),
            more: ShownText(HabitWords.more),
            button: ShownText(HabitWords.button),
            story: ShownText(HabitWords.story),
            chat: ShownText(HabitWords.chat),
            spoken: ShownText(([phrase + "."] + proof + [HabitWords.scale(habit.tier)]).joined(separator: " ")),
            scene: HabitScenePlan(tier: habit.tier),
            share: HabitShare(name: name.drawnString, owner: place.owner, habit: habit, link: link.text)
        )
    }

    /// "7 of 14" never breaks across lines; the longer "9 of the same 14" may, for at the largest text sizes no line holds it.
    private static func whole(_ count: String) -> String {
        let words = count.split(separator: " ")
        return words.joined(separator: words.count == 3 ? SiteFormat.noBreakSpace : " ")
    }
}
