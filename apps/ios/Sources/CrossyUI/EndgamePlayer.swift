// The play's one position, as a controller (design/post-game/ENDGAME-SURFACE.md sections 2.3 to
// 2.6), on the Metronome clock (`EndgameClock`). Every frame a view draws asks `frame(at:)` once
// and paints the log, the board, the caption, the stamp and the head from that one answer.
//
// **Where the board comes from.** During play the board is the clock's own position and the log
// is drawn from it like a chat feed, each row gliding in as the board reaches it, so the board
// may be up to one row ahead of the log. Under a finger, in a glide and at rest the board is read
// off the log by one map, `scrub`: a row's own position on its centre, and between two rows the
// keystrokes land evenly. Where control changes hands the board never jumps: a finger taking hold
// during play puts the log where the board is (`unscrub`), and a pause glides the log forward onto
// the row in flight while the board goes on to that row's position. Never back.
//
// **Speed.** `chosenSpeed` is the control's step; `boost` doubles it while a finger holds, never
// past 4x; `rate` is what plays. A change of rate builds the play again at that rate and goes on
// from the same position, the moment up and the stamp keeping their age in wall seconds.
//
// **The rewind.** Play tells only the moments whose start lies ahead of where it begins: landing
// on or after a moment's start shows nothing for it. The person's play at rest on a moment's row
// plays it again from its lead-in (`leadIn(_:)`); the handle's play never leads in, so a follower
// keeps the room's place.
//
// Pure over the time it is handed: a view passes the display's frame time, the tests pass
// numbers. A motion that runs out (play reaching the finished board, a glide landing) reports
// `finished` on its frame and the view commits it outside the render (`settle(at:)`).
//
// For a view (the API Paper builds on):
//   frame(at:)            the log's place `y`, the board's `pos`, the lit row, the row in full
//                         ink, the moment and stamp up, the squares in place,
//                         the solve clock at the board, and the wall seconds left.
//   length                the whole play in wall seconds at the current rate ("plays in").
//   play, pause, toggle, step, land, glide              the transport and the steps.
//   beginDrag, drag, letGo, landed                      the log under a finger, and thrown.
//   choose(speed:at:), boost(_:at:), rate               the speed control and the hold.
//   layout(centres:)      the log's measured row centres.
//   timeline              the whole play at the current rate, for anything a view lays out ahead.
//   browse, step(to:), peek                             the person's other touches (below).
//   report(at:)           the row play has reached, committed as a frame reaches it.
//   hold, releaseHold, catchUp                          a follower's, through the handle (below).
//
// **The handle.** `handle` (EndgameHandle, at the end of this file) is the one door for code that
// drives the play rather than drawing it. The intents a person's hand makes (toggle, step, browse,
// a drag, peek) tell the handle what was touched; the motions under them (play, pause, land,
// glide) never do, so the handle moves the player through those and is never heard as the person.

import Foundation
import Observation

@MainActor
@Observable
public final class EndgamePlayer {
    public let log: EndgamePlayLog
    public let rows: [EndgameRow]
    public let numbers: EndgameClockNumbers
    /// Each row's position: the keystrokes landed once its moment has passed.
    public let positions: [Double]

    /// The speed control's choice.
    public private(set) var chosenSpeed: Double
    /// A finger holds the play at twice the chosen speed.
    public private(set) var boosted = false
    /// Play seconds a wall second, now: the chosen speed, doubled while held, never past 4x.
    public var rate: Double { boosted ? EndgameSpeed.boosted(chosenSpeed) : chosenSpeed }

    /// The whole play from the top at the current rate: rest, "plays in", and where play starts.
    public private(set) var timeline: EndgameClock.Timeline

    /// Row centres in log points, measured by the log's layout. Until the log has been laid out
    /// they are a stand-in at the word row's height, so the controller is never without a path.
    public private(set) var centres: [Double]

    /// A log this close to a row's centre, in points, is at rest on it.
    public static let atRest = 1.5

    /// Where the log sits when nothing moves it, and where a finger has it.
    public private(set) var y: Double

    public struct Clock: Equatable, Sendable {
        /// Play second at `t0`.
        var u0: Double
        var t0: Double
        /// The log's correction when play began (it sat off the feed's path); it melts away.
        var offset0: Double
        /// A follower's hold: play goes no further than this play second, still playing, until
        /// released. Solo play never sets it.
        var cap: Double? = nil
        /// A follower's catch-up: once play reaches `cap`, the end of a pick's floor, it travels
        /// to this row and plays on (`settle`).
        var thenTo: Int? = nil
    }

