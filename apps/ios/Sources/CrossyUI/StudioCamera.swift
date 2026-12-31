// The Studio's grid camera: where the grid is on the screen and how large
// its squares are, with no view in it. The room's GridCamera sets the rules it keeps: the point
// under the fingers stays under the fingers, a move to an entry is the least that shows it, a whole
// entry is framed when it fits and the cursor's square otherwise.
//
// GridCamera itself cannot serve yet. It keeps squares between a legibility floor and 72 points,
// so a 25 by 25 is never whole on a phone and a 5 by 5 opens smaller than its screen and cannot
// zoom; and it stops dead at each end, where a Studio pinch resists and settles.

import CoreGraphics
import Foundation

/// The grid's window on the screen, and how much of it is covered from below.
public struct StudioRoom: Equatable, Sendable {
    public var cols: Int, rows: Int
    public var size: CGSize
    public var cover: CGFloat

    public init(cols: Int, rows: Int, size: CGSize, cover: CGFloat = 0) {
        self.cols = cols
        self.rows = rows
        self.size = size
        self.cover = cover
    }
    /// A square's size with the whole grid in the window. What covers the window never changes it.
    public var whole: CGFloat { min(size.width / CGFloat(max(cols, 1)), size.height / CGFloat(max(rows, 1))) }
    public var most: CGFloat { max(72, whole * 1.5) }
    var open: StudioRoom { StudioRoom(cols: cols, rows: rows, size: size) }

    /// Where the grid's left and top edges may rest: no gap beside a grid larger than the window,
    /// and the last row can be brought above whatever covers the window.
    func xs(_ cell: CGFloat) -> ClosedRange<CGFloat> { Self.range(cell * CGFloat(cols), size.width, size.width) }
    func ys(_ cell: CGFloat) -> ClosedRange<CGFloat> { Self.range(cell * CGFloat(rows), size.height, max(0, size.height - cover)) }
    private static func range(_ content: CGFloat, _ window: CGFloat, _ seen: CGFloat) -> ClosedRange<CGFloat> {
        let top = max(0, (window - content) / 2)
        return min(top, seen - content)...top
    }
}

/// What the grid keeps in view: an entry's squares, and the cursor in it.
public struct StudioInHand: Equatable, Sendable {
    public var squares: [Int]
    public var cursor: Int
    public init(squares: [Int], cursor: Int) {
        self.squares = squares
        self.cursor = cursor
    }
}

public struct StudioCamera: Equatable, Sendable {
    /// Points a square takes.
    public var cell: CGFloat
    /// The grid's top left corner in the window.
    public var x: CGFloat, y: CGFloat
    public init(cell: CGFloat, x: CGFloat = 0, y: CGFloat = 0) {
        self.cell = cell
        self.x = x
        self.y = y
    }
    public static func whole(in room: StudioRoom) -> StudioCamera {
        StudioCamera(cell: room.whole, x: room.xs(room.whole).upperBound, y: room.ys(room.whole).upperBound)
    }
    public func isWhole(in room: StudioRoom) -> Bool { cell <= room.whole * 1.02 }

    public func clamped(in room: StudioRoom) -> StudioCamera {
        let c = min(max(cell, room.whole), room.most)
        return StudioCamera(cell: c, x: x.kept(in: room.xs(c)), y: y.kept(in: room.ys(c)))
    }

    // MARK: Fingers

    /// Two fingers that began about `from`, at this camera, are now about `to` and `scale` times as
    /// far apart. The grid under `from` is under `to`, at the size that is drawn. Past an end the
    /// grid follows less and less, and a grid caught there does not jump.
    public func pinched(by scale: CGFloat, from: CGPoint, to: CGPoint, in room: StudioRoom) -> StudioCamera {
        guard cell > 0, scale > 0 else { return self }
        let next = Self.resisted(Self.unresisted(cell, room) * scale, room)
        let ax = Rubber.pull(back: x, room.xs(cell), room.size.width), ay = Rubber.pull(back: y, room.ys(cell), room.size.height)
        return StudioCamera(
            cell: next,
            x: Rubber.give(to.x - (from.x - ax) / cell * next, room.xs(next), room.size.width),
            y: Rubber.give(to.y - (from.y - ay) / cell * next, room.ys(next), room.size.height))
    }
    private static let sizeGive: CGFloat = 0.5
    private static func resisted(_ cell: CGFloat, _ room: StudioRoom) -> CGFloat {
        exp(Rubber.give(log(cell), log(room.whole)...log(room.most), sizeGive))
    }
    private static func unresisted(_ cell: CGFloat, _ room: StudioRoom) -> CGFloat {
        exp(Rubber.pull(back: log(cell), log(room.whole)...log(room.most), sizeGive))
    }

