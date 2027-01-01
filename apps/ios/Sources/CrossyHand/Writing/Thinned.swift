// Leaving points out (packages/hand/HAND.md, "Leaving points out"). For whoever writes a hand: nothing that reads or draws
// one uses this file.

extension Hand {
    /// How far the edge of the ink may move, in squares: one point on a square 200 points wide.
    static let near = 0.005

    /// Lines as a pen gave them, with as many points left out as nobody can see, and the time from the first of them. Nil
    /// for no lines, a line of no points, or more lines than there may be: no line of anybody's is dropped in silence.
    public init?(written: [[HandPoint]]) {
        guard (1...Self.mostLines).contains(written.count), written.allSatisfy({ !$0.isEmpty }) else { return nil }
        let began = written[0][0].time
        var near = Self.near
        repeat {
            lines = written.map { Self.thinned($0, near) }
            near *= 1.25
        } while lines.reduce(0) { $0 + $1.count } > Self.mostPoints
        lines = lines.map { line in
            line.map { HandPoint(x: $0.x, y: $0.y, width: $0.width, time: $0.time - began) }
        }
    }

    private static func thinned(_ points: [HandPoint], _ near: Double) -> [HandPoint] {
        guard points.count > 2 else { return points }

        /// The point left out between `kept[at]` and the next that is furthest from the curve, if it is too far.
        func worst(_ kept: [Int], _ at: Int) -> Int? {
            let line = [points[kept[at]]] + HandCurve.gap(kept.map { points[$0] }, at)
            var (most, which) = (near, nil as Int?)
            for one in kept[at] + 1..<max(kept[at] + 1, kept[at + 1]) {
                let far = zip(line, line.dropFirst()).map { off(points[one], $0, $1) }.min() ?? 0
                if far > most { (most, which) = (far, one) }
            }
            return which
        }

        // From its two ends, put back the worst of every gap until none is too far.
        var kept = [0, points.count - 1]
        while true {
            let more = kept.indices.dropLast().compactMap { worst(kept, $0) }
            if more.isEmpty { break }
            kept = (kept + more).sorted()
        }
        // One put back early may not be needed now. Taking it out changes the gap it leaves and the one on either side.
        var at = 1
        while at < kept.count - 1 {
            var less = kept
            less.remove(at: at)
            let isNear = (max(0, at - 2)...min(less.count - 2, at)).allSatisfy { worst(less, $0) == nil }
            if isNear { kept = less } else { at += 1 }
        }
        return kept.map { points[$0] }
    }

    /// How far the edge at `p` is from the edge of the step from `a` to `b`: how far it moved, and how much wider or thinner.
    static func off(_ p: HandPoint, _ a: HandPoint, _ b: HandPoint) -> Double {
        let (x, y) = (b.x - a.x, b.y - a.y)
        let long = x * x + y * y
        let part = long > 0 ? max(0, min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / long)) : 0
        let near = HandPlace(x: a.x + x * part, y: a.y + y * part)
        return HandCurve.distance(near, p.place) + abs(p.width - a.width - (b.width - a.width) * part) / 2
    }
}
