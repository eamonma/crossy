// The play's one position, as a controller (design/post-game/ENDGAME-SURFACE.md sections 2.3 and
// 2.4). Every frame the surface draws asks `frame(at:)` once and paints both the log and the board
// from that one answer: the log at `y`, the board at `pos`, read off `y` by the function a scrub
// uses. There is no second clock for the board, in play, in a glide or under a finger.
//
// Pure over the time it is handed: the surface passes the display's frame time, the tests pass
// numbers. A motion that runs out (play reaching the finished board, a glide landing) reports
// `finished` on its frame and the surface commits it outside the render (`settle(at:)`).

import Foundation
import Observation

@MainActor
@Observable
public final class EndgamePlayer {
    public let log: EndgamePlayLog
    public let rows: [EndgameRow]
    public let numbers: EndgamePlayNumbers
    public let schedule: EndgamePace.Schedule

    /// Row centres in log points, measured by the log's layout. Until the log has been laid out
    /// they are a stand-in at the word row's height, so the controller is never without a path.
    public private(set) var centres: [Double]
    private var track: EndgamePace.Track

    /// A log this close to a row's centre, in points, is at rest on it.
    public static let atRest = 1.5

    /// Where the log sits when nothing moves it, and where a finger has it.
    public private(set) var y: Double

    public struct Clock: Equatable, Sendable {
        /// Play second at `t0`.
        var u0: Double
        var t0: Double
        /// The log's correction when play began (it sat off the path); it melts away.
        var offset0: Double
        /// A press on the board pauses play for as long as it lasts.
        var heldAt: Double?
    }

    public struct Glide: Equatable, Sendable {
        let from: Double
        let to: Double
        let t0: Double
        let duration: Double
        /// The row it lands on.
        let row: Int
    }

    public enum Motion: Equatable, Sendable {
        case still
        case dragging(startY: Double)
        case playing(Clock)
        case gliding(Glide)
    }

    public private(set) var motion: Motion = .still

    /// One frame: the log, the board read off it, and what that place means.
    public struct Frame: Equatable, Sendable {
        /// Where the line sits on the log, in log points.
        public let y: Double
        /// The position the board shows.
        public let pos: Double
        /// The row at rest on the line, whose squares are lit, or -1.
        public let lit: Int
        /// The row in full ink.
        public let ink: Int
        /// Under a finger: squares change with no fade.
        public let instant: Bool
        /// Forward play: the flash may show whose hand a keystroke was.
        public let forward: Bool
        public let playing: Bool
        /// The play second the log stands for, for "left".
        public let playSecond: Double
        /// The motion has run out and waits to be settled.
        public let finished: Bool
    }

    public init(
        log: EndgamePlayLog, rows: [EndgameRow], numbers: EndgamePlayNumbers = .ios
    ) {
        self.log = log
        self.rows = rows
        self.numbers = numbers
        let schedule = EndgamePace.schedule(rows, log, numbers)
        self.schedule = schedule
        let standIn = rows.indices.map { 22.0 + 44.0 * Double($0) }
        centres = standIn
        track = EndgamePace.Track(schedule, centres: standIn, window: numbers.smooth)
        // A finished room opens at rest on the finished board.
        y = standIn.last ?? 0
    }

    // MARK: - Layout

    /// The log's measured row centres. A play in progress keeps its place: the log stays on the
    /// same row, fraction for fraction.
    public func layout(centres next: [Double]) {
        guard next.count == rows.count, next != centres else { return }
        let (row, f) = EndgamePace.locate(centres, y)
        centres = next
        track = EndgamePace.Track(schedule, centres: next, window: numbers.smooth)
        let centre = next[row]
        let from = row == 0 ? centre - EndgamePace.runUp : next[row - 1]
        y = from + (centre - from) * f
        if case .gliding(let g) = motion {
            motion = .gliding(Glide(from: y, to: next[g.row], t0: g.t0, duration: g.duration, row: g.row))
        }
    }

    public var endRow: Int { rows.count - 1 }
    private var top: Double { (centres.first ?? 0) - EndgamePace.runUp }
    private var bottom: Double { centres.last ?? 0 }

    // MARK: - The frame

