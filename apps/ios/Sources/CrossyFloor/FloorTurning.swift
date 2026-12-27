// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn. It is
// heavy, runs on when let go fast, and then winds itself forward to today. Past today and before the first
// puzzle there is nothing, so it leans that far and no more. Pure.

import Foundation

public struct FloorTurning: Sendable {
    /// Puzzles in one turn.
    public static let perTurn: Float = 12
    /// How far it leans where there is nothing more, and how long it waits, once still, before it winds forward.
    private static let leans: Float = 0.5
    private static let waits: Float = 0.7

    /// Radians from today. Less than nothing is back.
    public private(set) var turn: Float = 0
    private var speed: Float = 0
    private let count: Int
    private var isHeld = false
    /// Where a hand has taken it, the leaning not counted.
    private var taken: Float = 0
    private var from: Float = 0
    private var rest: Float = 0
    private var wants: Float?

    public init(count: Int) { self.count = count }

    private var least: Float { -Float(count) / Self.perTurn * 2 * .pi }
    /// How many puzzles are shown, with the part of one that is coming or going.
    public var shown: Float { clamp(Float(count) + turn / (2 * .pi) * Self.perTurn, 0, Float(count)) }
    /// It is turned back, is on its way, or a hand is on it.
    public var isAway: Bool { turn != 0 || isHeld || wants != nil }

    /// A finger on it, at this angle from its middle.
    public mutating func take(at angle: Float) {
        (isHeld, wants, from, taken, speed) = (true, nil, angle, turn, 0)
    }
    public mutating func drag(to angle: Float) {
        guard isHeld else { return }
        taken += remainder(angle - from, 2 * .pi)
        from = angle
        func lean(_ past: Float) -> Float { Self.leans * (1 - exp(-past / 0.9)) }
        turn = taken > 0 ? lean(taken) : taken < least ? least - lean(least - taken) : taken
    }
    /// Let go, still turning at so many radians a second.
    public mutating func letGo(speed: Float) {
        (isHeld, wants, rest) = (false, nil, 0)
        self.speed = clamp(speed, -26, 26)
    }
    /// Kept where this many puzzles are, until it is let go.
    public mutating func hold(_ shown: Int) {
        (isHeld, speed) = (false, 0)
        wants = Float(min(max(0, shown), count) - count) / Self.perTurn * 2 * .pi
    }

    /// Whether it still moves, or will.
    public mutating func step(_ dt: Float, isCalm: Bool) -> Bool {
        if let wants {
            let by = wants - turn
            turn = isCalm || abs(by) < 0.001 ? wants : turn + by * (1 - exp(-dt * 7))
            return by != 0
        }
        if isHeld || (turn == 0 && speed == 0) { return false }
        if abs(speed) > 0.35, !isCalm {
            speed *= exp(-dt * 1.15)
            turn += speed * dt
            if turn > 0 {
                speed *= exp(-dt * 14)
                if speed < 0.6 { speed = 0 }
            }
            if turn < least { (turn, speed) = (least, speed * -0.25) }
            rest = 0
            return true
        }
        speed = 0
        rest += dt
        let rate = turn > 0 ? 9 : 3.4 * clamp((rest - Self.waits) / Self.waits, 0, 1)
        turn *= exp(-dt * rate)
        if abs(turn) < 0.003 { turn = 0 }
        return true
    }
}
