// A hand's shape: the parts to fill in one colour, by the nonzero rule (packages/hand/HAND.md, "The shape").

public struct HandPlace: Equatable, Sendable {
    public var x: Double
    public var y: Double

    public init(x: Double, y: Double) { (self.x, self.y) = (x, y) }
}

extension HandPoint {
    var place: HandPlace { HandPlace(x: x, y: y) }
}

/// Each goes round as a clock's hands do on a screen, a circle too, so they may lie over each other.
public enum HandPart: Equatable, Sendable {
    case ribbon([HandPlace])
    case round(HandPlace, radius: Double)
}

extension Hand {
    /// In squares. `until` is seconds into the writing, and `least` the thinnest a line may be.
    public func outline(until: Double = .infinity, least: Double = 0) -> [HandPart] {
        lines.flatMap { HandRibbon.ribbons(HandRibbon.shown(HandCurve.curve($0), until), least) }
    }
}

private enum HandRibbon {
    /// The line is cut, with a circle there, where the cosine of a turn is under this.
    static let cut = 0.8

    /// What is written by then, the last of it on its way to the next place.
    static func shown(_ places: [HandPoint], _ until: Double) -> [HandPoint] {
        guard let next = places.firstIndex(where: { $0.time > until }) else { return places }
        let written = places.prefix(next)
        guard let a = written.last else { return [] }
        let b = places[next]
        let part = (until - a.time) / (b.time - a.time)
        let tip = HandPoint(
            x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, width: a.width + (b.width - a.width) * part,
            time: until)
        return written + [tip]
    }

    struct Spot {
        var place: HandPlace
        var radius: Double
        var round: HandPart { .round(place, radius: radius) }
    }

    static func ribbons(_ places: [HandPoint], _ least: Double) -> [HandPart] {
        var spots: [Spot] = []
        for point in places {
            let radius = max(point.width, least) / 2
            if let last = spots.last, last.place == point.place {
                spots[spots.count - 1].radius = max(last.radius, radius)
            } else {
                spots.append(Spot(place: point.place, radius: radius))
            }
        }
        var parts = spots.prefix(1).map(\.round)
        let ways = zip(spots, spots.dropFirst()).map { from, to in
            let long = HandCurve.distance(from.place, to.place)
            return Way(x: (to.place.x - from.place.x) / long, y: (to.place.y - from.place.y) / long, long: long)
        }
        var start = 0
        for at in spots.indices.dropFirst() {
            if at < ways.count, !isCut(ways[at - 1], ways[at], spots[at].radius) { continue }
            var (left, right) = ([HandPlace](), [HandPlace]())
            for k in start...at {
                let (spot, before, after) = (spots[k], ways[max(start, k - 1)], ways[min(at - 1, k)])
                let way = HandPlace(x: before.x + after.x, y: before.y + after.y)
                let long = (way.x * way.x + way.y * way.y).squareRoot()
                let (x, y) = (way.y / long * spot.radius, -way.x / long * spot.radius)
                left.append(HandPlace(x: spot.place.x + x, y: spot.place.y + y))
                right.append(HandPlace(x: spot.place.x - x, y: spot.place.y - y))
            }
            parts += [.ribbon(left + right.reversed()), spots[at].round]
            start = at
        }
        return parts
    }

    struct Way {
        var x: Double
        var y: Double
        var long: Double
    }

    /// A sharp turn, or a bend tighter than the line's own radius, whose inner side would fold over and leave holes.
    static func isCut(_ before: Way, _ after: Way, _ radius: Double) -> Bool {
        let cosine = before.x * after.x + before.y * after.y
        let short = min(before.long, after.long)
        return cosine < cut || 2 * radius * radius * (1 - cosine) > short * short
    }
}
