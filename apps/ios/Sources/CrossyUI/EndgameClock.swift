// The play's clock on iOS: Metronome (design/post-game/ENDGAME-SURFACE.md sections 2.3, 2.5 and
// 2.6; numbers in section 7). Pure: rows, a play log, numbers and a speed in; a timeline out. No
// view, no wall clock. `EndgamePlayer` runs it against the display's frame time.
//
//   one unit      the board advances a keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count. The
//                 first keystroke lands START after play is pressed.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT instead, and wears a "+M:SS" stamp. All beats together keep to
//                 BEAT_SHARE of the keystrokes' play; past it each shrinks by the same factor.
//   quiet         a picked silence that is told rests the board QUIET_BEAT instead, and its line
//                 says it, with no stamp. Its span lands in the first QUIET_COUNT of the rest and
//                 then stands still. A silence told as a one-line beat takes the plain beat, opens
//                 as the quiet begins and wears no stamp. A silence that is not told is a plain
//                 beat with its stamp.
//   a moment      a pick's line opens as play crosses its start going forward: its own position,
//                 or where its stretch starts when it is told live (`EndgameLive`). It stands its
//                 reading time, whatever its tier: READ_LEAD to find it and its words at
//                 READ_RATE, between STAND_MIN and STAND_MAX wall seconds. Told live it also
//                 stands until RESOLVE after its event. Then it fades over FADE. Nothing a moment
//                 does stops or slows the board.
//   one at a time a line is never cut short of its reading time. A line due while another is read
//                 waits for it, the board moving on, at most WAIT_MOST; a moment told live may
//                 open partway into its stretch instead. Past that it is not told in this play
//                 and keeps its row: a one-line beat gives way to a full moment, and of two of a
//                 tier the later gives way. So faster play tells fewer lines, each one whole.
//   the rewind    play started from a position tells only the moments whose start lies ahead of
//                 it. Landing on or after a moment's start shows nothing for it.
//   the end       the last RIT_KEYS keystrokes slow to RIT_STEP, a ritardando. No moment but the
//                 finish stands in the end zone, the last END_KEYS keystrokes or the last
//                 END_ZONE wall seconds, whichever is longer; one that cannot be over before it
//                 keeps its row and is not told in play. Ten to go, the end's own countdown, is
//                 the exception: it is told there when it can be read before the last letter
//                 lands. The finished board then holds END_HOLD for the finish alone, and play
//                 ends. The finish never fades.
//
// **Two clocks.** Play seconds move the board, the beats and the row glides; speed scales them.
// A moment's standing time is in wall seconds and does not scale. A timeline is built for one
// speed, so a standing time is stored in its play seconds as `read × speed`, and a change of speed
// builds the play again from the same position: `state(at:)` says where the play stands, and a
// timeline built with that `Resume` carries on from it, the moment up and the stamp keeping their
// age in wall seconds.
//
// **Rows arrive like a chat feed** (`Feed`): each row glides in under the line over ROW_GLIDE,
// ease-out, ending on the play second the board reaches its position. So during play the log
// rests on the last row that arrived and the board may be up to one row ahead of it.
//
// The device decides no moment here. Where a row sits is the wire's (`positions`); how long it
// takes to show is this file.

import Foundation

