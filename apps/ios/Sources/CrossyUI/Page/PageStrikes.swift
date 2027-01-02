// The lines through the clues that are full, each in the colour of whoever wrote its last square. It says full, and never
// right (INV-6). It is worked out from the board on each person's own page and kept nowhere. Pure.

struct PageStrikes: Equatable, Sendable {
    struct Letter: Equatable, Sendable {
        let value: String
        let by: String?
    }

    struct Strike: Equatable, Sendable {
        let by: String?
        /// When it was drawn while the reader watched, or nil for one that was there already.
        var since: Double?
    }

    /// By the clue's id.
    private(set) var all: [String: Strike] = [:]
    private var seen: [Int: Letter]?

    /// The board as it is now. Of what was full when the page was opened nobody knows which square came last, so it is
    /// the one that ends the word.
    mutating func follow(_ letters: [Int: Letter], clues: ClueBook, at now: Double?) {
        let before = seen
        seen = letters
        for clue in clues.across + clues.down {
            guard !clue.cells.isEmpty, clue.cells.allSatisfy({ letters[$0] != nil }) else {
                all[clue.id] = nil
                continue
            }
            let wrote = before.flatMap { was in clue.cells.last { was[$0] != letters[$0] } }
            if all[clue.id] != nil, wrote == nil { continue }
            let last = wrote ?? clue.cells[clue.cells.count - 1]
            all[clue.id] = Strike(by: letters[last]?.by, since: before == nil || all[clue.id] != nil ? nil : now)
        }
    }

    var isMoving: Bool { all.values.contains { $0.since != nil } }

    /// What has been drawn is down.
    mutating func settle(before time: Double) {
        for (clue, strike) in all where strike.since.map({ $0 < time }) ?? false { all[clue]?.since = nil }
    }
}
