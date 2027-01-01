// The notes a finished puzzle plays, read from its black squares (vectors/finish-sound/README.md). The twin of
// packages/finish-sound/src/notes.ts. It is never given a letter, so nothing here could tell one (INV-6).

/// What of a puzzle is read. Squares are counted from 0 along each row.
public struct FinishGrid: Equatable, Sendable {
    public let cols: Int
    public let rows: Int
    public let blocks: Set<Int>

    public init(cols: Int, rows: Int, blocks: Set<Int>) {
        self.cols = cols
        self.rows = rows
        self.blocks = blocks
    }
}

public struct FinishNote: Equatable, Sendable {
    /// As MIDI numbers it, which is also the name of its file.
    public let note: Int
    /// Milliseconds after the piece begins.
    public let at: Int
    /// What its file is multiplied by in each ear.
    public let left: Double
    public let right: Double
    /// The squares it is read from, in the order they are read.
    public let squares: [Int]
}

public enum FinishNotes {
    /// When the last chord lands, in milliseconds after the piece begins.
    public static let landsAt = 1660

    private static let up = [0, 2, 5, 7, 10, 12, 14].map { 74 + $0 }
    private static let down = [0, 2, 7, 9, 12, 14].map { 81 - $0 }
    /// Every note there is a file for, the lowest first.
    public static let all = Set(up + down).sorted()

    /// When a note is struck, and how loud in each ear.
    private typealias Beat = (at: Int, left: Double, right: Double)
    private static let beats: [Beat] = [
        (10, 0.784, 0.527), (170, 0.569, 0.422), (335, 0.548, 0.449), (510, 0.525, 0.476),
        (720, 0.66, 0.677), (905, 0.467, 0.533), (1105, 0.435, 0.56), (1335, 0.397, 0.587),
    ]
    private static let smallBeats: [Beat] = [
        (10, 0.784, 0.527), (235, 0.561, 0.433), (475, 0.53, 0.471),
        (720, 0.66, 0.677), (985, 0.454, 0.544), (1300, 0.403, 0.583),
    ]
    /// A puzzle this small one way is read by its columns too.
    private static let small = 8

    public static func read(_ grid: FinishGrid) -> [FinishNote] {
        guard grid.cols > 0, grid.rows > 0 else { return [] }
        return min(grid.cols, grid.rows) <= small ? bothWays(grid) : rows(grid)
    }

    private static func rows(_ grid: FinishGrid) -> [FinishNote] {
        var rested = false
        return beats.enumerated().compactMap { i, beat in
            let r = spread(grid.rows, i, of: beats.count)
            let isAbove = 2 * r < grid.rows - 1
            let squares = run(isAbove ? row(r, grid) : row(r, grid).reversed(), grid)
            rested = !rested && (squares.isEmpty || squares.count == grid.cols)
            if rested || squares.isEmpty { return nil }
            return struck(beat, isAbove ? up : down, step: max(1, squares.count - 2), squares)
        }
    }

    private static func bothWays(_ grid: FinishGrid) -> [FinishNote] {
        smallBeats.enumerated().compactMap { i, beat in
            let (k, isAcross) = (i % 3, i < 3)
            let line = isAcross
                ? row(spread(grid.rows, k, of: 3), grid)
                : (0..<grid.rows).reversed().map { $0 * grid.cols + spread(grid.cols, k, of: 3) }
            let squares = run(line, grid)
            if squares.isEmpty { return nil }
            return struck(beat, isAcross ? up : down, step: k + line.count - squares.count, squares)
        }
    }

    private static func struck(_ beat: Beat, _ scale: [Int], step: Int, _ squares: [Int]) -> FinishNote {
        FinishNote(
            note: scale[min(scale.count - 1, step)], at: beat.at, left: beat.left, right: beat.right, squares: squares)
    }

    private static func row(_ r: Int, _ grid: FinishGrid) -> [Int] { (0..<grid.cols).map { r * grid.cols + $0 } }

    /// From the first square of a line that is not black up to the next that is.
    private static func run(_ line: [Int], _ grid: FinishGrid) -> [Int] {
        Array(line.drop { grid.blocks.contains($0) }.prefix { !grid.blocks.contains($0) })
    }

    /// The `k`th of `n` lines spread evenly over `count`, a half rounded up.
    private static func spread(_ count: Int, _ k: Int, of n: Int) -> Int {
        (2 * k * (count - 1) + n - 1) / (2 * (n - 1))
    }
}
