// "How cooked are you", as values: how easily a school closes next to the districts nearby (web/src/ui/HabitCard.svelte), on My
// School and on a school's page, right under the day's answer. Every word is made in Words/HabitLines.swift, the look's numbers are
// State/HabitLook.swift's, and this file holds no text in quotes.

public struct HabitBlock: Equatable, Sendable {
    /// Words and counts by turns, so the counts can stand out.
    public struct Piece: Equatable, Sendable {
        public let text: ShownText
        public let isCount: Bool
    }

    public let phrase: ShownText
    /// It is short enough to be set larger.
    public let isShort: Bool
    /// What the district did, and what those nearby did on the same days: a line each.
    public let proof: [[Piece]]
    public let less: ShownText
    public let more: ShownText
    /// "Show a friend", and what it opens.
    public let button: ShownText
    public let story: ShownText
    public let chat: ShownText
    /// The phrase, the counts and the place on the scale, one after the other: what VoiceOver reads of all but the button.
    public let spoken: ShownText
    public let scene: HabitScenePlan
    public let share: HabitShare
}