/// The clock's numbers (ENDGAME-SURFACE.md section 7, iOS). Provisional, tuned in device review.
public struct EndgameClockNumbers: Sendable, Equatable {
    /// KEY_RATE: keystrokes a play second, the rate a play aims for.
    public var keyRate: Double
    /// PLAY_FLOOR: the least the keystrokes play, in play seconds.
    public var floor: Double
    /// PLAY_CEIL: the most the keystrokes play, in play seconds.
    public var ceil: Double
    /// START: from pressing play to the first keystroke, in play seconds.
    public var start: Double
    /// GAP: a solve-clock gap between two keystrokes that earns a beat, in solve seconds.
    public var gap: Double
    /// BEAT: the play a gap takes, in play seconds.
    public var beat: Double
    /// BEAT_SHARE: all beats together, as a share of the keystrokes' play.
    public var beatShare: Double
    /// ROW_GLIDE: a row's arrival under the line, ease-out, in play seconds.
    public var rowGlide: Double
    /// ARRIVE: a moment's arrival in the strip, in wall seconds. For a view.
    public var arrive: Double
    /// FADE: a moment's dissolve after its standing time, in wall seconds.
    public var fade: Double
    /// STAMP: how long a "+M:SS" stamp stays, in wall seconds.
    public var stamp: Double
    /// PRESS: the stamp landing, in wall seconds. For a view.
    public var press: Double
    /// RIT_KEYS: the keystrokes the ending's ritardando slows.
    public var ritKeys: Int
    /// RIT_STEP: the last keystroke's step, at the ritardando's end, in play seconds.
    public var ritStep: Double
    /// READ_LEAD: the time to find a line before reading it (its arrival, and the eye's trip
    /// down from the board), in wall seconds.
    public var readLead: Double
    /// READ_RATE: the words a wall second a line is read at.
    public var readRate: Double
    /// STAND_MIN and STAND_MAX: the least and the most a line's reading time, in wall seconds.
    public var standMin: Double
    public var standMax: Double
    /// RESOLVE: how long a moment told live stands once its stretch is over, in wall seconds.
    public var resolve: Double
    /// WAIT_MOST: the most a line waits for the one before it to be read, in wall seconds.
    public var waitMost: Double
    /// QUIET_BEAT: the board's rest for a picked silence that is told, in play seconds: about
    /// the time its line takes to read.
    public var quietBeat: Double
    /// END_KEYS and END_ZONE: the end zone, the last keystrokes or the last wall seconds before
    /// the last letter lands, whichever is longer. No moment but the finish stands in it.
    public var zoneKeys: Int
    public var zone: Double
    /// END_HOLD: the finished board's hold for the finish alone, in wall seconds.
    public var endHold: Double

    public init(
        keyRate: Double, floor: Double, ceil: Double, start: Double, gap: Double, beat: Double,
        beatShare: Double, rowGlide: Double, arrive: Double, fade: Double, stamp: Double,
        press: Double, ritKeys: Int = 6, ritStep: Double = 0.5, readLead: Double = 0.5,
        readRate: Double = 2.8, standMin: Double = 1.6, standMax: Double = 4.5, resolve: Double = 1.2,
        waitMost: Double = 1, quietBeat: Double = 1.8, zoneKeys: Int = 12, zone: Double = 4,
        endHold: Double = 2.5
    ) {
        self.keyRate = keyRate
        self.floor = floor
        self.ceil = ceil
        self.start = start
        self.gap = gap
        self.beat = beat
        self.beatShare = beatShare
        self.rowGlide = rowGlide
        self.arrive = arrive
        self.fade = fade
        self.stamp = stamp
        self.press = press
        self.ritKeys = ritKeys
        self.ritStep = ritStep
        self.readLead = readLead
        self.readRate = readRate
        self.standMin = standMin
        self.standMax = standMax
        self.resolve = resolve
        self.waitMost = waitMost
        self.quietBeat = quietBeat
        self.zoneKeys = zoneKeys
        self.zone = zone
        self.endHold = endHold
    }

    /// iOS's numbers: the prototype's pace, which the owner approved on the phone (section 9),
    /// and the strip's reading times.
    public static let ios = EndgameClockNumbers(
        keyRate: 8, floor: 12, ceil: 75, start: 0.3, gap: 45, beat: 0.4, beatShare: 0.1,
        rowGlide: 0.18, arrive: 0.22, fade: 0.3, stamp: 1.2, press: 0.12, ritKeys: 6, ritStep: 0.5,
        readLead: 0.5, readRate: 2.8, standMin: 1.6, standMax: 4.5, resolve: 1.2, waitMost: 1,
        quietBeat: 1.8, zoneKeys: 12, zone: 4, endHold: 2.5)
}

public enum EndgameClock {
    /// The words of a line: its runs of non-space characters.
    public static func words(_ line: String) -> Int {
        line.split(whereSeparator: \.isWhitespace).count
    }

    /// A line's reading time, in wall seconds: READ_LEAD to find it and its words at READ_RATE,
    /// held between STAND_MIN and STAND_MAX.
    public static func readTime(words: Int, _ n: EndgameClockNumbers = .ios) -> Double {
        min(max(n.readLead + Double(words) / max(n.readRate, 1e-6), n.standMin), n.standMax)
    }

    /// How long a moment stands, in wall seconds, and whether it is told live. `need` is its
    /// line's reading time; `liveSpan` the wall seconds its stretch plays, nil for a moment at an
    /// instant. A stretch is told live when it and RESOLVE fit in STAND_MAX, and then stands
    /// through both, never under its reading time; otherwise it is told at its end, as an
    /// instant, for its reading time.
    public static func standTime(need: Double, liveSpan: Double?, _ n: EndgameClockNumbers = .ios)
        -> (stand: Double, live: Bool)
    {
        guard let span = liveSpan, span + n.resolve <= n.standMax + 1e-9 else { return (need, false) }
        return (max(need, span + n.resolve), true)
    }

