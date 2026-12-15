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
//   two at once   a caption due while one other is read appears beside it, on time: both rows
//                 lit, the board keeping pace (owner ruling 2026-12-13). The page's caption room
//                 is two fixed halves; each caption keeps the half it appeared in (`slots`).
//   a collision   a third caption, due while two are read, waits for the older of the two. The
//                 keystrokes between it and the newer slow first, slow to quick, none past
//                 OPEN_STEP; what is left holds the board on the keystroke before its own (or,
//                 sharing the last one's keystroke, just after it), at most HOLD_CAP; past that
//                 the older read is cut short by the rest. The only automatic stop.
//   the end       the last RIT_KEYS keystrokes slow to RIT_STEP, a ritardando. The finished
//                 board then holds, lit under the finish, until the captions up have been read
//                 and one beside the finish has faded (at least END_MIN wall seconds), and play
//                 ends.
//
// **Two clocks.** Play seconds move the board, the beats and the row glides; speed scales them.
// Reading is in wall seconds and does not scale. A timeline is built for one speed, so a read
// time is stored in its play seconds as `read × speed`, and a change of speed builds the play
// again (which moves collisions) and goes on from the same position: `state(at:)` says where the
// play stands, and a timeline built with that `Resume` carries on from it with both captions and
// the stamp keeping their age in wall seconds and their halves, so a read is never cut short or
// started over, and a hold under way keeps what is left of HOLD_CAP.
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
    /// OPEN_STEP: the slowest a keystroke plays while a third caption waits for a read, in play
    /// seconds. Named for the opening, where the rule began.
    public var openStep: Double
    /// RIT_KEYS: the keystrokes the ending's ritardando slows.
    public var ritKeys: Int
    /// RIT_STEP: the last keystroke's step, at the ritardando's end, in play seconds.
    public var ritStep: Double
    /// END_MIN: the least the finished board holds once the last keystroke lands, in wall seconds.
    public var endMin: Double
    /// HOLD_CAP: the most a collision holds the board once the keystrokes before it have slowed,
    /// in wall seconds. Past it the older read is cut short.
    public var holdCap: Double

    public init(
        keyRate: Double, floor: Double, ceil: Double, start: Double, gap: Double, beat: Double,
        beatShare: Double, rowGlide: Double, readRate: Double, lightMin: Double, arrive: Double,
        fade: Double, stamp: Double, press: Double, openStep: Double = 0.75, ritKeys: Int = 6,
        ritStep: Double = 0.5, endMin: Double = 1, holdCap: Double = 0.5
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
        self.openStep = openStep
        self.ritKeys = ritKeys
        self.ritStep = ritStep
        self.endMin = endMin
        self.holdCap = holdCap
    }

    /// The prototype's defaults, which the owner approved on the phone (section 9).
    public static let ios = EndgameClockNumbers(
        keyRate: 8, floor: 12, ceil: 75, start: 0.3, gap: 45, beat: 0.4, beatShare: 0.1,
        rowGlide: 0.18, readRate: 2.8, lightMin: 2, arrive: 0.22, fade: 0.3, stamp: 1.2,
        press: 0.12, openStep: 0.75, ritKeys: 6, ritStep: 0.5, endMin: 1, holdCap: 0.5)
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

    /// A caption due before a read it must wait for is over, and how the play met it: shown
    /// beside the one being read, or (a third) the keystrokes before it slowed, the board held
    /// and the older read cut short. In play seconds.
    public struct Collision: Sendable, Equatable {
        /// The caption that came too soon.
        public let row: Int
        /// What it would have waited, held flat: `slowed + held + cut`, or the overlap when paired.
        public let wanted: Double
        public let slowed: Double
        public let held: Double
        public let cut: Double
        /// Shown beside the caption being read, with no wait.
        public let paired: Bool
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
        /// Its half of the caption room (`Timeline.slots`), 0 on top, for its whole life.
        public var slot: Int = 0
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
            /// A caption's half of the caption room, kept.
            public var slot = 0
        }

        /// The board's position.
        public let pos: Double
        /// The last caption to have appeared, and how long it has been read.
        public let caption: Mark?
        /// The stamp up, and how long it has shown.
        public let stamp: Mark?
        /// The caption before `caption`, beside it or gone.
        public var partner: Mark? = nil
        /// Wall seconds the board has stood still for the caption still to come: what it has had
        /// of HOLD_CAP.
        public var held: Double = 0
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
        /// Every caption due before a read it must wait for was over, in log order, and how the
        /// play met it.
        public let collisions: [Collision]
        /// Each caption's half of the caption room for its whole life: the top, unless the one
        /// before it is still up as it appears, then the other.
        public let slots: [Int]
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

        let us: [Double]
        let ps: [Double]
        /// Built from a `Resume` while a caption waited: its row and the wall seconds it had held.
        let carried: (row: Int, held: Double)?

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
                    var rise = p == 1 ? n.start : isGap.contains(p) ? max(step, beat) : step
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

            // Captions in log order, up to two at once. One due while another is read appears
            // beside it, on time. A third waits for the older of the two: the keystrokes between
            // it and the newer slow first, then the board holds on the keystroke before its own
            // (or, on the last one's keystroke, just after it), at most HOLD_CAP; past that the
            // older read is cut short by the rest.
            var captions: [Caption] = []
            var holds: [Hold] = []
            var collisions: [Collision] = []
            // Each caption's read end, in play seconds.
            var ends: [Double] = []
            var lastPos = -Double.infinity
            var resumedAt = 0.0
            // Wall seconds a hold under way had held when the play was resumed: it keeps only
            // what is left of HOLD_CAP.
            var heldBefore = 0.0
            var carried: (row: Int, held: Double)?
            if let r = resume, r.caption == nil {
                resumedAt = Self.uFirst(us, ps, r.pos)
                lastPos = r.pos
            }
            var index = 0
            for (i, row) in rows.enumerated() {
                // A pick this build cannot say has no caption: its row arrives with its position
                // and lights its squares at rest, and it never takes the caption room or holds the
                // board.
                guard let pick = row.rendered, pick.says else { continue }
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
                    ends.append(shown + light)
                    // The caption before it keeps its age too, beside it or gone.
                    if let m = r.partner, m.index == index - 1, index > 0 {
                        let c = captions[index - 1]
                        let age = m.gone ? max(m.age, c.read + n.fade + 1e-6) : m.age
                        let before = resumedAt - age * s
                        captions[index - 1] = Caption(
                            row: c.row, pos: c.pos, at: before, read: c.read, light: c.light)
                        ends[index - 1] = before + c.light
                    }
                    heldBefore = r.held
                    lastPos = max(p, r.pos)
                    continue
                }
                var arrive = Self.uFirst(us, ps, p)
                // The read this caption waits for: the older of the two before it.
                let due = ends.count >= 2 ? ends[ends.count - 2] : -.infinity
                if heldBefore > 0 { carried = (i, heldBefore) }
                if arrive < due - 1e-9 {
                    let hp = max(lastPos, p - 1)
                    let cap = max(0, n.holdCap - heldBefore) * s
                    var wanted = 0.0
                    var slowed = 0.0
                    var held = 0.0
                    var cut = 0.0
                    if hp < p - 1e-9 {
                        var hold = due - arrive
                        wanted = hold
                        // The board reads under way: the keystrokes since the newer caption take
                        // the wait first, slow to quick, none past OPEN_STEP.
                        if let newer = captions.last {
                            slowed = Self.stretch(
                                &us, &ps, origin: newer.pos, after: lastPos, through: p,
                                by: hold, most: n.openStep)
                            hold -= slowed
                        }
                        if hold > cap {
                            cut = hold - cap
                            hold = cap
                        }
                        if hold > 1e-9 {
                            let from = Self.insertFlat(&us, &ps, at: hp, for: hold)
                            holds.append(Hold(u0: from, u1: from + hold, row: i))
                            held = hold
                        }
                        arrive = Self.uFirst(us, ps, p)
                    } else {
                        let from = Self.uLast(us, ps, hp)
                        var hold = due - from
                        wanted = max(0, hold)
                        if hold > cap {
                            cut = hold - cap
                            hold = cap
                        }
                        if hold > 1e-9 {
                            Self.insertFlat(&us, &ps, at: hp, for: hold)
                            holds.append(Hold(u0: from, u1: from + hold, row: i))
                            held = hold
                        }
                        arrive = due - cut
                    }
                    collisions.append(
                        Collision(
                            row: i, wanted: wanted, slowed: slowed, held: held, cut: cut,
                            paired: false))
                } else if let last = ends.last, arrive < last - 1e-9 {
                    // Beside the one being read, on time.
                    collisions.append(
                        Collision(
                            row: i, wanted: last - arrive, slowed: 0, held: 0, cut: 0, paired: true))
                }
                heldBefore = 0
                captions.append(Caption(row: i, pos: p, at: arrive, read: read, light: light))
                ends.append(arrive + light)
                lastPos = max(lastPos, p)
            }

            // Each caption's half for its whole life: the top, unless the one before it is still
            // up as it appears, then the other. A play built again keeps the halves it had.
            var kept: [Int: Int] = [:]
            if let r = resume, let m = r.caption {
                kept[m.index] = m.slot
                if let pm = r.partner { kept[pm.index] = pm.slot }
            }
            var slots: [Int] = []
            for (i, c) in captions.enumerated() {
                if let k = kept[i] {
                    slots.append(k)
                    continue
                }
                guard i > 0 else {
                    slots.append(0)
                    continue
                }
                let before = captions[i - 1]
                let up = c.at < before.at + before.light + n.fade * s - 1e-9
                slots.append(up ? 1 - slots[i - 1] : 0)
            }

            // The end: the finished board holds, its last words lit under the finish, until the
            // captions up have been read and one beside the finish has faded, and never less than
            // END_MIN. A play built again on the finished board keeps only what is left.
            let landedAt = us.last ?? 0
            let onFinish = resume.map { $0.pos >= Double(count) - 1e-9 } ?? false
            var readBy = ends.last ?? -.infinity
            if ends.count >= 2 { readBy = max(readBy, ends[ends.count - 2] + n.fade * s) }
            let endHold = max(readBy - landedAt, onFinish ? 0 : n.endMin * s)
            if count > 0, endHold > 1e-9 {
                us.append(landedAt + endHold)
                ps.append(Double(count))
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
            self.collisions = collisions
            self.slots = slots
            self.carried = carried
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
            return up(i, at: u, last: i == captions.count - 1)
        }

        /// The caption up beside the newest at `u`: the one before it, while it is read or fading
        /// out. Nil when the newest is alone.
        public func partner(at u: Double) -> CaptionUp? {
            guard let i = captions.lastIndex(where: { $0.at <= u + 1e-9 }), i > 0 else { return nil }
            return up(i - 1, at: u, last: false)
        }

        /// Caption `i` at `u`: whole for its read time, then fading over FADE, then gone. The last
        /// caption never fades.
        private func up(_ i: Int, at u: Double, last: Bool) -> CaptionUp? {
            let c = captions[i]
            let age = max(0, u - c.at) / speed
            let reading = age < c.read - 1e-12
            if reading || last {
                return CaptionUp(
                    row: c.row, index: i, age: age, opacity: 1, reading: reading, slot: slots[i])
            }
            let out = 1 - (age - c.read) / max(1e-6, numbers.fade)
            return out > 0
                ? CaptionUp(
                    row: c.row, index: i, age: age, opacity: out, reading: false, slot: slots[i])
                : nil
        }

        /// The row whose squares are lit at `u`: the newest caption's, for its read time. Else -1.
        public func lit(at u: Double) -> Int {
            guard let c = caption(at: u), c.reading else { return -1 }
            return c.row
        }

        /// Every row whose squares are lit at `u`: the newest caption's and its partner's, each
        /// for its read time, the older first.
        public func litRows(at u: Double) -> [Int] {
            let newest = lit(at: u)
            var out = newest >= 0 ? [newest] : []
            if let p = partner(at: u), p.reading, p.row != newest { out.insert(p.row, at: 0) }
            return out
        }

        /// The stamp up at `u`, for STAMP wall seconds from its beat.
        public func stamp(at u: Double) -> StampUp? {
            guard let i = beats.lastIndex(where: { $0.shownAt <= u + 1e-9 }) else { return nil }
            let age = max(0, u - beats[i].shownAt) / speed
            return age < numbers.stamp ? StampUp(index: i, seconds: beats[i].seconds, age: age) : nil
        }

        /// Where the play stands at `u`, to go on from on another timeline.
        public func state(at u: Double) -> Resume {
            let up = self.caption(at: u)
            let beside = self.partner(at: u)
            let last = captions.lastIndex { $0.at <= u + 1e-9 }
            func mark(_ i: Int, gone: Bool) -> Resume.Mark {
                Resume.Mark(
                    index: i, age: max(0, u - captions[i].at) / speed, gone: gone, slot: slots[i])
            }
            let caption = last.map { mark($0, gone: up?.index != $0) }
            let partner = last.flatMap { $0 > 0 ? mark($0 - 1, gone: beside == nil) : nil }
            let stamp = self.stamp(at: u).map { Resume.Mark(index: $0.index, age: $0.age) }
            // What the caption still to come has had of HOLD_CAP: its hold, under way or over,
            // and what it had held on the play this one was built from.
            var held = 0.0
            let next = (last ?? -1) + 1
            if captions.indices.contains(next) {
                let row = captions[next].row
                if let h = holds.first(where: { $0.row == row && $0.u0 <= u + 1e-12 }) {
                    held += (min(u, h.u1) - h.u0) / speed
                }
                if let c = carried, c.row == row { held += c.held }
            }
            return Resume(
                pos: pos(u), caption: caption, stamp: stamp, partner: partner, held: held)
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

        /// Slow the keystrokes a waiting caption reads over: those landing past position `origin`
        /// (the newer caption up), through position `through`, by up to `d` seconds in all. Each
        /// keystroke k has a weight that falls from the first to the last, `through - k + 1`, so
        /// the play goes slow to quick, and takes `min(room, level × weight)` more, its room what
        /// keeps it under `most`. A play built again past `origin` (`after`) slows only what is
        /// still to come, the keystroke in flight in proportion, and with the same weights lands
        /// on the same level: it goes on exactly as the play would. Returns the seconds added.
        static func stretch(
            _ us: inout [Double], _ ps: inout [Double], origin: Double, after: Double,
            through: Double, by d: Double, most: Double
        ) -> Double {
            let first = Int((origin - 1e-9).rounded(.up)) + 1
            let last = Int((through + 1e-9).rounded(.down))
            guard first <= last, d > 1e-12 else { return 0 }
            // The keystroke in flight is cut where the play stands, so only its rest grows.
            if let j = ps.firstIndex(where: { $0 > after + 1e-9 }), j > 0, ps[j - 1] < after - 1e-9,
                ps[j] - ps[j - 1] > 0
            {
                let f = (after - ps[j - 1]) / (ps[j] - ps[j - 1])
                us.insert(us[j - 1] + (us[j] - us[j - 1]) * f, at: j)
                ps.insert(after, at: j)
            }
            // Each piece: the knot that ends it, its weight and its room.
            var pieces: [(knot: Int, weight: Double, room: Double)] = []
            for k in first...last {
                let end = Double(k)
                guard end > after + 1e-9,
                    let j = ps.firstIndex(where: { abs($0 - end) <= 1e-9 }), j > 0
                else { continue }
                let share = min(1, (end - max(after, end - 1)))
                let rise = (us[j] - us[j - 1]) / max(1e-12, share)
                pieces.append(
                    (j, share * Double(last - k + 1), share * max(0, most - rise)))
            }
            guard !pieces.isEmpty else { return 0 }
            // The level, found by halving: the seconds `min(room, level × weight)` adds up to.
            func added(_ level: Double) -> Double {
                pieces.reduce(0) { $0 + min($1.room, level * $1.weight) }
            }
            let full = pieces.reduce(0) { $0 + $1.room }
            var extra: [Double]
            if d >= full - 1e-12 {
                extra = pieces.map(\.room)
            } else {
                var lo = 0.0
                var hi = 1.0
                while added(hi) < d { hi *= 2 }
                for _ in 0..<80 {
                    let mid = (lo + hi) / 2
                    if added(mid) < d { lo = mid } else { hi = mid }
                }
                extra = pieces.map { min($0.room, hi * $0.weight) }
            }
            var shift = 0.0
            var next = 0
            for j in us.indices {
                while next < pieces.count, j == pieces[next].knot {
                    shift += extra[next]
                    next += 1
                }
                us[j] += shift
            }
            return extra.reduce(0, +)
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
