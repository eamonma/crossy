// How the floor gets its first frame, and what is done when it does not. A frame is asked for when everything it
// needs is there, whatever order that came in: this is worked out from what is there and never from what came
// last. When none has been drawn in a few seconds everything is made once more from nothing, and when that does
// not help either the floor gives up, and its puzzles are shown as a list. Pure: the time is passed in.

struct FloorStart: Equatable, Sendable {
    enum Need: CaseIterable, Sendable {
        /// It is in a window, has a size there, and has something to draw, in some colours, with something.
        case window, size, puzzles, look, shaders
    }
    enum Action: Equatable, Sendable {
        case again
        case giveUp
    }

    /// Seconds with nothing new until it is late, and all there are for one try.
    private static let patience = 5.0
    private static let most = 12.0
    /// Seconds after a try from which it is known to work, and what goes wrong later is something new.
    private static let settled = 30.0
    /// Frames in a row that end in an error.
    private static let breaks = 3

    private var there: Set<Need> = []
    private var isAwake = true
    private(set) var hasDrawn = false
    private var hasFailed = false
    private var broken = 0
    private var tries = 0
    /// The floor's page is up, whether or not the view that draws has got on to the screen with it.
    private var isShown = false
    /// Since when it has been, since when there was something to draw as well, and when something last came of that.
    private var shown: Double?
    private var began: Double?
    private var last = 0.0
    private(set) var hasGivenUp = false

    /// Frames are to be drawn now.
    var runs: Bool { isAwake && !hasGivenUp && there.count == Need.allCases.count }
    func has(_ need: Need) -> Bool { there.contains(need) }

    mutating func set(_ need: Need, _ isThere: Bool) {
        guard there.contains(need) != isThere else { return }
        if isThere { there.insert(need) } else { there.remove(need) }
        isAwake = true
    }
    /// The page comes up, or goes. Nobody is waiting for what is not on the screen.
    mutating func show(_ isUp: Bool) {
        isShown = isUp
        (shown, began) = (nil, nil)
    }
    /// Something changed, so there is a frame to draw.
    mutating func wake() { isAwake = true }
    mutating func rests() { isAwake = false }

    /// A step on the way is done: a shader, say.
    mutating func stepped(at time: Double) { last = time }
    /// A frame has been seen on the screen.
    mutating func drew(at time: Double) {
        (hasDrawn, broken, last) = (true, 0, time)
        if let began, time - began > Self.settled { tries = 0 }
    }
    /// A frame ended in an error.
    mutating func broke() { broken += 1 }
    /// Something it needs cannot be made.
    mutating func failed() { hasFailed = true }

    /// Seconds the first frame has been waited for, and none once it has come.
    func waited(at time: Double) -> Double { hasDrawn || hasGivenUp ? 0 : shown.map { time - $0 } ?? 0 }

    /// What to do now, if anything.
    mutating func check(at time: Double) -> Action? {
        guard isShown, !hasGivenUp else { return nil }
        shown = shown ?? time
        // A view that is in no window, or has no size there, is a fault like any other, and is late.
        guard there.isSuperset(of: [.puzzles, .look]) else {
            began = nil
            return nil
        }
        if began == nil { (began, last) = (time, max(last, time)) }
        let isLate = !hasDrawn && (time - last > Self.patience || time - began! > Self.most)
        guard isLate || hasFailed || broken >= Self.breaks else { return nil }
        tries += 1
        guard tries < 2 else {
            hasGivenUp = true
            return .giveUp
        }
        (began, last, hasDrawn, hasFailed, broken, isAwake) = (time, time, false, false, 0, true)
        there.remove(.shaders)
        return .again
    }
}
