// Where everyone stands when the board steps back: the board gets smaller about its middle and the people
// in the room stand at its edges, the reader in the middle of the near one. Free colours come out in the
// gaps between them. The twin of apps/web/src/around/places.ts. Pure: sizes in, numbers out, in points.
//
// A place is a number from 0 to 4, a walk round the board: 0 to 1 is the near edge from right to left and
// the corner after it, then the left edge, the far one and the right one. So somebody can go round a
// corner on their way to another place, and the short way round is arithmetic.

import CoreGraphics
import Foundation

/// The board stepped back.
struct AroundBack: Equatable, Sendable {
    /// The middle of the small board, and its size.
    let middle: CGPoint
    let size: CGSize
    /// How big a person's place is.
    let place: CGFloat
    /// Names on one line, where there is little room.
    let isTight: Bool

    var frame: CGRect {
        CGRect(
            x: middle.x - size.width / 2, y: middle.y - size.height / 2, width: size.width,
            height: size.height)
    }
}

enum AroundPlaces {
    /// The most people who stand round a board. A room with more keeps its list.
    static let most = 24
    /// A board smaller than this is no picture of the puzzle, and a place smaller than this is no target.
    private static let leastBoard: CGFloat = 116
    private static let leastPlace: CGFloat = 30
    /// How far a place reaches past the board's edge, in places: its own half and how far out its middle
    /// is, and at the sides half of a name, which is wider than the place.
    private static let reach: CGFloat = 1.18
    private static let reachNamed: CGFloat = 1.65
    /// The share of each quarter of the walk that is the edge. The rest is the corner after it.
    private static let share: CGFloat = 0.84

    /// How many stand at each edge: near, left, far, right.
    private static let sides: [[Int]] = [
        [1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 0, 1], [1, 1, 1, 1], [1, 1, 2, 1], [1, 2, 1, 2], [1, 2, 2, 2],
        [2, 2, 2, 2], [2, 2, 3, 2], [2, 3, 2, 3], [2, 3, 3, 3], [3, 3, 3, 3],
    ]

    static func edges(_ people: Int) -> [Int] {
        guard people > 0 else { return [0, 0, 0, 0] }
        if people <= sides.count { return sides[people - 1] }
        // The far edge is crowded first and the reader's own last.
        return [3, 1, 0, 2].map { people / 4 + ($0 < people % 4 ? 1 : 0) }
    }

    /// How the board and the places stand in the room there is, or nil where there is too little of it.
    /// `board` is the board as it is solved on and `room` what the picture may cover.
    static func stepBack(board: CGRect, room: CGRect, people: Int) -> AroundBack? {
        guard people <= most, people > 0, board.width > 0, board.height > 0 else { return nil }
        let isTight = room.height < 420 || room.width < 600
        let name: CGFloat = isTight ? 18 : 36
        let tall = board.height / board.width
        // A place is about a fifth of the board, and never less than a finger's width asks for on a phone.
        let wide = room.width / (1 + 2 * reachNamed * 0.19)
        var place = min(74, max(min(50, room.width * 0.127), wide * 0.19))
        if room.height < 420 { place = min(place, 44) }
        let across = room.width - 2 * reachNamed * place
        let down = (room.height - 2 * (reach * place + name)) / tall
        let w = min(across, down, board.width * 0.72)
        // Not so big that the ones at one edge touch.
        let crowd = CGFloat(edges(people).max() ?? 1)
        place = min(place, share * min(w, w * tall) / crowd, w * 0.24)
        guard w >= leastBoard, w * tall >= leastBoard, place >= leastPlace else { return nil }
        return AroundBack(
            middle: CGPoint(x: room.midX, y: room.midY), size: CGSize(width: w, height: w * tall),
            place: place, isTight: isTight)
    }

    struct Spot: Equatable, Sendable {
        /// From the middle of the board: right and down are positive.
        let x: CGFloat
        let y: CGFloat
        /// How far somebody here is turned, in degrees, so that they face the board.
        let turn: Double
    }

    private static func round(_ walk: Double) -> Double {
        let r = walk.truncatingRemainder(dividingBy: 4)
        return r < 0 ? r + 4 : r
    }

