// The log's geometry (design/post-game/ENDGAME-SURFACE.md sections 2.3 and 2.4): where a point on
// the log falls between rows, what a row lights, the row in full ink, and the steps' ring. Pure.
// The clock that plays the log is `EndgameClock` (Metronome); the controller is `EndgamePlayer`.
//
// **What is lit** is a pure function of a row: at rest the row on the line lights `litCells`;
// during play a caption lights its pick's squares for its read time (`EndgameClock`).

import Foundation

/// The surface's own timings, in seconds (section 7, iOS's values).
public enum EndgameTiming {
    /// GLIDE: travel to a stepped pick. A pause glides forward in 0.6 of it.
    public static let glide = 0.36
    /// STEP_REPEAT: a held step button repeats after the first, then at the second.
    public static let stepRepeat = (first: 0.4, then: 0.24)
    /// A square that changes fades over this; under a finger it does not fade.
    public static let squareFade = 0.14
    /// The flash: the actor's colour over the square, fading out.
    public static let flash = 0.3
}

public enum EndgamePace {
    /// Where the line sits in the log, from the top. It never moves.
    public static let line = 0.6
    /// The run-up to the first row, in log points.
    public static let runUp = 44.0

    /// The words in a sentence: its runs of non-space characters. A script that sets no spaces
    /// needs its own rate, with translations.
    public static func wordsIn(_ caption: String) -> Int {
        caption.split(whereSeparator: { $0.isWhitespace }).count
    }

    /// A point this close to a row's centre, in points, is on it.
    static let onCentre = 1e-6

    /// Where a point on the log falls: the row it is on the way to, and how far along. At 1 the
    /// row's centre is on the line.
    public static func locate(_ centres: [Double], _ y: Double) -> (row: Int, f: Double) {
        var lo = 0
        var hi = max(0, centres.count - 1)
        while lo < hi {
            let mid = (lo + hi) / 2
            if centres[mid] < y - onCentre { lo = mid + 1 } else { hi = mid }
        }
        let centre = centres.isEmpty ? 0 : centres[lo]
        let from = lo == 0 ? centre - runUp : centres[lo - 1]
        let f = centre > from ? max(0, min(1, (y - from) / (centre - from))) : 1
        return (lo, f)
    }

    /// The squares lit on the board: a pure function of a row. A pick lights its squares, a word
    /// row lights its words, and the end row and a log in motion light nothing (pass nil).
    public static func litCells(_ row: EndgameRow?) -> [Int] {
        switch row {
        case .pick(_, let p)?: return p.pick.cells
        case .word(_, _, let words)?: return words.flatMap(\.cells)
        case .end?, nil: return []
        }
    }

    /// The row nearest a point on the log: the row in full ink at rest or under a finger.
    public static func rowNearest(_ centres: [Double], _ y: Double) -> Int {
        var best = 0
        for i in centres.indices.dropFirst() where abs(centres[i] - y) < abs(centres[best] - y) {
            best = i
        }
        return best
    }

    /// The last row whose centre the line has reached, or -1: the row in full ink during play.
    public static func rowCrossed(_ centres: [Double], _ y: Double) -> Int {
        var best = -1
        for i in centres.indices {
            guard centres[i] <= y + 1e-6 else { break }
            best = i
        }
        return best
    }

    /// The row a step lands on. The steps are the pick rows and the end row, and they form a
    /// ring: from the end row, forward is the first pick and back is the last; past the last pick
    /// is the end row.
    public static func stepRow(_ rows: [EndgameRow], from: Int, direction: Int) -> Int {
        let stops = rows.indices.filter { !rows[$0].isWord }
        guard let first = stops.first, let last = stops.last else {
            return max(0, rows.count - 1)
        }
        if direction > 0 { return stops.first { $0 > from } ?? first }
        return stops.last { $0 < from } ?? last
    }
}