    public struct Glide: Equatable, Sendable {
        let from: Double
        let to: Double
        let t0: Double
        let duration: Double
        /// The row it lands on.
        let row: Int
        /// A pause: the board goes from where it stood to the row's own position at the glide's
        /// pace, instead of being read off the log.
        var settle: Double?
        /// The handle's seek during play: play goes on from the row once the glide lands.
        var thenPlay = false
    }

    public enum Motion: Equatable, Sendable {
        case still
        /// Under a finger.
        case dragging
        /// Thrown, on its way to rest on a row.
        case coasting(row: Int)
        case playing(Clock)
        case gliding(Glide)
    }

    public private(set) var motion: Motion = .still

    /// The play running: the whole timeline, or one built again from a position after a change
    /// of rate, and the log's feed on it.
    private struct Run {
        let timeline: EndgameClock.Timeline
        var feed: EndgameClock.Feed
    }

    private var run: Run?

    /// The finish, up at rest after a play ends until the log moves.
    private struct FinishUp {
        let row: Int
        let index: Int
        let age: Double
        let at: Double
    }

    private var finish: FinishUp?

    /// The one door for code that drives the play (EndgameHandle). A player built again takes
    /// the old one's (`resume(from:at:)`), so whoever holds it drives the player on screen.
    @ObservationIgnored public private(set) var handle: EndgameHandle

    /// One frame: the log, the board, and what that place means.
    public struct Frame: Equatable, Sendable {
        /// Where the line sits on the log, in log points.
        public let y: Double
        /// The position the board shows.
        public let pos: Double
        /// The row whose squares are lit: during play a moment's while it stands, at rest the row
        /// on the line; -1 for none.
        public let lit: Int
        /// The row in full ink.
        public let ink: Int
        /// Under a finger: squares change with no fade.
        public let instant: Bool
        /// Forward play: the flash may show whose hand a keystroke was.
        public let forward: Bool
        public let playing: Bool
        /// The play second the frame stands for.
        public let playSecond: Double
        /// The motion has run out and waits to be settled.
        public let finished: Bool
        /// The moment up: during play, and the finish at rest after a play until the log moves.
        public let caption: EndgameClock.CaptionUp?
        /// The "+M:SS" stamp up, during play.
        public let stamp: EndgameClock.StampUp?
        /// Wall seconds of play left from here at the current rate.
        public let left: Double
        /// Squares whose standing letter is correct at the board's position.
        public let placed: Int
        /// The solve clock at the board's position, in seconds.
        public let clock: Double
    }

    /// `clock` is the handle's, in the seconds a view's frames are on, so the handle's callers
    /// pass no time. Everything else here takes the time it is handed.
    public init(
        log: EndgamePlayLog, rows: [EndgameRow], numbers: EndgameClockNumbers = .ios,
        speed: Double = EndgameSpeed.standard,
        clock: @escaping @MainActor () -> Double = { Date().timeIntervalSinceReferenceDate }
    ) {
        self.log = log
        self.rows = rows
        self.numbers = numbers
        chosenSpeed = speed
        let timeline = EndgameClock.Timeline(rows: rows, log: log, numbers: numbers, speed: speed)
        self.timeline = timeline
        positions = timeline.positions
        let standIn = rows.indices.map { 22.0 + 44.0 * Double($0) }
        centres = standIn
        // A finished room opens at rest on the finished board.
        y = standIn.last ?? 0
        handle = EndgameHandle(clock: clock)
        handle.attach(self)
    }

    // MARK: - Layout

    /// The log's measured row centres. The log keeps its place: it stays on the same row,
    /// fraction for fraction.
    public func layout(centres next: [Double]) {
        guard next.count == rows.count, next != centres else { return }
        let (row, f) = EndgamePace.locate(centres, y)
        centres = next
        if var r = run {
            r.feed = EndgameClock.Feed(r.timeline, centres: next, glide: numbers.rowGlide)
            run = r
        }
        let centre = next[row]
        let from = row == 0 ? centre - EndgamePace.runUp : next[row - 1]
        y = from + (centre - from) * f
        if case .gliding(let g) = motion {
            motion = .gliding(
                Glide(
                    from: y, to: next[g.row], t0: g.t0, duration: g.duration, row: g.row,
                    settle: g.settle, thenPlay: g.thenPlay))
        }
    }

    public var endRow: Int { rows.count - 1 }
    private var top: Double { (centres.first ?? 0) - EndgamePace.runUp }
    private var bottom: Double { centres.last ?? 0 }

    /// The whole play in wall seconds at the current rate.
    public var length: Double { timeline.wall(timeline.total) }

    // MARK: - The board off the log

