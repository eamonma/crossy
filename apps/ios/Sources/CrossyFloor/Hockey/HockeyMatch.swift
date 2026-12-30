// A match: first to five, whoever let the goal in serves, and seven seconds in one half gives the glass to the other.
// Nothing is on a clock, and nothing moves until somebody serves. Physics goes in steps of one length, and what is
// drawn is between two of them. Pure.

import Foundation
import simd

public struct HockeyScore: Equatable, Codable, Sendable {
    public var mine = 0
    public var theirs = 0
    public init(mine: Int = 0, theirs: Int = 0) { (self.mine, self.theirs) = (mine, theirs) }
}

public enum HockeyEvent: Equatable, Codable, Sendable {
    /// By whose mallet, and how hard, 0 to 1.
    case hit(Double, HockeyRink.Side)
    /// -1 the left wall, 1 the right one, 0 an end.
    case wall(Double, side: Int)
    /// Off a post.
    case miss(Double)
    /// Into the goal at this end.
    case goal(HockeyRink.Side)
    /// It has been too long in one half, and goes over.
    case over
}

/// The glass as it goes over the line: all that either half is ever told of the other.
struct HockeyCrossing: Equatable, Codable, Sendable {
    var at: SIMD2<Double>
    var speed: SIMD2<Double>
    /// When, in seconds of the match.
    var time: Double
}

/// One half of the ice, worked out by itself with its own mallet. The glass is in it or it is not, and only this half
/// says whether it went into this end's goal.
struct HockeyHalf: Codable, Sendable {
    let side: HockeyRink.Side
    let rink: HockeyRink
    var puck: HockeyPuck?

    init(_ side: HockeyRink.Side, in rink: HockeyRink) { (self.side, self.rink) = (side, rink) }

    mutating func take(_ crossing: HockeyCrossing) { puck = HockeyPuck(at: crossing.at, speed: crossing.speed) }
    /// One step. What it gives back has gone over the line and is no longer here.
    mutating func step(
        _ mallet: HockeyMallet, _ dt: Double, at time: Double, _ knocks: inout HockeyKnocks
    ) -> HockeyCrossing? {
        guard puck != nil else { return nil }
        puck!.step(among: [mallet], in: rink, dt, &knocks)
        let over = (puck!.at.y - rink.middle.y) * (side == .near ? -1 : 1)
        let goes = puck!.speed.y * (side == .near ? -1 : 1)
        guard puck!.goal == nil, over > 0, goes > 0 else { return nil }
        defer { puck = nil }
        return HockeyCrossing(at: puck!.at, speed: puck!.speed, time: time)
    }
}

/// All of a match is in this one value. It can be put away, written down and gone on with exactly as it was.
public struct HockeyMatch: Codable, Sendable {
    public struct Shown: Equatable, Codable, Sendable {
        /// Where the glass is, and how far down when that is less than nothing.
        public var glass: SIMD3<Double>
        public var mine: SIMD2<Double>
        public var theirs: SIMD2<Double>
    }

    private static let own = HockeyNumbers.own.match
    /// Goals to a match.
    public static let wins = own.wins
    /// Seconds in one half before the glass goes to the other.
    static let tooLong = own.tooLong
    /// Seconds with no hand on the phone before everything stops until there is one.
    static let rests = own.rests
    /// How far down under the ice it goes, in a goal and to be served.
    static let deep = own.deep

    public let rink: HockeyRink
    public private(set) var score = HockeyScore()
    /// Whoever has five. The next hit begins again.
    public private(set) var winner: HockeyRink.Side?
    private var halves: [HockeyHalf]
    /// Whose half the glass is in.
    private(set) var owner = HockeyRink.Side.near
    /// Seconds of play so far.
    private var time = 0.0
    /// Somebody has hit it since the match began.
    public private(set) var hasBegun = false
    private(set) var mine: HockeyMallet
    private var mind: HockeyMind
    public private(set) var shown: Shown
    /// The glass lies there to be served, and has not been.
    private(set) var isToServe = true
    private var serves = HockeyRink.Side.near
    /// Seconds until the glass is there again.
    private var waits = 0.0
    public var isHandDown = true