    /// Whether a pick is ten to go, the end's own countdown: the one moment beside the finish
    /// that may be told in the end zone.
    static func isToGo(_ pick: RenderedPick) -> Bool { pick.pick.kind == "ten-to-go" }

    /// Each row's position: the keystrokes landed once its moment has passed. A pick's moment is
    /// its own `atSeconds`, wherever its row sits; a vote that closes between two keystrokes
    /// falls between them. Never behind the row before.
    public static func positions(_ rows: [EndgameRow], _ log: EndgamePlayLog) -> [Double] {
        var out: [Double] = []
        out.reserveCapacity(rows.count)
        var reached = 0.0
        var pos = 0.0
        for row in rows {
            let own = row.rendered.map { max(row.t, $0.pick.atSeconds) } ?? row.t
            reached = max(reached, own)
            pos = max(pos, log.toPosition(reached), Double(log.landedBy(reached)))
            out.append(pos)
        }
        return out
    }

    /// Ease-out cubic over 0 to 1: a row's glide, and the curve a moment arrives on.
    public static func easeOut(_ x: Double) -> Double {
        let inv = 1 - min(1, max(0, x))
        return 1 - inv * inv * inv
    }

    /// Whether a pick is the finish: the moment the end belongs to.
    static func isFinish(_ pick: RenderedPick) -> Bool { pick.pick.slot == "finish" }

    // MARK: - What a timeline holds

    /// A pick's caption: the moment as told in play.
    public struct Caption: Sendable, Equatable {
        /// The pick's row.
        public let row: Int
        /// Its moment's own position.
        public let pos: Double
        /// The play second it appears.
        public let at: Double
        /// Its standing time, in wall seconds.
        public let read: Double
        /// Its standing time in this timeline's play seconds: `read × speed`.
        public let light: Double
        /// The position it opens at: its own, or where its stretch starts when told live.
        public var open: Double = 0
        /// Told live: its squares and its count follow the board (`EndgameLive`).
        public var live = false
        /// The finish: it never fades.
        public var finish = false
    }

    /// A long gap, played as one beat.
    public struct Beat: Sendable, Equatable {
        /// The beat's play: from the keystroke before the gap to the one after.
        public let u0: Double
        public let u1: Double
        /// The gap's length on the solve clock, what the stamp reads.
        public let seconds: Double
        /// The position that lands as it ends.
        public let pos: Double
        /// The play second its stamp appears: `u0`, or earlier on a play resumed mid-stamp.
        public let shownAt: Double
        /// A picked silence tells this gap in words, so it wears no stamp.
        public var told = false
        /// The board rests QUIET_BEAT here and the line counts the quiet: the clock runs with it
        /// (`Timeline.clock`).
        public var counted = false
    }

    /// The caption up at a play second, for a view to draw.
    public struct CaptionUp: Sendable, Equatable {
        /// The pick's row.
        public let row: Int
        /// Its place in `captions`.
        public let index: Int
        /// Wall seconds since it appeared.
        public let age: Double
        /// 1 while it stands, then falling linearly to 0 over FADE (a view eases it). The finish
        /// stays at 1.
        public let opacity: Double
        /// Within its standing time: its squares are lit.
        public let reading: Bool
        /// The position it opened at, and whether it is told live (`Caption`).
        public var open: Double = 0
        public var live = false
    }

    /// The stamp up at a play second.
    public struct StampUp: Sendable, Equatable {
        /// Its place in `beats`.
        public let index: Int
        /// The gap it marks, in solve seconds ("+M:SS", `EndgameStamp`).
        public let seconds: Double
        /// Wall seconds since it appeared; it goes at STAMP.
        public let age: Double
    }

    /// Where a play stands, to build it again from (a change of speed). Speed-free: positions and
    /// wall seconds.
    public struct Resume: Sendable, Equatable {
        public struct Mark: Sendable, Equatable {
            /// The caption's row, or the beat's place in `beats`.
            public let index: Int
            /// Wall seconds it has been up.
            public let age: Double
            /// A caption's standing time and stretch, kept as they were told.
            public var read: Double = 0
            public var open: Double = 0
            public var live = false
        }

        /// The board's position.
        public let pos: Double
        /// The caption up, and how long it has stood.
        public let caption: Mark?
        /// The stamp up, and how long it has shown.
        public let stamp: Mark?
        /// The position the play was started from: what it tells is what lies ahead of it.
        public var from: Double = 0
        /// Wall seconds the finished board has held.
        public var held: Double = 0
    }