    /// The board for a place on the log: a row's own position on its centre, the keystrokes
    /// between two rows landing evenly as the next approaches. `snap` holds a log that close to a
    /// centre on it.
    public func scrub(_ y: Double, snap: Double = 0) -> Double {
        guard !centres.isEmpty, positions.count == centres.count else { return 0 }
        let (row, f) = EndgamePace.locate(centres, y)
        if snap > 0 {
            if abs(centres[row] - y) <= snap { return positions[row] }
            if row > 0, abs(centres[row - 1] - y) <= snap { return positions[row - 1] }
        }
        let from = row == 0 ? 0 : positions[row - 1]
        return from + (positions[row] - from) * f
    }

    /// The place on the log for a board position: `scrub`'s inverse.
    public func unscrub(_ p: Double) -> Double {
        guard !centres.isEmpty, positions.count == centres.count else { return 0 }
        let r = positions.firstIndex { $0 >= p - 1e-9 } ?? (positions.count - 1)
        let centre = centres[r]
        let from = r == 0 ? centre - EndgamePace.runUp : centres[r - 1]
        let a0 = r == 0 ? 0 : positions[r - 1]
        let f = positions[r] > a0 ? min(1, max(0, (p - a0) / (positions[r] - a0))) : 1
        return from + (centre - from) * f
    }

    /// The row the board is in flight to: the first whose position it has not passed.
    private func rowAhead(_ p: Double) -> Int {
        positions.firstIndex { $0 >= p - 1e-9 } ?? (positions.count - 1)
    }

    /// The play second for a log at rest or between rows, for play to start from.
    private func playSecondAt(_ y: Double) -> Double {
        guard !centres.isEmpty else { return 0 }
        let near = EndgamePace.rowNearest(centres, y)
        if abs(centres[near] - y) <= Self.atRest { return timeline.arrivals[near] }
        return timeline.uFirst(scrub(y))
    }

    // MARK: - The frame

    public func frame(at t: Double) -> Frame {
        switch motion {
        case .still:
            return stillFrame(at: t)
        case .dragging, .coasting:
            // Under a finger the scrub is exact: no snap, so taking hold never moves the board.
            let u = playSecondAt(y)
            return make(
                y: y, pos: scrub(y), lit: -1, ink: EndgamePace.rowNearest(centres, y),
                instant: motion == .dragging, playing: false, u: u, finished: false, caption: nil, stamp: nil,
                left: timeline.wall(max(0, timeline.total - u)))
        case .gliding(let g):
            let x = g.duration > 0 ? min(1, max(0, (t - g.t0) / g.duration)) : 1
            let at = g.from + (g.to - g.from) * Self.easeOut(x)
            let pos =
                g.settle.map { $0 + (positions[g.row] - $0) * Self.easeOut(x) } ?? scrub(at)
            let u = playSecondAt(at)
            return make(
                y: at, pos: pos, lit: -1, ink: EndgamePace.rowNearest(centres, at),
                instant: false, playing: false, u: u, finished: x >= 1, caption: nil,
                stamp: nil, left: timeline.wall(max(0, timeline.total - u)))
        case .playing(let clock):
            guard let run else { return stillFrame(at: t) }
            let tl = run.timeline
            let u = playSecond(clock, tl, t)
            let at = run.feed.y(u) + offset(clock, t)
            return Frame(
                y: at, pos: tl.pos(u), lit: tl.lit(at: u),
                ink: max(0, EndgamePace.rowCrossed(centres, at)), instant: false, forward: true,
                playing: true, playSecond: min(u, tl.total),
                finished: u >= tl.total || (clock.thenTo != nil && u >= (clock.cap ?? .infinity) - 1e-9),
                caption: tl.caption(at: u), stamp: tl.stamp(at: u),
                left: tl.wall(max(0, tl.total - u)), placed: placed(tl.pos(u)),
                clock: tl.clock(log, at: tl.pos(u)))
        }
    }

    /// At rest, or a play whose clock is gone: the board off the log where it sits.
    private func stillFrame(at t: Double) -> Frame {
        let near = EndgamePace.rowNearest(centres, y)
        let lit = centres.isEmpty || abs(centres[near] - y) > Self.atRest ? -1 : near
        let u = playSecondAt(y)
        let up = finish.map {
            EndgameClock.CaptionUp(
                row: $0.row, index: $0.index, age: $0.age + max(0, t - $0.at), opacity: 1,
                reading: false)
        }
        return make(
            y: y, pos: scrub(y, snap: Self.atRest), lit: lit, ink: near, instant: false,
            playing: false, u: u, finished: false, caption: up, stamp: nil,
            left: timeline.wall(max(0, timeline.total - u)))
    }

