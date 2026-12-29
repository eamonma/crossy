// The one thing that moves when the board steps back: how far back it is, and where round it each person
// is on their way to. The twin of apps/web/src/around/camera.ts. Pure: a clock in, numbers out, so a
// finger or a press can take over at any moment and the tests can hold it at any.

import CoreGraphics
import Foundation

/// A spring with no bounce.
struct AroundSpring: Equatable, Sendable {
    var x: Double
    var v = 0.0
    var to: Double
    private var speed: Double

    init(_ x: Double, seconds: Double) {
        self.x = x
        to = x
        speed = 2 * .pi / seconds
    }

    /// Go somewhere from where it is, as fast as it is going.
    mutating func go(to end: Double, seconds: Double) {
        to = end
        speed = 2 * .pi / seconds
    }

    /// One step. False once it has arrived.
    mutating func step(_ dt: Double) -> Bool {
        guard x != to || v != 0 else { return false }
        var left = dt
        while left > 0 {
            let t = min(left, 0.004)
            v += (-speed * speed * (x - to) - 2 * speed * v) * t
            x += v * t
            left -= 0.004
        }
        if abs(x - to) < 0.0004, abs(v) < 0.004 {
            x = to
            v = 0
        }
        return true
    }
}

struct AroundMotion: Equatable, Sendable {
    /// 1 with the board at its own size, 0 stepped back.
    private var board = AroundSpring(1, seconds: 0.36)
    private var walks: [String: AroundSpring] = [:]
    private var last: Double?

    private struct Finger: Equatable, Sendable {
        /// The small board's scale over the board's own.
        let ratio: Double
        let from: Double
        var was: Double
        var at: Double
        var v = 0.0
    }
    private var finger: Finger?

    /// Reduce Motion: out, across at once, and in.
    private struct Fade: Equatable, Sendable {
        let start: Double
        let to: Double
    }
    private var fade: Fade?
    static let fadeSeconds = 0.11

    /// How much of the picture shows: less than 1 only through a fade.
    private(set) var opacity = 1.0

    var depth: Double { board.x }
    var isHeld: Bool { finger != nil }
    /// At rest at its own size, and at rest away from it.
    var isAtBoard: Bool { rests(at: 1) }
    var isAway: Bool { rests(at: 0) }

    private func rests(at end: Double) -> Bool {
        board.x == end && board.to == end && board.v == 0 && finger == nil && fade == nil
    }

    // MARK: - People

    /// Nearer the board's own size than this, nobody round it is drawn (AroundPicture.people).
    static let hidden = 0.95

    /// Where each of them stands now. Somebody whose place changed walks there the short way, if they are to
    /// be seen. With the board at its own size no frame runs, so a walk begun there would wait for the next
    /// step back and be seen then.
    /// So is somebody who is `unseen` for another reason, a free colour under the board.
    mutating func stand(_ at: [String: Double], unseen: Set<String> = []) {
        walks = walks.filter { at[$0.key] != nil }
        for (id, walk) in at {
            if let here = walks[id], board.x < Self.hidden, !unseen.contains(id) {
                walks[id]?.to = AroundPlaces.nearest(walk, to: here.x)
            } else {
                walks[id] = AroundSpring(walk, seconds: 0.5)
            }
        }
    }

    func walk(_ id: String) -> Double? { walks[id]?.x }

    // MARK: - Going

    /// Go to the board or away from it. `still` for Reduce Motion: a short fade, and nothing grows or
    /// shrinks.
    mutating func go(toBoard: Bool, still: Bool, at now: Double) {
        let to: Double = toBoard ? 1 : 0
        last = last ?? now
        if still, board.x != to {
            // A fade under way turns round where it stands.
            fade = Fade(start: fade == nil ? now : now - Self.fadeSeconds * (1 - opacity), to: to)
            board.to = board.x
            board.v = 0
        } else {
            fade = nil
            opacity = 1
            board.to = to
        }
    }

    /// The board as it was before any of this, at once.
    mutating func stop() {
        board = AroundSpring(1, seconds: 0.36)
        finger = nil
        fade = nil
        opacity = 1
        last = nil
    }

    // MARK: - Under two fingers

    /// Past an end a finger moves the board less and less.
    private static func rubber(_ x: Double, _ a: Double, _ b: Double) -> Double {
        x < a ? a - (a - x) * 0.35 : x > b ? b + (x - b) * 0.2 : x
    }

    /// A pinch begins, with the small board `ratio` of the board's own size.
    mutating func hold(ratio: Double, at now: Double) {
        let ratio = min(0.99, max(0.01, ratio))
        let scale = ratio + (1 - ratio) * board.x
        finger = Finger(ratio: ratio, from: scale, was: scale, at: now)
        fade = nil
        opacity = 1
        board.v = 0
    }

