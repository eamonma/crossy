// A crew's solved puzzles laid out round its table (PROTOCOL.md section 12d, "Puzzles laid out"): the Swift
// twin of `CrewTiles` in packages/protocol/src/crews/wire.ts, read as read.ts beside it reads one.
//
// INV-6: this is read by people who were not in the rooms. It has colours, squares and an order, and no field
// for a letter, a clue or a room's code. `at` and `places` are for an app from before stones, and are not read.

/// A laid puzzle as a stone of its own size, `cols` by `rows` squares from its top left one. A square of a
/// crossword is one unit, and the middle of the table's own square is 0, 0.
public struct CrewStone: Sendable, Equatable, Decodable {
    /// From 1, in the order they were solved, with none left out. One from before some of the others that joins the
    /// crew has each after it counted one higher, and one taken out has each counted one lower.
    public let number: Int
    /// Which puzzle it is, since another may come to lie under the same number in the same place. Nil from a
    /// server that does not say.
    public let gameId: String?
    public let x: Int
    public let y: Int
    public let cols: Int
    public let rows: Int

    public init(number: Int, gameId: String? = nil, x: Int, y: Int, cols: Int, rows: Int) {
        self.number = number
        self.gameId = gameId
        self.x = x
        self.y = y
        self.cols = cols
        self.rows = rows
    }
}

/// One solved puzzle, laid.
public struct CrewTile: Sendable, Equatable, Decodable {
    public struct Place: Sendable, Equatable, Decodable {
        public let x: Int
        public let y: Int
        public init(x: Int, y: Int) {
            self.x = x
            self.y = y
        }
    }
    /// Somebody who placed a square, or whom its title is for.
    public struct Painter: Sendable, Equatable, Decodable {
        /// Nil for someone with no chair in the crew. They are not named.
        public let userId: String?
        /// The colour they wore in that room, or nil when nothing says.
        public let slot: Int?
        public init(userId: String?, slot: Int?) {
            self.userId = userId
            self.slot = slot
        }
    }
    /// The rarest title of its room.
    public struct Lead: Sendable, Equatable, Decodable {
        /// A title's kind. A string, since an app may be older than the kind.
        public let kind: String
        /// Who it is for, as indexes into `people`. Empty for a moment of the whole room.
        public let by: [Int]
        /// The last square of what they did. Nil for a title with no squares.
        public let cell: Int?
        public init(kind: String, by: [Int], cell: Int?) {
            self.kind = kind
            self.by = by
            self.cell = cell
        }
    }

    public let number: Int
    /// Its top left square on the floor. Nil from a server that has no stones.
    public let stone: Place?
    public let face: CrewPuzzleFace
    public let solve: CrewSolve
    public let completedAt: String
    /// The caller has a seat in the room and can go in.
    public let open: Bool
    /// In the order of their first square.
    public let people: [Painter]
    /// Row by row, an index into `people`. Nil for a black square and for one nobody is known to have placed.
    public let squares: [Int?]
    /// The squares in the order they were placed.
    public let order: [Int]
    public let lead: Lead?

    public init(
        number: Int, stone: Place?, face: CrewPuzzleFace, solve: CrewSolve, completedAt: String, open: Bool,
        people: [Painter], squares: [Int?], order: [Int], lead: Lead?
    ) {
        self.number = number
        self.stone = stone
        self.face = face
        self.solve = solve
        self.completedAt = completedAt
        self.open = open
        self.people = people
        self.squares = squares
        self.order = order
        self.lead = lead
    }

    private enum CodingKeys: String, CodingKey {
        case number, stone, completedAt, open, people, squares, order, lead
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        number = try o.decode(Int.self, forKey: .number)
        guard number > 0 else { throw o.unreadable(.number, "not a number from 1") }
        stone = try o.decodeIfPresent(Place.self, forKey: .stone)
        face = try CrewPuzzleFace(from: decoder)
        solve = try CrewSolve(from: decoder)
        completedAt = try o.time(forKey: .completedAt)
        open = try o.decode(Bool.self, forKey: .open)
        // Whole, and not row by row: a square is an index into these.
        let people = try o.decode([Painter].self, forKey: .people)
        guard people.allSatisfy({ $0.slot.map((0..<12).contains) ?? true }) else {
            throw o.unreadable(.people, "not a slot")
        }
        self.people = people
        let all = face.rows * face.cols
        squares = try o.decode([Int?].self, forKey: .squares)
        guard squares.count == all, squares.allSatisfy({ $0.map(people.indices.contains) ?? true }) else {
            throw o.unreadable(.squares, "not its people's squares")
        }
        order = try o.decode([Int].self, forKey: .order)
        guard order.allSatisfy((0..<all).contains) else { throw o.unreadable(.order, "not its squares") }
        lead = try o.decodeIfPresent(Lead.self, forKey: .lead)
        if let lead {
            guard lead.by.allSatisfy(people.indices.contains), lead.cell.map((0..<all).contains) ?? true else {
                throw o.unreadable(.lead, "not its people or squares")
            }
        }
    }
}

/// `GET /crews/{id}/tiles`: solved puzzles where they lie, the last solved first, fifty at a time.
public struct CrewTiles: Sendable, Equatable, Decodable {
    public let tiles: [CrewTile]
    /// Every tile as a stone, those of other pages too, in the order of their numbers. Nil from a server that
    /// has none: there is then no floor to draw.
    public let stones: [CrewStone]?
    /// Pass it as `before` for the next page. Nil on the last.
    public let nextBefore: Int?

    public init(tiles: [CrewTile], stones: [CrewStone]?, nextBefore: Int?) {
        self.tiles = tiles
        self.stones = stones
        self.nextBefore = nextBefore
    }

    private enum CodingKeys: String, CodingKey {
        case tiles, stones, nextBefore
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        tiles = try o.rows(forKey: .tiles)
        stones = try o.contains(.stones) && !o.decodeNil(forKey: .stones) ? o.rows(forKey: .stones) : nil
        nextBefore = try o.decodeIfPresent(Int.self, forKey: .nextBefore)
    }
}