    private func make(
        y: Double, pos: Double, lit: Int, ink: Int, instant: Bool, playing: Bool, u: Double,
        finished: Bool, caption: EndgameClock.CaptionUp?, stamp: EndgameClock.StampUp?,
        left: Double
    ) -> Frame {
        Frame(
            y: y, pos: pos, lit: lit, ink: ink, instant: instant, forward: false, playing: playing,
            playSecond: u, finished: finished, caption: caption, stamp: stamp, left: left,
            placed: placed(pos), clock: log.toSeconds(pos))
    }

    private func placed(_ pos: Double) -> Int { log.placed[log.indexAt(pos)] }

    private func playSecond(_ clock: Clock, _ tl: EndgameClock.Timeline, _ t: Double) -> Double {
        let u = clock.u0 + max(0, t - clock.t0) * tl.speed
        return clock.cap.map { min(u, $0) } ?? u
    }

    /// The correction melts away over the first frames.
    private func offset(_ clock: Clock, _ t: Double) -> Double {
        let value = clock.offset0 * exp(-max(0, t - clock.t0) / 0.05)
        return abs(value) < 0.05 ? 0 : value
    }

    nonisolated static func easeOut(_ x: Double) -> Double { EndgameClock.easeOut(x) }

    // MARK: - Intents

    public var isPlaying: Bool { if case .playing = motion { true } else { false } }

    /// The person's play: from where the log sits, and from the top on the end row. At rest on a
    /// moment's row it plays that moment again from just before its start, its lead-in
    /// (`leadIn(_:)`). Play tells only the moments whose start lies ahead of where it begins.
    public func play(at t: Double) {
        start(at: t, leadIn: true)
        report(at: t)
    }

    /// Where play begins to show a moment's row again: its lead-in, `playFromSeconds` on the
    /// wire, and always before the keystroke its stretch opens on, so play crosses its start.
    public func leadIn(_ row: Int) -> Double {
        guard let pick = rows[row].rendered?.pick else { return positions[row] }
        let open = min(EndgameLive.span(pick, log: log)?.open ?? positions[row], positions[row])
        return max(0, min(log.toPosition(pick.playFromSeconds), open - 0.5))
    }

    /// Start play from the board's position, or from a moment's lead-in. The end row arrives as
    /// the last keystroke lands, before the finished board's hold, so that is where the top
    /// begins.
    private func start(at t: Double, leadIn: Bool) {
        let f = frame(at: t)
        var shown = f.y
        var from = f.pos
        if leadIn, motion == .still, f.lit >= 0, rows[f.lit].isPick {
            from = self.leadIn(f.lit)
            shown = unscrub(from)
        } else if from >= Double(log.count) - 0.01 {
            from = 0
            shown = top
        }
        let tl =
            from > 0
            ? EndgameClock.Timeline(rows: rows, log: log, numbers: numbers, speed: rate, from: from)
            : timeline
        let u = from > 0 ? tl.uFirst(from) : 0
        let feed = EndgameClock.Feed(tl, centres: centres, glide: numbers.rowGlide)
        run = Run(timeline: tl, feed: feed)
        finish = nil
        motion = .playing(Clock(u0: u, t0: t, offset0: shown - feed.y(u)))
    }

    /// Pause. During play the log glides forward onto the row in flight in 0.6 of GLIDE while the
    /// board goes on to that row's position, so the two land its last letters together. Never
    /// back. Otherwise the log settles on its nearest row; a glide that would play on lands paused.
    public func pause(at t: Double) {
        defer { report(at: t) }
        if case .gliding(var g) = motion, g.thenPlay {
            g.thenPlay = false
            motion = .gliding(g)
            return
        }
        guard isPlaying, let run else {
            let here = frame(at: t).y
            y = here
            travel(to: EndgamePace.rowNearest(centres, here), at: t, duration: EndgameTiming.glide * 0.6)
            return
        }
        let f = frame(at: t)
        let row = min(endRow, max(rowAhead(f.pos), run.feed.heading(f.playSecond)))
        y = f.y
        self.run = nil
        finish = nil
        // Already there, log and board both: rest. A log a hair short of its row still glides,
        // so the board lands its last letters with it rather than jumping.
        if abs(centres[row] - f.y) < Self.atRest, f.pos >= positions[row] - 1e-9 {
            rest(on: row)
        } else {
            motion = .gliding(
                Glide(
                    from: f.y, to: centres[row], t0: t, duration: EndgameTiming.glide * 0.6,
                    row: row, settle: f.pos))
        }
    }

    /// Play or pause, the person's press: the button, Space.
    public func toggle(at t: Double) {
        if playState == .playing { pause(at: t) } else { play(at: t) }
        touched(.press(row: currentRow(at: t), state: playState))
    }

