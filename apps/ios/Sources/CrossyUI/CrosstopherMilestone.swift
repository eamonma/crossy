// The milestone glance: at half and at three quarters of a game's live fill, one black square next
// to the word just finished opens its eyes, glances at that word and closes, about a second (the
// owner's ruling of 2026-12-14). Once per milestone per game in a session, never under Reduce
// Motion, never in the replay, and the fill that finishes the board is the finish wake's alone.
// The Swift twin of apps/web/src/crosstopher/milestone.ts, held to
// vectors/crosstopher/milestone-wake.json.

import Foundation

public struct CrosswordWord: Equatable, Sendable {
    public enum Direction: String, Sendable { case across, down }
    public var direction: Direction
    /// In reading order.
    public var cells: [Int]
}

public struct MilestoneGlance: Equatable, Sendable {
    public var block: Int
    /// Where he looks: the middle of the word, as a gaze vector.
    public var gaze: SIMD2<Double>
    /// The highest milestone this glance plays.
    public var milestone: Double
    public var word: CrosswordWord
}

public enum MilestoneChooser {
    public static let milestones: [Double] = [0.5, 0.75]
    /// In cells, as the finish wake.
    static let reachCells = 1.2

    /// Every word: a maximal run of open squares along a row or a column, two or more long.
    public static func words(cols: Int, rows: Int, blocks: Set<Int>) -> [CrosswordWord] {
        var out: [CrosswordWord] = []
        func flush(_ d: CrosswordWord.Direction, _ run: inout [Int]) {
            if run.count >= 2 { out.append(CrosswordWord(direction: d, cells: run)) }
            run = []
        }
        for r in 0..<rows {
            var run: [Int] = []
            for c in 0..<cols {
                let i = r * cols + c
                if blocks.contains(i) { flush(.across, &run) } else { run.append(i) }
            }
            flush(.across, &run)
        }
        for c in 0..<cols {
            var run: [Int] = []
            for r in 0..<rows {
                let i = r * cols + c
                if blocks.contains(i) { flush(.down, &run) } else { run.append(i) }
            }
            flush(.down, &run)
        }
        return out
    }

    /// The block nearest a word: the least distance between centres from the block to any of its
    /// squares, ties going to a block in the word's own line, then to the lower index.
    public static func block(cols: Int, blocks: Set<Int>, beside word: CrosswordWord) -> Int? {
        guard let first = word.cells.first else { return nil }
        var best: (block: Int, key: [Double])?
        for b in blocks {
            let br = b / cols
            let bc = b % cols
            var d = Double.infinity
            for i in word.cells {
                let dr = Double(i / cols - br)
                let dc = Double(i % cols - bc)
                d = min(d, (dr * dr + dc * dc).squareRoot())
            }
            let inLine = word.direction == .across ? br == first / cols : bc == first % cols
            let key = [d, inLine ? 0 : 1, Double(b)]
            if best == nil || less(key, best!.key) { best = (b, key) }
        }
        return best?.block
    }

    private static func less(_ a: [Double], _ b: [Double]) -> Bool {
        for i in a.indices where abs(a[i] - b[i]) > 1e-9 { return a[i] < b[i] }
        return false
    }

    /// The glance at a word: the block nearest it, looking at its middle. Nil with no block.
    public static func glance(
        cols: Int, blocks: Set<Int>, word: CrosswordWord, milestone: Double
    ) -> MilestoneGlance? {
        guard let block = block(cols: cols, blocks: blocks, beside: word) else { return nil }
        let n = Double(word.cells.count)
        let mc = word.cells.reduce(0.0) { $0 + Double($1 % cols) } / n
        let mr = word.cells.reduce(0.0) { $0 + Double($1 / cols) } / n
        let gaze = CrosstopherRig.gazeToward(
            dx: mc - Double(block % cols), dy: mr - Double(block / cols), reach: reachCells)
        return MilestoneGlance(block: block, gaze: gaze, milestone: milestone, word: word)
    }
}

/// Reads a game's live fills, in order, for the glances.
public struct MilestoneWatch: Sendable {
    public let cols: Int
    public let rows: Int
    public let blocks: Set<Int>
    private var filled: Set<Int>
    public private(set) var spent: Set<Double>
    private var pending: Set<Double> = []
    private let open: Int
    /// Each square's words, across first.
    private let wordsOf: [Int: [CrosswordWord]]

    public init(cols: Int, rows: Int, blocks: Set<Int>, filled: Set<Int>, spent: Set<Double> = []) {
        self.cols = cols
        self.rows = rows
        self.blocks = blocks
        self.filled = filled
        self.spent = spent
        open = cols * rows - blocks.count
        var map: [Int: [CrosswordWord]] = [:]
        for w in MilestoneChooser.words(cols: cols, rows: rows, blocks: blocks) {
            for i in w.cells { map[i, default: []].append(w) }
        }
        wordsOf = map
    }

    /// The board as it stands now: a room's snapshot can change it between live fills.
    public mutating func reseed(_ filled: Set<Int>) {
        self.filled = filled
    }

    /// A live fill: `cell` now holds a letter (`filled`) or is empty. The glance it plays, if any.
    public mutating func step(cell: Int, filled isFilled: Bool, reduce: Bool) -> MilestoneGlance? {
        if blocks.contains(cell) { return nil }
        let before = filled.count
        let was = filled.contains(cell)
        if isFilled { filled.insert(cell) } else { filled.remove(cell) }
        let after = filled.count

        for p in MilestoneChooser.milestones where !spent.contains(p) && !pending.contains(p) {
            let at = Int((p * Double(open)).rounded(.up))
            if before < at && after >= at { pending.insert(p) }
        }
        if pending.isEmpty { return nil }

        // The finish: the finish wake's moment, and nothing waits past it.
        if after == open { return spend(nil) }
        if !isFilled || was { return nil }
        guard let word = wordsOf[cell]?.first(where: { $0.cells.allSatisfy(filled.contains) })
        else { return nil }
        return spend(reduce ? nil : word)
    }

    private mutating func spend(_ word: CrosswordWord?) -> MilestoneGlance? {
        let milestone = pending.max() ?? 0
        spent.formUnion(pending)
        pending.removeAll()
        guard let word else { return nil }
        return MilestoneChooser.glance(cols: cols, blocks: blocks, word: word, milestone: milestone)
    }
}
