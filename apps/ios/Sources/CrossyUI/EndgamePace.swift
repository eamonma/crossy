// Pacing by content (design/post-game/ENDGAME-SURFACE.md sections 2.2, 2.3 and 7), the web's
// reference rule ported to iOS. Pure: rows and a play log in, a schedule out. No view, no clock.
//
// Play has its own clock, in play seconds, and its length falls out of what is in the log:
//
//   a word row    passes in the dwell, its letters landing in typing order;
//   a pick        has a lead-in, the stretch of real time from where the server says it starts
//                 (`playFromSeconds`) to the pick itself. Inside it the board plays at the speed
//                 it happened, dead air run through, the whole capped at LEAD_CAP;
//   a pick row    arrives under the line, plays the last of its lead-in while it sits there, and
//                 stays until its sentence can be read;
//   a silence     is run through in QUIET_RUN, never waited out.
//
// The device decides no moment here. Where a lead-in starts is content and is sent; how long
// anything takes to show is this file.
//
// **The board and the log are one position.** The board is never read off the play clock. It is
// read off where the log is drawn (`boardAt`), by the same function a scrub uses, so however the
// log's path is smoothed the two move as one, and a word's last letter lands on the frame its
// row's centre reaches the line. The one stretch the log cannot show is a lead-in played under a
// row at rest: the row stays on the line and the board plays up to it.
//
// **What is lit belongs to the row under the line** (owner ruling, 2026-12-11). A pick's squares
// light when its row comes to rest on the line and go dark when it leaves. The lit set is
// `litCells` of the row at rest, in play as under a finger; the schedule holds no lighting.

import Foundation

/// The play's numbers (ENDGAME-SURFACE.md section 7). iOS's own, tuned in device review.
public struct EndgamePlayNumbers: Sendable, Equatable {
    /// The most a word row's approach takes, in play seconds.
    public var wordDwell: Double
    /// Play seconds shared by all word rows.
    public var routineBudget: Double
    /// The least a word row's approach takes.
    public var dwellMin: Double
    /// Words a second a sentence is read at.
    public var readRate: Double
    /// The shortest hold.
    public var minHold: Double
    /// A hold lasts at least this long after its lead-in has played.
    public var tail: Double
    /// The most live play one lead-in takes before it speeds up.
    public var leadCap: Double
    /// A gap inside a lead-in longer than this is run through.
    public var deadAir: Double
    /// The play time a silence or dead air takes.
    public var quietRun: Double
    /// A gap outside a lead-in that counts as a silence, in solve-clock seconds.
    public var quiet: Double
    /// The centred window a change of speed is averaged over.
    public var smooth: Double

    /// The web's reference values (section 7), the starting point.
    public static let web = EndgamePlayNumbers(
        wordDwell: 0.4, routineBudget: 30, dwellMin: 0.2, readRate: 3, minHold: 1.8, tail: 0.5,
        leadCap: 4, deadAir: 3, quietRun: 1, quiet: 120, smooth: 0.24)

    /// iOS. The phone's log is a narrow column read at arm's length, under a thumb that can
    /// always hold or skip, so the glide is a touch longer than the web's (a ProMotion screen
    /// shows every frame of it) and a hold lasts a beat longer, since a sentence wraps to three
    /// or four lines here. Everything else is the reference.
    public static let ios = EndgamePlayNumbers(
        wordDwell: 0.4, routineBudget: 30, dwellMin: 0.2, readRate: 2.8, minHold: 2.0,
        tail: 0.6, leadCap: 4, deadAir: 3, quietRun: 1, quiet: 120, smooth: 0.28)
}

/// The surface's own timings, in seconds (section 7, iOS's values).
public enum EndgameTiming {
    /// Travel to a stepped pick.
    public static let glide = 0.36
    /// A held step button repeats after the first, then at the second.
    public static let stepRepeat = (first: 0.4, then: 0.24)
    /// The word detail's replay: between keystrokes, the pause a long real gap earns, the real
    /// gap that earns it, and the beat before the first keystroke.
    public static let wordStep = 0.3
    public static let wordPause = 0.52
    public static let wordGapSeconds = 60.0
    public static let wordStart = 0.38
    /// A square that changes fades over this; under a finger it does not fade.
    public static let squareFade = 0.14
    /// The flash: the actor's colour over the square, fading out.
    public static let flash = 0.3
}

public enum EndgamePace {
    /// Where the line sits in the log, from the top. It never moves.
    public static let line = 0.6
    /// The run-up to the first row, in log points.
    public static let runUp = 44.0