    // MARK: - Speed

    /// The speed control's choice, taken up at once; a play goes on from the same position.
    public func choose(speed s: Double, at t: Double) {
        guard s > 0, abs(s - chosenSpeed) > 1e-9 else { return }
        retime(at: t) { chosenSpeed = s }
    }

    /// A finger holding the board or the page: twice the chosen speed while it lasts.
    public func boost(_ on: Bool, at t: Double) {
        guard on != boosted else { return }
        retime(at: t) { boosted = on }
    }

    /// Change the rate, building the play again at it. A running play goes on from the same
    /// position, the moment up and the stamp keeping their age in wall seconds; moments that
    /// queue move, since standing does not speed up.
    private func retime(at t: Double, _ change: () -> Void) {
        var before: (frame: Frame, state: EndgameClock.Resume)?
        if case .playing(let clock) = motion, let run {
            let u = playSecond(clock, run.timeline, t)
            before = (frame(at: t), run.timeline.state(at: u))
        }
        let old = rate
        change()
        guard abs(rate - old) > 1e-9 else { return }
        timeline = EndgameClock.Timeline(rows: rows, log: log, numbers: numbers, speed: rate)
        guard let before else { return }
        let next = EndgameClock.Timeline(
            rows: rows, log: log, numbers: numbers, speed: rate, resume: before.state)
        let feed = EndgameClock.Feed(next, centres: centres, glide: numbers.rowGlide)
        run = Run(timeline: next, feed: feed)
        motion = .playing(
            Clock(u0: next.resumedAt, t0: t, offset0: before.frame.y - feed.y(next.resumedAt)))
    }

    // MARK: - Steps and rows

    /// Step between picks: a ring through the picks and the end row. `travel` glides there (a
    /// button, a swipe); otherwise it lands at once (a key). Returns the row it lands on.
    @discardableResult
    public func step(_ direction: Int, at t: Double, travel: Bool = true) -> Int {
        let from = currentRow(at: t)
        let target = EndgamePace.stepRow(rows, from: from, direction: direction)
        step(to: target, at: t, travel: travel)
        return target
    }

    /// A step onto a row the caller found on its own ring (the list's): the person's press.
    public func step(to row: Int, at t: Double, travel: Bool) {
        guard centres.indices.contains(row) else { return }
        if travel { self.travel(to: row, at: t, duration: EndgameTiming.glide) } else { rest(on: row) }
        report(at: t)
        touched(.press(row: currentRow(at: t), state: playState))
    }

    /// A row the person brought under the line: a tap on a sentence or the end row (`travel`),
    /// Up or Down, a screen reader's row, a moment in the list.
    public func browse(to row: Int, at t: Double, travel: Bool) {
        guard centres.indices.contains(row) else { return }
        if travel { self.travel(to: row, at: t, duration: EndgameTiming.glide) } else { rest(on: row) }
        report(at: t)
        touched(.browse(row: currentRow(at: t)))
    }

    /// A word's view opening or closing under the person's hand. The player does not move; what
    /// the view does to play around it (a pause, play resuming) goes through play and pause.
    public func peek(open: Bool) {
        touched(open ? .peekOpen : .peekClose)
    }

    /// The row the log is on or travelling to, for a step to count from.
    public func currentRow(at t: Double) -> Int {
        if case .gliding(let g) = motion { return g.row }
        if case .coasting(let row) = motion { return row }
        let f = frame(at: t)
        return f.lit >= 0 ? f.lit : f.ink
    }

    /// Bring a row under the line at once.
    public func land(on row: Int) {
        guard centres.indices.contains(row) else { return }
        rest(on: row)
        report(at: handle.now)
    }

    private func rest(on row: Int) {
        guard centres.indices.contains(row) else { return }
        y = centres[row]
        run = nil
        finish = nil
        motion = .still
    }

    /// Travel to a row, the board read off the log all the way.
    public func glide(to row: Int, at t: Double, duration: Double = EndgameTiming.glide) {
        travel(to: row, at: t, duration: duration)
        report(at: t)
    }

    private func travel(to row: Int, at t: Double, duration: Double) {
        guard centres.indices.contains(row) else { return }
        let from = frame(at: t).y
        y = from
        run = nil
        finish = nil
        if abs(centres[row] - from) < Self.atRest {
            rest(on: row)
            return
        }
        motion = .gliding(Glide(from: from, to: centres[row], t0: t, duration: duration, row: row))
    }

    // MARK: - Under a finger

