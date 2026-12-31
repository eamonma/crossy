// One of a crew's solved puzzles as the floor draws it: where it lies, its black squares, and whose colour each
// other square is. Numbers for people and no letter (PROTOCOL.md section 12d, "Puzzles laid out"; INV-6).

import CrossyDesign
import CrossyFloor
import simd

struct FloorPuzzle: Equatable, Sendable {
    struct Lead: Equatable, Sendable {
        let kind: String
        /// The last square of what it was for, or none.
        let cell: Int?
    }
    let stone: FloorStone
    /// Row by row, one for each square: a roster slot, or one of these two.
    let squares: [UInt8]
    /// The squares in the order they were placed.
    var order: [Int] = []
    static let black: UInt8 = 255
    /// A square nobody is known to have placed.
    static let nobody: UInt8 = 254
    /// The rarest title its room earned.
    let lead: Lead?
    /// The reader has a seat in its room.
    var opens = true

    /// The colour of somebody nobody remembers, after the roster's twelve.
    static let someone = 12

    /// The colour it gives light that goes through it: everybody's in it, by how much of it is theirs.
    func tone(_ people: [SIMD3<Float>]) -> SIMD3<Float> {
        var count = [Float](repeating: 0, count: people.count)
        for who in squares where Int(who) < count.count { count[Int(who)] += 1 }
        var sum = SIMD3<Float>(0, 0, 0)
        for (who, much) in count.enumerated() where much > 0 {
            let c = people[who]
            sum += SIMD3(pow(c.x, 2.4), pow(c.y, 2.4), pow(c.z, 2.4)) * much
        }
        // Warm glass is still in it.
        return sum / max(simd_reduce_max(sum), 1e-6) * 0.8 + SIMD3(0.24, 0.21, 0.17)
    }

    /// Where the title's animal stands: on the black square nearest what it was for, as on the finished board
    /// itself, and near the foot of a puzzle that has none. A little below the square's middle, and never so
    /// near an edge that it stands off its slab. Nil for a kind this build has no animal for.
    func spot(on slab: FloorPlan.Slab) -> SIMD2<Float>? {
        guard let lead, EndgameAnimals.kinds[lead.kind] != nil else { return nil }
        let blocks = Set(squares.indices.filter { squares[$0] == Self.black })
        let rest = EndgameAnimals.rest(
            deeds: [lead.cell.map { [$0] } ?? []], cols: stone.cols, rows: stone.rows, blocks: blocks)
        let half = slab.size / 2
        var on = SIMD2<Float>(0, half.y - 0.08)
        if case .block(let cell) = rest[0] {
            on = SIMD2(Float(cell % stone.cols) + 0.5, Float(cell / stone.cols) + 0.8) * FloorPlan.square - half
        }
        let side = max(0, half.x - 0.23)
        return slab.middle
            + SIMD2(min(side, max(-side, on.x)), min(half.y - 0.08, max(min(0, 0.32 - half.y), on.y)))
    }
}

/// What the floor is made of, from the app's own paper, so each theme's floor is that theme's. Red, green and
/// blue, 0 to 1, as they look.
struct FloorLook: Equatable {
    let isDark: Bool
    let ground: SIMD3<Float>
    let far: SIMD3<Float>
    let shade: SIMD3<Float>
    let paper: SIMD3<Float>
    let block: SIMD3<Float>
    let clay: SIMD3<Float>
    let white: SIMD3<Float>
    let notch: SIMD3<Float>
    let seat: SIMD3<Float>
    /// The bell's, matt: the only metal here, with today's stop on the table.
    let brass: SIMD3<Float>
    /// The roster's twelve on this ground, and last somebody nobody remembers.
    let people: [SIMD3<Float>]

    init(_ on: GridGround) {
        isDark = on.isDark
        let roster = IdentityRoster.colors.map { Self.rgb(on.isDark ? $0.darkGround : $0.lightGround) }
        if on.isDark {
            // By lamplight the ground is what the lamp finds there, and not the dark itself.
            ground = SIMD3(0.25, 0.26, 0.31)
            far = SIMD3(0.2, 0.21, 0.26)
            shade = .zero
            paper = SIMD3(0.36, 0.39, 0.47)
            block = SIMD3(0.035, 0.035, 0.05)
            clay = SIMD3(0.5, 0.53, 0.62)
            white = SIMD3(0.84, 0.87, 0.93)
            notch = SIMD3(0.42, 0.45, 0.55)
            seat = SIMD3(0.47, 0.5, 0.6)
            brass = SIMD3(0.86, 0.74, 0.52)
            people = roster + [SIMD3(0.41, 0.43, 0.47)]
        } else {
            // A step down from the page, so that the white glaze stands off it.
            ground = Self.rgb(on.tokens.canvas) * 0.96
            far = Self.rgb(on.tokens.canvas) * 0.91
            shade = SIMD3(0.23, 0.2, 0.14)
            paper = Self.rgb(on.board.cell) * 0.99
            block = Self.rgb(on.board.block)
            clay = SIMD3(0.84, 0.815, 0.76)
            white = SIMD3(0.985, 0.98, 0.965)
            notch = SIMD3(0.73, 0.66, 0.55)
            seat = SIMD3(0.69, 0.66, 0.59)
            brass = SIMD3(0.84, 0.7, 0.45)
            people = roster + [SIMD3(0.55, 0.55, 0.53)]
        }
    }
    private static func rgb(_ c: RGBColor) -> SIMD3<Float> {
        SIMD3(Float(c.red), Float(c.green), Float(c.blue)) / 255
    }
}

extension FloorPuzzle {
    /// The colours as they run together on the settled puzzle, `side` points each way from the top left: red, green and
    /// blue, and how much of them there is. The black squares lend none. The twin of the shader's `field_k`, for a picture
    /// of one puzzle that is not on the floor.
    static func field(_ squares: [UInt8], cols: Int, rows: Int, people: [SIMD3<Float>], side: Int) -> [SIMD4<Float>] {
        func share(_ x: Float) -> Float { 1 / (1 + exp(-1.7 * x)) }
        /// How much each of the five squares round a point has of it, along one way.
        func shares(_ at: Int, of count: Int) -> [(square: Int, much: Float)] {
            let g = (Float(at) + 0.5) / Float(side) * Float(count)
            return (-2...2).map { by in
                let square = Int(g) + by
                let low = (Float(square) - g) / 0.62
                return (min(max(0, square), count - 1), share(low + 1 / 0.62) - share(low))
            }
        }
        let across = (0..<side).map { shares($0, of: cols) }
        return (0..<side * side).map { at in
            var (sum, white) = (SIMD4<Float>.zero, Float(0))
            for (y, high) in shares(at / side, of: rows) {
                for (x, wide) in across[at % side] {
                    let who = squares[y * cols + x]
                    guard who != black else { continue }
                    white += wide * high
                    if Int(who) < people.count { sum += SIMD4(people[Int(who)], 1) * wide * high }
                }
            }
            return simd_min(sum / max(0.35, white), SIMD4(repeating: 1))
        }
    }
}
