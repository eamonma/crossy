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
//   a caption     a pick's sentence appears on the first play second the board reaches its row's
//                 position, and its squares stay lit for its read time: the longer of LIGHT_MIN
//                 and its words over READ_RATE, in wall seconds. Then it fades over FADE. The
//                 last caption never fades.
//   a collision   a caption due before the last has had its read time holds the board on the
//                 keystroke before its own (or, sharing the last one's keystroke, just after it)
//                 for the rest of that read. The only automatic stop.
//   the end       play ends on the frame the last keystroke lands.
//
// **Two clocks.** Play seconds move the board, the beats and the row glides; speed scales them.
// Reading is in wall seconds and does not scale. A timeline is built for one speed, so a read
// time is stored in its play seconds as `read × speed`, and a change of speed builds the play
// again (which moves collisions) and goes on from the same position: `state(at:)` says where the
// play stands, and a timeline built with that `Resume` carries on from it with the caption and
// the stamp keeping their age in wall seconds, so a read is never cut short or started over.
//
// **Rows arrive like a chat feed** (`Feed`): each row glides in under the line over ROW_GLIDE,
// ease-out, ending on the play second the board reaches its position; a pick row ends on its
// caption's appearance. So during play the log rests on the last row that arrived and the board
// may be up to one row ahead of it.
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
    /// READ_RATE: words a wall second a caption is read at.
    public var readRate: Double
    /// LIGHT_MIN: the shortest read time, in wall seconds.
    public var lightMin: Double
    /// ARRIVE: a caption's arrival, and the page giving way under it, in wall seconds. For a view.
    public var arrive: Double
    /// FADE: a caption's dissolve after its read time, in wall seconds.
    public var fade: Double
    /// STAMP: how long a "+M:SS" stamp stays, in wall seconds.
    public var stamp: Double
    /// PRESS: the stamp landing, in wall seconds. For a view.
    public var press: Double

    public init(
        keyRate: Double, floor: Double, ceil: Double, start: Double, gap: Double, beat: Double,
        beatShare: Double, rowGlide: Double, readRate: Double, lightMin: Double, arrive: Double,
        fade: Double, stamp: Double, press: Double
    ) {
        self.keyRate = keyRate
        self.floor = floor
        self.ceil = ceil
        self.start = start
        self.gap = gap
        self.beat = beat
        self.beatShare = beatShare
        self.rowGlide = rowGlide
        self.readRate = readRate
        self.lightMin = lightMin
        self.arrive = arrive
        self.fade = fade
        self.stamp = stamp
        self.press = press
    }

    /// The prototype's defaults, which the owner approved on the phone (section 9).
    public static let ios = EndgameClockNumbers(
        keyRate: 8, floor: 12, ceil: 75, start: 0.3, gap: 45, beat: 0.4, beatShare: 0.1,
        rowGlide: 0.18, readRate: 2.8, lightMin: 2, arrive: 0.22, fade: 0.3, stamp: 1.2,
        press: 0.12)
}

