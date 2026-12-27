// The shapes: a slab with a rolled edge, and things thrown on a wheel, the table and the crystal, with the
// shell chairs. Each corner is its place, the way it faces, and one number more for the shader.

import Foundation
import simd

public struct FloorCorner: Sendable {
    public let place: SIMD3<Float>
    public let way: SIMD3<Float>
    public let part: Float
}

public enum FloorShapes {
    /// A slab's thickness.
    public static let thick: Float = 0.075
    /// The table's top, for a radius of one.
    public static let tableTop: Float = 0.565
    /// The crystal: a straight wall and a shallow dome over that, on a flat foot of radius one. A dome alone
    /// keeps the light it gathers under itself; the wall is what lets the sun out on the far side as a bright
    /// line with its colours at the end.
    public static let crystalWall: Float = 0.85
    public static let crystalHigh: Float = 1.1
    /// The ball the dome is cut from.
    public static let crystalBall: (radius: Float, middle: Float) = {
        let c = crystalHigh - crystalWall
        let r = (1 + c * c) / (2 * c)
        return (r, crystalHigh - r)
    }()

    /// One across, to be cut to its own size as it is drawn. The number is 0 on top, 1 on the side, 2 beneath.
    public static func slab() -> [FloorCorner] {
        let (corner, roll): (Float, Float) = (0.05, 0.02)
        struct Ring {
            var points: [(SIMD3<Float>, SIMD3<Float>)]
            var part: Float
        }
        func ring(_ inset: Float, _ z: Float, _ out: Float, _ up: Float, _ part: Float) -> Ring {
            var points: [(SIMD3<Float>, SIMD3<Float>)] = []
            for (k, side) in [SIMD2<Float>(1, 1), SIMD2(-1, 1), SIMD2(-1, -1), SIMD2(1, -1)].enumerated() {
                for step in 0...4 {
                    let a = (Float(k) + Float(step) / 4) * .pi / 2
                    let (way, r) = (SIMD2(cos(a), sin(a)), corner - inset)
                    points.append(
                        (SIMD3(side * (0.5 - corner) + way * r, z), simd_normalize(SIMD3(way * out, up))))
                }
            }
            return Ring(points: points, part: part)
        }
        var rings = (0...4).map { k in
            let a = Float(k) / 4 * .pi / 2
            return ring(roll * (1 - sin(a)), -roll * (1 - cos(a)), sin(a), cos(a), 0)
        }
        rings.append(ring(0, -roll * 1.1, 1, 0, 1))
        rings.append(ring(0, -thick + 0.012, 1, 0, 1))
        rings.append(ring(0.012, -thick, 0.5, -1, 2))
        var out: [FloorCorner] = []
        func put(_ p: (SIMD3<Float>, SIMD3<Float>), _ part: Float) {
            out.append(FloorCorner(place: p.0, way: p.1, part: part))
        }
        let count = rings[0].points.count
        for i in 0..<count {
            let j = (i + 1) % count
            put((SIMD3(0, 0, 0), SIMD3(0, 0, 1)), 0)
            put(rings[0].points[i], 0)
            put(rings[0].points[j], 0)
            for (a, b) in zip(rings, rings.dropFirst()) {
                for corner in [a.points[i], b.points[i], b.points[j], a.points[i], b.points[j], a.points[j]] {
                    put(corner, b.part)
                }
            }
            // Beneath, for when it is turned over.
            let (low, down) = (rings[rings.count - 1].points, SIMD3<Float>(0, 0, -1))
            put((SIMD3(0, 0, -thick), down), 2)
            put((low[j].0, down), 2)
            put((low[i].0, down), 2)
        }
        return out
    }