    private var aim: SIMD2<Double>
    private var left = 0.0
    private var before: SIMD2<Double>
    private var half = HockeyRink.Side.near
    private var since = 0.0
    private var alone = 0.0
    private var events: [HockeyEvent] = []

    public init(rink: HockeyRink, style: HockeyStyle, seed: UInt32) {
        self.rink = rink
        mind = HockeyMind(style, in: rink, seed: seed)
        mine = HockeyMallet(at: SIMD2(rink.middle.x, rink.bottom - Self.own.near))
        let lies = rink.serve(.near)
        halves = [HockeyHalf(.near, in: rink), HockeyHalf(.far, in: rink)]
        halves[0].puck = HockeyPuck(at: lies)
        (aim, before) = (mine.at, lies)
        shown = Shown(glass: SIMD3(lies, 0), mine: mine.at, theirs: mind.mallet.at)
    }

    /// The glass, in whichever half has it.
    var puck: HockeyPuck { halves[owner == .near ? 0 : 1].puck! }
    private mutating func put(_ puck: HockeyPuck, _ side: HockeyRink.Side) {
        (halves[0].puck, halves[1].puck) = (side == .near ? puck : nil, side == .far ? puck : nil)
        owner = side
    }

    public var isBetween: Bool { waits > 0 }
    /// Whether somebody else may have the far end now: between two points, or while the reader is to serve.
    public var canSeat: Bool { isBetween || isWaiting }
    /// An animal that plays like this has the far end from here, in a match of its own that the reader serves. False in the
    /// middle of a point. The mallet stays where it is.
    @discardableResult
    public mutating func seat(_ style: HockeyStyle) -> Bool {
        guard canSeat else { return false }
        let seed = UInt32(truncatingIfNeeded: Int(time / HockeyRink.step) &* 7919 &+ 17)
        mind = HockeyMind(style, in: rink, seed: seed, at: mind.mallet.at)
        (score, winner, hasBegun, serves) = (HockeyScore(), nil, false, .near)
        return true
    }
    /// A call has come, or the phone is locked: nothing moves until there is a hand on it again.
    public mutating func stop() { alone = Self.rests }
    /// The glass lies still until the reader hits it.
    var isWaiting: Bool { isToServe && waits <= 0 && serves == .near }
    /// The glass lies still, or as good as.
    var isStill: Bool { waits <= 0 && puck.speed.length < 30 }
    private var theirs: HockeyMallet { mind.mallet }

    // MARK: - Under a hand

    /// The mallet is to be here, and is there at the next step.
    public mutating func point(_ p: SIMD2<Double>) { aim = rink.keep(p, .near) }
    /// It is put down here, and hits nothing on the way.
    public mutating func place(_ p: SIMD2<Double>) {
        aim = rink.keep(p, .near)
        mine = HockeyMallet(at: aim)
        shown.mine = aim
    }
    public mutating func takeEvents() -> [HockeyEvent] {
        defer { events.removeAll(keepingCapacity: true) }
        return events
    }
    /// The glass is here and goes like this.
    mutating func start(_ puck: HockeyPuck) {
        half = puck.at.y > rink.middle.y ? .near : .far
        put(puck, half)
        (before, isToServe, waits, since, hasBegun) = (puck.at, false, 0, 0, true)
        shown.glass = SIMD3(puck.at, 0)
    }

    // MARK: - Time

    /// So much time goes by. False when nothing has moved, and there is nothing more to draw.
    @discardableResult
    public mutating func advance(_ seconds: Double) -> Bool {
        alone = isHandDown || (isWaiting && alone < Self.rests) ? 0 : alone + seconds
        guard alone < Self.rests else { return false }
        left += min(seconds, 0.05)
        let n = Int(left / HockeyRink.step + 1e-9)
        left -= Double(n) * HockeyRink.step
        let was = shown
        let from = mine.at
        var moves = false
        for i in 1...max(1, n) where n > 0 {
            let along = Double(i) / Double(n)
            mine.move(to: from + (aim - from) * along, HockeyRink.step)
            moves = tick() || moves
        }
        show()
        return moves || shown != was
    }