    /// A finger on the log takes over at once and pauses play. During play the log is put where
    /// the board is, so the board holds still: the log moves at most the row in flight.
    public func beginDrag(at t: Double) {
        let before = currentRow(at: t)
        let f = frame(at: t)
        let here: Double
        switch motion {
        case .playing: here = unscrub(f.pos)
        case .gliding(let g) where g.settle != nil: here = unscrub(f.pos)
        default: here = f.y
        }
        y = here
        run = nil
        finish = nil
        motion = .dragging
        report(at: t)
        let row = currentRow(at: t)
        if row != before { touched(.scrub(row: row)) }
    }

    /// The finger, or the throw after it, has brought the log here. Each row a finger brings under the line is
    /// a scrub; a throw has already said the row it goes to.
    public func drag(to place: Double) {
        if case .coasting = motion {
            y = place
            return
        }
        guard motion == .dragging else { return }
        let before = EndgamePace.rowNearest(centres, y)
        y = place
        let row = EndgamePace.rowNearest(centres, y)
        guard row != before else { return }
        report(at: handle.now)
        touched(.scrub(row: row))
    }

    /// Playing or travelling, with no finger in it.
    var isMovingItself: Bool {
        switch motion {
        case .playing, .gliding: true
        default: false
        }
    }

    /// Thrown from the last row back into the log.
    var isLeaving: Bool { if case .coasting(let row) = motion { row != endRow } else { false } }

    /// Let go: the log carries on at the finger's speed, to rest on `row`.
    public func letGo(onto row: Int, at t: Double) {
        guard centres.indices.contains(row) else { return }
        motion = .coasting(row: row)
        report(at: t)
        touched(.release(row: row, state: playState))
    }

    /// A finger, or the throw after it, has brought the log to rest.
    public func landed(at t: Double) {
        switch motion {
        case .dragging: rest(on: EndgamePace.rowNearest(centres, y))
        case .coasting(let row): rest(on: row)
        default: return
        }
        report(at: t)
    }

    // MARK: - Settling

    /// A motion that has run out becomes rest: play hands the log back at rest on the finished
    /// board with the finish caption up, and a glide lands on its row.
    public func settle(at t: Double) {
        let f = frame(at: t)
        guard f.finished else { return }
        defer { report(at: t) }
        switch motion {
        case .playing(let clock):
            // A follower's catch-up: the pick's floor is over, so travel on and play.
            if let row = clock.thenTo {
                seek(row, glide: true, at: t)
                return
            }
            rest(on: endRow)
            if let up = f.caption {
                finish = FinishUp(row: up.row, index: up.index, age: up.age, at: t)
            }
        case .gliding(let g):
            rest(on: g.row)
            if g.thenPlay { start(at: t, leadIn: false) }
        default: break
        }
    }

    // MARK: - A follower's hold and catch-up (EndgameHandle)

    /// Where a pick's floor ends on the running play: the end of its standing time, or its
    /// arrival where it is not told (a pick this build cannot say, or one kept out of play).
    private func floorEnd(_ row: Int, _ tl: EndgameClock.Timeline) -> Double {
        if let c = tl.captions.first(where: { $0.row == row }) { return c.at + c.light }
        return tl.arrivals.indices.contains(row) ? tl.arrivals[row] : tl.total
    }

    /// Stand at the end of `row`'s floor once play gets there, still playing; never back.
    fileprivate func hold(at row: Int, at t: Double) {
        guard case .playing(var clock) = motion, let run, rows.indices.contains(row) else { return }
        let u = playSecond(clock, run.timeline, t)
        clock.cap = max(floorEnd(row, run.timeline), u)
        clock.thenTo = nil
        motion = .playing(clock)
    }

    /// Wall seconds until a hold stands still: what is left of the pick's floor. Zero when
    /// standing, or with no hold.
    fileprivate func holdLeft(at t: Double) -> Double {
        guard case .playing(let clock) = motion, let cap = clock.cap, clock.thenTo == nil, let run
        else { return 0 }
        return max(0, run.timeline.wall(cap - playSecond(clock, run.timeline, t)))
    }

    /// Play on from where a hold stood, with no jump.
    fileprivate func releaseHold(at t: Double) {
        guard case .playing(let clock) = motion, clock.cap != nil, let run else { return }
        let u = playSecond(clock, run.timeline, t)
        let y = frame(at: t).y
        motion = .playing(Clock(u0: u, t0: t, offset0: y - run.feed.y(u)))
    }