    public func frame(at t: Double) -> Frame {
        switch motion {
        case .still:
            let on = row(at: y)
            return Frame(
                y: y, pos: EndgamePace.boardAt(schedule, log, centres, y, snap: Self.atRest),
                lit: on, ink: EndgamePace.rowNearest(centres, y), instant: false, forward: false,
                playing: false,
                playSecond: EndgamePace.playSecondAt(schedule, centres, y, snap: Self.atRest),
                finished: false)
        case .dragging:
            // Nothing is lit while the log moves; the finger drives, so nothing fades.
            return Frame(
                y: y, pos: EndgamePace.boardAt(schedule, log, centres, y, snap: Self.atRest),
                lit: -1, ink: EndgamePace.rowNearest(centres, y), instant: true, forward: false,
                playing: false,
                playSecond: EndgamePace.playSecondAt(schedule, centres, y, snap: Self.atRest),
                finished: false)
        case .gliding(let g):
            let x = g.duration > 0 ? min(1, max(0, (t - g.t0) / g.duration)) : 1
            let at = g.from + (g.to - g.from) * Self.easeOut(x)
            return Frame(
                y: at, pos: EndgamePace.boardAt(schedule, log, centres, at), lit: -1,
                ink: EndgamePace.rowNearest(centres, at), instant: false, forward: false,
                playing: false,
                playSecond: EndgamePace.playSecondAt(schedule, centres, at, snap: Self.atRest),
                finished: x >= 1)
        case .playing(let clock):
            let u = playSecond(clock, t)
            let d = EndgamePace.drawn(schedule, log, track, centres, u: u, offset: offset(clock, t))
            let crossed = EndgamePace.rowCrossed(centres, d.y)
            return Frame(
                y: d.y, pos: d.pos, lit: d.rest, ink: max(0, crossed), instant: false,
                forward: true, playing: true, playSecond: min(u, schedule.total),
                finished: u >= schedule.total + numbers.smooth / 2)
        }
    }

    /// The row at rest under the line at `y`, or -1.
    private func row(at y: Double) -> Int {
        guard !centres.isEmpty else { return -1 }
        let near = EndgamePace.rowNearest(centres, y)
        return abs(centres[near] - y) <= Self.atRest ? near : -1
    }

    private func playSecond(_ clock: Clock, _ t: Double) -> Double {
        clock.u0 + max(0, (clock.heldAt ?? t) - clock.t0)
    }

    /// The correction melts away over the first frames; the board follows the log as drawn, so
    /// the two never part.
    private func offset(_ clock: Clock, _ t: Double) -> Double {
        let value = clock.offset0 * exp(-max(0, t - clock.t0) / 0.05)
        return abs(value) < 0.05 ? 0 : value
    }

    static func easeOut(_ x: Double) -> Double {
        let inv = 1 - x
        return 1 - inv * inv * inv
    }

    // MARK: - Intents

    public var isPlaying: Bool { if case .playing = motion { true } else { false } }

    /// Play from where the log sits, on the schedule's clock; from the top on the end row.
    public func play(at t: Double) {
        var shown = frame(at: t).y
        var u = EndgamePace.playSecondAt(schedule, centres, shown, snap: Self.atRest)
        if u >= schedule.total - 0.01 {
            u = 0
            shown = top
        }
        motion = .playing(Clock(u0: u, t0: t, offset0: shown - track.y(u), heldAt: nil))
    }

    /// Pause: the log stops where it is and settles on its nearest row.
    public func pause(at t: Double) {
        let here = frame(at: t).y
        y = here
        glide(to: EndgamePace.rowNearest(centres, here), at: t, duration: EndgameTiming.glide * 0.6)
    }

    public func toggle(at t: Double) {
        if isPlaying { pause(at: t) } else { play(at: t) }
    }

    /// A press on the board during play holds it for as long as the press lasts.
    public func hold(_ down: Bool, at t: Double) {
        guard case .playing(var clock) = motion else { return }
        if down, clock.heldAt == nil {
            clock.heldAt = t
        } else if !down, let heldAt = clock.heldAt {
            clock.u0 += heldAt - clock.t0
            clock.offset0 = offset(clock, heldAt)
            clock.t0 = t
            clock.heldAt = nil
        }
        motion = .playing(clock)
    }

    /// A tap on the board during play moves on: it ends the hold under the line, or between
    /// holds jumps to the next pick's arrival.
    public func skip(at t: Double) {
        guard case .playing(let clock) = motion else { return }
        let u = playSecond(clock, t)
        let next = EndgamePace.skipAhead(schedule, rows, u)
        motion = .playing(Clock(u0: next, t0: t, offset0: offset(clock, t), heldAt: nil))
    }

    /// Step between picks: a ring through the picks and the end row. `travel` glides there (a
    /// button, a swipe); otherwise it lands at once (a key). Returns the row it lands on.
    @discardableResult
    public func step(_ direction: Int, at t: Double, travel: Bool = true) -> Int {
        let from = currentRow(at: t)
        let target = EndgamePace.stepRow(rows, from: from, direction: direction)
        if travel { glide(to: target, at: t) } else { land(on: target) }
        return target
    }

