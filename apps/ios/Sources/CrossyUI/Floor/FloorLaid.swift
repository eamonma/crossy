// A crew's puzzles as the floor draws them, from what the server sent: every place, and the colours of those
// whose page has come. Worked out away from the main thread.

import CrossyCrews
import CrossyFloor
import CrossyProtocol

struct FloorLaid: Sendable {
    let plan: FloorPlan
    /// In the plan's order. Nil for one whose colours have not come: a white slab in its place.
    let puzzles: [FloorPuzzle?]
    /// What it was laid from, by number, so that what is said of a puzzle is said of the one that is drawn.
    private(set) var tiles: [Int: CrewTile] = [:]
    /// The month each was solved in (FloorMonths), in the plan's order. Nil for one whose day has not come.
    private(set) var months: [Int?] = []
    /// What each puzzle's animal is and where it would stand, nil for one with none.
    private let stands: [FloorWorld.Standing?]

    /// `known` is a plan of the same stones, to use again.
    init(_ stones: [FloorStone], _ puzzles: [FloorPuzzle?], known: FloorPlan? = nil) {
        let plan = known.flatMap { $0.stones == stones ? $0 : nil } ?? FloorPlan(stones)
        self.plan = plan
        self.puzzles = puzzles
        stands = puzzles.enumerated().map { index, puzzle in
            guard let puzzle, let lead = puzzle.lead, let spot = puzzle.spot(on: plan.slabs[index]) else { return nil }
            return .init(kind: lead.kind, slab: index, spot: spot)
        }
    }

    /// The animals on the floor with so many of the puzzles shown: one of each kind.
    func standing(shown: Int? = nil) -> [FloorWorld.Standing] {
        standingOn(leads: stands.map { $0?.kind }, shown: shown).values.sorted().compactMap { stands[$0 - 1] }
    }

    init(stones: [CrewStone], tiles: [Int: CrewTile], known: FloorPlan? = nil) {
        let places = stones.map { FloorStone(number: $0.number, x: $0.x, y: $0.y, cols: $0.cols, rows: $0.rows) }
        self.init(places, places.map { stone in tiles[stone.number].flatMap { FloorPuzzle($0, on: stone) } }, known: known)
        self.tiles = tiles
        months = places.map { stone in tiles[stone.number].flatMap { FloorMonths.month(of: $0.completedAt) } }
    }
}

extension FloorPuzzle {
    /// Nil for a tile that is not the size of its stone.
    init?(_ tile: CrewTile, on stone: FloorStone) {
        guard tile.face.cols == stone.cols, tile.face.rows == stone.rows else { return nil }
        let black = tile.face.mask.joined().utf8.map { $0 == UInt8(ascii: "#") }
        self.init(
            stone: stone,
            squares: zip(tile.squares, black).map { who, isBlack in
                guard !isBlack else { return Self.black }
                return who.map { UInt8(tile.people[$0].slot ?? Self.someone) } ?? Self.nobody
            },
            order: tile.order, lead: tile.lead.map { Lead(kind: $0.kind, cell: $0.cell) }, opens: tile.open)
    }
}

/// A chair at the table: whose colour, and how far round from the table's right, toward the reader first.
struct FloorChair: Equatable {
    let slot: Int
    let turn: Float
    /// Kept for somebody who has been asked and has not come.
    var isAsked = false

    /// The crew's chairs as this reader sees them, their own at the foot.
    static func of(_ people: [CrewPerson], you: String) -> [FloorChair] {
        let by = Dictionary(people.map { ($0.userId, $0) }, uniquingKeysWith: { first, _ in first })
        return tableSeats(people.map(\.userId), you: by[you] == nil ? nil : you).compactMap { seat in
            by[seat.userId].map {
                FloorChair(slot: $0.slot, turn: Float((seat.angle - 90) * .pi / 180), isAsked: $0.asked)
            }
        }
    }
}
