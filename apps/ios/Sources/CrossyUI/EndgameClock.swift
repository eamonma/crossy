// The play's clock on iOS: Metronome (design/post-game/ENDGAME-SURFACE.md sections 2.3, 2.5 and
// 2.6; numbers in section 7). Pure: rows, a play log, numbers and a speed in; a timeline out. No
// view, no wall clock. `EndgamePlayer` runs it against the display's frame time.
//
//   one unit      the board advances a keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count. The
//                 first keystroke lands START after play is pressed.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT instead, and wears a "+M:SS" stamp. All beats together keep to
//                 BEAT_SHARE of the keystrokes' play; past it each shrinks by the same factor. A
//                 picked silence is told in its own beat instead: QUIET_BEAT, and no stamp.
//   a moment      a pick's caption opens as play crosses its start going forward: its own
//                 position, or where its stretch starts when it is told live (`EndgameLive`). It
//                 stands for the screen's time, not its words: STAND at an instant, its own play
//                 and RESOLVE when live, between STAND_MIN and STAND_MAX, in wall seconds. Then it
//                 fades over FADE. One is up at a time: a moment opening while another stands
//                 takes its place. Nothing a moment does stops or slows the board.
//   the rewind    play started from a position tells only the moments whose start lies ahead of
//                 it. Landing on or after a moment's start shows nothing for it.
//   the end       the last RIT_KEYS keystrokes slow to RIT_STEP, a ritardando. No moment but the
//                 finish stands in the end zone, the last END_KEYS keystrokes or the last
//                 END_ZONE wall seconds, whichever is longer; one that cannot be over before it
//                 keeps its row and is not told in play. The finished board then holds END_HOLD
//                 for the finish alone, and play ends. The finish never fades.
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
    /// STAND: how long a moment told at an instant stands, in wall seconds: the screen's time,
    /// not its words.
    public var stand: Double
    /// BEAT_STAND: how long a beat stands, in wall seconds (ENDGAME.md section 5.8): a glance.
    public var beatStand: Double
    /// STAND_MIN and STAND_MAX: the least and the most any moment stands, in wall seconds.
    public var standMin: Double
    public var standMax: Double
    /// RESOLVE: how long a moment told live stands once its stretch is over, in wall seconds.
    public var resolve: Double
    /// QUIET_BEAT: a picked silence's beat, told while the board is quiet, in play seconds.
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
        press: Double, ritKeys: Int = 6, ritStep: Double = 0.5, stand: Double = 2.4,
        beatStand: Double = 1.6, standMin: Double = 1.6, standMax: Double = 3.5, resolve: Double = 1.2,
        quietBeat: Double = 1.4, zoneKeys: Int = 12, zone: Double = 4, endHold: Double = 2.5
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
        self.stand = stand
        self.beatStand = beatStand
        self.standMin = standMin
        self.standMax = standMax
        self.resolve = resolve
        self.quietBeat = quietBeat
        self.zoneKeys = zoneKeys
        self.zone = zone
        self.endHold = endHold
    }

    /// iOS's numbers: the prototype's pace, which the owner approved on the phone (section 9),
    /// and the strip's standing times.
    public static let ios = EndgameClockNumbers(
        keyRate: 8, floor: 12, ceil: 75, start: 0.3, gap: 45, beat: 0.4, beatShare: 0.1,
        rowGlide: 0.18, arrive: 0.22, fade: 0.3, stamp: 1.2, press: 0.12, ritKeys: 6, ritStep: 0.5,
        stand: 2.4, beatStand: 1.6, standMin: 1.6, standMax: 3.5, resolve: 1.2, quietBeat: 1.4,
        zoneKeys: 12, zone: 4, endHold: 2.5)
}

public enum EndgameClock {
    /// How long a moment stands, in wall seconds, and whether it is told live. `liveSpan` is the
    /// wall seconds its stretch plays, nil for a moment at an instant. A stretch is told live when
    /// it and RESOLVE fit in STAND_MAX, standing at least STAND_MIN; otherwise it is told at its
    /// end, as an instant. An instant stands STAND. Never set by the sentence's words.
    public static func standTime(liveSpan: Double?, _ n: EndgameClockNumbers = .ios)
        -> (stand: Double, live: Bool)
    {
        guard let span = liveSpan, span + n.resolve <= n.standMax + 1e-9 else {
            return (min(max(n.stand, n.standMin), n.standMax), false)
        }
        return (max(n.standMin, span + n.resolve), true)
    }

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

            // Picked silences told in their own beat: before position p, the quiet from
            // keystroke p - 1 to keystroke p. Only one play will cross from where it started, and
            // outside the end zone. A play built again keeps its start, so its beats are the same.
            var quiet = Set<Int>()
            for (i, row) in rows.enumerated() {
                // A beat never slows the board, so a silence told as one keeps the plain beat.
                guard let pick = row.rendered, pick.says, pick.pick.kind == "silence", !pick.pick.isBeat
                else { continue }
                let p = Int(min(at[i], Double(count)).rounded())
                guard p >= 2, p <= count - n.zoneKeys, Double(p - 1) > start + 1e-9 else { continue }
                quiet.insert(p)
            }

            // Gaps that earn a beat: before position p, from keystroke p - 1 to keystroke p.
            let gaps = count < 2 ? [] : (2...count).filter { ts[$0 - 1] - ts[$0 - 2] >= n.gap }
            let shared = gaps.filter { !quiet.contains($0) }
            let asked = Double(shared.count) * n.beat
            let allowed = n.beatShare * keyPlay
            let beat = asked > allowed && !shared.isEmpty ? allowed / Double(shared.count) : n.beat
            let isGap = Set(gaps)

