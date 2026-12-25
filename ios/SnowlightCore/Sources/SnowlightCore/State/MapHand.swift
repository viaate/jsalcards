// Whether the Map tab's map stands where a person has put it, or at its home view, the area around the
// home school: a window measured anew, or the school's place read anew, moves the map home only in the
// second case (Map/MapHost.swift in the kit).
//
// The engine tells of a gesture when it is over, and a glide after one is part of it. Sending the map
// home ends a glide that is still running, and the engine tells of that end first, from within the very
// call that moves the map: what it says there is of the map as it was, never of where it goes. So the
// map is at home from the end of that call on, whatever was said in it.

/// Whether a hand has moved the map since it was last sent home. A class, since the engine's word comes
/// in while the map is being sent there.
public final class MapHand {
    public private(set) var hasMoved: Bool = false

    public init() {}

    /// A gesture, or the glide after one, is over; or a tap has zoomed the map in, which counts as one.
    public func moved() {
        hasMoved = true
    }

    /// The map is sent home by `move`.
    public func goesHome(_ move: () -> Void) {
        move()
        hasMoved = false
    }
}