    // MARK: - The timeline

    /// One play's time at one speed: knots of (play second, position), every caption and beat,
    /// and each row's arrival. Built whole from a position (`from`, the top by default), or from
    /// a `Resume`.
    public struct Timeline: Sendable {
        public let numbers: EndgameClockNumbers
        /// Play seconds a wall second.
        public let speed: Double
        /// Each row's position (`EndgameClock.positions`).
        public let positions: [Double]
        /// The play second each row arrives under the line.
        public let arrivals: [Double]
        /// The moments told, in the order they appear.
        public let captions: [Caption]
        public let beats: [Beat]
        /// The keystrokes' play: the count over KEY_RATE, between the floor and the ceiling.
        public let keyPlay: Double
        /// STEP: one keystroke's play.
        public let step: Double
        /// Play seconds from the top to the frame the last keystroke lands.
        public var landed: Double { uFirst(ps.last ?? 0) }
        /// Play seconds from the top to the end of play.
        public let total: Double
        /// Built from a `Resume`: the play second it goes on from. Zero otherwise.
        public let resumedAt: Double
        /// The position play was started from (the rewind rule).
        public let from: Double
        /// The play second the end zone begins: no moment but the finish stands past it.
        public let endZone: Double

        let us: [Double]
        let ps: [Double]

