// The crew's table as something to use. It comes up large when it is touched, so that its rim can be turned and
// the floor goes back in time. Only its own angle answers the finger: the view keeps still, and a puzzle that goes
// or comes does that by itself. Set back on it, the crystal has the whole floor play. Pure.

import Foundation
import simd

extension FloorWorld {
    /// The slab at a point, if it is there at the time the table is turned to.
    public func slab(at p: SIMD2<Float>) -> Int? { plan.slab(at: p).flatMap { here[$0] > 0.5 ? $0 : nil } }

    // MARK: - Up, and turned

    public mutating func raiseTable(_ up: Bool) { isRaised = up }
    /// A finger on the rim, at this point of the screen. Close up, all of the floor is shown first.
    public mutating func takeTable(at p: SIMD2<Float>) {
        touch()
        showAll()
        turning.take(at: angle(of: p))
    }
    public mutating func turnTable(to p: SIMD2<Float>) {
        guard hockey == nil else { return }
        let off = simd_distance(p, stands.at)
        // Until the floor is all in view, and across the middle of the table, the finger goes and nothing else.
        guard !isNear, off > stands.radius * 0.35 else { return turning.follow(to: angle(of: p)) }
        let was = turning.turn
        turning.drag(to: angle(of: p), slack: 0.6 / off)
        if turning.turn != was { rings.handMoves() }
    }
    /// Let go, the finger going at so many points a second.
    public mutating func letGoTable(at p: SIMD2<Float>, speed: SIMD2<Float>) {
        let off = simd_distance(p, stands.at)
        guard !isNear, off > stands.radius * 0.35 else { return turning.letGo(speed: 0) }
        let soon: Float = 0.004
        turning.letGo(speed: remainder(angle(of: p + speed * soon) - angle(of: p), 2 * .pi) / soon)
    }
    /// Back to when so many puzzles were solved, and kept there.
    public mutating func turnBack(to shown: Int) {
        touch()
        showAll()
        turning.hold(shown)
    }
    /// How far it is turned from today, in radians. The rim's hint is no turning.
    public var turnedBack: Float { turning.isRocking ? 0 : abs(turning.turn) }
    /// It comes forward to today by itself.
    public mutating func turnForward() { turning.letGo(speed: 0) }

    /// How far round a point of the screen is, on the top of the table as it will stand: it may still be coming up.
    private func angle(of p: SIMD2<Float>) -> Float {
        let on = whole.floor(at: p, in: frame, high: tableUp(whole.scale) * FloorShapes.tableTop)
        return atan2(on.y, on.x)
    }
    private var stands: (at: SIMD2<Float>, radius: Float) {
        let up = tableUp(whole.scale)
        let seen = whole.see(SIMD3(0, 0, up * FloorShapes.tableTop), in: frame)
        return (seen.at, up * seen.scale)
    }
    /// The middle of the table's top on the screen, and its radius there.
    public var tableSeen: (at: SIMD2<Float>, radius: Float) {
        let seen = camera.see(SIMD3(0, 0, table.top), in: frame)
        return (seen.at, table.radius * seen.scale)
    }
    /// Whether a point of the screen is on the table's rim. The crystal in its seat is the crystal's.
    public func isRim(at p: SIMD2<Float>) -> Bool {
        let seen = tableSeen
        return simd_distance(p, seen.at) < max(24, seen.radius * 1.15)
    }

    /// How far down a puzzle that has gone is, and how much smaller.
    public static let sinks: (down: Float, smaller: Float) = (0.3, 0.1)
    /// How a puzzle lies while it goes or comes: how high, how large, and how much of it has faded into the ground. It
    /// sinks away, and never rises: the table and its chairs stand over the puzzles round them, and one that rose
    /// would come up through a seat. With less motion it only fades.
    public func lies(_ index: Int) -> (high: Float, size: Float, faded: Float) {
        let gone = 1 - here[index]
        let moves = isCalm ? 0 : gone
        return (rocking[index].sink - Self.sinks.down * moves, 1 - Self.sinks.smaller * moves, gone)
    }

    mutating func stepTurning(_ dt: Float) -> Bool {
        var isBusy = turning.step(dt, isCalm: isCalm)
        let crossed = turning.takeCrossings()
        for _ in 0..<crossed { told.append(.night) }
        if crossed > 0 { (isLaying, isStirred) = (true, true) }
        isBusy = layDown(dt) || isBusy
        // Still for a moment, whoever would stand elsewhere at this time may go there.
        // A finger turns it between two steps, so this goes by where it was at the last one.
        stillFor = turning.turn != turnedTo || crossed > 0 || !turning.isSettled ? 0 : stillFor + dt
        rings.turns(by: turning.turn - turnedTo, dt)
        turnedTo = turning.turn
        if isStirred {
            isBusy = true
            if stillFor > 0.45 {
                isStirred = false
                told.append(.still)
            }
        }
        let to: Float = isRaised || (turning.isAway && !turning.isRocking) ? 1 : 0
        spring(&raised, &raisedSpeed, to: to, hz: 2.6, damp: isCalm ? 1 : 0.7, dt)
        if abs(raisedSpeed) > 0.004 || abs(raised - to) > 0.002 { isBusy = true } else { (raised, raisedSpeed) = (to, 0) }
        return isBusy
    }
    /// Each puzzle that has gone sinks away, and each that has come rises to its place, by itself.
    private mutating func layDown(_ dt: Float) -> Bool {
        guard isLaying else { return false }
        isLaying = false
        for index in here.indices {
            let to: Float = index < turning.laid ? 1 : 0
            guard laying[index] != to else { continue }
            laying[index] = to > laying[index] ? min(1, laying[index] + dt / 0.26) : max(0, laying[index] - dt / 0.24)
            here[index] = smooth(0, 1, laying[index])
            isLaying = true
        }
        return isLaying
    }

    // MARK: - The floor plays

    /// How a puzzle stands while the floor plays. All of them are flat before a table that comes up is over them.
    public func plays(_ index: Int) -> FloorPerformance.Slab? { playing?.slab(index, covered: raised) }

    mutating func stepPlaying(_ dt: Float) -> Bool {
        let to: Float = playing == nil ? 1 : 0
        var isBusy = figures != to
        if isBusy { figures = abs(figures - to) < 0.01 ? to : ease(figures, to: to, rate: 9, dt) }
        guard var now = playing else { return isBusy }
        isBusy = true
        // Not before the table is down again: the puzzles beside it are the first to turn over.
        if !now.hasStarted, !now.isStopped, raised > 0.02 { return true }
        let begun = now.begun
        let goesOn = now.step(dt)
        if now.begun > begun { told.append(.plays) }
        playing = goesOn ? now : nil
        return isBusy
    }
    /// Where the picture that all of them make is on the screen, and how large.
    public var pictured: (at: SIMD2<Float>, size: Float) {
        let e = plan.edges
        let seen = camera.see(SIMD3((e.left + e.right) / 2, -(e.top + e.bottom) / 2, 0), in: frame)
        return (seen.at, min(e.right - e.left, e.bottom - e.top) * seen.scale * 1.42)
    }
}