    /// Where a place is, `out` past the edge of a board of this size.
    static func spot(_ walk: Double, _ size: CGSize, out: CGFloat) -> Spot {
        let at = round(walk)
        let edge = Int(at)
        let along = CGFloat(at) - CGFloat(edge)
        let long = edge % 2 == 0 ? size.width : size.height
        let half = (edge % 2 == 0 ? size.height : size.width) / 2
        var x = (0.5 - along / share) * long
        var y = half + out
        var corner: CGFloat = 0
        if along > share {
            corner = (along - share) / (1 - share) * .pi / 2
            x = -long / 2 - sin(corner) * out
            y = half + cos(corner) * out
        }
        let turned = CGFloat(edge) * .pi / 2
        let c = cos(turned)
        let s = sin(turned)
        return Spot(
            x: x * c - y * s, y: x * s + y * c,
            turn: 180 + Double(edge) * 90 + Double(corner) * 180 / .pi)
    }

    /// The edge a place is at, 0 to 3: near, left, far, right.
    static func edge(_ walk: Double) -> Int { Int(round(walk)) }

    /// Each person's place, in the order given, the reader first.
    static func places(_ ids: [String]) -> [String: Double] {
        var at: [String: Double] = [:]
        var next = ids.makeIterator()
        for (edge, here) in edges(ids.count).enumerated() {
            for i in 0..<here {
                guard let id = next.next() else { return at }
                at[id] = Double(edge) + (Double(i) + 0.5) / Double(here) * Double(share)
            }
        }
        return at
    }

    /// The place `walk`, counted so that going there from `from` is the short way round.
    static func nearest(_ walk: Double, to from: Double) -> Double { from + round(walk - from + 2) - 2 }

    /// The same people with one of them first and the rest following round.
    static func starting<T>(_ people: [T], first: (T) -> Bool) -> [T] {
        guard let i = people.firstIndex(where: first) else { return people }
        return Array(people[i...] + people[..<i])
    }

    // MARK: - The free colours

    /// Round the colour wheel, so that the free colours stand in an order the eye knows.
    static let wheel = [10, 1, 4, 6, 2, 9, 5, 0, 8, 3, 7, 11]

    /// Where this many free colours come out between people who stand at `taken`: in the widest gap first,
    /// and evenly within each. In order round the board.
    static func gaps(_ count: Int, between taken: [Double]) -> [Double] {
        guard count > 0 else { return [] }
        guard !taken.isEmpty else { return (0..<count).map { 4 * (Double($0) + 0.5) / Double(count) } }
        struct Gap {
            let start: Double
            let long: Double
            let worth: Double
            var holds = 0
        }
        let at = taken.map(round).sorted()
        var gaps = at.indices.map { i -> Gap in
            let next = i + 1 < at.count ? at[i + 1] : at[0] + 4
            let apart = round(next - at[i])
            let long = apart == 0 ? 4 : apart
            // Two at one side have a name under each, so little room between them.
            let side = Int(at[i])
            let isSame = side % 2 == 1 && Int(next) == side
            return Gap(start: at[i], long: long, worth: long * (isSame ? 0.45 : 1))
        }
        for _ in 0..<count {
            var best = 0
            for i in gaps.indices.dropFirst()
            where gaps[i].worth / Double(gaps[i].holds + 1) > gaps[best].worth / Double(gaps[best].holds + 1) + 1e-6 {
                best = i
            }
            gaps[best].holds += 1
        }
        return gaps.flatMap { gap in
            (0..<gap.holds).map { round(gap.start + gap.long * Double($0 + 1) / Double(gap.holds + 1)) }
        }
    }

    /// The free colours in the order they stand in, from the order they stood in before. A colour that was
    /// taken gives its place to the one that was given up for it, so that the two change over and nothing
    /// else moves.
    static func standing(_ before: [Int], free: [Int]) -> [Int] {
        let all = wheel.filter(free.contains)
        let fresh = all.filter { !before.contains($0) }
        let gone = before.filter { !free.contains($0) }
        guard !before.isEmpty, fresh.count == gone.count else { return all }
        return before.map { slot in gone.firstIndex(of: slot).map { fresh[$0] } ?? slot }
    }
}