        public init(
            rows: [EndgameRow], log: EndgamePlayLog, numbers n: EndgameClockNumbers = .ios,
            speed: Double = 1, resume: Resume? = nil, from: Double = 0
        ) {
            let s = max(1e-6, speed)
            numbers = n
            self.speed = s
            let at = EndgameClock.positions(rows, log)
            positions = at
            let count = log.count
            let ts = log.events.map(\.atSeconds)
            let keyPlay = count == 0 ? 0 : min(max(Double(count) / n.keyRate, n.floor), n.ceil)
            let step = count == 0 ? 0 : keyPlay / Double(count)
            self.keyPlay = keyPlay
            self.step = step
            // What play crosses going forward: what lies past where it was started. A play built
            // again keeps its start, so it tells what the play it goes on from would.
            let start = resume?.from ?? from
            self.from = start

            // Gaps that earn a beat: before position p, from keystroke p - 1 to keystroke p.
            let gaps = count < 2 ? [] : (2...count).filter { ts[$0 - 1] - ts[$0 - 2] >= n.gap }

            // Picked silences the board may rest for, by the position that breaks each: only one
            // play will cross from where it started, and outside the end zone. A play built again
            // keeps its start, so it rests for the same ones. A silence told as a one-line beat
            // never slows the board: it keeps the plain beat.
            var quiet: [Int: Int] = [:]
            var quietBeats: [Int: Int] = [:]
            for (i, row) in rows.enumerated() {
                guard let pick = row.rendered, pick.says, pick.pick.kind == "silence" else { continue }
                let p = Int(min(at[i], Double(count)).rounded())
                if pick.pick.isBeat {
                    quietBeats[p] = i
                } else if p >= 2, p <= count - n.zoneKeys, Double(p - 1) > start + 1e-9 {
                    quiet[p] = i
                }
            }

            // A play built again has no use for a rest it has already passed.
            if let r = resume { quiet = quiet.filter { Double($0.key) > r.pos + 1e-9 } }

            // The board rests only for a silence that is told. One that cannot be (the line
            // before it is still being read) goes back to a plain beat with its stamp, and the
            // play is laid out again without its rest.
            var untold = Set<Int>()
            var us: [Double] = [0]
            var ps: [Double] = [0]
            var told: [Due] = []
            var endZone = 0.0
            var landedAt = 0.0
            var resumedAt = 0.0
            for _ in 0...quiet.count {
                (us, ps) = Self.knots(
                    count: count, step: step, quiet: Set(quiet.keys), gaps: gaps, numbers: n)
                landedAt = us.last ?? 0
                endZone =
                    count == 0
                    ? 0
                    : min(
                        Self.uFirst(us, ps, Double(max(0, count - n.zoneKeys))), landedAt - n.zone * s)
                resumedAt = resume.map { Self.uFirst(us, ps, $0.pos) } ?? 0

                // The moments play crosses, each with the time its line needs.
                var up: Due?
                var dues: [Due] = []
                for (i, row) in rows.enumerated() where !untold.contains(i) {
                    // A pick this build cannot say has no caption: its row arrives with its position
                    // and lights its squares at rest, and it is never told in play.
                    guard let pick = row.rendered, pick.says else { continue }
                    let p = min(at[i], Double(count))
                    let finish = EndgameClock.isFinish(pick)
                    let need =
                        finish
                        ? n.endHold
                        : EndgameClock.readTime(words: EndgameClock.words(pick.lead), n)
                    if let r = resume, let mark = r.caption, mark.index == i {
                        // The caption up when the play was built again: as it was told, with its age.
                        let shown = resumedAt - mark.age * s
                        up = Due(
                            row: i, pos: p, open: mark.open, at: shown, need: mark.read, until: shown,
                            latest: shown, live: mark.live, finish: finish, full: true, toGo: false,
                            fixed: true, end: shown + mark.read * s)
                        continue
                    }
                    var open = p
                    var live = false
                    var event: Double?
                    if finish {
                        // The finish is told as the last letter lands.
                    } else if pick.pick.isBeat {
                        // A beat is told at its own moment. A silence's opens as the quiet begins,
                        // on the plain beat, so its line says the rest the board takes.
                        let q = Int(p.rounded())
                        if pick.pick.kind == "silence", q >= 2 { open = Double(q - 1) }
                    } else if let span = EndgameLive.span(pick.pick, log: log) {
                        // Told live from where the stretch opens; a stretch that runs on past its own
                        // moment (a repair) and cannot be told whole is told live from that moment.
                        let c = min(span.close, Double(count))
                        let rests = quiet[Int(p.rounded())] == i
                        for o in [min(span.open, p), p] where o < c - 1e-9 {
                            let wall = (Self.uFirst(us, ps, c) - Self.uFirst(us, ps, o)) / s
                            // A silence the board rests for stands through its rest at any speed.
                            if rests || EndgameClock.standTime(need: need, liveSpan: wall, n).live {
                                open = o
                                live = true
                                event = Self.uFirst(us, ps, c)
                                break
                            }
                        }
                    }
                    // The rewind: only a moment whose start lies ahead plays.
                    guard open > start + 1e-9 else { continue }
                    let shown = Self.uFirst(us, ps, open)
                    dues.append(
                        Due(
                            row: i, pos: p, open: open, at: shown, need: need,
                            until: event.map { $0 + n.resolve * s } ?? shown,
                            latest: (event ?? shown) + n.waitMost * s, live: live, finish: finish,
                            full: finish || !pick.pick.isBeat, toGo: EndgameClock.isToGo(pick),
                            fixed: false, end: shown))
                }
                var floor: Double?
                if let r = resume {
                    // Built again: what has been and gone stays gone. The moment up is told as it
                    // was, and what opened after it may still be waiting for it.
                    if let mark = r.caption, up != nil {
                        let since = Self.uFirst(us, ps, mark.open)
                        dues = dues.filter {
                            $0.at > since + 1e-9 || (abs($0.at - since) <= 1e-9 && $0.row > mark.index)
                        }
                    } else {
                        dues = dues.filter { $0.at > resumedAt + 1e-9 }
                    }
                    floor = resumedAt
                }
                told = Self.plan(
                    dues, up: up, zone: endZone, landed: landedAt, floor: floor, us: us, ps: ps,
                    speed: s, numbers: n)
                let missed = quiet.filter { _, row in !told.contains { $0.row == row } }
                if missed.isEmpty { break }
                for (p, row) in missed {
                    quiet[p] = nil
                    untold.insert(row)
                }
            }
            self.endZone = endZone

            // The end: the finished board holds END_HOLD for the finish alone. A play built again
            // on the finished board keeps only what is left.
            if count > 0 {
                let held = resume.map { $0.pos >= Double(count) - 1e-9 ? $0.held : 0 } ?? 0
                let holdTo = landedAt + max(0, n.endHold - held) * s
                if holdTo > landedAt + 1e-9 {
                    us.append(holdTo)
                    ps.append(Double(count))
                }
            }

            // Beats, read off the final knots. A silence its line tells wears no stamp, and the
            // clock counts the one the board rests for.
            let toldRows = Set(told.map(\.row))
            var beats = gaps.map { p in
                let u0 = Self.uLast(us, ps, Double(p - 1))
                let rests = quiet[p].map(toldRows.contains) ?? false
                let line = quietBeats[p].map(toldRows.contains) ?? false
                // A play built again stamps no gap it has passed, save the stamp that was up.
                let passed = resume.map { Double(p) <= $0.pos + 1e-9 } ?? false
                return Beat(
                    u0: u0, u1: Self.uFirst(us, ps, Double(p)), seconds: ts[p - 1] - ts[p - 2],
                    pos: Double(p), shownAt: u0, told: rests || line || passed, counted: rests)
            }
            if let mark = resume?.stamp, beats.indices.contains(mark.index) {
                let b = beats[mark.index]
                beats[mark.index] = Beat(
                    u0: b.u0, u1: b.u1, seconds: b.seconds, pos: b.pos,
                    shownAt: resumedAt - mark.age * s, told: false, counted: b.counted)
            }

            // Each row arrives as the board reaches its position.
            var arrivals: [Double] = []
            for i in rows.indices {
                let a = Self.uFirst(us, ps, min(at[i], Double(count)))
                arrivals.append(max(a, arrivals.last ?? 0))
            }
            self.us = us
            self.ps = ps
            self.captions = told.map {
                Caption(
                    row: $0.row, pos: $0.pos, at: $0.at, read: ($0.end - $0.at) / s,
                    light: $0.end - $0.at, open: $0.open, live: $0.live, finish: $0.finish)
            }
            self.beats = beats
            self.arrivals = arrivals
            self.resumedAt = resumedAt
            total = max(us.last ?? 0, arrivals.last ?? 0)
        }