    /// One stretch of play. `order` lands keystrokes evenly from position a to b; `real` plays
    /// solve-clock seconds a to b; `hold` stays at position a.
    public struct Phase: Sendable, Equatable {
        public enum Kind: Sendable { case order, real, hold }
        public let u0: Double
        public let u1: Double
        public let kind: Kind
        public let a: Double
        public let b: Double
    }

    public struct Leg: Sendable, Equatable {
        /// Play second the log leaves the previous row.
        public let start: Double
        /// Play second this row reaches the line.
        public let arrive: Double
        /// Play second the log leaves this row.
        public let depart: Double
        public let phases: [Phase]
    }

    public struct Schedule: Sendable, Equatable {
        public let legs: [Leg]
        /// Play seconds, start to finished board.
        public let total: Double
        /// The position once each row's moment has passed.
        public let at: [Double]
    }

    /// The words in a sentence: its runs of non-space characters. A script that sets no spaces
    /// needs its own rate, with translations.
    public static func wordsIn(_ caption: String) -> Int {
        caption.split(whereSeparator: { $0.isWhitespace }).count
    }

    public static func schedule(
        _ rows: [EndgameRow], _ log: EndgamePlayLog, _ numbers: EndgamePlayNumbers = .ios
    ) -> Schedule {
        let ts = log.events.map(\.atSeconds)
        // Routine rows share a budget: one dwell for the whole play, the budget over the count
        // of word rows, held between the minimum and the flat dwell.
        let wordRows = rows.filter(\.isWord).count
        let dwell = max(
            min(numbers.dwellMin, numbers.wordDwell),
            min(numbers.wordDwell, numbers.routineBudget / Double(max(1, wordRows))))

        // The solve-clock time the board has reached once each row's leg is over. A pick reaches
        // its moment, `atSeconds`, wherever its row sits in the log. A running maximum, because a
        // row can sit before a time the board has already reached.
        var reached: [Double] = []
        for (i, row) in rows.enumerated() {
            let own = row.rendered.map { max(row.t, $0.pick.atSeconds) } ?? row.t
            reached.append(max(own, i == 0 ? 0 : reached[i - 1]))
        }

        // Each pick's lead-in: [leadFrom[i], reached[i]]. The start is the server's; the clamp
        // only keeps the schedule well formed should lead-ins ever arrive overlapping.
        var leadFrom = [Double](repeating: .infinity, count: rows.count)
        var lastMoment = 0.0
        for (i, row) in rows.enumerated() {
            guard let p = row.rendered else { continue }
            let moment = reached[i]
            leadFrom[i] = min(moment, max(lastMoment, p.pick.playFromSeconds, 0))
            lastMoment = moment
        }
        /// The next pick at or after each row.
        var nextPick = [Int](repeating: -1, count: rows.count)
        var seen = -1
        for i in stride(from: rows.count - 1, through: 0, by: -1) {
            if rows[i].isPick { seen = i }
            nextPick[i] = seen
        }

        // The real stretches each row plays inside a lead-in, cut at keystrokes so dead air is
        // known.
        struct Piece {
            var r0: Double
            var r1: Double
            var plays: Double
            var live: Bool
        }
        var pieces = [[Piece]](repeating: [], count: rows.count)
        var leadLive: [Int: Double] = [:]
        for i in rows.indices {
            let prev = i == 0 ? 0 : reached[i - 1]
            let to = reached[i]
            let lead = nextPick[i]
            guard lead >= 0 else { continue }
            let from = max(prev, leadFrom[lead])
            guard from < to else { continue }
            var marks = [from]
            var k = log.landedBefore(from)
            while k < ts.count && ts[k] < to {
                if ts[k] > from { marks.append(ts[k]) }
                k += 1
            }
            marks.append(to)
            for m in 1..<marks.count {
                let r0 = marks[m - 1]
                let r1 = marks[m]
                let live = r1 - r0 <= numbers.deadAir
                pieces[i].append(
                    Piece(r0: r0, r1: r1, plays: live ? r1 - r0 : min(numbers.quietRun, r1 - r0), live: live))
                if live { leadLive[lead, default: 0] += r1 - r0 }
            }
        }
        // At the speed it happened up to the cap; past it a lead-in's live stretches speed up.
        for i in rows.indices {
            let live = leadLive[nextPick[i]] ?? 0
            let squeeze = live > numbers.leadCap ? numbers.leadCap / live : 1
            for p in pieces[i].indices where pieces[i][p].live { pieces[i][p].plays *= squeeze }
        }

        var legs: [Leg] = []
        var at: [Double] = []
        var u = 0.0
        var pos = 0.0
        for (i, row) in rows.enumerated() {
            let prevT = i == 0 ? 0 : reached[i - 1]
            let moment = reached[i]
            // A row's place in the log: where its moment falls, between keystrokes if need be (a
            // vote closes at no keystroke). Every keystroke at or before the moment has landed.
            let end = max(pos, log.toPosition(moment), Double(log.landedBy(moment)))
            let lead = pieces[i]
            let leadStart = lead.first?.r0 ?? moment
            let isPick = row.isPick
            var phases: [Phase] = []
            let start = u

            // The approach: keystrokes land in order, evenly. For a pick with no lead-in of its
            // own to play, whatever lands at its very moment waits for the row to arrive, so it
            // is seen landing under the sentence.
            let approachTo =
                !lead.isEmpty
                ? max(pos, log.toPosition(leadStart))
                : isPick ? max(pos, min(end, Double(log.landedBefore(moment)))) : end
            var marks = [prevT]
            let from = Int(pos.rounded(.up))
            let through = log.landedBy(leadStart)
            if from < through { marks.append(contentsOf: ts[from..<through]) }
            if lead.isEmpty { marks.append(moment) }
            var quiet = false
            for k in 1..<max(1, marks.count) where marks[k] - marks[k - 1] >= numbers.quiet {
                quiet = true
            }
            let moved = approachTo > pos + 1e-9 || leadStart > prevT + 1e-9
            let approach: Double =
                quiet
                ? max(dwell, numbers.quietRun)
                : (moved || lead.isEmpty)
                    ? dwell * (moved ? 1 : 0.6)
                    // A pick row its lead-in will play under still has to travel to the line.
                    : isPick ? dwell * 0.6 : 0
            if approach > 0 {
                phases.append(Phase(u0: u, u1: u + approach, kind: .order, a: pos, b: approachTo))
            }
            u += approach
            pos = approachTo

            func playLead() {
                for p in lead {
                    phases.append(Phase(u0: u, u1: u + p.plays, kind: .real, a: p.r0, b: p.r1))
                    u += p.plays
                }
            }
            // A row on the way to a pick travels through the lead-in. The pick row itself arrives
            // first and plays its last stretch while it sits under the line.
            if !isPick { playLead() }
            let arrive = u
            if let rendered = row.rendered {
                if !lead.isEmpty {
                    // The row sits for half the smoothing window first, so the log is at rest
                    // when the stretch starts.
                    let settle = numbers.smooth / 2
                    phases.append(Phase(u0: u, u1: u + settle, kind: .hold, a: pos, b: pos))
                    u += settle
                    playLead()
                }
                let stay = max(
                    u - arrive + numbers.tail, numbers.minHold,
                    Double(wordsIn(rendered.text)) / numbers.readRate)
                phases.append(Phase(u0: u, u1: arrive + stay, kind: .hold, a: end, b: end))
                u = arrive + stay
            }
            pos = end
            at.append(end)
            legs.append(Leg(start: start, arrive: arrive, depart: u, phases: phases))
        }
        return Schedule(legs: legs, total: u, at: at)
    }