    /// Thrown on a wheel: a line from its foot to its top, how far from the middle and how high, turned
    /// round. A corner given twice is a sharp one.
    static func thrown(
        _ line: [SIMD2<Float>], around: Int, part: (_ high: Float, _ far: Float) -> Float
    ) -> [FloorCorner] {
        let ways = line.indices.map { i -> SIMD2<Float> in
            func next(_ step: Int) -> SIMD2<Float> {
                guard line.indices.contains(i + step), simd_distance(line[i], line[i + step]) > 1e-6 else { return line[i] }
                return line[i + step]
            }
            let d = next(1) - next(-1)
            return SIMD2(d.y, -d.x) / max(1e-9, simd_length(d))
        }
        var out: [FloorCorner] = []
        for i in line.indices.dropLast() where simd_distance(line[i], line[i + 1]) > 1e-6 {
            let which = part((line[i].y + line[i + 1].y) / 2, (line[i].x + line[i + 1].x) / 2)
            for k in 0..<around {
                func at(_ i: Int, _ k: Int) -> FloorCorner {
                    let a = Float(k) / Float(around) * 2 * .pi
                    let (c, s) = (cos(a), sin(a))
                    return FloorCorner(
                        place: SIMD3(line[i].x * c, line[i].x * s, line[i].y),
                        way: SIMD3(ways[i].x * c, ways[i].x * s, ways[i].y), part: which)
                }
                out += [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k)]
            }
        }
        return out
    }

    private static func arc(
        _ middle: SIMD2<Float>, _ radius: Float, from: Float, to: Float, steps: Int
    ) -> [SIMD2<Float>] {
        (0...steps).map { i in
            let a = from + (to - from) * Float(i) / Float(steps)
            return middle + SIMD2(cos(a), sin(a)) * radius
        }
    }

    /// The crew's table on one foot, its radius one. The number is 1 on the top and 2 on the sloped edge round
    /// that, which has the ribs.
    public static func table() -> [FloorCorner] {
        let foot: [SIMD2<Float>] = [
            SIMD2(0, 0), SIMD2(0.52, 0), SIMD2(0.52, 0), SIMD2(0.53, 0.02), SIMD2(0.4, 0.06), SIMD2(0.2, 0.12),
            SIMD2(0.12, 0.22), SIMD2(0.11, 0.32), SIMD2(0.17, 0.4), SIMD2(0.36, 0.44), SIMD2(0.8, 0.455),
            SIMD2(0.95, 0.465),
        ]
        let lip = arc(SIMD2(0.975, 0.49), 0.025, from: -.pi / 2, to: 0, steps: 4)
        let slope: [SIMD2<Float>] = [SIMD2(1, 0.505), SIMD2(1, 0.505), SIMD2(0.935, tableTop), SIMD2(0.935, tableTop)]
        return thrown(foot + lip + slope + [SIMD2(0, tableTop)], around: 120) { high, far in
            high > 0.564 ? 1 : high > 0.506 && far > 0.93 ? 2 : 0
        }
    }

    /// The bell on its foot, which is one from its middle to its edge. The dome stands to the back of that, and
    /// before it is room for the mark that says whether there is sound. The number is 1 on the foot's top and 2 on
    /// the brass.
    public static func bell() -> [FloorCorner] {
        let roll = arc(SIMD2(0.94, 0.12), 0.06, from: 0, to: .pi / 2, steps: 6)
        let foot = thrown(
            [SIMD2(0, 0), SIMD2(0.96, 0), SIMD2(0.96, 0), SIMD2(1, 0.03), SIMD2(1, 0.12)] + roll.dropFirst()
                + [SIMD2(0.9, 0.18), SIMD2(0.86, 0.165), SIMD2(0, 0.165)], around: 72
        ) { high, far in far < 0.94 && high > 0.1 ? 1 : 0 }
        // A rolled lip, a hair over the foot, and a round dome from that.
        let lip = arc(SIMD2(0.655, 0.255), 0.032, from: -2.4, to: 2.2, steps: 10)
        let dome = (0...20).map { i -> SIMD2<Float> in
            let a = 0.06 + Float(i) / 20 * (.pi / 2 - 0.19)
            return SIMD2(0.605 * cos(a), 0.27 + 0.52 * sin(a))
        }
        let neck: [SIMD2<Float>] = [SIMD2(0.076, 0.8), SIMD2(0.076, 0.83), SIMD2(0.076, 0.83), SIMD2(0, 0.83)]
        let brass = thrown([SIMD2(0.2, 0.17), SIMD2(0.2, 0.225), SIMD2(0.6, 0.225)] + lip + dome + neck, around: 72) { _, _ in 2 }
        return foot + brass.map(back)
    }
    /// Its button, up. It goes down by `buttonGoes`.
    public static func button() -> [FloorCorner] {
        let edge = arc(SIMD2(0.165, 0.96), 0.03, from: -.pi / 2, to: 1.1, steps: 6)
        let cap = arc(SIMD2(0, 0.64), 0.375, from: 1.1, to: .pi / 2, steps: 5).map { SIMD2(max(0, $0.x), $0.y) }
        return thrown(
            [SIMD2(0.05, 0.6), SIMD2(0.05, 0.93), SIMD2(0.05, 0.93)] + edge + cap, around: 48
        ) { _, _ in 2 }.map(back)
    }
    public static let buttonGoes: Float = 0.085
    static let bellBack: Float = 0.24
    private static func back(_ corner: FloorCorner) -> FloorCorner {
        FloorCorner(place: corner.place + SIMD3(0, bellBack, 0), way: corner.way, part: corner.part)
    }

    /// The crystal, its shoulder a little rounded. The number is 1 on its foot and 2 on its shoulder.
    public static func crystal() -> [FloorCorner] {
        let ball = crystalBall
        let from = asin((crystalWall - ball.middle) / ball.radius)
        let dome = arc(SIMD2(0, ball.middle), ball.radius, from: from, to: .pi / 2, steps: 28)
            .map { SIMD2(max(0, $0.x), $0.y) }
        // From the wall over to the dome, as a hand would have ground it.
        let shoulder = arc(SIMD2(0.955, crystalWall - 0.035), 0.045, from: 0, to: 1.12, steps: 6)
        let low: [SIMD2<Float>] = [
            SIMD2(0, 0), SIMD2(0.97, 0), SIMD2(0.97, 0), SIMD2(1, 0.03), SIMD2(1, 0.03), SIMD2(1, crystalWall - 0.035),
        ]
        return thrown(low + shoulder + dome.dropFirst(2), around: 112) { high, far in
            high <= 0 && far < 0.98 ? 1 : high > crystalWall - 0.045 && far > 0.95 ? 2 : 0
        }
    }

    /// A shell chair, its back to -y, about one across. The number is 1 on its seat.
    public static func chair() -> [FloorCorner] {
        var out: [FloorCorner] = []
        func four(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>, _ d: SIMD3<Float>, _ part: Float) {
            for (p, q, r) in [(a, b, c), (a, c, d)] {
                let way = simd_cross(q - p, r - p)
                guard simd_length(way) > 1e-9 else { continue }
                out += [p, q, r].map { FloorCorner(place: $0, way: simd_normalize(way), part: part) }
            }
        }
        // Round from one arm to the other by the back, which is the highest.
        let n = 40
        func line(_ i: Int) -> [SIMD3<Float>] {
            let u = Float(i) / Float(n) * 2 - 1
            let a = -Float.pi / 2 + u * 2.25
            let high = 0.34 + 0.42 * pow(max(0, cos(u * .pi / 2)), 0.8)
            return [
                SIMD2(0.3, 0), SIMD2(0.44, 0.12), SIMD2(0.49, high * 0.7), SIMD2(0.5, high), SIMD2(0.465, high + 0.03),
                SIMD2(0.43, high), SIMD2(0.4, 0.3),
            ].map { SIMD3(cos(a) * $0.x, sin(a) * $0.x, $0.y) }
        }
        for i in 0..<n {
            let (a, b) = (line(i), line(i + 1))
            for k in 0..<(a.count - 1) { four(a[k], b[k], b[k + 1], a[k + 1], 0) }
        }
        for i in 0..<n {
            func rim(_ k: Int, _ r: Float, _ z: Float) -> SIMD3<Float> {
                let a = Float(k) / Float(n) * 2 * .pi
                return SIMD3(cos(a) * r, sin(a) * r, z)
            }
            four(rim(i, 0.3, 0), rim(i + 1, 0.3, 0), rim(i + 1, 0.44, 0.2), rim(i, 0.44, 0.2), 0)
            four(rim(i, 0.44, 0.2), rim(i + 1, 0.44, 0.2), rim(i + 1, 0.4, 0.27), rim(i, 0.4, 0.27), 1)
            four(SIMD3(0, 0, 0.25), rim(i, 0.4, 0.27), rim(i + 1, 0.4, 0.27), SIMD3(0, 0, 0.25), 1)
        }
        return out
    }
}
