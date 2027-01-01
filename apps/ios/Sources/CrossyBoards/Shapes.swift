// What a drawing paints at any point of its way: a flat list, in order, that a canvas fills and strokes.

import CrossyProtocol
import Foundation

/// As SVG's `matrix`. Every one is a move, a turn and a size, so a circle stays round and a line even.
public struct BoardMatrix: Sendable, Hashable {
    public let a: Double
    public let b: Double
    public let c: Double
    public let d: Double
    public let e: Double
    public let f: Double

    static let still = BoardMatrix(a: 1, b: 0, c: 0, d: 1, e: 0, f: 0)

    func times(_ n: BoardMatrix) -> BoardMatrix {
        BoardMatrix(
            a: a * n.a + c * n.b, b: b * n.a + d * n.b, c: a * n.c + c * n.d, d: b * n.c + d * n.d,
            e: a * n.e + c * n.f + e, f: b * n.e + d * n.f + f)
    }
}

public struct BoardShape: Sendable, Hashable {
    public enum Ink: Sendable, Hashable {
        /// One of the drawing's paths, by number, filled.
        case path(Int)
        /// The same, drawn along with a line this wide before `m`.
        case line(Int, width: Double, cut: Bool)
        /// How far soft light goes.
        case glow(Double)
    }
    /// A path that it is seen through.
    public struct Cut: Sendable, Hashable {
        public let path: Int
        public let m: BoardMatrix
    }

    public let ink: Ink
    public let m: BoardMatrix
    public let color: String
    public let see: Double
    /// The outermost first.
    public let inside: [Cut]
}

/// A move, a turn in degrees and a size.
struct Pose {
    var x = 0.0
    var y = 0.0
    var turn = 0.0
    var size = 1.0

    var matrix: BoardMatrix {
        let angle = turn * .pi / 180
        let (c, s) = (cos(angle) * size, sin(angle) * size)
        return BoardMatrix(a: c, b: s, c: -s, d: c, e: x, f: y)
    }
}

extension BoardPlace {
    var pose: Pose { Pose(x: x, y: y, turn: turn, size: size) }
    static let one = [BoardPlace([0, 0])]
}

extension BoardTrack {
    /// The two values it is between, and how far.
    fileprivate func between(_ u: Double) -> (Double, Double, Double) {
        switch self {
        case .one(let value): return (value, value, 0)
        case .values(let all):
            let last = all.count - 1
            if last == 0 { return (all[0], all[0], 0) }
            let i = clamp((u * Double(last)).rounded(.down), 0, Double(last - 1))
            return (all[Int(i)], all[Int(i) + 1], u * Double(last) - i)
        }
    }
    var isMoving: Bool { if case .values = self { true } else { false } }
    var first: Double {
        switch self {
        case .one(let value): value
        case .values(let all): all[0]
        }
    }
}

func valueAt(_ track: BoardTrack?, _ u: Double, _ plain: Double) -> Double {
    guard let (a, b, t) = track?.between(u) else { return plain }
    return lerp(a, b, t)
}

/// Less than this nobody sees.
let nothing = 0.0005

extension BoardMark {
    /// Which colors it is between. It stops at the last.
    func inks(_ u: Double) -> (Int, Int, Double) {
        let (a, b, t) = (color ?? .one(0)).between(u)
        return (Self.index(a), Self.index(b), clamp(t))
    }
    /// How far it is on its own way, where its turn comes this `late`.
    func went(_ late: Double, _ state: Double) -> Double {
        let part = when ?? .whole
        return (ease ?? .even).at(BoardPart(part.from + late, part.to + late).along(state))
    }
    func pose(_ u: Double) -> Pose {
        Pose(x: valueAt(x, u, 0), y: valueAt(y, u, 0), turn: valueAt(turn, u, 0), size: valueAt(size, u, 1))
    }
    /// Whether how far on it is makes any difference to it.
    public var isMoving: Bool {
        [x, y, turn, size, see, line, color].contains { $0?.isMoving == true }
    }
    /// Every color it is ever in, by its number, and those of all the marks in it.
    public var inks: [Int] {
        if case .marks(let marks) = ink { return marks.flatMap(\.inks) }
        switch color {
        case nil: return [0]
        case .one(let value): return [Self.index(value)]
        case .values(let all): return all.map(Self.index)
        }
    }
    /// A number past any list stays past it.
    private static func index(_ value: Double) -> Int { Int(min(value, 1e9)) }
}

extension BoardDrawing {
    /// `colors` are those of one light.
    public func shapes(at state: Double, in colors: [String]) -> [BoardShape] {
        var found: [BoardShape] = []
        func paint(
            _ marks: [BoardMark], _ under: BoardMatrix, _ seen: Double, _ inside: [BoardShape.Cut], _ before: Double
        ) {
            for mark in marks {
                for place in mark.at ?? BoardPlace.one {
                    let late = before + place.late
                    let u = mark.went(late, state)
                    let pose = mark.pose(u)
                    let see = seen * clamp(valueAt(mark.see, u, 1))
                    if see <= nothing || pose.size <= nothing || place.size <= nothing { continue }
                    let here = under.times(place.pose.matrix)
                    let m = here.times(pose.matrix)
                    let cuts = mark.inside.map { inside + [BoardShape.Cut(path: $0, m: here)] } ?? inside
                    if case .marks(let marks) = mark.ink {
                        paint(marks, m, see, cuts, late)
                        continue
                    }
                    let (a, b, t) = mark.inks(u)
                    guard colors.indices.contains(a), colors.indices.contains(b) else { continue }
                    let ink: BoardShape.Ink
                    switch mark.ink {
                    case .marks: continue
                    case .glow(let far):
                        guard far > 0 else { continue }
                        ink = .glow(far)
                    case .path(let path):
                        if let line = mark.line {
                            let width = valueAt(line, u, 0)
                            guard width > nothing else { continue }
                            ink = .line(path, width: width, cut: mark.cut)
                        } else {
                            ink = .path(path)
                        }
                    }
                    found.append(
                        BoardShape(ink: ink, m: m, color: mixed(colors[a], colors[b], t), see: see, inside: cuts))
                }
            }
        }
        paint(marks, .still, 1, [], 0)
        return found
    }

    /// How many shapes there are at most: each mark that is no group, once for each place it is drawn at.
    var count: Int { Self.count(marks) }
    private static func count(_ marks: [BoardMark]) -> Int {
        marks.reduce(0) { sum, mark in
            let places = mark.at?.count ?? 1
            guard case .marks(let marks) = mark.ink else { return sum + places }
            return sum + places * count(marks)
        }
    }
}