    // MARK: The entry in hand

    /// The least move that shows the whole entry, or the cursor's square when the entry is longer
    /// than the window. Never a change of size.
    public func showing(_ hand: StudioInHand, in room: StudioRoom) -> StudioCamera {
        let seen = room.size.height - room.cover
        let cs = hand.squares.map { $0 % room.cols }, rs = hand.squares.map { $0 / room.cols }
        let (c, r) = (hand.cursor % room.cols, hand.cursor / room.cols)
        return StudioCamera(
            cell: cell,
            x: shown(x, cs.min() ?? c, cs.max() ?? c, c, room.size.width).kept(in: room.xs(cell)),
            y: shown(y, rs.min() ?? r, rs.max() ?? r, r, seen).kept(in: room.ys(cell)))
    }
    private func shown(_ at: CGFloat, _ lo: Int, _ hi: Int, _ cursor: Int, _ window: CGFloat) -> CGFloat {
        let fits = CGFloat(hi - lo + 1) * cell <= window
        let from = CGFloat(fits ? lo : cursor) * cell, to = CGFloat((fits ? hi : cursor) + 1) * cell
        let spare = min(8, max(0, (window - (to - from)) / 2))
        if at + from < spare { return spare - from }
        if at + to > window - spare { return window - spare - to }
        return at
    }
}

extension CGFloat {
    fileprivate func kept(in r: ClosedRange<CGFloat>) -> CGFloat { Swift.min(Swift.max(self, r.lowerBound), r.upperBound) }
}

/// The resistance a scroll view has past its edge.
private enum Rubber {
    static let k: CGFloat = 0.55
    static func give(_ v: CGFloat, _ r: ClosedRange<CGFloat>, _ d: CGFloat) -> CGFloat {
        let edge = v.kept(in: r), e = abs(v - edge)
        return e == 0 ? v : edge + (v > edge ? 1 : -1) * (1 - 1 / (e * k / d + 1)) * d
    }
    /// The pull that gave this much.
    static func pull(back v: CGFloat, _ r: ClosedRange<CGFloat>, _ d: CGFloat) -> CGFloat {
        let edge = v.kept(in: r), e = min(abs(v - edge), d * 0.95)
        return e == 0 ? v : edge + (v > edge ? 1 : -1) * (1 / (1 - e / d) - 1) * d / k
    }
}

/// The half of the screen under the grid. A keyboard leaves it less room, and it then covers the
/// lower part of the grid by as much as it needs, whatever is written in it.
public struct StudioDeck: Equatable, Sendable {
    /// The room for grid and deck with no keyboard, the grid's part of it, and the deck's least height.
    public var full: CGFloat, grid: CGFloat, needs: CGFloat
    /// A keyboard over something else, such as an alert, moves nothing here.
    public var gives: Bool
    public init(full: CGFloat, grid: CGFloat, needs: CGFloat, gives: Bool = true) {
        self.full = full
        self.grid = grid
        self.needs = needs
        self.gives = gives
    }
    public func top(free: CGFloat) -> CGFloat {
        guard gives, free < full - 1 else { return grid }
        return min(grid, max(64, free - needs))
    }
}

/// The grid slid by moving its drawing, not by drawing it again, so the system can move it on the
/// keyboard's own animation. `drawn` is the drawing's camera; the drawing sits `from`, then `to`,
/// points higher than its window.
public struct StudioSlide: Equatable, Sendable {
    public var drawn: StudioCamera
    public var from: CGFloat, to: CGFloat
    public init(drawn: StudioCamera, from: CGFloat, to: CGFloat) {
        self.drawn = drawn
        self.from = from
        self.to = to
    }
}

