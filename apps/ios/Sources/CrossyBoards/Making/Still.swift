// A drawing at one point of its way, as if it had never been drawn to move (INV-6, vectors/boards/cut.json). A reader
// of it should learn nothing that is not on the board: not how large a thing will be, nor that there is a color, a path
// or a mark that is not seen yet.

import CrossyProtocol
import Foundation

private struct Covered {
    var x0: Double
    var y0: Double
    var x1: Double
    var y1: Double

    func overlap(_ b: Covered) -> Covered {
        Covered(x0: max(x0, b.x0), y0: max(y0, b.y0), x1: min(x1, b.x1), y1: min(y1, b.y1))
    }
    func around(_ b: Covered) -> Covered {
        Covered(x0: min(x0, b.x0), y0: min(y0, b.y0), x1: max(x1, b.x1), y1: max(y1, b.y1))
    }
    /// To whole units, so that a box says no more than what is in it does.
    var outward: Covered {
        Covered(
            x0: (x0 + 1e-6).rounded(.down), y0: (y0 + 1e-6).rounded(.down), x1: (x1 - 1e-6).rounded(.up),
            y1: (y1 - 1e-6).rounded(.up))
    }
    /// A filled path with no width is nothing, and a line always has some.
    var isEmpty: Bool { x1 <= x0 || y1 <= y0 }

    init(x0: Double, y0: Double, x1: Double, y1: Double) {
        (self.x0, self.y0, self.x1, self.y1) = (x0, y0, x1, y1)
    }
    /// What these points cover once they are moved, and as far round them as a line is wide.
    init(_ points: [(Double, Double)], _ m: BoardMatrix, round: Double = 0) {
        let by = round * hypot(m.a, m.b)
        let xs = points.map { m.a * $0.0 + m.c * $0.1 + m.e }
        let ys = points.map { m.b * $0.0 + m.d * $0.1 + m.f }
        self.init(
            x0: (xs.min() ?? .infinity) - by, y0: (ys.min() ?? .infinity) - by, x1: (xs.max() ?? -.infinity) + by,
            y1: (ys.max() ?? -.infinity) + by)
    }
}

extension [BoardPath.Word] {
    /// Every point a path names. What it draws is never outside them.
    fileprivate var points: [(Double, Double)] {
        flatMap { word in stride(from: 0, to: word.numbers.count, by: 2).map { (word.numbers[$0], word.numbers[$0 + 1]) } }
    }
    fileprivate func grown(_ size: Double) -> [BoardPath.Word] {
        map { BoardPath.Word($0.letter, $0.numbers.map { $0 * size }) }
    }
}

extension Pose {
    /// One move, turn and size after another, as one.
    fileprivate func then(_ b: Pose) -> Pose {
        let m = matrix.times(b.matrix)
        return Pose(x: m.e, y: m.f, turn: turn + b.turn, size: size * b.size)
    }
    fileprivate func scaled(_ by: Double) -> Pose { Pose(x: x * by, y: y * by, turn: turn, size: size * by) }
    /// With no more numbers than it needs.
    fileprivate var place: BoardPlace {
        let all = [
            BoardPath.tenth(x), BoardPath.tenth(y),
            rounded((turn.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360), to: 100),
            rounded(size, to: 1000),
        ]
        return BoardPlace(Array(all.prefix(all[3] != 1 ? 4 : all[2] != 0 ? 3 : 2)))
    }
}

/// Numbers by what they stand for, in the order they are met.
private struct Counted<One: Hashable> {
    var all: [One] = []
    private var known: [One: Int] = [:]

    mutating func number(of one: One) -> Int {
        if let found = known[one] { return found }
        all.append(one)
        known[one] = all.count - 1
        return all.count - 1
    }
}

/// A mark with its places beside it, until it is known which marks are one.
private struct Put {
    let mark: BoardMark
    var at: [BoardPlace]

    static func isPlain(_ at: [BoardPlace]) -> Bool { at == BoardPlace.one }
}

/// One of a mark's places, and how late the turn of what is drawn there comes.
private struct Spot {
    var pose: Pose
    let late: Double
}

struct StillDrawing {
    struct Inks: Hashable {
        let day: String
        let night: String
    }

    private let drawing: BoardDrawing
    private let state: Double
    private let colors: BoardColors
    private let words: [[BoardPath.Word]]
    private var paths = Counted<String>()
    private var inks = Counted<Inks>()
    private var covered: Covered?

    /// Nil where nothing of it is seen.
    static func of(_ drawing: BoardDrawing, _ state: Double, _ colors: BoardColors) -> (BoardDrawing, BoardColors)? {
        var still = StillDrawing(drawing, state, colors)
        let box = drawing.box
        let whole = Covered(x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h)
        let marks = still.marks(drawing.marks, Pose(), .still, whole, 0)
        guard let covered = still.covered?.outward.overlap(whole) else { return nil }
        return (
            BoardDrawing(
                box: .init(
                    x: covered.x0, y: covered.y0, w: BoardPath.tenth(covered.x1 - covered.x0),
                    h: BoardPath.tenth(covered.y1 - covered.y0)),
                paths: still.paths.all, marks: marks),
            BoardColors(day: still.inks.all.map(\.day), night: still.inks.all.map(\.night))
        )
    }