        // MARK: Laying a play out

        /// The knots of (play second, position): one STEP a keystroke, START before the first, a
        /// beat for a long gap, QUIET_BEAT for a silence the board rests for, and the ritardando.
        static func knots(
            count: Int, step: Double, quiet: Set<Int>, gaps: [Int], numbers n: EndgameClockNumbers
        ) -> (us: [Double], ps: [Double]) {
            let shared = gaps.filter { !quiet.contains($0) }
            let asked = Double(shared.count) * n.beat
            let allowed = n.beatShare * step * Double(count)
            let beat = asked > allowed && !shared.isEmpty ? allowed / Double(shared.count) : n.beat
            let isGap = Set(gaps)
            var us = [0.0]
            var ps = [0.0]
            var u = 0.0
            guard count > 0 else { return (us, ps) }
            for p in 1...count {
                var rise =
                    p == 1
                    ? n.start
                    : quiet.contains(p)
                        ? max(step, n.quietBeat) : isGap.contains(p) ? max(step, beat) : step
                // The ritardando: the last RIT_KEYS keystrokes slow, quadratically, to RIT_STEP.
                let j = p - (count - n.ritKeys)
                if p > 1, j >= 1, n.ritKeys > 0 {
                    let x = Double(j) / Double(n.ritKeys)
                    rise = max(rise, step + (n.ritStep - step) * x * x)
                }
                // Every position keeps a moment of its own, so a resume can find it.
                u += max(rise, 1e-6)
                us.append(u)
                ps.append(Double(p))
            }
            return (us, ps)
        }

        /// A moment due in a play, while the play is laid out.
        struct Due {
            var row: Int
            /// Its row's position.
            var pos: Double
            /// The position it opens at.
            var open: Double
            /// The play second it is due, then the one it opens.
            var at: Double
            /// The wall seconds its line needs.
            var need: Double
            /// The play second it stands through at the least: RESOLVE past its event when it is
            /// told live, else where it is due.
            var until: Double
            /// The last play second it may open: WAIT_MOST after its event, which for a moment
            /// told live is the end of its stretch.
            var latest: Double
            var live: Bool
            var finish: Bool
            /// A full moment; a one-line beat is not.
            var full: Bool
            /// Ten to go: it may be told in the end zone.
            var toGo: Bool
            /// The caption up when the play was built again: it stands as it was told.
            var fixed: Bool
            /// The play second it has been read.
            var end: Double
        }

