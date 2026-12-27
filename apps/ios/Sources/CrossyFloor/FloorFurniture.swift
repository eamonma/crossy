// The table and its chairs as things that stand on the floor: where they are, what is under them, and whether an
// animal stands before them or behind. Up to be turned they reach over the puzzles round them. Pure.

import Foundation
import simd

public struct FloorFurniture: Sendable {
    public struct Chair: Sendable {
        /// Its middle on the floor, how far across it is, and how far round the table it stands.
        public let at: SIMD2<Float>
        public let size: Float
        public let turn: Float
    }
    public let radius: Float
    public let chairs: [Chair]

    /// How far out a chair stands, and how far across it is, in the table's radii. More than seven are smaller.
    private static let out: Float = 1.12
    private static let sizes: (few: Float, many: Float) = (0.84, 0.62)

    /// `turns` go from the table's right toward the reader first.
    public init(radius: Float, turns: [Float]) {
        self.radius = radius
        let size = radius * (turns.count > 7 ? Self.sizes.many : Self.sizes.few)
        chairs = turns.map { Chair(at: SIMD2(cos($0), sin($0)) * Self.out * radius, size: size, turn: $0) }
    }

    /// How high the lowest thing over a point of the floor is, if anything stands there: the edge of a chair's seat,
    /// or the underside of the table.
    public func cover(at p: SIMD2<Float>) -> Float? {
        let over = chairs.filter { simd_distance(p, $0.at) < $0.size * 0.5 }.map { $0.size * 0.2 }
        return (over + (simd_length(p) < radius ? [radius * 0.455] : [])).min()
    }

    /// Whether something so wide, standing at a point of the floor, is before what it is seen against. It is drawn
    /// over all of that then, and otherwise under all of it, and never half through a chair.
    public func isBehind(_ p: SIMD2<Float>, wide: Float) -> Bool {
        func hides(_ at: SIMD2<Float>, _ reach: Float) -> Bool {
            // It stands up the screen, so it is seen against what is behind it and to that side.
            abs(p.x - at.x) < reach + wide * 0.5 && p.y < at.y + reach * 0.9 && p.y > at.y - reach - wide * 0.4
        }
        return chairs.contains { hides($0.at, $0.size * 0.5) } || hides(.zero, radius)
    }
}
