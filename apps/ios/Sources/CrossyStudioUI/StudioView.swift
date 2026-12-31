// The puzzle as the screens look things up in it.

import CrossyStudio
import CrossyStudioDesk
import Foundation

typealias StudioDir = DeskDirection
extension DeskDirection {
    var other: DeskDirection { self == .across ? .down : .across }
}
typealias StudioEntry = DeskPuzzle.Entry

/// The puzzle as the desk has it, with which entry goes through each square worked out once.
@dynamicMemberLookup
struct StudioView {
    let puzzle: DeskPuzzle
    /// Black squares, and squares that are not part of the grid.
    let blocks: Set<Int>
    let numberAt: [Int: Int]
    private let acrossAt: [Int], downAt: [Int]

    init(_ puzzle: DeskPuzzle) {
        self.puzzle = puzzle
        blocks = puzzle.blocks.union(puzzle.voids)
        var across = Array(repeating: -1, count: puzzle.cols * puzzle.rows), down = across
        var numbers: [Int: Int] = [:]
        for (i, e) in puzzle.entries.enumerated() {
            for s in e.squares { if e.dir == .across { across[s] = i } else { down[s] = i } }
            if let first = e.squares.first { numbers[first] = e.number }
        }
        (acrossAt, downAt, numberAt) = (across, down, numbers)
    }
    subscript<T>(dynamicMember path: KeyPath<DeskPuzzle, T>) -> T { puzzle[keyPath: path] }

    func entryIndex(at square: Int, _ dir: StudioDir) -> Int? {
        guard square >= 0, square < acrossAt.count else { return nil }
        let first = dir == .across ? acrossAt[square] : downAt[square]
        let second = dir == .across ? downAt[square] : acrossAt[square]
        return first >= 0 ? first : second >= 0 ? second : nil
    }
    /// The squares a black square here also goes in.
    func partners(_ square: Int) -> [Int] {
        matching(square, rows: puzzle.rows, cols: puzzle.cols, Symmetry(rawValue: puzzle.rules.symmetry) ?? .none)
    }
    /// Entries a square is in with no words left, or squares the black squares cut off or leave too short.
    var pattern: [DeskPuzzle.PatternWarning] { puzzle.pattern }
    func squares(of codes: Set<String>) -> Set<Int> {
        Set(puzzle.pattern.filter { codes.contains($0.code) }.flatMap(\.squares))
    }
}
