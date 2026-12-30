// The part of a grid that stands, and which theme entries left it. Both are worked out, never stored
// (design/studio/ARCHITECTURE.md, section 3.1). Pinned by vectors/studio/standing.json and left.json; the
// twin of packages/studio/src/standing.ts.

/// A grid as the filler is asked about it: what stands is written, and every other square is free.
public struct StandingGrid: Sendable, Equatable, Unlogged {
    public struct Rebus: Sendable, Equatable, Unlogged {
        public let square: Int
        public let letters: String
    }

    /// One string a row: "." for a free square, "#" for a black square, else a letter. A square outside the
    /// grid is a "#" too, told apart by being in `locked`.
    public let pattern: [String]
    /// Squares of more than one letter, which `pattern` has the first of.
    public let rebus: [Rebus]
    /// Locked letters, and squares outside the grid.
    public let locked: [Int]
}

/// What stands for an autofill: every black square, since an autofill changes none, and every letter but
/// suggestions. With `blocks`, as for a build, black squares that are suggestions are free too, unless
/// something holds them. With `among`, only suggestions in those squares are free.
public func standingGrid(
    _ document: StudioDocument, blocks: Bool = false, among: [Int]? = nil,
    view: PuzzleView? = nil
) -> StandingGrid {
    let asked = among.map { Set($0) }
    func mayGo(_ i: Int) -> Bool { asked?.contains(i) ?? true }
    let free = blocks ? (view ?? derive(document)).slices.suggestedBlocks : []
    var rebus: [StandingGrid.Rebus] = []
    var locked: [Int] = []
    var drawn: [String] = []
    for (i, square) in document.grid.squares.enumerated() {
        switch square.kind {
        case .block: drawn.append(free.contains(i) && mayGo(i) ? "." : "#")
        case .void:
            locked.append(i)
            drawn.append("#")
        case .open:
            if square.locked { locked.append(i) }
            guard let letters = square.fill, !(square.suggested && mayGo(i)) else {
                drawn.append(".")
                continue
            }
            if letters.count > 1 { rebus.append(.init(square: i, letters: letters)) }
            drawn.append(String(letters.prefix(1)))
        }
    }
    let cols = document.grid.cols
    let rows = (0..<document.grid.rows).map { row in
        drawn[row * cols..<(row + 1) * cols].joined()
    }
    return StandingGrid(pattern: rows, rebus: rebus, locked: locked)
}

/// Theme entries, and the revealer, that were in the grid before a change and are not after it, in the
/// order they had.
public func leftTheGrid(from before: PuzzleView, to after: PuzzleView) -> [Letters] {
    var seen = Set(after.entries.compactMap(\.letters))
    var left: [Letters] = []
    for entry in before.entries where entry.themeEntry || entry.revealer {
        if let letters = entry.letters, seen.insert(letters).inserted { left.append(letters) }
    }
    return left
}