    /// One step. Whether anything goes on by itself.
    private mutating func tick() -> Bool {
        let dt = HockeyRink.step
        time += dt
        before = puck.at
        mind.ahead = score.theirs - score.mine
        if waits > 0 {
            waits -= dt
            _ = mind.wait(dt)
            if waits <= 0 { serve() }
            return true
        }
        var moves = false
        if isWaiting { moves = mind.wait(dt) } else { mind.step(puck, dt) }
        var knocks = HockeyKnocks()
        let (here, there) = owner == .near ? (0, 1) : (1, 0)
        let hitter = owner
        // What goes over the line is all the other half is told.
        if let crossing = halves[here].step(hitter == .near ? mine : theirs, dt, at: time, &knocks) {
            halves[there].take(crossing)
            owner = hitter == .near ? .far : .near
        }
        tell(knocks, by: hitter)
        if let goal = puck.goal { return into(goal) }
        guard !isWaiting else { return moves || mine.speed.length > 1 || puck.speed != .zero }
        timeHalf(dt)
        return true
    }
    private mutating func tell(_ knocks: HockeyKnocks, by side: HockeyRink.Side) {
        func force(_ v: Double) -> Double { min(1, v / 1700 / rink.pace) }
        if knocks.mallet > 0, isToServe {
            (isToServe, hasBegun) = (false, true)
            since = 0
            if winner != nil { (winner, score) = (nil, HockeyScore()) }
        }
        if knocks.mallet > 25 { events.append(.hit(force(knocks.mallet), side)) }
        if knocks.wall > 25 { events.append(.wall(force(knocks.wall), side: knocks.side)) }
        if knocks.post > 25 { events.append(.miss(force(knocks.post))) }
    }
    private mutating func into(_ goal: HockeyRink.Side) -> Bool {
        if goal == .far { score.mine += 1 } else { score.theirs += 1 }
        (waits, serves) = (Self.own.between, goal)
        events.append(.goal(goal))
        if max(score.mine, score.theirs) >= Self.wins {
            winner = goal == .far ? .near : .far
            // Whoever is here hits it when they want another.
            serves = .near
        }
        return true
    }
    private mutating func timeHalf(_ dt: Double) {
        let now = puck.at.y > rink.middle.y ? HockeyRink.Side.near : .far
        if now != half { (half, since) = (now, 0) }
        since += dt
        guard since > Self.tooLong else { return }
        (waits, serves) = (Self.own.between, now == .near ? .far : .near)
        events.append(.over)
    }
    private mutating func serve() {
        waits = 0
        var at = rink.serve(serves)
        // Never under a mallet that is there already.
        let room = HockeyPuck.radius + HockeyMallet.radius + 4
        for mallet in [mine, theirs] where (at - mallet.at).length < room {
            at.x = mallet.at.x + (mallet.at.x > rink.middle.x ? -room - 8 : room + 8)
        }
        put(HockeyPuck(at: at), serves)
        before = at
        (isToServe, half, since, alone) = (true, serves, 0, 0)
    }

    private mutating func show() {
        (shown.mine, shown.theirs) = (mine.at, theirs.at)
        if waits > 0 {
            let gone = Self.own.between - waits
            if gone < Self.own.falls {
                // Down in the middle of the goal, or where it lies.
                let along = gone / Self.own.falls
                var at = puck.at
                if let goal = puck.goal {
                    let end = goal == .far ? rink.top - Self.own.past : rink.bottom + Self.own.past
                    at.y += (end - at.y) * min(1, along * 2.5)
                    at.x += (min(rink.middle.x + 56, max(rink.middle.x - 56, at.x + puck.speed.x * 0.04)) - at.x) * min(1, along * 2.5)
                }
                shown.glass = SIMD3(at, -Self.deep * along * along)
            } else {
                let up = max(0, 1 - waits / Self.own.comes)
                shown.glass = SIMD3(rink.serve(serves), -Self.deep * (1 - up * up * (3 - 2 * up)))
            }
            return
        }
        var at = before + (puck.at - before) * (left / HockeyRink.step)
        // A mallet is drawn where the finger is, and the glass never in it.
        for mallet in [shown.mine, shown.theirs] {
            let off = at - mallet
            let room = HockeyPuck.radius + HockeyMallet.radius
            if off.length < room, off.length > 0.01 { at = mallet + off / off.length * room }
        }
        shown.glass = SIMD3(at, 0)
    }
}
