// Which squares make an entry, and its number: standard crossword numbering from the grid pattern
// alone (vectors/v1/numbering). Twin of packages/engine/src/structure.ts. A board draws the numbers its
// puzzle carries; this is for a grid that is being made. It uses the constructors' words (square,
// entry), as its twin does.

/// Everything that decides where entries run.
public struct Pattern: Sendable, Equatable {
    /// A bar on a square's right edge, its bottom edge, or both.
    public struct Bars: OptionSet, Sendable, Hashable {
        public let rawValue: Int
        public init(rawValue: Int) { self.rawValue = rawValue }
        public static let right = Bars(rawValue: 1)
        public static let below = Bars(rawValue: 2)
    }

    public let cols: Int
    public let rows: Int
    public let blocks: Set<Int>
    /// Squares that are not part of the grid.
    public let voids: Set<Int>
    public let bars: [Int: Bars]

    public init(
        cols: Int, rows: Int, blocks: Set<Int>, voids: Set<Int> = [], bars: [Int: Bars] = [:]
    ) {
        self.cols = cols
        self.rows = rows
        self.blocks = blocks
        self.voids = voids
        self.bars = bars
    }
}

/// A numbered run of two or more squares, first to last.
public struct Entry: Sendable, Equatable {
    public let number: Int
    public let direction: Direction
    public let squares: [Int]

    public init(number: Int, direction: Direction, squares: [Int]) {
        self.number = number
        self.direction = direction
        self.squares = squares
    }
}

public struct Structure: Sendable, Equatable {
    /// The number in each square that starts an entry.
    public let numbers: [Int: Int]
    /// Across then down, each in number order.
    public let entries: [Entry]
    private let throughAcross: [Int: Int]
    private let throughDown: [Int: Int]

    public var across: [Entry] { entries.filter { $0.direction == .across } }
    public var down: [Entry] { entries.filter { $0.direction == .down } }

    /// The entry through a square on an axis, as an index into `entries`. Nil for a black square or a
    /// one-square run.
    public func entryIndex(at square: Int, _ direction: Direction) -> Int? {
        direction == .across ? throughAcross[square] : throughDown[square]
    }

    public func entry(at square: Int, _ direction: Direction) -> Entry? {
        entryIndex(at: square, direction).map { entries[$0] }
    }

    fileprivate init(numbers: [Int: Int], across: [Entry], down: [Entry]) {
        self.numbers = numbers
        entries = across + down
        throughAcross = Self.through(across, from: 0)
        throughDown = Self.through(down, from: across.count)
    }

    private static func through(_ entries: [Entry], from first: Int) -> [Int: Int] {
        var through: [Int: Int] = [:]
        for (i, entry) in entries.enumerated() {
            for square in entry.squares { through[square] = first + i }
        }
        return through
    }
}

/// Number a pattern. Row by row, a square gets the next number when it starts an entry across or down.
/// A run ends at a black square, a void, a bar or the edge; a run of one square is not an entry and has
/// no number.
public func numberGrid(_ pattern: Pattern) -> Structure {
    let (cols, rows) = (pattern.cols, pattern.rows)
    func isOpen(_ square: Int) -> Bool {
        !pattern.blocks.contains(square) && !pattern.voids.contains(square)
    }
    func hasBar(_ square: Int, _ side: Pattern.Bars) -> Bool {
        pattern.bars[square]?.contains(side) ?? false
    }
    // Whether one entry holds a square and the next one along the axis.
    func runsRight(_ square: Int) -> Bool {
        guard square % cols < cols - 1, !hasBar(square, .right) else { return false }
        return isOpen(square) && isOpen(square + 1)
    }
    func runsDown(_ square: Int) -> Bool {
        guard square < cols * (rows - 1), !hasBar(square, .below) else { return false }
        return isOpen(square) && isOpen(square + cols)
    }
    func run(from start: Int, by stride: Int, while runsOn: (Int) -> Bool) -> [Int] {
        var squares = [start]
        var square = start
        while runsOn(square) {
            square += stride
            squares.append(square)
        }
        return squares
    }

    var numbers: [Int: Int] = [:]
    var across: [Entry] = []
    var down: [Entry] = []
    for square in 0..<max(0, cols * rows) {
        let startsAcross =
            runsRight(square) && !(square % cols > 0 && runsRight(square - 1))
        let startsDown = runsDown(square) && !(square >= cols && runsDown(square - cols))
        guard startsAcross || startsDown else { continue }
        let number = numbers.count + 1
        numbers[square] = number
        if startsAcross {
            let squares = run(from: square, by: 1, while: runsRight)
            across.append(Entry(number: number, direction: .across, squares: squares))
        }
        if startsDown {
            let squares = run(from: square, by: cols, while: runsDown)
            down.append(Entry(number: number, direction: .down, squares: squares))
        }
    }
    return Structure(numbers: numbers, across: across, down: down)
}
