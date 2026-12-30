// Air hockey with the crew's glass (design/crews/AIR-HOCKEY.md). The rink it is played in, in its own points: the same
// on every phone and for every crew, as two people have to be in the same one. `x` goes right and `y` toward the
// reader, as on the floor. The numbers are in air-hockey.json. Pure.

import Foundation
import simd

extension SIMD2 where Scalar == Double {
    var length: Double { (x * x + y * y).squareRoot() }
}

public struct HockeyRink: Equatable, Codable, Sendable {
    public enum Side: String, Codable, Sendable { case near, far }

    private static let own = HockeyNumbers.own.rink
    /// Seconds in one step. Everything here is worked out in these and drawn between two of them.
    public static let step = 1 / HockeyNumbers.own.steps
    public static let corner = own.corner
    public static let post = own.post
    /// How many of these one place of the floor is, so that a daily is an eighth of the ice across and a little more.
    public static let perPlace = own.perPlace

    public let halfWidth: Double
    public let halfLength: Double
    /// The goal, across.
    public var mouth: Double { 2 * halfWidth * Self.own.gap }
    /// How much faster everything goes here than on the ice it was tuned on, so that a shot takes as long to get there.
    var pace: Double { halfLength / Self.own.tuned }
    public var middle: SIMD2<Double> { SIMD2(halfWidth, halfLength) }
    public var top: Double { 0 }
    public var bottom: Double { 2 * halfLength }

    public init() { (halfWidth, halfLength) = (Self.own.halfWidth, Self.own.halfLength) }

    /// How far a point is outside the wall, less than nothing for one inside, and the way out.
    func wall(_ p: SIMD2<Double>) -> (out: Double, way: SIMD2<Double>) {
        let d = p - middle
        let (sx, sy): (Double, Double) = (d.x < 0 ? -1 : 1, d.y < 0 ? -1 : 1)
        let q = SIMD2(abs(d.x) - (halfWidth - Self.corner), abs(d.y) - (halfLength - Self.corner))
        if q.x > 0, q.y > 0 {
            let far = q.length
            return (far - Self.corner, SIMD2(sx * q.x / far, sy * q.y / far))
        }
        return q.x > q.y ? (q.x - Self.corner, SIMD2(sx, 0)) : (q.y - Self.corner, SIMD2(0, sy))
    }
    /// In front of a gap there is no wall.
    func isOpen(_ p: SIMD2<Double>) -> Bool {
        abs(p.x - middle.x) < mouth / 2 && abs(p.y - middle.y) > halfLength - Self.own.open
    }
    var posts: [SIMD2<Double>] {
        [-1.0, 1].flatMap { x in [top, bottom].map { SIMD2(middle.x + x * mouth / 2, $0) } }
    }
    /// Whether the glass may be here.
    func holds(_ p: SIMD2<Double>) -> Bool { isOpen(p) || wall(p).out + HockeyPuck.radius <= 0.06 }

    /// The nearest a mallet can be to a point: in its own half and inside the wall. Its edge stays a glass's own radius from the
    /// line, so that one on the line is in reach of neither and never pinched between two.
    func keep(_ p: SIMD2<Double>, _ side: Side) -> SIMD2<Double> {
        let way: Double = side == .near ? 1 : -1
        let line = middle.y + way * (HockeyMallet.radius + HockeyPuck.radius)
        var at = p
        for _ in 0..<4 {
            if side == .near ? at.y < line : at.y > line { at.y = line }
            let (out, n) = wall(at)
            if out + HockeyMallet.radius > 0 { at -= n * (out + HockeyMallet.radius) }
        }
        return at
    }
    /// Where the glass lies to be served.
    func serve(_ side: Side) -> SIMD2<Double> { middle + SIMD2(0, side == .near ? Self.own.serve : -Self.own.serve) }
}

/// Numbers that look like chance and are always the same for one seed: mulberry32.
struct HockeyDice: Codable, Sendable {
    private var state: UInt32
    init(seed: UInt32) { state = seed }
    mutating func next() -> Double {
        state = state &+ 0x6D2B_79F5
        var t = (state ^ (state >> 15)) &* (1 | state)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Double(t ^ (t >> 14)) / 4_294_967_296
    }
    mutating func within(_ range: ClosedRange<Double>) -> Double {
        range.lowerBound + next() * (range.upperBound - range.lowerBound)
    }
}
