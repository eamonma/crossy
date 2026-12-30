// The glass as a puck, and the mallets that hit it. A step finds where the two meet on the way and goes on from there,
// so nothing passes through anything however fast. Pure.

import Foundation
import simd

/// What was met in a step, by how fast.
struct HockeyKnocks: Equatable, Sendable {
    var wall = 0.0
    /// Which wall: -1 the left one, 1 the right one, 0 an end.
    var side = 0
    var post = 0.0
    /// By a mallet.
    var mallet = 0.0
}

public struct HockeyMallet: Equatable, Codable, Sendable {
    private static let own = HockeyNumbers.own.mallet
    public static let radius = own.radius
    public internal(set) var at: SIMD2<Double>
    /// Where it was before this step.
    var was: SIMD2<Double>
    var speed = SIMD2(0.0, 0.0)

    init(at: SIMD2<Double>) { (self.at, was) = (at, at) }
    /// To exactly here in one step. A finger's speed is a little uneven, so what it gives the glass is evened out.
    mutating func move(to p: SIMD2<Double>, _ dt: Double) {
        (was, at) = (at, p)
        speed += ((at - was) / dt - speed) * (1 - exp(-dt / Self.own.evens))
        let fast = speed.length
        if fast > Self.own.fastest { speed *= Self.own.fastest / fast }
    }
}

public struct HockeyPuck: Equatable, Codable, Sendable {
    private static let own = HockeyNumbers.own.glass
    private static let goes = HockeyNumbers.own.rink.goes
    public static let radius = own.radius
    /// No hit sends it faster, at the pace of the ice this was tuned on (HockeyRink.pace).
    static let fastest = own.fastest
    /// How much of its speed comes back off a wall.
    static let wall = own.wall

    public internal(set) var at: SIMD2<Double>
    var speed = SIMD2(0.0, 0.0)
    /// The end whose goal it has gone into.
    var goal: HockeyRink.Side?

    init(at: SIMD2<Double>, speed: SIMD2<Double> = .zero) { (self.at, self.speed) = (at, speed) }

    mutating func step(among mallets: [HockeyMallet], in rink: HockeyRink, _ dt: Double, _ knocks: inout HockeyKnocks) {
        guard goal == nil else { return }
        let fast = speed.length
        if fast > 0 {
            let dragged: Double = fast * exp(-Self.own.drag * dt)
            let gripped: Double = Self.own.grip * rink.pace * dt
            speed *= max(0, dragged - gripped) / fast
        }
        let from = at
        var to = from + speed * dt
        for mallet in mallets {
            guard let hit = meet(mallet, from: from, to: to) else { continue }
            let (along, n) = hit
            let into = simd_dot(speed - mallet.speed, n)
            if into < 0 {
                speed -= n * (1 + Self.own.mallet) * into
                knocks.mallet = max(knocks.mallet, -into)
                let now = speed.length
                let most = Self.fastest * rink.pace
                if now > most { speed *= most / now }
            }
            // On from where they met with what is left of the step, and never left inside the mallet.
            to = from + (to - from) * along + speed * dt * (1 - along)
            let off = to - mallet.at
            let far = off.length
            if far < Self.reach { to = mallet.at + (far < 1e-6 ? n : off / far) * (Self.reach + 0.01) }
        }
        at = to
        meetWalls(rink, &knocks)
        for mallet in mallets { slipOut(from: mallet, rink) }
    }

    private static let reach = radius + HockeyMallet.radius
    /// How far along the step they meet, and which way that pushes the glass.
    private func meet(
        _ mallet: HockeyMallet, from: SIMD2<Double>, to: SIMD2<Double>
    ) -> (along: Double, way: SIMD2<Double>)? {
        let a = from - mallet.was
        let b = (to - from) - (mallet.at - mallet.was)
        let c = simd_dot(a, a) - Self.reach * Self.reach
        var along = -1.0
        if c <= 0 {
            along = 0
        } else {
            let (aa, bb) = (simd_dot(b, b), simd_dot(a, b))
            let d = bb * bb - aa * c
            if aa > 0, bb < 0, d >= 0 { along = (-bb - d.squareRoot()) / aa }
            if along > 1 { return nil }
        }
        guard along >= 0 else { return nil }
        let n = a + b * along
        return (along, n / max(n.length, 1e-9))
    }

    private mutating func meetWalls(_ rink: HockeyRink, _ knocks: inout HockeyKnocks) {
        if rink.isOpen(at) {
            if at.y < rink.top - Self.goes { goal = .far } else if at.y > rink.bottom + Self.goes { goal = .near }
            guard goal == nil else { return }
            for post in rink.posts {
                let off = at - post
                let (far, room) = (off.length, Self.radius + HockeyRink.post)
                guard far < room, far > 1e-6 else { continue }
                let n = off / far
                at = post + n * room
                let into = simd_dot(speed, n)
                guard into < 0 else { continue }
                speed -= n * (1 + Self.wall) * into
                knocks.post = max(knocks.post, -into)
            }
            return
        }
        // In a corner it may meet two.
        for _ in 0..<2 {
            let (out, n) = rink.wall(at)
            let over = out + Self.radius
            guard over > 0 else { return }
            at -= n * over
            let into = simd_dot(speed, n)
            guard into > 0 else { continue }
            speed -= n * (1 + Self.wall) * into
            if into > knocks.wall { (knocks.wall, knocks.side) = (into, abs(n.x) > 0.5 ? (n.x > 0 ? 1 : -1) : 0) }
        }
    }

    /// Pressed between a mallet and the wall it slips out along the wall, to whichever side is nearer.
    private mutating func slipOut(from mallet: HockeyMallet, _ rink: HockeyRink) {
        let off = at - mallet.at
        guard off.length < Self.reach - 0.02, goal == nil else { return }
        let from = atan2(off.y, off.x)
        for i in 1...90 {
            for side in [-1.0, 1] {
                let a = from + side * Double(i) * .pi / 90
                let to = mallet.at + SIMD2(cos(a), sin(a)) * (Self.reach + 0.01)
                guard rink.wall(to).out + Self.radius <= 0.05 else { continue }
                let way = to - at
                // It leaves the way it slipped, at a modest speed.
                let fast = min(Self.own.slips.most, max(Self.own.slips.least, speed.length * Self.own.slips.share))
                speed = way / max(way.length, 1e-9) * fast
                at = to
                return
            }
        }
    }
}
