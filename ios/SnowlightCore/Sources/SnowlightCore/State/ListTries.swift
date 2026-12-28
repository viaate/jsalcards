// When the list of the country's schools is asked for again, while Pick or Search is open and has
// none (the kit's Pick/SchoolSearch.swift): after a try that brought nothing, in 1, 2, 4, 8 and then
// every 16 seconds; and at once where something has changed that may let it come, the phone online
// again or the app in front again. The waits then begin anew, since the first request on a
// connection just back is often lost too. While nothing changes no try is ever sooner than the waits
// say, whatever is typed or tapped, and a try on its way is left to end: the file may take minutes.
//
// The words are the system's (Net/PhoneOnline.swift, the scene's phase); no clock is read here and
// nothing is asked for.

public struct ListTries: Equatable, Sendable {
    /// The wait after the first try, and the longest, in seconds.
    static let first = 1.0
    static let longest = 16.0

    /// The wait after the next try that brings nothing.
    private var wait = ListTries.first
    /// The system's last word on whether the phone is online; nil before its first.
    private var isOnline: Bool?
    private var isInFront = true

    public init() {}

    /// The screen opened: its first try is made now, and the phone's network not listened to yet.
    public mutating func opened() {
        wait = ListTries.first
        isOnline = nil
    }

    /// A try brought nothing: the seconds to wait before the next.
    public mutating func failed() -> Double {
        let now = wait
        wait = min(wait * 2, ListTries.longest)
        return now
    }

    /// The system's word on whether the phone is online: true where the next try is due now. Its first
    /// word says how things are, and nothing of a change.
    public mutating func online(_ now: Bool) -> Bool {
        let isBack = now && isOnline == false
        isOnline = now
        return isBack && isDue()
    }

    /// Whether the app is in front: true where the next try is due now.
    public mutating func front(_ now: Bool) -> Bool {
        let isBack = now && !isInFront
        isInFront = now
        return isBack && isDue()
    }

    private mutating func isDue() -> Bool {
        wait = ListTries.first
        return true
    }
}