public enum EndgameClock {
    /// A caption's read time in wall seconds: the longer of LIGHT_MIN and its words over
    /// READ_RATE. Words are the rendered caption's runs of non-space characters; a script that
    /// sets no spaces needs its own rate, with translations.
    public static func readTime(_ text: String, _ n: EndgameClockNumbers = .ios) -> Double {
        max(n.lightMin, Double(EndgamePace.wordsIn(text)) / n.readRate)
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

    /// Ease-out cubic over 0 to 1: a row's glide, and the curve a caption arrives on.
    public static func easeOut(_ x: Double) -> Double {
        let inv = 1 - min(1, max(0, x))
        return 1 - inv * inv * inv
    }

    // MARK: - What a timeline holds

    /// A pick's caption.
    public struct Caption: Sendable, Equatable {
        /// The pick's row.
        public let row: Int
        /// The position it belongs to.
        public let pos: Double
        /// The play second it appears.
        public let at: Double
        /// Its read time, in wall seconds.
        public let read: Double
        /// Its read time in this timeline's play seconds: `read × speed`.
        public let light: Double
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
    }

    /// A collision: the board held still from `u0` to `u1` for the caption on `row`.
    public struct Hold: Sendable, Equatable {
        public let u0: Double
        public let u1: Double
        public let row: Int
    }

    /// The caption up at a play second, for a view to draw.
    public struct CaptionUp: Sendable, Equatable {
        /// The pick's row.
        public let row: Int
        /// Its place in `captions`.
        public let index: Int
        /// Wall seconds since it appeared.
        public let age: Double
        /// 1 while it is read, then falling linearly to 0 over FADE (a view eases it). The last
        /// caption stays at 1.
        public let opacity: Double
        /// Within its read time: its squares are lit.
        public let reading: Bool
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

    /// Where a play stands, to build it again from (a change of speed). Speed-free: a position
    /// and wall seconds.
    public struct Resume: Sendable, Equatable {
        public struct Mark: Sendable, Equatable {
            /// The caption's place in `captions`, or the beat's in `beats`.
            public let index: Int
            /// Wall seconds it has been up.
            public let age: Double
            /// A caption that has been read and has gone stays gone, whatever its read time on
            /// the new timeline (a name can lengthen it).
            public var gone = false
        }

        /// The board's position.
        public let pos: Double
        /// The last caption to have appeared, and how long it has been read.
        public let caption: Mark?
        /// The stamp up, and how long it has shown.
        public let stamp: Mark?
    }

    // MARK: - The timeline

    /// One play's time at one speed: knots of (play second, position), every caption, beat and
    /// hold, and each row's arrival. Built whole from the top, or from a `Resume`.
    public struct Timeline: Sendable {
        public let numbers: EndgameClockNumbers
        /// Play seconds a wall second.
        public let speed: Double
        /// Each row's position (`EndgameClock.positions`).
        public let positions: [Double]
        /// The play second each row arrives under the line.
        public let arrivals: [Double]
        public let captions: [Caption]
        public let beats: [Beat]
        public let holds: [Hold]
        /// The keystrokes' play: the count over KEY_RATE, between the floor and the ceiling.
        public let keyPlay: Double
        /// STEP: one keystroke's play.
        public let step: Double
        /// Play seconds from the top to the frame the last keystroke lands.
        public let total: Double
        /// Built from a `Resume`: the play second it goes on from. Zero otherwise.
        public let resumedAt: Double

        let us: [Double]
        let ps: [Double]

        public init(
            rows: [EndgameRow], log: EndgamePlayLog, numbers n: EndgameClockNumbers = .ios,
            speed: Double = 1, resume: Resume? = nil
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

            // Gaps that earn a beat: before position p, from keystroke p - 1 to keystroke p.
            let gaps = count < 2 ? [] : (2...count).filter { ts[$0 - 1] - ts[$0 - 2] >= n.gap }
            let asked = Double(gaps.count) * n.beat
            let allowed = n.beatShare * keyPlay
            let beat = asked > allowed && !gaps.isEmpty ? allowed / Double(gaps.count) : n.beat
            let isGap = Set(gaps)

            var us = [0.0]
            var ps = [0.0]
            var u = 0.0
            if count > 0 {
                for p in 1...count {
                    let rise = p == 1 ? n.start : isGap.contains(p) ? max(step, beat) : step
                    // Every position keeps a moment of its own, so a resume can find it.
                    u += max(rise, 1e-6)
                    us.append(u)
                    ps.append(Double(p))
                }
            }

            // Captions in log order. One too soon holds play on the keystroke before its own (or,
            // on the last one's keystroke, just after it) until the last has had its read time.
            var captions: [Caption] = []
            var holds: [Hold] = []
            var lastEnd = -Double.infinity
            var lastPos = -Double.infinity
            var resumedAt = 0.0
            if let r = resume, r.caption == nil {
                resumedAt = Self.uFirst(us, ps, r.pos)
                lastPos = r.pos
            }
            var index = 0
            for (i, row) in rows.enumerated() {
                guard let pick = row.rendered else { continue }
                defer { index += 1 }
                let p = min(at[i], Double(count))
                let read = EndgameClock.readTime(pick.text, n)
                let light = read * s
                if let r = resume, let mark = r.caption, mark.index == index {
                    // The caption up when the play was resumed: it keeps its age in wall seconds,
                    // and nothing later holds the board anywhere it has already passed.
                    resumedAt = Self.uLast(us, ps, r.pos)
                    let age = mark.gone ? max(mark.age, read + n.fade + 1e-6) : mark.age
                    let shown = resumedAt - age * s
                    captions.append(Caption(row: i, pos: p, at: shown, read: read, light: light))
                    lastEnd = shown + light
                    lastPos = max(p, r.pos)
                    continue
                }
                var arrive = Self.uFirst(us, ps, p)
                if arrive < lastEnd - 1e-9 {
                    let hp = max(lastPos, p - 1)
                    if hp < p - 1e-9 {
                        let hold = lastEnd - arrive
                        let from = Self.insertFlat(&us, &ps, at: hp, for: hold)
                        holds.append(Hold(u0: from, u1: from + hold, row: i))
                        arrive = Self.uFirst(us, ps, p)
                    } else {
                        let from = Self.uLast(us, ps, hp)
                        let hold = lastEnd - from
                        if hold > 1e-9 {
                            Self.insertFlat(&us, &ps, at: hp, for: hold)
                            holds.append(Hold(u0: from, u1: from + hold, row: i))
                        }
                        arrive = lastEnd
                    }
                }
                captions.append(Caption(row: i, pos: p, at: arrive, read: read, light: light))
                lastEnd = arrive + light
                lastPos = max(lastPos, p)
            }

            // Beats, read off the final knots.
            var beats = gaps.map { p in
                let u0 = Self.uLast(us, ps, Double(p - 1))
                return Beat(
                    u0: u0, u1: Self.uFirst(us, ps, Double(p)), seconds: ts[p - 1] - ts[p - 2],
                    pos: Double(p), shownAt: u0)
            }
            if let mark = resume?.stamp, beats.indices.contains(mark.index) {
                let b = beats[mark.index]
                beats[mark.index] = Beat(
                    u0: b.u0, u1: b.u1, seconds: b.seconds, pos: b.pos,
                    shownAt: resumedAt - mark.age * s)
            }

            // Each row arrives when its position is reached; a pick when its caption appears.
            var arrivals: [Double] = []
            var c = 0
            for (i, row) in rows.enumerated() {
                var a = Self.uFirst(us, ps, min(at[i], Double(count)))
                if row.isPick, c < captions.count, captions[c].row == i {
                    a = captions[c].at
                    c += 1
                }
                arrivals.append(max(a, arrivals.last ?? 0))
            }
            self.us = us
            self.ps = ps
            self.captions = captions
            self.holds = holds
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

        /// The caption up at `u`: whole for its read time, then fading over FADE, then gone until
        /// the next. The last caption never fades.
        public func caption(at u: Double) -> CaptionUp? {
            guard let i = captions.lastIndex(where: { $0.at <= u + 1e-9 }) else { return nil }
            let c = captions[i]
            let age = max(0, u - c.at) / speed
            let reading = age < c.read - 1e-12
            if reading || i == captions.count - 1 {
                return CaptionUp(row: c.row, index: i, age: age, opacity: 1, reading: reading)
            }
            let out = 1 - (age - c.read) / max(1e-6, numbers.fade)
            return out > 0
                ? CaptionUp(row: c.row, index: i, age: age, opacity: out, reading: false) : nil
        }

        /// The row whose squares are lit at `u`: a caption's, for its read time. Else -1.
        public func lit(at u: Double) -> Int {
            guard let c = caption(at: u), c.reading else { return -1 }
            return c.row
        }

        /// The stamp up at `u`, for STAMP wall seconds from its beat.
        public func stamp(at u: Double) -> StampUp? {
            guard let i = beats.lastIndex(where: { $0.shownAt <= u + 1e-9 }) else { return nil }
            let age = max(0, u - beats[i].shownAt) / speed
            return age < numbers.stamp ? StampUp(index: i, seconds: beats[i].seconds, age: age) : nil
        }

        /// A tap during play moves on: to the next caption's appearance, or the end.
        public func skipAhead(_ u: Double) -> Double {
            captions.first { $0.at > u + 1e-6 }?.at ?? total
        }

        /// Where the play stands at `u`, to go on from on another timeline.
        public func state(at u: Double) -> Resume {
            let up = self.caption(at: u)
            let caption = captions.lastIndex { $0.at <= u + 1e-9 }.map {
                Resume.Mark(
                    index: $0, age: max(0, u - captions[$0].at) / speed, gone: up?.index != $0)
            }
            let stamp = self.stamp(at: u).map { Resume.Mark(index: $0.index, age: $0.age) }
            return Resume(pos: pos(u), caption: caption, stamp: stamp)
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

        /// Hold the knots still at position `p` for `d` seconds, from the last second they stand
        /// there; everything after moves later. Returns where the hold starts.
        @discardableResult
        static func insertFlat(_ us: inout [Double], _ ps: inout [Double], at p: Double, for d: Double)
            -> Double
        {
            let from = uLast(us, ps, p)
            var lo = 0
            var hi = ps.count
            while lo < hi {
                let mid = (lo + hi) / 2
                if ps[mid] <= p + 1e-9 { lo = mid + 1 } else { hi = mid }
            }
            let j = lo - 1
            guard j >= 0 else { return from }
            for k in us.indices where k > j { us[k] += d }
            if abs(ps[j] - p) <= 1e-9 {
                us.insert(from + d, at: j + 1)
                ps.insert(p, at: j + 1)
            } else {
                us.insert(contentsOf: [from, from + d], at: j + 1)
                ps.insert(contentsOf: [p, p], at: j + 1)
            }
            return from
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
