// A line as a pen drew it: where the pen was, when, and how hard. It is what the letters are cut from, what a reader is
// given and what a hand is made of (packages/hand/HAND.md).

import CrossyHand

public struct PenPoint: Equatable, Sendable {
    public var x: Double
    public var y: Double
    /// Seconds since its line began.
    public var time: Double
    /// 1 is an ordinary press.
    public var force: Double
    /// The pen's lean from the glass, and the way it leans.
    public var altitude: Double
    public var azimuth: Double

    public init(
        x: Double, y: Double, time: Double, force: Double = 1, altitude: Double = .pi / 3, azimuth: Double = 0
    ) {
        (self.x, self.y, self.time) = (x, y, time)
        (self.force, self.altitude, self.azimuth) = (force, altitude, azimuth)
    }
}

/// On a board it is measured in squares from the board's corner, and in a letter in squares from its own.
public struct PenStroke: Equatable, Sendable {
    /// In seconds, on the one clock every line of a letter is on.
    public var began: Double
    public var points: [PenPoint]

    public init(began: Double, points: [PenPoint]) { (self.began, self.points) = (began, points) }

    public var ended: Double { began + (points.last?.time ?? 0) }

    public var box: PenBox { PenBox(points) }

    public var length: Double {
        zip(points, points.dropFirst()).reduce(0) { sum, pair in
            let (x, y) = (pair.1.x - pair.0.x, pair.1.y - pair.0.y)
            return sum + (x * x + y * y).squareRoot()
        }
    }

    public func moved(by dx: Double, _ dy: Double, scale: Double = 1) -> PenStroke {
        var moved = self
        for at in points.indices {
            moved.points[at].x = points[at].x * scale + dx
            moved.points[at].y = points[at].y * scale + dy
        }
        return moved
    }
}

/// Round the middle of a line, without its thickness. Of no points it is of no size, at the corner.
public struct PenBox: Equatable, Sendable {
    public private(set) var left = 0.0, right = 0.0, top = 0.0, foot = 0.0

    init(_ points: some Collection<PenPoint>) {
        guard let first = points.first else { return }
        (left, right, top, foot) = (first.x, first.x, first.y, first.y)
        for point in points {
            (left, right) = (min(left, point.x), max(right, point.x))
            (top, foot) = (min(top, point.y), max(foot, point.y))
        }
    }

    public var width: Double { right - left }
    public var height: Double { foot - top }
    /// The longer of the two.
    public var size: Double { max(width, height) }
}

extension [PenStroke] {
    public var box: PenBox { PenBox(flatMap(\.points)) }

    public func moved(by dx: Double, _ dy: Double, scale: Double = 1) -> [PenStroke] {
        map { $0.moved(by: dx, dy, scale: scale) }
    }
}

// MARK: - To a hand, and back

extension PenStroke {
    /// The pen's width at an ordinary press, in squares.
    static let nib = 0.07

    /// The line as a hand has it, its time still on the pen's own clock.
    var line: [HandPoint] {
        points.map {
            HandPoint(x: $0.x, y: $0.y, width: Self.nib * (0.72 + 0.34 * min(1.6, max(0.1, $0.force))), time: began + $0.time)
        }
    }
}

extension Hand {
    /// Every point of it, for drawing it while it is being written.
    public init(drawing strokes: [PenStroke]) { self.init(lines: strokes.map(\.line)) }

    /// As it is sent. Nil for what is no hand, as more lines than one may have: that letter goes as if it had been typed.
    public init?(_ strokes: [PenStroke]) { self.init(written: strokes.map(\.line)) }

    /// For a reader, which takes a pen's lines.
    public var strokes: [PenStroke] {
        lines.map { line in
            let began = line.first?.time ?? 0
            return PenStroke(began: began, points: line.map { PenPoint(x: $0.x, y: $0.y, time: $0.time - began) })
        }
    }
}
