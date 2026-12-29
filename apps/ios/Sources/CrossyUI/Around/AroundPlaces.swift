// Where everyone stands when the board steps back: the board gets smaller about its middle and the people
// in the room stand at its edges, the reader in the middle of the near one. Free colours come out in the
// gaps between them, smaller than a person. The twin of apps/web/src/around/places.ts. Pure: sizes in, numbers out, in points.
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

    /// How big a free colour's place is. A finger has more round it (`AroundPlaces.finger`).
    var free: CGFloat { place * 0.68 }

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
    static let share: CGFloat = 0.84
    /// What a finger needs to hit one place among others.
    static let finger: CGFloat = 44
    /// A name under a person: one line of it where there is little room, else two and what they are doing.
    private static func name(_ isTight: Bool) -> CGFloat { isTight ? 18 : 36 }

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
        let label = Self.name(isTight)
        let tall = board.height / board.width
        // A place is about a fifth of the board, and never less than a finger's width asks for on a phone.
        let wide = room.width / (1 + 2 * reachNamed * 0.19)
        var place = min(74, max(min(50, room.width * 0.127), wide * 0.19))
        if room.height < 420 { place = min(place, 44) }
        let across = room.width - 2 * reachNamed * place
        let down = (room.height - 2 * (reach * place + label)) / tall
        let w = min(across, down, board.width * 0.72)
        // Not so big that the ones at one edge touch.
        let crowd = CGFloat(edges(people).max() ?? 1)
        place = min(place, share * min(w, w * tall) / crowd, w * 0.24)
        guard w >= leastBoard, w * tall >= leastBoard, place >= leastPlace else { return nil }
        return AroundBack(
            middle: CGPoint(x: room.midX, y: room.midY), size: CGSize(width: w, height: w * tall),
            place: place, isTight: isTight)
    }

    /// How many of those still to come have a place as well. People come first: an outline never makes the
    /// board or anybody's place smaller, and is never why the board cannot step back.
    static func outlines(board: CGRect, room: CGRect, people: Int, toCome: Int) -> Int {
        guard toCome > 0, let alone = stepBack(board: board, room: room, people: people) else { return 0 }
        return (1...toCome).last {
            stepBack(board: board, room: room, people: people + $0)?.place == alone.place
        } ?? 0
    }

    /// Whether there is room for a name between two people at one side of the board.
    static func namedAtSides(_ people: Int, _ back: AroundBack) -> Bool {
        let at = edges(people)
        let beside = max(at[1], at[3])
        return beside < 2
            || back.size.height * share / CGFloat(beside) >= back.place + (back.isTight ? 14 : name(false))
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

    /// Where a free colour stands and how it comes there.
    struct Colour: Equatable, Sendable {
        let walk: Double
        /// When it comes: 0 for the nearest to the reader, 1 for the farthest.
        let after: Double
        /// Which way round from the reader it is: 1 the way the walk goes, -1 the other.
        let side: Double
    }

    /// What is left of an edge between two people, or a person and a corner.
    private struct Gap {
        let side: Int
        let start: CGFloat
        let room: CGFloat
        var holds = 0

        /// What is left between fingers with this many colours in it.
        func slack(_ many: Int) -> CGFloat { (room - CGFloat(many) * AroundPlaces.finger) / CGFloat(many + 1) }
    }

    /// Where this many free colours come out between people who stand at `taken`, the reader first. Each
    /// person keeps their own length of the edge they stand at, with their name's where it is under them, and
    /// the colours go where the gaps between fingers stay widest, clear of the corners. In order from the
    /// reader round the board.
    static func colours(_ count: Int, between taken: [Double], _ back: AroundBack) -> [Colour] {
        guard count > 0 else { return [] }
        func long(_ edge: Int) -> CGFloat { edge % 2 == 0 ? back.size.width : back.size.height }
        let half = max(back.place, finger) / 2
        // Under a name goes what is seen of a colour, and a finger may lie over the name.
        let named =
            namedAtSides(taken.count, back)
            ? max(half, back.place / 2 + name(back.isTight) - (finger - back.free) / 2) : half
        // What is left of each edge, in its own length from where the walk comes to it.
        var gaps: [Gap] = []
        for side in 0..<4 {
            var start: CGFloat = 0
            let people = taken.filter { edge($0) == side }
                .map { (CGFloat(round($0)) - CGFloat(side)) / share * long(side) }.sorted()
            for at in people {
                // A name is down the page from its place: back along the left side, and on along the right.
                gaps.append(Gap(side: side, start: start, room: at - (side == 1 ? named : half) - start))
                start = at + (side == 3 ? named : half)
            }
            gaps.append(Gap(side: side, start: start, room: long(side) - start))
        }
        for _ in 0..<count {
            var best = 0
            for i in gaps.indices.dropFirst()
            where gaps[i].slack(gaps[i].holds + 1) > gaps[best].slack(gaps[best].holds + 1) + 1e-6 {
                best = i
            }
            gaps[best].holds += 1
        }

        /// How far round the board a walk is from the near right corner, along its edges.
        func length(_ walk: Double) -> CGFloat {
            let side = edge(walk)
            return (0..<side).map(long).reduce(0, +)
                + min(1, (CGFloat(round(walk)) - CGFloat(side)) / share) * long(side)
        }
        let whole = 2 * (back.size.width + back.size.height)
        let reader = taken.first.map(length) ?? 0
        let all = gaps.flatMap { gap in
            (0..<gap.holds).map { i -> (walk: Double, on: CGFloat) in
                let at = gap.start + gap.slack(gap.holds) * CGFloat(i + 1) + finger * (CGFloat(i) + 0.5)
                let walk = Double(gap.side) + Double(at / long(gap.side) * share)
                let on = (length(walk) - reader).truncatingRemainder(dividingBy: whole)
                return (walk, on < 0 ? on + whole : on)
            }
        }.sorted { $0.on < $1.on }
        let far = all.map { min($0.on, whole - $0.on) }
        let near = far.min() ?? 0
        let span = (far.max() ?? 0) - near
        return zip(all, far).map { one, away in
            Colour(
                walk: one.walk, after: span < 1 ? 0 : Double((away - near) / span), side: one.on <= whole / 2 ? 1 : -1)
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
