// The crew's table as something to use. It comes up large when it is touched, so that its rim can be turned and
// the floor goes back in time, and has a bell that stands while there is sound and lies on its side while there
// is none. Set back on it, the crystal has the whole floor play. Pure.

import Foundation
import simd

public struct FloorBell: Sendable {
    /// Its height, and how far out on the table it stands, in the table's radii.
    static let high: Float = 0.42
    static let out: Float = 0.83
    public internal(set) var isUp = false
    /// 1 while it stands, and 0 lying down.
    public internal(set) var stands: Float = 0
    var standsSpeed: Float = 0
    var swing: Float = 0
    var swingSpeed: Float = 0
}

extension FloorWorld {
    /// The slab at a point, if it is there at the time the table is turned to.
    public func slab(at p: SIMD2<Float>) -> Int? { plan.slab(at: p).flatMap { here[$0] > 0.5 ? $0 : nil } }

    // MARK: - Up, and turned

    public mutating func raiseTable(_ up: Bool) { isRaised = up }
    /// A finger on the rim, at this point of the screen.
    public mutating func takeTable(at p: SIMD2<Float>) {
        touch()
        turning.take(at: angle(of: p))
    }
    public mutating func turnTable(to p: SIMD2<Float>) { turning.drag(to: angle(of: p)) }
    /// Let go, the finger going at so many points a second.
    public mutating func letGoTable(at p: SIMD2<Float>, speed: SIMD2<Float>) {
        let way = p - tableSeen.at
        turning.letGo(speed: (way.x * speed.y - way.y * speed.x) / max(200, simd_length_squared(way)))
    }
    /// Back to when so many puzzles were solved, and kept there.
    public mutating func turnBack(to shown: Int) {
        touch()
        turning.hold(shown)
    }
    /// It comes forward to today by itself.
    public mutating func turnForward() { turning.letGo(speed: 0) }

    private func angle(of p: SIMD2<Float>) -> Float {
        let way = p - tableSeen.at
        return atan2(way.y, way.x)
    }
    /// The middle of the table's top on the screen, and its radius there.
    public var tableSeen: (at: SIMD2<Float>, radius: Float) {
        let seen = camera.see(SIMD3(0, 0, table.top), in: frame)
        return (seen.at, table.radius * seen.scale)
    }
    public enum TablePart: Sendable { case rim, bell }
    /// What of the table is at a point of the screen. The crystal in its seat is the crystal's.
    public func table(at p: SIMD2<Float>) -> TablePart? {
        let seen = tableSeen
        if seen.radius > 38 {
            let pose = bellPose
            let at = camera.see(pose.at + pose.turn.act(SIMD3(0, 0, pose.size / 2)), in: frame)
            if simd_distance(p, at.at) < max(20, pose.size * at.scale * 0.8) { return .bell }
        }
        return simd_distance(p, seen.at) < max(24, seen.radius * 1.15) ? .rim : nil
    }

    mutating func stepTurning(_ dt: Float) -> Bool {
        let was = shown
        var isBusy = turning.step(dt, isCalm: isCalm)
        if shown != was { told.append(.night) }
        let now = turning.shown
        if turning.isAway || isBusy || here.contains(where: { $0 < 1 }) {
            for index in here.indices { here[index] = clamp((now - Float(index) - 0.25) / 0.5, 0, 1) }
            comeIn(now)
        }
        let to: Float = isRaised || turning.isAway ? 1 : 0
        spring(&raised, &raisedSpeed, to: to, hz: 2.6, damp: isCalm ? 1 : 0.7, dt)
        if abs(raisedSpeed) > 0.004 || abs(raised - to) > 0.002 { isBusy = true } else { (raised, raisedSpeed) = (to, 0) }
        return ring(dt) || isBusy
    }
    /// The whole floor is as large as it was then, and the view comes in on it.
    private mutating func comeIn(_ shown: Float) {
        let (low, high) = (edges[Int(shown.rounded(.down))], edges[Int(shown.rounded(.up))])
        let t = shown - shown.rounded(.down)
        fit(
            FloorBox(
                left: mix(low.left, high.left, t), top: mix(low.top, high.top, t), right: mix(low.right, high.right, t),
                bottom: mix(low.bottom, high.bottom, t)))
    }

    // MARK: - The bell

    /// There is sound now, or there is none.
    public mutating func setSound(_ on: Bool) {
        bell.isUp = on
        if on, !isCalm { bell.swingSpeed = 12 }
    }
    private mutating func ring(_ dt: Float) -> Bool {
        var now = bell
        let to: Float = now.isUp ? 1 : 0
        spring(&now.stands, &now.standsSpeed, to: to, hz: now.isUp ? 3.2 : 2.2, damp: isCalm ? 1 : 0.6, dt)
        if now.stands < 0 { (now.stands, now.standsSpeed) = (0, now.standsSpeed * (isCalm ? 0 : -0.3)) }
        let falls = abs(now.standsSpeed) > 0.01 || abs(now.stands - to) > 0.004
        if !falls { (now.stands, now.standsSpeed) = (to, 0) }
        let w: Float = 2 * .pi * 2.9
        now.swingSpeed += (-w * w * now.swing - 4.4 * now.swingSpeed) * dt
        now.swing += now.swingSpeed * dt
        let rings = abs(now.swing) + abs(now.swingSpeed) * 0.05 > 0.004
        if !rings { (now.swing, now.swingSpeed) = (0, 0) }
        bell = now
        return falls || rings
    }
    /// Where the bell stands. It goes over its lip, and lies on that and its shoulder.
    public var bellPose: FloorPose {
        let r = table.radius
        let size = r * FloorBell.high
        let around = 0.75 + -turning.turn
        let tip = (1 - clamp(bell.stands, 0, 1.06)) * 1.83 + bell.swing * 0.5
        let z = SIMD3<Float>(0, 0, 1)
        let facing = simd_quatf(angle: around + .pi / 2, axis: z)
        let turn = facing * simd_quatf(angle: tip, axis: SIMD3(0, 1, 0))
        let lip = SIMD3<Float>((tip >= 0 ? 0.5 : -0.5) * size, 0, 0)
        let foot = simd_quatf(angle: around, axis: z).act(SIMD3(r * FloorBell.out, 0, table.top))
        return FloorPose(at: foot + facing.act(lip) - turn.act(lip), turn: turn, size: size)
    }

    // MARK: - The floor plays

    mutating func stepPlaying(_ dt: Float) -> Bool {
        let to: Float = playing == nil ? 1 : 0
        var isBusy = figures != to
        if isBusy { figures = abs(figures - to) < 0.01 ? to : ease(figures, to: to, rate: 9, dt) }
        guard var now = playing else { return isBusy }
        isBusy = true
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
