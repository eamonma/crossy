// A pattern of black squares, and what it says by itself: its numbers and its entries, by the standard scan.
// Nothing here has anywhere to put a letter (INV-6).

public struct SlopPattern: Sendable, Equatable {
    public struct Entry: Sendable, Equatable {
        public let number: Int
        public let isAcross: Bool
        /// Row by row from 0, first square first.
        public let cells: [Int]
    }
    public let size: Int
    /// The black squares.
    public let blocks: Set<Int>
    public let numbers: [Int: Int]
    /// In number order, across before down where one number has both.
    public let entries: [Entry]

    public init(mask: [String]) {
        let size = mask.count
        let blocks = Self.blocks(mask)
        func isOpen(_ row: Int, _ col: Int) -> Bool {
            row >= 0 && col >= 0 && row < size && col < size && !blocks.contains(row * size + col)
        }
        var numbers: [Int: Int] = [:]
        var entries: [Entry] = []
        for row in 0..<size {
            for col in 0..<size where isOpen(row, col) {
                let across = !isOpen(row, col - 1) && isOpen(row, col + 1)
                let down = !isOpen(row - 1, col) && isOpen(row + 1, col)
                guard across || down else { continue }
                let number = numbers.count + 1
                numbers[row * size + col] = number
                if across {
                    let cells = (col..<size).prefix { isOpen(row, $0) }.map { row * size + $0 }
                    entries.append(Entry(number: number, isAcross: true, cells: cells))
                }
                if down {
                    let cells = (row..<size).prefix { isOpen($0, col) }.map { $0 * size + col }
                    entries.append(Entry(number: number, isAcross: false, cells: cells))
                }
            }
        }
        self.size = size
        self.blocks = blocks
        self.numbers = numbers
        self.entries = entries
    }

    /// The clue a square is in, across first.
    public func entry(at cell: Int) -> Entry? {
        entries.first { $0.isAcross && $0.cells.contains(cell) } ?? entries.first { $0.cells.contains(cell) }
    }

    public func isOpen(_ cell: Int) -> Bool { (0..<size * size).contains(cell) && !blocks.contains(cell) }

    static func blocks(_ mask: [String]) -> Set<Int> {
        var blocks = Set<Int>()
        for (row, line) in mask.enumerated() {
            for (col, square) in line.utf8.enumerated() where square == 0x23 { blocks.insert(row * mask.count + col) }
        }
        return blocks
    }
}

/// One black square of the picture. It keeps its identity from one pattern to the next, and slides.
public struct SlopBlock: Sendable, Equatable, Identifiable {
    public let id: Int
    public var cell: Int
    /// False for one this pattern has no place for.
    public var isOn: Bool

    /// A square that is off waits a little longer to be used, so those on the board move first.
    private static let offCosts = 6

    /// The same squares, moved to where `mask` has them. The list only grows, and a place in it is a square.
    static func moved(_ was: [SlopBlock], to mask: [String]) -> [SlopBlock] {
        let size = mask.count
        let places = SlopPattern.blocks(mask).sorted()
        var pairs: [(far: Int, from: Int, to: Int)] = []
        for (from, block) in was.enumerated() {
            for (to, place) in places.enumerated() {
                let rows = block.cell / size - place / size
                let cols = block.cell % size - place % size
                pairs.append((rows * rows + cols * cols + (block.isOn ? 0 : offCosts), from, to))
            }
        }
        pairs.sort { $0 < $1 }
        var next = was.map { SlopBlock(id: $0.id, cell: $0.cell, isOn: false) }
        var moved = Set<Int>()
        var taken = Set<Int>()
        for pair in pairs where !moved.contains(pair.from) && !taken.contains(pair.to) {
            next[pair.from] = SlopBlock(id: was[pair.from].id, cell: places[pair.to], isOn: true)
            moved.insert(pair.from)
            taken.insert(pair.to)
        }
        for (to, place) in places.enumerated() where !taken.contains(to) {
            next.append(SlopBlock(id: next.count, cell: place, isOn: true))
        }
        return next
    }
}