        /// One at a time, each read whole. Full moments are laid first, in time order, then the
        /// one-line beats in what is left, then the finish, which takes the strip as the last
        /// letter lands. A line due while another is read opens as that one ends, when that is at
        /// most WAIT_MOST after its event: for a moment told live that is the end of its stretch,
        /// so it opens partway into it. Otherwise it is not told. A beat never moves a full
        /// moment, save to let one told live open partway, and then only when that one still
        /// fits before the line after it. No moment but the finish ends past `zone`, save ten to
        /// go, which ends by `landed`.
        static func plan(
            _ dues: [Due], up: Due?, zone: Double, landed: Double, floor: Double?, us: [Double],
            ps: [Double], speed s: Double, numbers n: EndgameClockNumbers
        ) -> [Due] {
            var told: [Due] = up.map { [$0] } ?? []
            func place(_ due: Due) {
                var d = due
                if d.finish {
                    // The end belongs to the finish: whatever is up gives way to it.
                    told = told.compactMap { x in
                        guard x.at < d.at - 1e-9 else { return nil }
                        var x = x
                        x.end = min(x.end, d.at)
                        return x
                    }
                    d.end = d.at + d.need * s
                    told.append(d)
                    return
                }
                // A play built again opens nothing in its past.
                var t = max(d.at, floor ?? d.at)
                while let x = told.first(where: { $0.at <= t + 1e-9 && $0.end > t + 1e-9 }) { t = x.end }
                guard t <= d.latest + 1e-9 else { return }
                let end = max(d.until, t + d.need * s)
                guard end <= (d.toGo ? landed : zone) + 1e-9 else { return }
                if let next = told.firstIndex(where: { $0.at > t + 1e-9 && $0.at < end - 1e-9 }) {
                    // The line after it would cut it short. One told live opens partway instead,
                    // when it can still be read whole before whatever follows it.
                    var y = told[next]
                    let after = max(y.until, end + y.need * s)
                    guard y.live, !y.fixed, !y.finish, end <= y.latest + 1e-9, after <= zone + 1e-9,
                        !told.contains(where: { $0.at > y.at + 1e-9 && $0.at < after - 1e-9 })
                    else { return }
                    y.at = end
                    y.end = after
                    y.open = max(y.open, Self.pos(us, ps, end))
                    told[next] = y
                }
                if t > d.at + 1e-9 { d.open = max(d.open, Self.pos(us, ps, t)) }
                d.at = t
                d.end = end
                told.append(d)
                told.sort { $0.at < $1.at }
            }
            let order = dues.sorted { $0.at < $1.at || ($0.at == $1.at && $0.row < $1.row) }
            for d in order where d.full && !d.finish { place(d) }
            for d in order where !d.full { place(d) }
            for d in order where d.finish { place(d) }
            return told
        }

        /// Wall seconds for a span of play seconds.
        public func wall(_ du: Double) -> Double { du / speed }

        /// The board's position at play second `u`.
        public func pos(_ u: Double) -> Double { Self.pos(us, ps, u) }

        /// The solve clock at position `pos`, for the room's time pill. Through a silence the
        /// board rests for it runs with the line's own count (`EndgameLive.quietShare`), so the
        /// two land together and stand still for the rest of the quiet.
        public func clock(_ log: EndgamePlayLog, at pos: Double) -> Double {
            guard let b = beats.first(where: { $0.counted && pos > $0.pos - 1 && pos < $0.pos })
            else { return log.toSeconds(pos) }
            return log.toSeconds(b.pos - 1) + b.seconds * EndgameLive.quietShare(pos - (b.pos - 1))
        }

        /// The first play second the board reaches position `p`.
        public func uFirst(_ p: Double) -> Double { Self.uFirst(us, ps, p) }

        /// The last play second the board stands at or before position `p`.
        public func uLast(_ p: Double) -> Double { Self.uLast(us, ps, p) }

        /// The caption up at `u`: whole for its standing time, then fading over FADE, then gone
        /// until the next. The finish never fades.
        public func caption(at u: Double) -> CaptionUp? {
            guard let i = captions.lastIndex(where: { $0.at <= u + 1e-9 }) else { return nil }
            let c = captions[i]
            let age = max(0, u - c.at) / speed
            let reading = age < c.read - 1e-12
            if reading || c.finish {
                return CaptionUp(
                    row: c.row, index: i, age: age, opacity: 1, reading: reading, open: c.open,
                    live: c.live)
            }
            let out = 1 - (age - c.read) / max(1e-6, numbers.fade)
            return out > 1e-9
                ? CaptionUp(
                    row: c.row, index: i, age: age, opacity: out, reading: false, open: c.open,
                    live: c.live)
                : nil
        }

        /// The row whose squares are lit at `u`: the caption's, while it stands. Else -1.
        public func lit(at u: Double) -> Int {
            guard let c = caption(at: u), c.reading else { return -1 }
            return c.row
        }

        /// The stamp up at `u`, for STAMP wall seconds from its beat. None for a told silence.
        public func stamp(at u: Double) -> StampUp? {
            guard let i = beats.lastIndex(where: { $0.shownAt <= u + 1e-9 }), !beats[i].told
            else { return nil }
            let age = max(0, u - beats[i].shownAt) / speed
            return age < numbers.stamp ? StampUp(index: i, seconds: beats[i].seconds, age: age) : nil
        }

