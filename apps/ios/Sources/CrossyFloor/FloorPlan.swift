// Where a crew's solved puzzles lie round its table (PROTOCOL.md section 12d, "Puzzles laid out"), and what is
// under a point of the floor. The server gives the places. Pure.
//
// Lengths here are in places: fifteen squares, a daily's side, is one. `x` grows to the right and `y` toward
// the reader, as on the wire, and the middle of the table's own square is 0, 0.

import simd

/// One puzzle's place, in squares: its top left square, and its size.
public struct FloorStone: Equatable, Sendable {
    public let number: Int
    public let x: Int
    public let y: Int
    public let cols: Int
    public let rows: Int
    public init(number: Int, x: Int, y: Int, cols: Int, rows: Int) {
        (self.number, self.x, self.y, self.cols, self.rows) = (number, x, y, cols, rows)
    }
}

public struct FloorBox: Equatable, Sendable {
    public var left: Float
    public var top: Float
    public var right: Float
    public var bottom: Float
    public init(left: Float, top: Float, right: Float, bottom: Float) {
        (self.left, self.top, self.right, self.bottom) = (left, top, right, bottom)
    }
}

public struct FloorPlan: Equatable, Sendable {
    /// A square of a crossword.
    public static let square: Float = 1 / 15
    /// How far the floor goes on past its stones, so that small gaps among them are floor too.
    public static let margin: Float = 0.24
    /// The table keeps the squares within eleven of the middle.
    static let clearing: Float = 11.5 / 15

    public struct Slab: Sendable {
        public let number: Int
        public let middle: SIMD2<Float>
        public let size: SIMD2<Float>

        /// How far a point is outside it, along each way. Nothing for one inside.
        func outside(_ p: SIMD2<Float>, margin: Float = 0) -> SIMD2<Float> {
            simd_max(simd_abs(p - middle) - size / 2 - margin, .zero)
        }
    }

    public let stones: [FloorStone]
    /// In the order they were given.
    public let slabs: [Slab]
    /// For each slab, those with no more than a joint between.
    public let neighbours: [[Int]]
    public let edges: FloorBox

    public static func == (a: FloorPlan, b: FloorPlan) -> Bool { a.stones == b.stones }

    public init(_ stones: [FloorStone]) {
        let slabs = stones.map { stone in
            Slab(
                number: stone.number,
                middle: SIMD2(
                    (Float(stone.x) + Float(stone.cols - 1) / 2) * Self.square,
                    (Float(stone.y) + Float(stone.rows - 1) / 2) * Self.square),
                size: SIMD2(Float(stone.cols), Float(stone.rows)) * Self.square)
        }
        self.stones = stones
        self.slabs = slabs
        neighbours = slabs.indices.map { i in
            slabs.indices.filter { j in
                let apart = simd_abs(slabs[i].middle - slabs[j].middle) - (slabs[i].size + slabs[j].size) / 2
                return i != j && max(apart.x, apart.y) < Self.square * 1.5
            }
        }
        var edges = FloorBox(left: -Self.clearing, top: -Self.clearing, right: Self.clearing, bottom: Self.clearing)
        for slab in slabs {
            let (low, high) = (slab.middle - slab.size / 2, slab.middle + slab.size / 2)
            edges.left = min(edges.left, low.x)
            edges.top = min(edges.top, low.y)
            edges.right = max(edges.right, high.x)
            edges.bottom = max(edges.bottom, high.y)
        }
        self.edges = edges
    }

    /// The slab a point is on. None in a joint, on the table's own squares, or off the floor.
    public func slab(at p: SIMD2<Float>) -> Int? {
        slabs.firstIndex { $0.outside(p) == .zero }
    }

    /// The slab whose edge is nearest; of two a point is as near to, the one whose middle is.
    public func closest(to p: SIMD2<Float>) -> Int? {
        var best: (index: Int, far: Float, middle: Float)?
        for (index, slab) in slabs.enumerated() {
            let (far, middle) = (simd_length(slab.outside(p)), simd_distance(p, slab.middle))
            if let best, (far, middle) >= (best.far, best.middle) { continue }
            best = (index, far, middle)
        }
        return best?.index
    }

    /// The point itself on the floor, and off it the nearest point of the floor's edge.
    public func nearest(to p: SIMD2<Float>) -> SIMD2<Float> {
        let round = Self.clearing + Self.margin
        let far = simd_length(p)
        if far <= round { return p }
        var best = p * (round / far)
        var least = far - round
        for slab in slabs {
            let outside = slab.outside(p, margin: Self.margin)
            if outside == .zero { return p }
            let away = simd_length(outside)
            guard away < least else { continue }
            let half = slab.size / 2 + Self.margin
            (best, least) = (simd_clamp(p, slab.middle - half, slab.middle + half), away)
        }
        return best
    }
}
