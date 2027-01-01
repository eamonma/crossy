// How like one letter is to another. It is a poor reader by itself, and is asked only to choose between two readings. Pure.

/// A letter as about 40 places and the way the pen went through each, whatever its size and wherever it stood.
public struct LetterShape: Equatable, Sendable {
    private struct Place: Equatable { var x, y, u, v: Float }
    private let places: [Place]

    public init(_ strokes: [PenStroke]) {
        let count = 40.0
        let lengths = strokes.map(\.length)
        let whole = max(0.0001, lengths.reduce(0, +))
        var found: [(x: Double, y: Double, dx: Double, dy: Double)] = []
        for (stroke, length) in zip(strokes, lengths) {
            guard let first = stroke.points.first else { continue }
            guard length > 0, stroke.points.count > 1 else {
                found.append((first.x, first.y, 0, 0))
                continue
            }
            let share = max(2, Int((count * length / whole).rounded()))
            let points = stroke.points
            func step(_ at: Int) -> Double {
                let (x, y) = (points[at + 1].x - points[at].x, points[at + 1].y - points[at].y)
                return (x * x + y * y).squareRoot()
            }
            var (at, gone) = (0, 0.0)
            for one in 0..<share {
                let goal = length * Double(one) / Double(share - 1)
                while at < points.count - 2, gone + step(at) < goal {
                    gone += step(at)
                    at += 1
                }
                let long = max(0.0001, step(at))
                let part = min(1, (goal - gone) / long)
                let (dx, dy) = (points[at + 1].x - points[at].x, points[at + 1].y - points[at].y)
                found.append((points[at].x + dx * part, points[at].y + dy * part, dx / long, dy / long))
            }
        }
        let (left, right) = (found.map(\.x).min() ?? 0, found.map(\.x).max() ?? 0)
        let (top, foot) = (found.map(\.y).min() ?? 0, found.map(\.y).max() ?? 0)
        let size = max(0.0001, max(right - left, foot - top))
        // The way has no sign, so a line drawn from its other end is the same line.
        places = found.map {
            Place(
                x: Float(($0.x - (left + right) / 2) / size), y: Float(($0.y - (top + foot) / 2) / size),
                u: Float(0.15 * ($0.dx * $0.dx - $0.dy * $0.dy)), v: Float(0.3 * $0.dx * $0.dy))
        }
    }

    /// 0 is the same. Each place's way to the nearest of the other's, both ways round.
    public func distance(to other: LetterShape) -> Double {
        func one(_ a: [Place], _ b: [Place]) -> Float {
            guard !a.isEmpty, !b.isEmpty else { return 9 }
            var sum: Float = 0
            for p in a {
                var least = Float.greatestFiniteMagnitude
                for q in b {
                    let (dx, dy, du, dv) = (p.x - q.x, p.y - q.y, p.u - q.u, p.v - q.v)
                    least = min(least, dx * dx + dy * dy + du * du + dv * dv)
                }
                sum += least.squareRoot()
            }
            return sum / Float(a.count)
        }
        return Double(one(places, other.places) + one(other.places, places))
    }

    /// To the nearest of somebody's own, or of made-up ones for a letter of which they have none.
    func distance(to letter: Character, in own: any OwnLetters) -> Double {
        let theirs = own.shapes(of: letter)
        return (theirs.isEmpty ? MadeUpLetters.shapes[letter] ?? [] : theirs).map { distance(to: $0) }.min() ?? 9
    }
}
