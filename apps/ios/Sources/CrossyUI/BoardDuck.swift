// The duck (design/solve/FLARE.md F9): for a breath the rest of the board steps back so a
// few squares can come forward. It is a state of the board, not a flare's own effect, so
// other features can call it: a request names the squares that stay forward and how long,
// one duck runs at a time, and a newer request replaces the one running. The flare is its
// first caller; a clue that names another clue is the obvious next.
//
// What steps back is the board's treatments (other cursors, highlights, stickers, square
// grounds), never a letter's legibility: the grid fades each coat back toward the plain
// square (`ducked`) and draws every letter at full ink, so a letter only ever gains
// contrast while the board steps back. The viewer's own word
// and square are always forward, so the duck never hides where you are; the grid passes
// them in as `alsoForward`. Time arrives as data, so the shape is pinned with no clock.

import Foundation

public struct BoardDuck: Equatable, Sendable {
    /// How long the board takes to step back, stays back, and recovers.
    public struct Shape: Equatable, Sendable {
        public let down: TimeInterval
        public let hold: TimeInterval
        public let back: TimeInterval

        public init(down: TimeInterval, hold: TimeInterval, back: TimeInterval) {
            self.down = down
            self.hold = hold
            self.back = back
        }

        /// About one second: 150 ms down, 600 ms held, 250 ms back (F9).
        public static let standard = Shape(down: 0.15, hold: 0.6, back: 0.25)

        public var total: TimeInterval { down + hold + back }
    }

    /// One running duck: the squares that stay forward, from when, and its shape.
    public struct Request: Equatable, Sendable {
        public let forward: Set<Int>
        public let startedAt: TimeInterval
        public let shape: Shape
    }

    /// How far the rest of the board steps back at the duck's deepest: the share of the
    /// treatments that yields. Deep enough that a busy board goes quiet, shallow enough that
    /// friends' cursors and stickers stay where the eye left them.
    public static let depth: Double = 0.55

    public private(set) var current: Request?

    public init() {}

    /// Duck the board around `forward`, replacing any duck running. Under Reduce Motion there
    /// is no duck at all (F17): the request is dropped, and the marks alone carry the moment.
    public mutating func request(
        forward: Set<Int>, at now: TimeInterval, shape: Shape = .standard,
        reduceMotion: Bool = false
    ) {
        guard !reduceMotion else {
            current = nil
            return
        }
        current = Request(forward: forward, startedAt: now, shape: shape)
    }

    /// Stop at once (the caller's moment was dismissed or replaced by nothing).
    public mutating func clear() {
        current = nil
    }

    /// Drop a duck that has finished, so the board can stop drawing frames for it.
    public mutating func expire(at now: TimeInterval) {
        if let current, now >= current.startedAt + current.shape.total { self.current = nil }
    }

    /// 0 at rest, 1 at the deepest: eased down, held, eased back.
    public func level(at now: TimeInterval) -> Double {
        guard let current else { return 0 }
        let t = now - current.startedAt
        let shape = current.shape
        if t <= 0 { return 0 }
        if t < shape.down { return Self.ease(t / shape.down) }
        if t <= shape.down + shape.hold { return 1 }
        let recovering = t - shape.down - shape.hold
        if recovering >= shape.back { return 0 }
        return 1 - Self.ease(recovering / shape.back)
    }

    public func isRunning(at now: TimeInterval) -> Bool {
        guard let current else { return false }
        return now >= current.startedAt && now < current.startedAt + current.shape.total
    }

    /// Whether a square stays forward: the request's squares, and whatever the board itself
    /// always keeps forward (the viewer's own word and square).
    public func isForward(_ cell: Int, alsoForward: Set<Int>) -> Bool {
        alsoForward.contains(cell) || (current?.forward.contains(cell) ?? false)
    }

    /// How far one square's treatments step back at an instant: 0 for a forward square.
    public func dimming(cell: Int, alsoForward: Set<Int>, at now: TimeInterval) -> Double {
        isForward(cell, alsoForward: alsoForward) ? 0 : level(at: now) * Self.depth
    }

    /// A treatment's opacity while its square is ducked by `dimming`: the coat fades back
    /// toward the plain square, never past it, so a letter on it only ever gains contrast.
    public static func ducked(_ alpha: Double, by dimming: Double) -> Double {
        alpha * (1 - min(1, max(0, dimming)))
    }

    /// Smoothstep: no snap at either end of a leg.
    private static func ease(_ t: Double) -> Double {
        let x = min(1, max(0, t))
        return x * x * (3 - 2 * x)
    }
}
