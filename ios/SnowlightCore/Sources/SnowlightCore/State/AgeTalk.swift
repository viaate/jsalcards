// How the question about age goes on (SnowlightKit's Age/AgeSheet.swift). iOS is asked first. It may leave the question without
// an answer, so after a while with nothing of iOS's on the screen the app asks itself; while iOS has a question of its own up
// it is waited for as long as the person needs.
//
// iOS is still heard after that. Where it says late that the person is too young, that wins over all that was said meanwhile:
// the question is closed and what was asked for stays off, or goes off again. A late yes changes nothing.

public struct AgeTalk: Equatable, Sendable {
    /// What is to be done now.
    public enum Step: Equatable, Sendable {
        case nothing
        /// The app's own question opens.
        case opens
        /// It goes, and `gone()` is called once it has.
        case closes
        /// The answer is told. It may be told once more, as too young.
        case tells(AgeAnswer)
    }

    private enum Stand: Equatable, Sendable {
        case waits
        case isOpen
        case isLeaving
        case isOver
    }

    /// iOS is waited for by quarters of a second, and for so many with nothing of its own on the screen: six seconds.
    static let quarters = 24
    public static let quarterMs: Int = 250

    private var stand = Stand.waits
    private var quiet = 0
    /// What the person said on the app's question, told once that has gone, so that what comes next can open.
    private var said = AgeAnswer.unknown

    public init() {}

    /// Whether iOS is still waited for.
    public var isWaiting: Bool {
        return stand == .waits
    }

    /// A quarter of a second has gone by. `isCovered` while something of iOS's stands over the app.
    public mutating func waited(isCovered: Bool) -> Step {
        guard stand == .waits else {
            return .nothing
        }
        quiet = isCovered ? 0 : quiet + 1
        return quiet < AgeTalk.quarters ? .nothing : open()
    }

    /// iOS's own answer, whenever it comes; unknown where it has none to give, or its question was closed.
    public mutating func hear(phone answer: AgeAnswer) -> Step {
        switch stand {
        case .waits:
            return answer == .unknown ? open() : tell(answer)
        case .isOpen:
            return answer == .young ? close(answer) : .nothing
        case .isLeaving:
            if answer == .young {
                said = answer
            }
            return .nothing
        case .isOver:
            return answer == .young && said != .young ? tell(answer) : .nothing
        }
    }

    /// The answer on the app's own question; unknown for "Not now".
    public mutating func hear(person answer: AgeAnswer) -> Step {
        return stand == .isOpen ? close(answer) : .nothing
    }

    /// The app's own question has gone, or could not open.
    public mutating func gone() -> Step {
        return stand == .isOpen || stand == .isLeaving ? tell(said) : .nothing
    }

    private mutating func open() -> Step {
        stand = .isOpen
        return .opens
    }

    private mutating func close(_ answer: AgeAnswer) -> Step {
        stand = .isLeaving
        said = answer
        return .closes
    }

    private mutating func tell(_ answer: AgeAnswer) -> Step {
        stand = .isOver
        said = answer
        return .tells(answer)
    }
}
