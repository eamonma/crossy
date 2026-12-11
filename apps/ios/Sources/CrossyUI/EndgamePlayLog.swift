// The keystrokes laid out for playback. A position in the log is a count of keystrokes landed,
// fractions included, so position 12.4 is "twelve have landed and the thirteenth is on its way".
// The board, the readout and every pacing function speak in positions; the solve clock (real
// active seconds, what sentences cite) maps to and from them here.
//
// Pure, and it derives nothing the server decides: `correct`, `first` and the word rows arrive on
// the wire (design/post-game/ENDGAME.md section 7.1). This only indexes them, so a scrub in either
// direction touches the squares that changed and nothing else.

import CrossyProtocol
import Foundation

public struct EndgamePlayLog: Sendable {
    public let events: [EndgameKeystroke]
    /// How many keystrokes there are: the largest position.
    public let count: Int
    /// The solve length, in seconds on the solve clock.
    public let durationSeconds: Double
    /// Squares whose standing letter is correct once `index` keystrokes have landed.
    public let placed: [Int]

    private let byCell: [Int: [Int]]
    private let owners: [Int: String]
    private let times: [Double]
    private let knotSeconds: [Double]
    private let knotPosition: [Double]

    public init(_ response: EndgameKeystrokes) {
        events = response.events
        let n = events.count
        count = n
        durationSeconds = max(response.durationSeconds, events.last?.atSeconds ?? 0)
        var byCell: [Int: [Int]] = [:]
        var owners: [Int: String] = [:]
        var placed = [Int](repeating: 0, count: n + 1)
        var right: [Int: Bool] = [:]
        var running = 0
        for (i, e) in events.enumerated() {
            byCell[e.cell, default: []].append(i)
            if e.first && owners[e.cell] == nil { owners[e.cell] = e.userId }
            let was = right[e.cell] == true
            if was != e.correct { running += e.correct ? 1 : -1 }
            right[e.cell] = e.correct
            placed[i + 1] = running
        }
        self.byCell = byCell
        self.owners = owners
        self.placed = placed
        // The two clocks meet at the keystrokes: keystroke i lands at position i + 1.
        times = events.map(\.atSeconds)
        knotSeconds = [0] + times + [durationSeconds]
        knotPosition = [0] + (0..<n).map { Double($0 + 1) } + [Double(n)]
    }

    /// Whole keystrokes landed at position `pos`.
    public func indexAt(_ pos: Double) -> Int {
        max(0, min(count, Int((pos + 1e-9).rounded(.down))))
    }

    /// The keystroke standing in `cell` once `index` have landed: its latest, unless that was an
    /// erasure. Nil for an empty square.
    public func standing(_ cell: Int, _ index: Int) -> EndgameKeystroke? {
        guard let list = byCell[cell] else { return nil }
        var lo = 0
        var hi = list.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if list[mid] < index { lo = mid + 1 } else { hi = mid }
        }
        guard lo > 0 else { return nil }
        let e = events[list[lo - 1]]
        return e.value == nil ? nil : e
    }

    /// Who placed the square: the author of its first correct entry.
    public func ownerOf(_ cell: Int) -> String? { owners[cell] }

    /// The keystrokes in a square, in order.
    public func keystrokes(in cell: Int) -> [Int] { byCell[cell] ?? [] }

    /// The squares touched by keystrokes in [from, to), in either direction.
    public func touched(_ from: Int, _ to: Int) -> Set<Int> {
        let a = max(0, min(from, to))
        let b = min(count, max(from, to))
        guard a < b else { return [] }
        return Set(events[a..<b].map(\.cell))
    }

    /// Solve-clock seconds to a position, interpolated between keystrokes.
    public func toPosition(_ seconds: Double) -> Double {
        Self.lerp(knotSeconds, knotPosition, seconds)
    }

    /// A position to solve-clock seconds, interpolated between keystrokes.
    public func toSeconds(_ pos: Double) -> Double {
        Self.lerp(knotPosition, knotSeconds, pos)
    }

    /// Keystrokes landed by solve-clock second `seconds`.
    public func landedBy(_ seconds: Double) -> Int { countThrough(seconds + 1e-9) }

    /// Keystrokes that landed strictly before solve-clock second `seconds`.
    public func landedBefore(_ seconds: Double) -> Int { countThrough(seconds - 1e-9) }

    /// How many keystroke times are at most `limit`.
    private func countThrough(_ limit: Double) -> Int {
        var lo = 0
        var hi = times.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if times[mid] <= limit { lo = mid + 1 } else { hi = mid }
        }
        return lo
    }

    /// Piecewise-linear lookup through ascending knots, held at both ends.
    private static func lerp(_ xs: [Double], _ ys: [Double], _ x: Double) -> Double {
        var lo = 0
        var hi = xs.count - 1
        if x <= xs[0] { return ys[0] }
        if x >= xs[hi] { return ys[hi] }
        while hi - lo > 1 {
            let mid = (lo + hi) / 2
            if xs[mid] <= x { lo = mid } else { hi = mid }
        }
        let x0 = xs[lo]
        let x1 = xs[hi]
        let f = x1 > x0 ? (x - x0) / (x1 - x0) : 1
        return ys[lo] + (ys[hi] - ys[lo]) * f
    }
}