    /// The position a leg has reached by play second `u`; `after` once it is over.
    static func posOn(_ leg: Leg, after: Double, _ log: EndgamePlayLog, _ u: Double) -> Double {
        for p in leg.phases {
            if u >= p.u1 { continue }
            let f = p.u1 > p.u0 ? max(0, (u - p.u0) / (p.u1 - p.u0)) : 1
            switch p.kind {
            case .order: return p.a + (p.b - p.a) * f
            case .real: return log.toPosition(p.a + (p.b - p.a) * f)
            case .hold: return p.a
            }
        }
        return after
    }

    /// The index of the leg in play at second `u`.
    static func legAt(_ s: Schedule, _ u: Double) -> Int {
        var lo = 0
        var hi = max(0, s.legs.count - 1)
        while lo < hi {
            let mid = (lo + hi) / 2
            if s.legs[mid].depart <= u { lo = mid + 1 } else { hi = mid }
        }
        return lo
    }

    /// The position on the schedule's own clock. Play never paints the board from this: the
    /// board is read off the drawn log (`drawn`). Kept for the tests that prove the difference.
    public static func sample(_ s: Schedule, _ log: EndgamePlayLog, _ u: Double) -> (row: Int, pos: Double) {
        let row = legAt(s, u)
        guard row < s.legs.count else { return (row, 0) }
        return (row, posOn(s.legs[row], after: s.at[row], log, u))
    }

    /// A point this close to a row's centre, in points, is on it. The log's path is an average
    /// of sums, so it can arrive a hair past a centre it is coming to rest on.
    static let onCentre = 1e-6