    /// A pinch goes on. Whether the board is nearer to being stepped back than to its own size.
    mutating func pinch(_ scale: Double, at now: Double) -> Bool {
        guard var held = finger else { return board.to == 0 }
        let s = Self.rubber(held.from * scale, held.ratio, 1)
        let dt = now - held.at
        if dt > 0.004 {
            held.v = held.v * 0.5 + (s - held.was) / dt * 0.5
            held.was = s
            held.at = now
        }
        finger = held
        board.x = (s - held.ratio) / (1 - held.ratio)
        board.to = board.x
        board.v = 0
        return isBack(held, s)
    }

    /// The fingers are up: whether it settles stepped back. The caller says where to with `go`.
    mutating func release(at now: Double) -> Bool {
        guard let held = finger else { return board.to == 0 }
        finger = nil
        // Fingers that stopped before they lifted throw nothing.
        let v = now - held.at > 0.06 ? 0 : held.v
        board.v = min(9, max(-9, v / (1 - held.ratio)))
        return isBack(held, held.was + v * 0.12)
    }

    /// Three tenths of the way is enough to mean it, whichever way that is.
    private func isBack(_ held: Finger, _ s: Double) -> Bool {
        let way = 1 - held.ratio
        return held.from < (1 + held.ratio) / 2 ? s < held.ratio + way * 0.3 : s < 1 - way * 0.3
    }

    // MARK: - A frame

    /// On to `now`. False once nothing moves.
    mutating func step(to now: Double) -> Bool {
        let dt = min(0.032, max(0.001, now - (last ?? now)))
        last = now
        var moves = finger != nil
        if let fade {
            let t = (now - fade.start) / Self.fadeSeconds
            if t >= 1, board.x != fade.to {
                board.x = fade.to
                board.to = fade.to
                board.v = 0
            }
            opacity = min(1, abs(1 - max(0, t)))
            if t >= 2 {
                self.fade = nil
                opacity = 1
            }
            moves = true
        } else if finger == nil {
            moves = board.step(dt) || moves
        }
        for id in walks.keys { moves = walks[id]!.step(dt) || moves }
        if !moves { last = nil }
        return moves
    }
}

// MARK: - The free colours

/// How far the free colours are out from under the board. They come in one wave from the reader's own place,
/// both ways round, and go back the way they came. One number, apart from the board's own, so that nothing
/// but the colours is drawn while they move.
struct AroundFan: Equatable, Sendable {
    /// 0 with every one under the board, 1 with every one in its place.
    private var out = AroundSpring(0, seconds: 0.5)
    private var last: Double?
    /// Reduce Motion: they fade where they stand.
    private var fades = false

    static let outSeconds = 0.5
    static let inSeconds = 0.36
    /// The last sets off this long after the first, in lengths of one's own way.
    static let wave = 0.7
    /// How far along the edge each comes from, toward the reader, in walks.
    static let lean = 0.1
    /// How far back the board is before they set off.
    static let backEnough = 0.2

    /// Under the board, all of them, and staying there.
    var isIn: Bool { out.x == 0 && out.to == 0 }

    mutating func go(out isOut: Bool, still: Bool) {
        out.go(to: isOut ? 1 : 0, seconds: isOut ? Self.outSeconds : Self.inSeconds)
        fades = still
    }

    mutating func stop() { self = AroundFan() }

    /// On to `now`, with the board this far from being stepped back. False once nothing moves.
    mutating func step(to now: Double, depth: Double) -> Bool {
        let dt = min(0.032, max(0.001, now - (last ?? now)))
        last = now
        guard out.to == 0 || depth < Self.backEnough else { return out.x != out.to }
        let moves = out.step(dt)
        if !moves { last = nil }
        return moves
    }

    /// How far one is on its own way, and how much of it shows.
    func way(_ colour: AroundPlaces.Colour) -> (way: Double, shows: Double) {
        if fades { return (1, min(1, max(0, out.x))) }
        let way = min(1, max(0, out.x * (1 + Self.wave) - colour.after * Self.wave))
        return (way, way > 0 ? 1 : 0)
    }
}

// MARK: - The board on the way

extension GridCamera {
    /// Where this camera has the whole board.
    func frame(rows: Int, cols: Int) -> CGRect {
        let size = Self.boardSize(rows: rows, cols: cols)
        return CGRect(x: offset.x, y: offset.y, width: size.width * scale, height: size.height * scale)
    }

    /// The small board's scale over this camera's.
    func ratio(to back: AroundBack, cols: Int) -> Double {
        guard cols > 0, scale > 0 else { return 1 }
        return Double(back.size.width / (CGFloat(cols) * GridModule.unit) / scale)
    }

    /// This camera with the board stepped back: 1 is this one, 0 the small board's, and a finger may pull
    /// it a little past either.
    func steppedBack(_ back: AroundBack, depth: Double, cols: Int) -> GridCamera {
        guard depth != 1, cols > 0 else { return self }
        let small = back.size.width / (CGFloat(cols) * GridModule.unit)
        let d = CGFloat(depth)
        return GridCamera(
            scale: max(0.01, small + (scale - small) * d),
            offset: CGPoint(
                x: back.frame.minX + (offset.x - back.frame.minX) * d,
                y: back.frame.minY + (offset.y - back.frame.minY) * d))
    }
}