        /// Where the play stands at `u`, to go on from on another timeline.
        public func state(at u: Double) -> Resume {
            let caption = self.caption(at: u).map { up in
                let c = captions[up.index]
                return Resume.Mark(index: c.row, age: up.age, read: c.read, open: c.open, live: c.live)
            }
            let stamp = self.stamp(at: u).map { Resume.Mark(index: $0.index, age: $0.age) }
            let count = ps.last ?? 0
            let held = pos(u) >= count - 1e-9 ? max(0, u - uFirst(count)) / speed : 0
            return Resume(pos: pos(u), caption: caption, stamp: stamp, from: from, held: held)
        }

        // MARK: Knots

        /// The position the knots stand at on play second `u`.
        static func pos(_ us: [Double], _ ps: [Double], _ u: Double) -> Double {
            guard let first = us.first, u > first else { return ps.first ?? 0 }
            guard u < us[us.count - 1] else { return ps[ps.count - 1] }
            var lo = 0
            var hi = us.count - 1
            while lo < hi {
                let mid = (lo + hi + 1) / 2
                if us[mid] <= u { lo = mid } else { hi = mid - 1 }
            }
            let span = us[lo + 1] - us[lo]
            return span > 0 ? ps[lo] + (ps[lo + 1] - ps[lo]) * (u - us[lo]) / span : ps[lo + 1]
        }

        /// The first play second the knots reach position `p`. Positions never fall, so a binary
        /// search finds it.
        static func uFirst(_ us: [Double], _ ps: [Double], _ p: Double) -> Double {
            var lo = 0
            var hi = ps.count
            while lo < hi {
                let mid = (lo + hi) / 2
                if ps[mid] >= p - 1e-9 { hi = mid } else { lo = mid + 1 }
            }
            guard lo < ps.count else { return us.last ?? 0 }
            guard lo > 0 else { return us[0] }
            let dp = ps[lo] - ps[lo - 1]
            return dp > 0 ? us[lo - 1] + (us[lo] - us[lo - 1]) * (p - ps[lo - 1]) / dp : us[lo]
        }

        /// The last play second the knots are at or before position `p`.
        static func uLast(_ us: [Double], _ ps: [Double], _ p: Double) -> Double {
            var lo = 0
            var hi = ps.count
            while lo < hi {
                let mid = (lo + hi) / 2
                if ps[mid] <= p + 1e-9 { lo = mid + 1 } else { hi = mid }
            }
            let j = lo - 1
            guard j >= 0 else { return us.first ?? 0 }
            if abs(ps[j] - p) <= 1e-9 || j == ps.count - 1 { return us[j] }
            let dp = ps[j + 1] - ps[j]
            return us[j] + (us[j + 1] - us[j]) * (p - ps[j]) / dp
        }
    }

    // MARK: - The log, arriving

    /// The log's path during play, in log points: one glide a row, each ending on its arrival, a
    /// later one taking over from wherever the earlier stood.
    public struct Feed: Sendable {
        public struct Glide: Sendable, Equatable {
            public let t0: Double
            public let t1: Double
            public let from: Double
            public let to: Double

            public init(t0: Double, t1: Double, from: Double, to: Double) {
                self.t0 = t0
                self.t1 = t1
                self.from = from
                self.to = to
            }
        }

        public let glides: [Glide]
        /// Where the log sits before the first row arrives.
        public let top: Double

        public init(_ tl: Timeline, centres: [Double], glide: Double) {
            let start = (centres.first ?? EndgamePace.runUp) - EndgamePace.runUp
            var out: [Glide] = []
            for (i, a) in tl.arrivals.enumerated() where i < centres.count {
                let t0 = a - glide
                let from = out.last(where: { $0.t0 <= t0 }).map { Self.eval($0, t0) } ?? start
                out.append(Glide(t0: t0, t1: a, from: from, to: centres[i]))
            }
            top = start
            glides = out
        }

        public static func eval(_ g: Glide, _ u: Double) -> Double {
            guard g.t1 > g.t0 else { return g.to }
            return g.from + (g.to - g.from) * EndgameClock.easeOut((u - g.t0) / (g.t1 - g.t0))
        }

        private func last(_ u: Double) -> Int {
            var lo = 0
            var hi = glides.count
            while lo < hi {
                let mid = (lo + hi) / 2
                if glides[mid].t0 <= u { lo = mid + 1 } else { hi = mid }
            }
            return lo - 1
        }

        /// The row the log is arriving at or resting on at `u`, or -1 before the first.
        public func heading(_ u: Double) -> Int { last(u) }

        /// Where the line sits on the log at play second `u`.
        public func y(_ u: Double) -> Double {
            let i = last(u)
            return i < 0 ? top : Self.eval(glides[i], u)
        }
    }
}
