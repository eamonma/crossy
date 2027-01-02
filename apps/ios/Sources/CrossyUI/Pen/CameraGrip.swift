// The hold that fingers have on the board's camera, from the first move to the last finger's lift. A gesture that the system
// cancels was never meant, as a palm's is not, so the camera goes back to where it began; and so it does when the Pencil
// comes down. Pure.

import CoreGraphics

struct CameraGrip: Equatable {
    enum Owner { case camera, around }

    /// The camera as it was when the gesture began, which every move is measured from.
    private(set) var base: GridCamera?
    /// The pinch's centroid at its start, in the board's space.
    var centroid: CGPoint?
    /// Whose this pinch is: the camera's, or the stepping back's.
    var owner: Owner?
    /// A pinch is measured from where it was taken for one, so that it does not jump there.
    private var pinchBase: CGFloat?
    /// These fingers move nothing more until they have lifted.
    private var isOver = false

    var isHeld: Bool { base != nil }

    /// The base to measure a move from. Nil where these fingers move nothing.
    mutating func holds(_ camera: GridCamera) -> GridCamera? {
        guard !isOver else { return nil }
        if base == nil { base = camera }
        return base
    }

    /// How much a pinch counts for. Nil until it has changed by more than it waits for.
    mutating func pinches(_ magnification: CGFloat, waits: CGFloat) -> CGFloat? {
        guard !isOver else { return nil }
        if pinchBase == nil {
            guard waits > 0 else { return magnification }
            guard abs(magnification - 1) > waits else { return nil }
            pinchBase = magnification
        }
        return magnification / (pinchBase ?? 1)
    }

    /// The stepping back has this pinch, and the camera is not held.
    mutating func isArounds() { base = nil }

    /// The fingers lifted by themselves, and the camera stays. Where it began, for a move that turns out to be a swipe.
    mutating func lifts() -> GridCamera? {
        defer { self = CameraGrip() }
        return base
    }

    /// The system took the gesture, or it has ended already. Where the camera goes back to.
    mutating func isTakenAway() -> GridCamera? { lifts() }

    /// The Pencil came down. Where the camera goes back to, if fingers had it.
    mutating func penComesDown() -> GridCamera? {
        guard isHeld || owner != nil else { return nil }
        let back = base
        self = CameraGrip()
        isOver = true
        return back
    }

    /// These fingers came while the pen was down.
    mutating func isRefused() {
        self = CameraGrip()
        isOver = true
    }
}