            var us = [0.0]
            var ps = [0.0]
            var u = 0.0
            if count > 0 {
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
            }
            let landedAt = us.last ?? 0
            let endZone =
                count == 0
                ? 0
                : min(
                    Self.uFirst(us, ps, Double(max(0, count - n.zoneKeys))), landedAt - n.zone * s)
            self.endZone = endZone
            let resumedAt = resume.map { Self.uFirst(us, ps, $0.pos) } ?? 0

            // The moments play crosses, each standing for the screen's time.
            var told: [Caption] = []
            for (i, row) in rows.enumerated() {
                // A pick this build cannot say has no caption: its row arrives with its position
                // and lights its squares at rest, and it is never told in play.
                guard let pick = row.rendered, pick.says else { continue }
                let p = min(at[i], Double(count))
                let finish = EndgameClock.isFinish(pick)
                if let r = resume, let mark = r.caption, mark.index == i {
                    // The caption up when the play was built again: as it was told, with its age.
                    told.append(
                        Caption(
                            row: i, pos: p, at: resumedAt - mark.age * s, read: mark.read,
                            light: mark.read * s, open: mark.open, live: mark.live, finish: finish))
                    continue
                }
                var open = p
                var live = false
                var read =
                    finish
                    ? n.endHold
                    : pick.pick.isBeat ? n.beatStand : EndgameClock.standTime(liveSpan: nil, n).stand
                if !finish, let span = EndgameLive.span(pick.pick, log: log) {
                    // Told live from where the stretch opens; a stretch that runs on past its own
                    // moment (a repair) and cannot be told whole is told live from that moment.
                    let c = min(span.close, Double(count))
                    for o in [min(span.open, p), p] where o < c - 1e-9 {
                        let wall = (Self.uFirst(us, ps, c) - Self.uFirst(us, ps, o)) / s
                        let stood = EndgameClock.standTime(liveSpan: wall, n)
                        read = stood.stand
                        if stood.live {
                            open = o
                            live = true
                            break
                        }
                    }
                }
                // The rewind: only a moment whose start lies ahead plays.
                guard open > start + 1e-9 else { continue }
                let shown = Self.uFirst(us, ps, open)
                // The end belongs to the finish.
                if !finish, shown + read * s > endZone + 1e-9 { continue }
                told.append(
                    Caption(
                        row: i, pos: p, at: shown, read: read, light: read * s, open: open,
                        live: live, finish: finish))
            }
            // One at a time: a moment opening while another stands takes its place, once that one
            // has stood STAND_MIN. Until then it waits, the board keeping pace, and if the wait
            // would carry it into the end zone it is not told.
            told.sort { $0.at < $1.at || ($0.at == $1.at && $0.row < $1.row) }
            if let r = resume {
                // Built again: what has been and gone stays gone. The moment up is told as it was,
                // and what opens after it may still wait for it.
                if let mark = r.caption, let up = told.first(where: { $0.row == mark.index }) {
                    // Those that opened after it are queued behind it, whatever their place now.
                    let since = Self.uFirst(us, ps, mark.open)
                    told =
                        [up]
                        + told.filter {
                            $0.row != mark.index
                                && ($0.at > since + 1e-9
                                    || (abs($0.at - since) <= 1e-9 && $0.row > mark.index))
                        }
                } else {
                    told = told.filter { $0.at > resumedAt + 1e-9 }
                }
            }
            var strip: [Caption] = []
            for var c in told {
                if let last = strip.last, c.at < last.at + last.light - 1e-9 {
                    let free = last.at + min(last.light, n.standMin * s)
                    if c.at < free {
                        if !c.finish, free + c.light > endZone + 1e-9 { continue }
                        c = Caption(
                            row: c.row, pos: c.pos, at: free, read: c.read, light: c.light,
                            open: c.open, live: c.live, finish: c.finish)
                    }
                    let light = max(0, c.at - last.at)
                    strip[strip.count - 1] = Caption(
                        row: last.row, pos: last.pos, at: last.at, read: light / s, light: light,
                        open: last.open, live: last.live, finish: last.finish)
                }
                strip.append(c)
            }
            told = strip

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

            // Beats, read off the final knots. A silence told in its beat wears no stamp.
            let quietTold = Set(
                told.filter { $0.live && quiet.contains(Int($0.pos.rounded())) }.map {
                    Int($0.pos.rounded())
                })
            var beats = gaps.map { p in
                let u0 = Self.uLast(us, ps, Double(p - 1))
                return Beat(
                    u0: u0, u1: Self.uFirst(us, ps, Double(p)), seconds: ts[p - 1] - ts[p - 2],
                    pos: Double(p), shownAt: u0, told: quietTold.contains(p))
            }
            if let mark = resume?.stamp, beats.indices.contains(mark.index) {
                let b = beats[mark.index]
                beats[mark.index] = Beat(
                    u0: b.u0, u1: b.u1, seconds: b.seconds, pos: b.pos,
                    shownAt: resumedAt - mark.age * s, told: b.told)
            }

            // Each row arrives as the board reaches its position.
            var arrivals: [Double] = []
            for i in rows.indices {
                let a = Self.uFirst(us, ps, min(at[i], Double(count)))
                arrivals.append(max(a, arrivals.last ?? 0))
            }
            self.us = us
            self.ps = ps
            self.captions = told
            self.beats = beats
            self.arrivals = arrivals
            self.resumedAt = resumedAt
            total = max(us.last ?? 0, arrivals.last ?? 0)
        }

        /// Wall seconds for a span of play seconds.
        public func wall(_ du: Double) -> Double { du / speed }

        /// The board's position at play second `u`.
        public func pos(_ u: Double) -> Double {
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
            return out > 0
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
