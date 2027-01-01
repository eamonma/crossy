// The smooth curve through a line's points (packages/hand/HAND.md, "The curve"). Only + - * / and the square root, so that
// every platform gets the same bits.

enum HandCurve {
    /// A line turns sharply where the cosine of the turn is under this: 60 degrees.
    private static let sharp = 0.5
    /// The curve is drawn in steps of about this, in squares.
    private static let step = 0.01
    private static let mostSteps = 32

    /// A line's places, as closely as it is drawn.
    static func curve(_ line: [HandPoint]) -> [HandPoint] {
        line.prefix(1) + line.indices.dropLast().flatMap { gap(line, $0) }
    }

    /// The places after the point `at`, up to the next one and with it.
    static func gap(_ line: [HandPoint], _ at: Int) -> [HandPoint] {
        let (b, c) = (line[at], line[at + 1])
        let (fromEnd, toEnd) = (isEnd(line, at), isEnd(line, at + 1))
        if fromEnd && toEnd { return [c] }
        let a = fromEnd ? HandPlace(x: 2 * b.x - c.x, y: 2 * b.y - c.y) : line[at - 1].place
        let d = toEnd ? HandPlace(x: 2 * c.x - b.x, y: 2 * c.y - b.y) : line[at + 2].place
        let steps = (distance(b.place, c.place) / step).rounded(.down)
        let count = Int(max(1, min(Double(mostSteps), steps)))
        var places: [HandPoint] = []
        for step in 1..<max(1, count) {
            let part = Double(step) / Double(count)
            let at = between(a, b.place, c.place, d, part)
            places.append(
                HandPoint(
                    x: at.x, y: at.y, width: b.width + (c.width - b.width) * part,
                    time: b.time + (c.time - b.time) * part))
        }
        return places + [c]
    }

    /// Not a library's hypot: two of those may differ in the last bit.
    static func distance(_ a: HandPlace, _ b: HandPlace) -> Double {
        let (x, y) = (b.x - a.x, b.y - a.y)
        return (x * x + y * y).squareRoot()
    }

    private static func isEnd(_ line: [HandPoint], _ at: Int) -> Bool {
        if at == 0 || at == line.count - 1 { return true }
        let (a, b, c) = (line[at - 1].place, line[at].place, line[at + 1].place)
        let long = distance(a, b) * distance(b, c)
        let along = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)
        return long > 0 && along / long < sharp
    }

    /// Centripetal Catmull-Rom from `b` to `c`.
    private static func between(
        _ a: HandPlace, _ b: HandPlace, _ c: HandPlace, _ d: HandPlace, _ part: Double
    ) -> HandPlace {
        func knot(_ p: HandPlace, _ q: HandPlace) -> Double { max(0.0001, distance(p, q).squareRoot()) }
        let t1 = knot(a, b)
        let t2 = t1 + knot(b, c)
        let t3 = t2 + knot(c, d)
        let t = t1 + (t2 - t1) * part
        func mix(_ p: HandPlace, _ q: HandPlace, _ from: Double, _ to: Double) -> HandPlace {
            let share = (t - from) / (to - from)
            return HandPlace(x: p.x + (q.x - p.x) * share, y: p.y + (q.y - p.y) * share)
        }
        let (p, q, r) = (mix(a, b, 0, t1), mix(b, c, t1, t2), mix(c, d, t2, t3))
        return mix(mix(p, q, 0, t2), mix(q, r, t1, t3), t1, t2)
    }
}
