// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn. It is
// heavy, runs on when let go fast, and then winds itself forward to today in one sweep. Past today and before the
// first puzzle there is nothing, so it leans that far and no more.
//
// Its angle is the finger's own. The puzzles are counted off that with some give, so that a finger resting between
// two never has one come and go. Pure.

import Foundation

public struct FloorTurning: Sendable {
    /// Puzzles in one turn.
    public static let perTurn: Float = 12
    /// How far it leans where there is nothing more, and how long it waits, once still, before it winds forward.
    private static let leans: Float = 0.5
    private static let waits: Float = 0.7
    /// How much of its way a puzzle has gone when it goes, and still has to come when it is there again.
    private static let gives: (goes: Float, comes: Float) = (0.65, 0.35)
    /// What a throw loses: a share of its speed each second, and a little always, which brings it to a stand.
    private static let slows: (share: Float, always: Float) = (0.9, 1.5)
    private static let fastest: Float = 26

    /// Radians from today. Less than nothing is back.
    public private(set) var turn: Float = 0
    /// How many puzzles are there.
    public private(set) var laid: Int
    private var speed: Float = 0
    private let count: Int
    private var isHeld = false
    /// Where a hand has taken it, the leaning not counted.
    private var taken: Float = 0
    private var from: Float = 0
    private var rest: Float = 0
    /// On its way by itself, from one place to another in so many seconds.
    private struct Sweep {
        let from: Float
        let to: Float
        let seconds: Float
        var gone: Float = 0
    }
    private var sweep: Sweep?
    /// It stays where it was sent.
    private var isKept = false
    /// How long the rim has been rocking.
    private var rocking: Float?

    public init(count: Int) { (self.count, laid) = (count, count) }

    private static func radians(_ puzzles: Float) -> Float { puzzles / perTurn * 2 * .pi }
    private var least: Float { -Self.radians(Float(count)) }
    /// How many puzzles its angle stands for, with the part of one.
    public var shown: Float { clamp(Float(count) + turn / (2 * .pi) * Self.perTurn, 0, Float(count)) }
    /// It is turned back, is on its way, or a hand is on it.
    public var isAway: Bool { turn != 0 || isHeld || sweep != nil || isKept }
    /// A finger is on it.
    var isInHand: Bool { isHeld }
    /// It is where it will stay, for now.
    var isSettled: Bool { sweep == nil && rocking == nil && speed == 0 && (isHeld || isKept || turn == 0) }

    /// A finger on it, at this angle from its middle.
    public mutating func take(at angle: Float) {
        (isHeld, isKept, sweep, rocking, from, taken, speed) = (true, false, nil, nil, angle, turn, 0)
    }
    /// The finger is there now, and the table does not go with it.
    mutating func follow(to angle: Float) { from = angle }
    /// The finger has gone to this angle. A finger is never quite still, so it pulls the table by a string so long.
    public mutating func drag(to angle: Float, slack: Float = 0) {
        guard isHeld else { return }
        let way = remainder(angle - from, 2 * .pi)
        let by = way > slack ? way - slack : way < -slack ? way + slack : 0
        guard by != 0 else { return }
        taken += by
        from += by
        func lean(_ past: Float) -> Float { Self.leans * (1 - exp(-past / 0.9)) }
        turn = taken > 0 ? lean(taken) : taken < least ? least - lean(least - taken) : taken
    }
    /// Let go, still turning at so many radians a second.
    public mutating func letGo(speed: Float) {
        (isHeld, isKept, sweep, rocking, rest) = (false, false, nil, nil, 0)
        self.speed = clamp(speed, -Self.fastest, Self.fastest)
    }
    /// Kept where this many puzzles are, until it is let go.
    public mutating func hold(_ shown: Int) {
        (isHeld, isKept, rocking, speed) = (false, true, nil, 0)
        go(to: Self.radians(Float(min(max(0, shown), count) - count)))
    }
    private mutating func go(to: Float) {
        let far = abs(to - turn)
        sweep = far == 0 ? nil : Sweep(from: turn, to: to, seconds: min(2.4, 0.42 + 0.3 * far.squareRoot()))
    }

    // MARK: - It says that it turns

    /// How far the rim rocks back to say that it turns, and how long that takes with the way home. No puzzle goes.
    public static let rocks: (radians: Float, seconds: Float) = (10 * .pi / 180, 0.6)
    private static let turnsAt: Float = 0.42
    var isRocking: Bool { rocking != nil }
    mutating func rock() { if count > 0, !isAway { rocking = 0 } }
    /// Any touch, and it goes home from where it is.
    mutating func stopRocking() {
        guard let time = rocking, time < Self.rocks.seconds * Self.turnsAt else { return }
        // The way home from there, at the same height on the other side.
        rocking = Self.rocks.seconds * (1 - time / Self.rocks.seconds / Self.turnsAt * (1 - Self.turnsAt))
    }

    // MARK: - Time

    /// How many puzzles have gone or come since this was last asked, one by one.
    mutating func takeCrossings() -> Int {
        let (now, was) = (shown, laid)
        while laid > 0, now - Float(laid - 1) <= 1 - Self.gives.goes { laid -= 1 }
        while laid < count, now - Float(laid) >= 1 - Self.gives.comes { laid += 1 }
        return abs(laid - was)
    }

    /// Whether it still moves, or will.
    public mutating func step(_ dt: Float, isCalm: Bool) -> Bool {
        if let time = rocking {
            let now = time + dt
            // Back in less than half of it, and home a little more slowly.
            let along = now / Self.rocks.seconds
            let out = along < Self.turnsAt ? swept(along / Self.turnsAt) : 1 - swept((along - Self.turnsAt) / (1 - Self.turnsAt))
            rocking = now < Self.rocks.seconds ? now : nil
            turn = rocking == nil ? 0 : -Self.rocks.radians * max(0, out)
            return true
        }
        if var now = sweep {
            now.gone += dt
            let along = min(1, now.gone / now.seconds)
            turn = along < 1 ? mix(now.from, now.to, along * along * (3 - 2 * along)) : now.to
            sweep = along < 1 ? now : nil
            return true
        }
        if isHeld || isKept || (turn == 0 && speed == 0) { return false }
        if speed != 0, !isCalm {
            turn += speed * dt
            let loses = (abs(speed) * Self.slows.share + Self.slows.always + (turn > 0 ? abs(speed) * 14 : 0)) * dt
            speed = abs(speed) <= loses ? 0 : speed - loses * (speed > 0 ? 1 : -1)
            if turn < least { (turn, speed) = (least, speed * -0.25) }
            rest = turn > 0 ? Self.waits : 0
            return true
        }
        speed = 0
        rest += dt
        if rest >= Self.waits { go(to: 0) }
        return true
    }
}