    /// Where a point on the log falls: the row it is on the way to, and how far along. At 1 the
    /// row's centre is on the line.
    public static func locate(_ centres: [Double], _ y: Double) -> (row: Int, f: Double) {
        var lo = 0
        var hi = max(0, centres.count - 1)
        while lo < hi {
            let mid = (lo + hi) / 2
            if centres[mid] < y - onCentre { lo = mid + 1 } else { hi = mid }
        }
        let centre = centres.isEmpty ? 0 : centres[lo]
        let from = lo == 0 ? centre - runUp : centres[lo - 1]
        let f = centre > from ? max(0, min(1, (y - from) / (centre - from))) : 1
        return (lo, f)
    }

    /// The position for a point on the log: the one answer play and a scrub share. Keystrokes
    /// land as a row approaches, in the order and at the pace its leg plays them, and a word's
    /// last letter lands as its centre reaches the line. With `snap`, a log within that many
    /// points of a row's centre is at rest on it and shows the row's moment whole.
    public static func boardAt(
        _ s: Schedule, _ log: EndgamePlayLog, _ centres: [Double], _ y: Double, snap: Double = 0
    ) -> Double {
        let (row, f) = locate(centres, y)
        guard row < s.legs.count else { return 0 }
        let leg = s.legs[row]
        if snap > 0 {
            if abs(centres[row] - y) <= snap { return s.at[row] }
            if row > 0 && abs(centres[row - 1] - y) <= snap { return s.at[row - 1] }
        }
        return posOn(leg, after: s.at[row], log, leg.start + f * (leg.arrive - leg.start))
    }

    /// The play second the log sits at, for play to start from: a row at rest starts from its
    /// arrival, a log between rows from that far along the next row's travel.
    public static func playSecondAt(
        _ s: Schedule, _ centres: [Double], _ y: Double, snap: Double = 1.5
    ) -> Double {
        var i = centres.firstIndex { $0 >= y - snap } ?? (centres.count - 1)
        i = max(0, i)
        guard i < s.legs.count else { return 0 }
        let leg = s.legs[i]
        let centre = centres[i]
        if abs(centre - y) <= snap { return leg.arrive }
        let from = i == 0 ? centre - runUp : centres[i - 1]
        let f = max(0, min(1, (y - from) / (centre - from)))
        return leg.start + f * (leg.arrive - leg.start)
    }

    /// The log's path through a play. The schedule's own path is straight lines with corners: a
    /// row's travel, then a stop. This is that path averaged over `window` seconds centred on the
    /// moment, so every change of speed is a glide and the log is never behind: at a steady
    /// speed it is exactly where the schedule puts it, and it eases into a stop half the window
    /// either side of the schedule's own.
    public struct Track: Sendable {
        let schedule: Schedule
        let us: [Double]
        let ys: [Double]
        let area: [Double]
        let h: Double

        public init(_ s: Schedule, centres: [Double], window: Double) {
            schedule = s
            var us = [0.0]
            var ys = [(centres.first ?? runUp) - runUp]
            for (i, leg) in s.legs.enumerated() {
                let c = i < centres.count ? centres[i] : ys[ys.count - 1]
                us.append(contentsOf: [leg.arrive, leg.depart])
                ys.append(contentsOf: [c, c])
            }
            var area = [0.0]
            for k in 1..<us.count {
                area.append(area[k - 1] + (us[k] - us[k - 1]) * (ys[k] + ys[k - 1]) / 2)
            }
            self.us = us
            self.ys = ys
            self.area = area
            h = max(1e-4, window / 2)
        }

        /// The path's integral from 0 to `u`; the path holds its ends beyond them.
        private func integral(_ u: Double) -> Double {
            let last = us.count - 1
            if u <= 0 { return ys[0] * u }
            if u >= us[last] { return area[last] + ys[last] * (u - us[last]) }
            var lo = 0
            var hi = last
            while lo < hi {
                let mid = (lo + hi) / 2
                if us[mid] <= u { lo = mid + 1 } else { hi = mid }
            }
            let k = lo - 1
            let du = u - us[k]
            let span = us[k + 1] - us[k]
            let slope = span > 0 ? (ys[k + 1] - ys[k]) / span : 0
            return area[k] + ys[k] * du + slope * du * du / 2
        }

        /// Where the line sits on the log at play second `u`, in log points.
        public func y(_ u: Double) -> Double {
            (integral(u + h) - integral(u - h)) / (2 * h)
        }

        /// The row the log is at rest on at `u`, or -1 while it moves.
        public func rest(_ u: Double) -> Int {
            let i = legAt(schedule, u)
            guard i < schedule.legs.count else { return -1 }
            let leg = schedule.legs[i]
            return u >= leg.arrive + h && u <= leg.depart - h ? i : -1
        }
    }

