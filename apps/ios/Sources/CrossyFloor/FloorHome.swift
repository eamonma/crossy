// How a puzzle goes from the hand back to its place: one movement, by one clock. It starts from where it is and as fast
// as it was going, sets off at once, and comes to a stand where it lay. Down, round to flat, level, whole again and no
// larger than it was, each slows to nothing, and nothing happens at the end. Pure.

import Foundation

struct FloorHome: Sendable {
    /// One thing on its way to nothing: where it was, and how fast it was going.
    private struct Way {
        let from: Float
        let speed: Float

        /// Where it is after a share `s` of so many seconds. Its speed at the start is the one it had, and at the end it
        /// has neither speed nor push. `eager` is how hard it sets off: a thing let go does not wait.
        func at(_ s: Float, over seconds: Float) -> Float {
            if s >= 1 { return 0 }
            let (s2, s3) = (s * s, s * s * s)
            let rest = 1 - s3 * (10 - 15 * s + 6 * s2)
            let on = s - s3 * (6 - 8 * s + 3 * s2)
            let left = 1 - s
            let push = -from * FloorHome.eager / 2 * s2 * left * left * left
            return from * rest + speed * seconds * on + push
        }
    }

    /// Seconds the way down takes, and so many more for a whole half turn.
    static let seconds: (down: Float, turning: Float) = (0.44, 0.12)
    static let eager: Float = 8
    /// The share of that by which it is flat, and by which its squares are on and it is its own size.
    static let isFlat: Float = 0.85
    static let isWhole: Float = 0.6
    /// How far up it is when it touches, and how hard.
    static let touches: Float = 0.012
    static let softly: Float = 0.1

    private let up: Way
    private let turn: Way
    private let tip: Way
    private let effort: Float
    private let along: Float
    private let settled: Float
    private let seconds: Float
    private var time: Float = 0
    var hasTouched = false

    init(_ held: FloorHeld) {
        // From a hand that throws it up it would go out of the reader's sight first.
        up = Way(from: held.up, speed: clamp(held.upSpeed, -8, 4))
        turn = Way(from: held.turn, speed: held.turnSpeed)
        tip = Way(from: held.tip, speed: held.tipSpeed)
        (effort, along, settled) = (held.effort, held.along, held.settled)
        // Not far up yet, it has less of a way to go.
        let down = Self.seconds.down * max(0.55, min(1, held.up).squareRoot())
        seconds = down + Self.seconds.turning * min(1, abs(held.turn) / .pi)
    }

    /// False until it is down.
    mutating func step(_ dt: Float, _ held: inout FloorHeld, isCalm: Bool) -> Bool {
        time += dt
        let s = min(1, time / seconds)
        let was = (held.up, held.turn, held.tip)
        if isCalm {
            // No swing and no eagerness: it sinks to its place, as everything does for whoever asked for less motion.
            spring(&held.up, &held.upSpeed, to: 0, hz: 2.5, damp: 1, dt)
            spring(&held.turn, &held.turnSpeed, to: 0, hz: 2.5, damp: 1, dt)
            spring(&held.tip, &held.tipSpeed, to: 0, hz: 2.5, damp: 1, dt)
        } else {
            let flat = seconds * Self.isFlat
            held.up = max(0, up.at(s, over: seconds))
            held.turn = turn.at(time / flat, over: flat)
            held.tip = tip.at(time / flat, over: flat)
            (held.upSpeed, held.turnSpeed) = ((held.up - was.0) / dt, (held.turn - was.1) / dt)
            held.tipSpeed = (held.tip - was.2) / dt
        }
        let whole = swept(min(1, s / Self.isWhole))
        held.effort = effort * (1 - whole)
        held.along = along + (1 - along) * whole
        held.settled = settled + (1 - settled) * swept(clamp((s - 0.3) / Self.isWhole, 0, 1))
        return isCalm ? held.up <= 0.001 : s >= 1
    }
}