    /// The row the log is on or travelling to, for a step to count from.
    public func currentRow(at t: Double) -> Int {
        if case .gliding(let g) = motion { return g.row }
        let f = frame(at: t)
        return f.lit >= 0 ? f.lit : f.ink
    }

    /// Bring a row under the line at once.
    public func land(on row: Int) {
        guard centres.indices.contains(row) else { return }
        y = centres[row]
        motion = .still
    }

    /// Travel to a row, the board following the log all the way.
    public func glide(to row: Int, at t: Double, duration: Double = EndgameTiming.glide) {
        guard centres.indices.contains(row) else { return }
        let from = frame(at: t).y
        y = from
        if abs(centres[row] - from) < Self.atRest {
            land(on: row)
            return
        }
        motion = .gliding(Glide(from: from, to: centres[row], t0: t, duration: duration, row: row))
    }

    // MARK: - Under a finger

    /// A finger on the log takes over at once and pauses play.
    public func beginDrag(at t: Double) {
        let here = frame(at: t).y
        y = here
        motion = .dragging(startY: here)
    }

    /// The finger's travel since it went down; down the screen is back in the log.
    public func drag(by translation: Double) {
        guard case .dragging(let startY) = motion else { return }
        y = Self.rubberBand(startY - translation, lo: top, hi: bottom)
    }

    /// Let go: the log carries on by the finger's momentum and snaps to a row.
    public func endDrag(predicted: Double, at t: Double) {
        guard case .dragging(let startY) = motion else { return }
        let target = min(bottom, max(centres.first ?? top, startY - predicted))
        let row = EndgamePace.rowNearest(centres, target)
        let distance = abs(centres[row] - y)
        // A short settle for a nudge, longer for a fling, never past half a second.
        let duration = min(0.5, max(0.18, 0.12 + distance / 1800))
        glide(to: row, at: t, duration: duration)
    }

    /// Past either end the log gives a little and no more.
    static func rubberBand(_ y: Double, lo: Double, hi: Double) -> Double {
        if y < lo { return lo - (lo - y) * 0.3 / (1 + (lo - y) / 300) }
        if y > hi { return hi + (y - hi) * 0.3 / (1 + (y - hi) / 300) }
        return y
    }

    // MARK: - Settling

    /// A motion that has run out becomes rest: play hands the log back at rest on the finished
    /// board, and a glide lands on its row.
    public func settle(at t: Double) {
        let f = frame(at: t)
        guard f.finished else { return }
        switch motion {
        case .playing: land(on: endRow)
        case .gliding(let g): land(on: g.row)
        default: break
        }
    }

    // MARK: - A model built again

    /// Take up where another player stood. The surface builds its model again when the roster or
    /// the ground changes, and the new model has a new player: it takes the old one's measured
    /// layout, its place on the log and its motion (play, a press holding play, a glide, a finger),
    /// so nothing on screen moves. A name changes no row, but a sentence's length sets how long
    /// play holds on it, so play carries on from the same place on the log on the new schedule.
    /// Should the rows differ, it lands on the same row, playing if the old one was.
    public func resume(from old: EndgamePlayer, at t: Double) {
        guard old.rows.count == rows.count else {
            let was = old.rows[old.currentRow(at: t)]
            let row =
                rows.firstIndex { Self.same($0, was) } ?? rows.firstIndex { $0.t >= was.t } ?? endRow
            land(on: row)
            if old.isPlaying { play(at: t) }
            return
        }
        layout(centres: old.centres)
        y = old.y
        guard case .playing(let clock) = old.motion,
            old.schedule != schedule || old.numbers != numbers
        else {
            // At rest, in a glide, under a finger, or playing to the same schedule: log points
            // on the same layout mean the same here.
            motion = old.motion
            return
        }
        let f = old.frame(at: t)
        y = f.y
        motion = .still
        if f.playSecond >= old.schedule.total - 0.01 {
            land(on: endRow)
            return
        }
        play(at: t)
        if clock.heldAt != nil { hold(true, at: t) }
    }

    private static func same(_ a: EndgameRow, _ b: EndgameRow) -> Bool {
        switch (a, b) {
        case (.word(_, let x, _), .word(_, let y, _)): return x == y
        case (.pick(_, let x), .pick(_, let y)):
            return x.pick.slot == y.pick.slot && x.pick.atSeconds == y.pick.atSeconds
        case (.end, .end): return true
        default: return false
        }
    }

    /// Whether the board shows its rest state: the finished board, the log at rest on its last
    /// row, nothing playing (ENDGAME-SURFACE.md section 2.4, the pick dots).
    public func atRestOnFinish(at t: Double) -> Bool {
        let f = frame(at: t)
        return !f.playing && f.lit == endRow && f.pos >= Double(log.count)
    }
}