    /// Finish the floor of the pick being read, then travel to `row` and play on; onto the end
    /// row, come to rest there. With no floor under way (or a hold whose floor is over), travel
    /// at once.
    fileprivate func catchUp(to row: Int, at t: Double) {
        guard rows.indices.contains(row) else { return }
        guard case .playing(var clock) = motion, let run else {
            if playState != .playing { start(at: t, leadIn: false) }
            seek(row, glide: true, at: t)
            return
        }
        let u = playSecond(clock, run.timeline, t)
        var end = u
        if clock.cap == nil, let up = run.timeline.caption(at: u), up.reading {
            let c = run.timeline.captions[up.index]
            end = c.at + c.light
        }
        guard end > u + 1e-6 else {
            seek(row, glide: true, at: t)
            return
        }
        clock.cap = end
        clock.thenTo = row
        motion = .playing(clock)
    }

    // MARK: - A model built again

    /// Take up where another player stood. The surface builds its model again when the roster or
    /// the ground changes, and the new model has a new player: it takes the old one's speed and
    /// hold, its measured layout, its place on the log and its motion (play, a glide, a finger),
    /// so nothing on screen moves. A name changes no row, but a sentence's length sets its read
    /// time, so play goes on from the same position on this player's own captions, the caption
    /// up keeping its age in wall seconds. Should the rows differ, it lands on the same row,
    /// playing if the old one was.
    public func resume(from old: EndgamePlayer, at t: Double) {
        // The handle goes with the place; the old player keeps a door of its own that nothing
        // holds, so a stray touch on it is heard by no one.
        let door = old.handle
        old.handle = EndgameHandle(clock: door.clock)
        old.handle.attach(old)
        handle = door
        door.player = self
        defer { report(at: t) }
        if old.chosenSpeed != chosenSpeed || old.boosted != boosted {
            chosenSpeed = old.chosenSpeed
            boosted = old.boosted
            timeline = EndgameClock.Timeline(rows: rows, log: log, numbers: numbers, speed: rate)
        }
        guard old.rows.count == rows.count else {
            let was = old.rows[old.currentRow(at: t)]
            let row =
                rows.firstIndex { Self.same($0, was) } ?? rows.firstIndex { $0.t >= was.t } ?? endRow
            rest(on: row)
            if old.isPlaying { start(at: t, leadIn: false) }
            return
        }
        layout(centres: old.centres)
        y = old.y
        finish = old.finish
        guard case .playing(let clock) = old.motion, let oldRun = old.run else {
            // At rest, in a glide or under a finger: log points on the same layout and positions
            // on the same log mean the same here.
            motion = old.motion
            return
        }
        let f = old.frame(at: t)
        let u = old.playSecond(clock, oldRun.timeline, t)
        if u >= oldRun.timeline.total - 0.01 {
            rest(on: endRow)
            return
        }
        let next = EndgameClock.Timeline(
            rows: rows, log: log, numbers: numbers, speed: rate,
            resume: oldRun.timeline.state(at: u))
        let feed = EndgameClock.Feed(next, centres: centres, glide: numbers.rowGlide)
        run = Run(timeline: next, feed: feed)
        finish = nil
        motion = .playing(
            Clock(u0: next.resumedAt, t0: t, offset0: f.y - feed.y(next.resumedAt)))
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

// MARK: - The handle

extension EndgamePlayer {
    /// Playing, or a glide the handle's seek began during play, which plays on when it lands.
    var playState: EndgameHandle.State {
        if isPlaying { return .playing }
        if case .gliding(let g) = motion, g.thenPlay { return .playing }
        return .paused
    }

    /// Tell the handle where the player is now; it passes a change of row or state on. During
    /// play the row moves with time, so the view drawing the play commits each row as a frame
    /// reaches it, as it commits a motion's end with `settle(at:)`.
    public func report(at t: Double) {
        handle.heard(row: currentRow(at: t), state: playState)
    }

    private func touched(_ touch: EndgameHandle.Touch) {
        handle.heard(touch)
    }

    /// The handle's seek: travel or land on a row, keeping play running unless the row is the
    /// end row, where play stops at rest as it does at the end of a play.
    fileprivate func seek(_ row: Int, glide: Bool, at t: Double) {
        guard centres.indices.contains(row) else { return }
        let playOn = playState == .playing && row != endRow
        defer { report(at: t) }
        guard glide else {
            rest(on: row)
            if playOn { start(at: t, leadIn: false) }
            return
        }
        travel(to: row, at: t, duration: EndgameTiming.glide)
        guard playOn else { return }
        if case .gliding(var g) = motion {
            g.thenPlay = true
            motion = .gliding(g)
        } else {
            start(at: t, leadIn: false)
        }
    }

    /// The handle's play: from the board's position, with no lead-in, so a follower keeps the
    /// room's place.
    fileprivate func playOn(at t: Double) {
        start(at: t, leadIn: false)
        report(at: t)
    }
}

/// The endgame's one door for code that drives the play rather than drawing it: another person's
/// replay to follow, a remote to drive. It knows rows and play, and nothing of who drives or why.
///
///   seek(_:glide:)   move to a row of the log, an index into the player's `rows`. `glide` travels
///                    there as a step does; otherwise it lands at once. Play keeps running, except
///                    onto the end row, where it stops at rest as a play's end does.
///   play(), pause()  from the current position; each does nothing when already so.
///   hold(at:), releaseHold(), catchUp(to:)
///                    a follower's (vectors/party/README.md): stand at the end of a pick's floor
///                    while the room's pace catches up, play on, or finish the floor and travel
///                    to the room. Solo play never calls them.
///   row, state       the current row (`EndgamePlayer.currentRow`), and playing or paused.
///   subscribe(_:)    hears `.moved` when the row or the state changes, by any hand (in play, once
///                    a row is passed, not every frame), and `.touch` when the person did
///                    something. Returns the cancel.
///
/// A `Touch` says what the person did, and where the player is once it has acted:
///
///   press(row, state)    play or pause, a step button, a step key, a sideways swipe
///   scrub(row)           a drag on the log bringing a new row under the line
///   release(row, state)  the finger lifting from that drag; `row` is the row it snaps to
///   browse(row)          a tap on a sentence or the end row, Up or Down, a screen reader's row, a
///                        moment in the list
///   peekOpen, peekClose  a word's view opening, and closing
///
/// Speed, the hold and reactions are no touch. Calls through the handle are never a touch, so code
/// moving the player is never heard as the person. The handle does not throttle.
@MainActor
public final class EndgameHandle {
    public enum State: String, Equatable, Sendable {
        case playing, paused
    }

    public enum Touch: Equatable, Sendable {
        case press(row: Int, state: State)
        case scrub(row: Int)
        case release(row: Int, state: State)
        case browse(row: Int)
        case peekOpen
        case peekClose
    }

    public enum Event: Equatable, Sendable {
        /// The row or the state changed.
        case moved(row: Int, state: State)
        /// The person did something.
        case touch(Touch)
    }

    /// The player it drives: the one on screen, handed on when the surface builds it again.
    fileprivate weak var player: EndgamePlayer?
    fileprivate let clock: @MainActor () -> Double
    private var listeners: [Int: @MainActor (Event) -> Void] = [:]
    private var nextListener = 0
    /// What the listeners last heard, and what `row` and `state` say once the player is gone.
    private var last: (row: Int, state: State) = (0, .paused)

    fileprivate init(clock: @escaping @MainActor () -> Double) {
        self.clock = clock
    }

    fileprivate func attach(_ player: EndgamePlayer) {
        self.player = player
        last = (player.currentRow(at: now), player.playState)
    }

    fileprivate var now: Double { clock() }

    public var row: Int { player?.currentRow(at: now) ?? last.row }

    public var state: State { player?.playState ?? last.state }

    public func seek(_ row: Int, glide: Bool) {
        player?.seek(row, glide: glide, at: now)
    }

    public func play() {
        guard let player, player.playState == .paused else { return }
        player.playOn(at: now)
    }

    public func pause() {
        guard let player, player.playState == .playing else { return }
        player.pause(at: now)
    }

    /// A follower's hold: play goes on to the end of `row`'s pick floor (its caption's read
    /// time), then stands there, still playing, until released or moved. Nothing while paused.
    public func hold(at row: Int) {
        player?.hold(at: row, at: now)
    }

    /// Wall seconds until a hold stands still, the rest of the pick's floor; zero when standing
    /// or with no hold.
    public var holdLeft: Double { player?.holdLeft(at: now) ?? 0 }

    /// Play on from where a hold stood.
    public func releaseHold() {
        player?.releaseHold(at: now)
    }

    /// A follower's catch-up: finish the pick floor under way, then travel to `row` and play on;
    /// onto the end row, rest there.
    public func catchUp(to row: Int) {
        player?.catchUp(to: row, at: now)
    }

    public func subscribe(_ listener: @escaping @MainActor (Event) -> Void) -> @MainActor () -> Void {
        let id = nextListener
        nextListener += 1
        listeners[id] = listener
        return { [weak self] in _ = self?.listeners.removeValue(forKey: id) }
    }

    fileprivate func heard(row: Int, state: State) {
        guard row != last.row || state != last.state else { return }
        last = (row, state)
        send(.moved(row: row, state: state))
    }

    fileprivate func heard(_ touch: Touch) {
        send(.touch(touch))
    }

    private func send(_ event: Event) {
        for listener in listeners.sorted(by: { $0.key < $1.key }).map(\.value) { listener(event) }
    }
}