/// The person's own place, and where the grid rests while something covers part of it.
public struct StudioPlace: Equatable, Sendable {
    public private(set) var room: StudioRoom
    public private(set) var own: StudioCamera
    public private(set) var rest: StudioCamera
    public init(room: StudioRoom, own: StudioCamera? = nil) {
        self.room = room
        self.own = own ?? .whole(in: room)
        rest = self.own
    }
    public mutating func cover(_ cover: CGFloat, _ hand: StudioInHand) {
        guard cover != room.cover else { return }
        room.cover = cover
        rest = cover == 0 ? own : raised(rest.clamped(in: room).showing(hand, in: room))
    }
    /// The person's own place, higher by no more than the cover hides. The entry is in sight at both
    /// ends of that, so it is in sight between them.
    private func raised(_ to: StudioCamera) -> StudioCamera {
        StudioCamera(cell: own.cell, x: own.x, y: to.y.kept(in: own.y - room.cover...own.y))
    }
    /// The same, for a grid that is now at `shown` with its drawing `lift` points up.
    public mutating func slide(under cover: CGFloat, _ hand: StudioInHand, from shown: StudioCamera, lift: CGFloat) -> StudioSlide {
        let was = room.cover
        self.cover(cover, hand)
        let move = shown.y - rest.y
        // Not drawing it again is best. The drawing ends at its window, so it can be up only as far
        // as the cover hides below.
        let to = (lift + move).kept(in: 0...cover)
        let from = (to - move).kept(in: 0...max(was, 0))
        return StudioSlide(drawn: StudioCamera(cell: shown.cell, x: shown.x, y: shown.y + from), from: from, to: to)
    }
    public mutating func follow(_ hand: StudioInHand) {
        own = own.showing(hand, in: room.open)
        rest = room.cover == 0 ? own : raised(rest.showing(hand, in: room))
    }
    /// Fingers left the grid here.
    public mutating func left(at camera: StudioCamera) {
        rest = camera.clamped(in: room)
        own = rest.clamped(in: room.open)
    }
    public mutating func resize(_ next: StudioRoom, _ hand: StudioInHand) {
        let whole = own.isWhole(in: room)
        room = next
        own = whole ? .whole(in: next.open) : own.clamped(in: next.open)
        rest = next.cover == 0 ? own : own.clamped(in: next).showing(hand, in: next)
    }
}

/// The grid moving with no finger on it.
public struct StudioGlide: Equatable, Sendable {
    public private(set) var camera: StudioCamera
    private var target: StudioCamera?
    private var speed = CGVector.zero, sizing: CGFloat = 0
    private var anchor = CGPoint.zero
    private static let pace: CGFloat = 15
    /// A scroll view keeps 0.998 of its speed each millisecond.
    private static let coast: CGFloat = 0.4995

    /// To a place, coming to rest with no bounce.
    public init(from camera: StudioCamera, to target: StudioCamera) {
        self.camera = camera
        self.target = target
    }
    /// On from two fingers: coasting, and back inside the ends when past them.
    public init(from camera: StudioCamera, velocity: CGVector, about anchor: CGPoint) {
        self.camera = camera
        speed = velocity
        self.anchor = anchor
    }

    /// The place changed on the way. The speed is kept, so the change does not show.
    public mutating func turn(to target: StudioCamera) { self.target = target }