    private init(_ drawing: BoardDrawing, _ state: Double, _ colors: BoardColors) {
        self.drawing = drawing
        self.state = state
        self.colors = colors
        words = drawing.paths.map { BoardPath.words(of: $0) ?? [] }
    }

    private mutating func path(_ path: Int, _ size: Double) -> Int {
        paths.number(of: BoardPath.text(words[path].grown(size)))
    }

    /// `first` is where the group around these has moved to. They take it over, and the group stands still.
    private mutating func marks(
        _ marks: [BoardMark], _ first: Pose, _ under: BoardMatrix, _ window: Covered, _ before: Double
    ) -> [BoardMark] {
        var put: [Put] = []
        for mark in marks {
            // Places as far on as each other are done together, and the rest one by one, in the order they are drawn.
            var runs: [(u: Double, spots: [Spot])] = []
            for place in mark.at ?? BoardPlace.one {
                let late = before + place.late
                let u = mark.isMoving ? mark.went(late, state) : 0
                let spot = Spot(pose: first.then(place.pose), late: late)
                if spot.pose.size <= nothing { continue }
                if runs.last?.u == u { runs[runs.count - 1].spots.append(spot) } else { runs.append((u, [spot])) }
            }
            for run in runs { put += self.mark(mark, run.u, run.spots, under, window) }
        }
        // The same mark again is one mark at more places: that two were to part later is nobody's yet.
        return put.reduce(into: [Put]()) { all, one in
            if all.last?.mark == one.mark { all[all.count - 1].at += one.at } else { all.append(one) }
        }.map { put in
            var mark = put.mark
            if !Put.isPlain(put.at) { mark.at = put.at }
            return mark
        }
    }

    private mutating func mark(
        _ mark: BoardMark, _ u: Double, _ all: [Spot], _ under: BoardMatrix, _ window: Covered
    ) -> [Put] {
        let see = rounded(clamp(valueAt(mark.see, u, 1)), to: 1000)
        if see == 0 || mark.pose(u).size <= nothing { return [] }
        // The largest place has a size of 1, and its path the size it is seen at: a path that is larger than what is
        // drawn of it says how large that will be.
        let largest = all.map(\.pose.size).max() ?? 1
        let spots = all.map { spot in
            var spot = spot
            spot.pose.size /= largest
            return spot
        }
        let pose = mark.pose(u).scaled(largest)
        func seen(from here: BoardMatrix) -> Covered {
            mark.inside.map { window.overlap(Covered(words[$0].grown(largest).points, here)) } ?? window
        }
        /// Asked for only once something is seen, so that nothing else is counted.
        func finish(_ one: BoardMark, _ still: inout StillDrawing) -> BoardMark {
            var one = one
            one.inside = mark.inside.map { still.path($0, largest) }
            one.see = see == 1 ? nil : .one(see)
            return one
        }

        if case .marks(let inner) = mark.ink {
            return spots.compactMap { spot in
                let here = under.times(spot.pose.matrix)
                let marks = marks(inner, pose, here, seen(from: here), spot.late)
                return marks.isEmpty ? nil : Put(mark: finish(BoardMark(.marks(marks)), &self), at: [spot.pose.place])
            }
        }

        let (a, b, t) = mark.inks(u)
        func ink(_ light: [String]) -> String? {
            light.indices.contains(a) && light.indices.contains(b) ? mixed(light[a], light[b], t).lowercased() : nil
        }
        let line = mark.line.map { valueAt($0, u, 0) }
        guard let day = ink(colors.day), let night = ink(colors.night), line.map({ $0 > nothing }) ?? true
        else { return [] }
        let (points, round): ([(Double, Double)], Double) =
            switch mark.ink {
            case .path(let path): (words[path].points, (line ?? 0) / 2)
            case .glow(let far): ([(0, 0)], far)
            case .marks: ([], 0)
            }
        let there = spots.filter { spot in
            let here = under.times(spot.pose.matrix)
            let box = Covered(points, here.times(pose.matrix), round: round).overlap(seen(from: here))
            if box.isEmpty { return false }
            covered = covered?.around(box) ?? box
            return true
        }
        if there.isEmpty { return [] }

        let color = inks.number(of: Inks(day: day, night: night))
        var one: BoardMark
        switch mark.ink {
        case .glow(let far): one = BoardMark(.glow(BoardPath.tenth(far * pose.size)))
        case .path(let number): one = BoardMark(.path(path(number, pose.size)))
        case .marks: return []
        }
        if color != 0 { one.color = .one(Double(color)) }
        if let line {
            let width = BoardPath.tenth(line * pose.size)
            one.line = .one(width == 0 ? 0.1 : width)
        }
        one.cut = mark.cut
        var moved = pose
        moved.size = 1
        // What it is cut by stays where its place is, so a mark that has moved in it is a mark of its own.
        if mark.inside == nil || Put.isPlain([moved.place]) {
            return [Put(mark: finish(one, &self), at: there.map { $0.pose.then(moved).place })]
        }
        one.at = [moved.place]
        return [Put(mark: finish(BoardMark(.marks([one])), &self), at: there.map(\.pose.place))]
    }
}
