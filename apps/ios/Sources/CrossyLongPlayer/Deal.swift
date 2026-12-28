// Things dealt in their order to a number of places so that the fullest is as little full as it can be: names to the
// arcs round the disc, and words to the lines of a title (vectors/long-player/README.md). Pure. The twin of
// packages/long-player/src/deal.ts.

struct Dealt {
    /// How full the fullest is, over one when it does not go in.
    let full: Double
    /// Where each place begins and ends.
    let places: [Range<Int>]
}

/// Nearer than this, two ways are as good as each other.
private let same = 1e-9

/// Of ways that are as good, the one that puts more in the first place where they differ. `takes` is how much of a
/// room the things from one to before another take, and `least` the fewest a place may have.
func deal(_ count: Int, rooms: [Double], least: Int, takes: (Range<Int>) -> Double) -> Dealt? {
    guard count >= rooms.count * least else { return nil }
    var best: Dealt?
    func go(_ at: Int, _ from: Int, _ full: Double, _ so: [Range<Int>]) {
        if let best, full >= best.full - same { return }
        let left = rooms.count - at - 1
        func fullest(_ to: Int) -> Double { max(full, takes(from..<to) / rooms[at]) }
        if left == 0 {
            let all = fullest(count)
            if best.map({ all < $0.full - same }) ?? true { best = Dealt(full: all, places: so + [from..<count]) }
            return
        }
        for to in stride(from: count - left * least, through: from + least, by: -1) {
            go(at + 1, to, fullest(to), so + [from..<to])
        }
    }
    go(0, 0, 0, [])
    return best
}
