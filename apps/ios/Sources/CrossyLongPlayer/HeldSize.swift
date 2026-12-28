// How large a puzzle's back is in the hand (vectors/long-player/held.json). The front is seen through the crystal, which
// makes it larger, and the back lies on the crystal's foot with no glass before it. So the back is a larger thing than
// what is on the foot, and comes to its size as it turns. Pure. The twin of packages/long-player/src/held.ts.

import Foundation

public struct Sides: Equatable, Sendable {
    public let wide: Double
    public let tall: Double
    public var longer: Double { max(wide, tall) }

    public init(wide: Double, tall: Double) { (self.wide, self.tall) = (wide, tall) }
}

/// How large one side of the front is seen, before the distance of the eye. `side` is of the longer.
private func seen(_ side: Double) -> Double {
    let held = LongPlayer.numbers.held
    let s = min(held.half, held.half * side / held.shows)
    return s * (held.lens.near - held.lens.far * s * s)
}

extension LongPlayer {
    /// The back's own sides, the longer 1000: the shape its front is seen in through the glass.
    public static func sides(rows: Double, cols: Double) -> Sides {
        let longer = max(rows, cols)
        let whole = seen(1)
        return Sides(wide: 1000 * seen(cols / longer) / whole, tall: 1000 * seen(rows / longer) / whole)
    }

    /// Half the back's sides as it lies on the crystal's foot, in the crystal's radii. At rest it is as large on the
    /// screen as the front is there. `eye` is the camera's focal length over the crystal's radius on the screen, and
    /// `turn` how far it is turned about the upright: 0 is the front at rest and a half turn the back.
    public static func heldHalf(_ sides: Sides, eye: Double, turn: Double) -> Sides {
        let held = numbers.held
        let t = min(1, max(0, -cos(turn) / held.grown))
        let grown = t * t * (3 - 2 * t)
        let rest = seen(1) * (eye - held.middle) / (eye + held.lens.deep)
        let half = held.half + (rest - held.half) * grown
        return Sides(wide: sides.wide / sides.longer * half, tall: sides.tall / sides.longer * half)
    }
}