    /// One frame. False once it is at rest.
    public mutating func step(_ dt: CGFloat, in room: StudioRoom) -> Bool {
        if let target {
            Self.spring(&camera.cell, &sizing, target.cell, dt)
            Self.spring(&camera.x, &speed.dx, target.x, dt)
            Self.spring(&camera.y, &speed.dy, target.y, dt)
            let far = max(abs(camera.x - target.x), abs(camera.y - target.y), abs(camera.cell - target.cell) * CGFloat(room.cols))
            guard far < 0.3 else { return true }
            camera = target
            return false
        }
        let size = camera.cell.kept(in: room.whole...room.most)
        if size != camera.cell {
            let was = camera.cell
            Self.spring(&camera.cell, &sizing, size, dt)
            if abs(camera.cell - size) * CGFloat(room.cols) < 0.3 { camera.cell = size }
            camera.x = anchor.x - (anchor.x - camera.x) * camera.cell / was
            camera.y = anchor.y - (anchor.y - camera.y) * camera.cell / was
        }
        let a = Self.coast(&camera.x, &speed.dx, room.xs(camera.cell), dt), b = Self.coast(&camera.y, &speed.dy, room.ys(camera.cell), dt)
        guard !a, !b, camera.cell == size else { return true }
        camera = camera.clamped(in: room)
        return false
    }
    private static func spring(_ v: inout CGFloat, _ speed: inout CGFloat, _ to: CGFloat, _ dt: CGFloat) {
        let e = v - to, c = speed + pace * e, fade = exp(-pace * dt)
        v = to + (e + c * dt) * fade
        speed = (c - pace * (e + c * dt)) * fade
    }
    /// True while it moves.
    private static func coast(_ v: inout CGFloat, _ speed: inout CGFloat, _ r: ClosedRange<CGFloat>, _ dt: CGFloat) -> Bool {
        let edge = v.kept(in: r)
        if v != edge {
            spring(&v, &speed, edge, dt)
            guard abs(v - edge) < 0.3, abs(speed) < 20 else { return true }
            v = edge
            speed = 0
            return false
        }
        let fade = exp(-dt / coast)
        v += speed * coast * (1 - fade)
        speed *= fade
        if abs(speed) < 6 { speed = 0 }
        return speed != 0 || v != v.kept(in: r)
    }
}

// MARK: - The lens

/// Where the lens over an aiming finger is, and what it shows. Everything is a continuous function
/// of where the finger is: the glass follows the finger, the grid slides under it, and nothing
/// waits for a square. All in one space, the grid's window.
public struct StudioLensPlace: Equatable, Sendable {
    public static let width: CGFloat = 172
    public static let height: CGFloat = 88
    /// As short as the glass gets under the status bar: one square and a little of its neighbours.
    public static let least: CGFloat = 54
    public static let corner: CGFloat = 24
    /// From the touch up to the glass's lower edge: a fingertip's own height and some air. Near
    /// the top the air goes first, down to `liftLeast`, and then the glass's height.
    public static let lift: CGFloat = 30
    public static let liftLeast: CGFloat = 18
    /// From the glass to the window's sides.
    public static let edge: CGFloat = 6
    /// A square in the glass. Twice this fits in the glass's height, so the square under the
    /// finger is whole in it wherever in the square the finger is.
    public static let square: CGFloat = 42
    /// Squares this large on the screen need no lens.
    public static let largest: CGFloat = 40
    /// How much ground the glass may show past the grid's edge, in the glass.
    static let ground: CGFloat = 8

    public let glass: CGRect
    public let scale: CGFloat
    /// The point of the grid's window that is drawn at the glass's middle.
    public let middle: CGPoint

    /// `grid`: the whole grid as it is drawn in its window. `bounds`: where the glass may be.
    public init(finger: CGPoint, grid: CGRect, cell: CGFloat, bounds: CGRect) {
        let scale = max(1.2, Self.square / max(cell, 1))
        self.scale = scale
        // Over the finger. Near the top the glass gives up its air, then its height, and it
        // never goes over the status bar.
        let space = finger.y - bounds.minY
        let height = min(Self.height, max(Self.least, space - Self.liftLeast))
        let top = max(bounds.minY, finger.y - Self.lift - height)
        let width = min(Self.width, max(0, bounds.width - Self.edge * 2))
        let x = min(max(finger.x - width / 2, bounds.minX + Self.edge), bounds.maxX - Self.edge - width)
        glass = CGRect(x: x, y: top, width: width, height: height)
        // The point under the finger at the glass's middle, but for the grid's edges: there the
        // glass stays full of grid, and the square the finger means stands off the middle, on the
        // finger's side.
        func kept(_ at: CGFloat, _ lo: CGFloat, _ hi: CGFloat, _ half: CGFloat) -> CGFloat {
            let reach = (half - Self.ground) / scale
            return lo + reach > hi - reach ? (lo + hi) / 2 : min(max(at, lo + reach), hi - reach)
        }
        middle = CGPoint(x: kept(finger.x, grid.minX, grid.maxX, width / 2), y: kept(finger.y, grid.minY, grid.maxY, height / 2))
    }
}