    /// The board for a play second, read off a place on the log. `y` is where the log is drawn;
    /// `rest` is the row at rest there, or -1; `corrected` says the log is not yet on its path.
    ///
    /// At rest the row's own leg says what the board shows: its moment, or the lead-in still
    /// playing up to it. In motion it is `boardAt`, the scrub's own answer.
    static func boardDrawn(
        _ s: Schedule, _ log: EndgamePlayLog, _ centres: [Double], u: Double, y: Double,
        rest: Int, corrected: Bool = false
    ) -> Double {
        if rest >= 0 && rest < s.legs.count {
            return posOn(s.legs[rest], after: s.at[rest], log, u)
        }
        let pos = boardAt(s, log, centres, y)
        if corrected { return pos }
        // A row that plays its lead-in while it rests has two boards at its centre: the one it
        // arrived with and the one it leaves with. The place alone cannot tell them apart in
        // the instant the log starts to leave, so the play second does: past the middle of its
        // stay, the board is never behind the row's moment.
        let k = legAt(s, u)
        guard k < s.legs.count else { return pos }
        let current = s.legs[k]
        return u >= (current.arrive + current.depart) / 2 ? max(pos, s.at[k]) : pos
    }

    /// One frame of play: where the log is drawn, the board for exactly that place, and the row
    /// at rest on the line or -1.
    public struct Drawn: Sendable, Equatable {
        public let y: Double
        public let pos: Double
        public let rest: Int
    }

    /// One position for a play second: where the log is drawn, and the board for exactly that
    /// place. `offset` is a correction to the log (it sat somewhere else when play began); the
    /// board follows the log as drawn, correction and all.
    public static func drawn(
        _ s: Schedule, _ log: EndgamePlayLog, _ track: Track, _ centres: [Double], u: Double,
        offset: Double = 0
    ) -> Drawn {
        let y = track.y(u) + offset
        let rest = offset == 0 ? track.rest(u) : -1
        return Drawn(
            y: y,
            pos: boardDrawn(s, log, centres, u: u, y: y, rest: rest, corrected: offset != 0),
            rest: rest)
    }

    /// The squares lit on the board: a pure function of the row at rest under the line. A pick
    /// lights its squares, a word row lights its words, and the end row and a log in motion light
    /// nothing (pass nil while no row is at rest).
    public static func litCells(_ row: EndgameRow?) -> [Int] {
        switch row {
        case .pick(_, let p)?: return p.pick.cells
        case .word(_, _, let words)?: return words.flatMap(\.cells)
        case .end?, nil: return []
        }
    }

    /// The row nearest a point on the log: the row in full ink at rest or under a finger.
    public static func rowNearest(_ centres: [Double], _ y: Double) -> Int {
        var best = 0
        for i in centres.indices.dropFirst() where abs(centres[i] - y) < abs(centres[best] - y) {
            best = i
        }
        return best
    }

    /// The last row whose centre the line has reached, or -1: the row in full ink during play,
    /// so a row turns to full ink on the frame its last letter lands.
    public static func rowCrossed(_ centres: [Double], _ y: Double) -> Int {
        var best = -1
        for i in centres.indices {
            guard centres[i] <= y + 1e-6 else { break }
            best = i
        }
        return best
    }

    /// A tap on the board during play moves on (ENDGAME-SURFACE.md section 2.4): it ends the hold
    /// under the line, or between holds jumps to the next pick's arrival. With no pick ahead it
    /// goes to the end. Returns the play second to continue from.
    public static func skipAhead(_ s: Schedule, _ rows: [EndgameRow], _ u: Double) -> Double {
        let i = legAt(s, u)
        guard i < s.legs.count else { return s.total }
        if rows[i].isPick && u >= s.legs[i].arrive { return s.legs[i].depart }
        for k in i..<rows.count where rows[k].isPick && s.legs[k].arrive > u {
            return s.legs[k].arrive
        }
        return s.total
    }

    /// The row a step lands on. The steps are the pick rows and the end row, and they form a
    /// ring: from the end row, forward is the first pick and back is the last; past the last pick
    /// is the end row.
    public static func stepRow(_ rows: [EndgameRow], from: Int, direction: Int) -> Int {
        let stops = rows.indices.filter { !rows[$0].isWord }
        guard let first = stops.first, let last = stops.last else {
            return max(0, rows.count - 1)
        }
        if direction > 0 { return stops.first { $0 > from } ?? first }
        return stops.last { $0 < from } ?? last
    }
}
