import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The play's clock, Metronome (ENDGAME-SURFACE.md sections 2.3, 2.5 and 2.6, numbers in section
// 7): one keystroke rate a play held between a floor and a ceiling, a long gap as one stamped
// beat, moments that stand in wall seconds one at a time and never stop the board, rows that
// arrive in a glide, and a change of speed that goes on from the same position without cutting a
// moment short. The honest rewind, the end zone and the standing times are
// EndgameReplayRulesTests. Synthetic rooms and the endgame fixtures only.

final class EndgameClockTests: XCTestCase {
    static let n = EndgameClockNumbers.ios
    static let rooms = ["four", "seven", "big", "solo", "sittings"]

    // MARK: - Builds

    struct Built {
        let key: String
        let log: EndgamePlayLog
        let rows: [EndgameRow]
        let centres: [Double]
    }

    /// A fixture room as the surface builds it, its log laid out like the phone's: word rows 48 pt
    /// tall, sentences 104.
    static func room(_ key: String) -> Built {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let picks = EndgameSentences.renderAll(fixture.picks) { names[$0] }
        let rows = EndgameRows.rows(
            log: log, finished: fixture.keystrokes.rows, picks: picks,
            words: EndgameRows.index(fixture.words))
        var centres: [Double] = []
        var top = 300.0
        for row in rows {
            let height = row.isPick ? 104.0 : 48.0
            centres.append(top + height / 2)
            top += height
        }
        return Built(key: key, log: log, rows: rows, centres: centres)
    }

    /// A fixture room as iOS tells it (`EndgameRows.told`): every pick one row, the finish
    /// taking in the words it names. The rows a phone plays.
    static func told(_ key: String) -> Built {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let rows = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: fixture.picks, words: fixture.words
        ) { names[$0] }
        return Built(
            key: key, log: log, rows: rows, centres: rows.indices.map { 22.0 + 44.0 * Double($0) })
    }

    /// The pacing shapes (ENDGAME-SURFACE.md section 7, iOS): a typical room, made from the real
    /// games' timing aggregates; a short mini; a long room over sittings; a slow start.
    static let shapes = ["typical", "solo", "sittings", "slowstart"]

    /// A synthetic solve of `count` keystrokes, `spacing` solve seconds apart, with `gapSeconds`
    /// more after every `gapEvery`th; a word row every five keystrokes, an opening at the first
    /// keystroke, a finish at the last, and a pick at each of `picksAt` (a keystroke index).
    static func synthetic(
        _ count: Int, spacing: Double, gapEvery: Int = 0, gapSeconds: Double = 0,
        picksAt: [Int] = [], text: String = "Ana and Bo placed twelve squares in a run of a minute."
    ) -> Built {
        var events: [EndgameKeystroke] = []
        var t = 2.0
        for k in 0..<count {
            if k > 0 { t += spacing }
            if gapEvery > 0, k > 0, k % gapEvery == 0 { t += gapSeconds }
            events.append(
                EndgameKeystroke(
                    cell: k, userId: k % 3 == 0 ? "a" : "b", value: "A", atSeconds: t,
                    correct: true, first: true))
        }
        var words: [EndgameClue: EndgameWord] = [:]
        var finished: [EndgameFinishedRow] = []
        for w in stride(from: 4, to: count, by: 5) {
            let clue = EndgameClue(number: w / 5 + 1, direction: .across)
            words[clue] = EndgameWord(clue: clue, cells: Array((w - 4)...w))
            finished.append(EndgameFinishedRow(event: w, clues: [clue]))
        }
        let log = EndgamePlayLog(
            EndgameKeystrokes(durationSeconds: t, events: events, rows: finished))
        func pick(_ slot: String, _ k: Int, _ text: String) -> RenderedPick {
            let at = events[k].atSeconds
            return RenderedPick(
                pick: EndgamePick(
                    slot: slot, kind: slot, atSeconds: at, playFromSeconds: max(0, at - 20),
                    cells: [events[k].cell], sentences: []),
                parts: [], text: text, clues: [])
        }
        var picks = [pick("opening", 0, "Ana put the first letter in at the top left corner.")]
        for k in picksAt { picks.append(pick("run", k, text)) }
        picks.append(pick("finish", count - 1, "Bo finished it with the last square."))
        let rows = EndgameRows.rows(log: log, finished: finished, picks: picks, words: words)
        return Built(
            key: "synthetic \(count)", log: log, rows: rows,
            centres: rows.indices.map { 22.0 + 44.0 * Double($0) })
    }

    static func timeline(_ b: Built, speed: Double = 1, _ n: EndgameClockNumbers = n)
        -> EndgameClock.Timeline
    {
        EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: n, speed: speed)
    }

    /// The play second each keystroke lands: the first second its position is reached.
    static func lands(_ tl: EndgameClock.Timeline, _ count: Int) -> [Double] {
        (1...count).map { tl.uFirst(Double($0)) }
    }

    static func runs(_ b: Built, _ tl: EndgameClock.Timeline) -> [EndgameClock.Caption] {
        tl.captions.filter { b.rows[$0.row].rendered?.pick.slot == "run" }
    }

    // MARK: - The numbers

    func test_numbers_areTheSpecsSectionSeven() {
        let n = Self.n
        XCTAssertEqual(n.keyRate, 8)
        XCTAssertEqual(n.floor, 12)
        XCTAssertEqual(n.ceil, 75)
        XCTAssertEqual(n.start, 0.3)
        XCTAssertEqual(n.gap, 45)
        XCTAssertEqual(n.beat, 0.4)
        XCTAssertEqual(n.beatShare, 0.1)
        XCTAssertEqual(n.rowGlide, 0.18)
        XCTAssertEqual(n.arrive, 0.22)
        XCTAssertEqual(n.fade, 0.3)
        XCTAssertEqual(n.stamp, 1.2)
        XCTAssertEqual(n.press, 0.12)
        XCTAssertEqual(n.ritKeys, 6)
        XCTAssertEqual(n.ritStep, 0.5)
        XCTAssertEqual(n.readLead, 0.5)
        XCTAssertEqual(n.readRate, 2.8)
        XCTAssertEqual(n.standMin, 1.6)
        XCTAssertEqual(n.standMax, 4.5)
        XCTAssertEqual(n.resolve, 1.2)
        XCTAssertEqual(n.waitMost, 1)
        XCTAssertEqual(n.quietBeat, 1.8)
        XCTAssertEqual(n.zoneKeys, 12)
        XCTAssertEqual(n.zone, 4)
        XCTAssertEqual(n.endHold, 2.5)
    }

    // MARK: - The opening (owner ruling 2026-12-13: one row, the first keystroke)

    /// The opening is one caption, landing with the first keystroke START after play is pressed.
    func test_opening_isOneCaption_landingWithTheFirstKeystroke() {
        for key in Self.shapes + Self.rooms {
            let b = Self.told(key)
            let tl = Self.timeline(b)
            let first = tl.captions[0]
            XCTAssertEqual(b.rows[first.row].rendered?.pick.slot, "opening", key)
            XCTAssertEqual(first.pos, 1, "\(key): the opening lands with the first keystroke")
            XCTAssertEqual(first.at, Self.n.start, accuracy: 1e-9, key)
            XCTAssertEqual(
                tl.captions.filter { b.rows[$0.row].rendered?.pick.slot == "opening" }.count, 1, key)
        }
    }

    /// The opening reads under a moving board: a moment due while it is read waits for it, a
    /// little, and the board keeps pace (device review 2026-12-13: "the start was extremely
    /// slow").
    func test_opening_aMomentDueWhileItIsReadWaitsForIt_theBoardKeepsPace() {
        let b = Self.synthetic(
            372, spacing: 3, picksAt: [30],
            text: "Ana and Bo placed twelve squares in a run of a minute and then stopped.")
        let tl = Self.timeline(b)
        let first = tl.captions[0]
        let run = Self.runs(b, tl)[0]
        XCTAssertEqual(run.pos, 31)
        // The opening's eleven words stand 4.43 s; the run is due 3.75 s in and waits for them.
        XCTAssertEqual(first.read, 0.5 + 11 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(run.at, first.at + first.read, accuracy: 1e-9)
        XCTAssertEqual(first.at + first.light, run.at, accuracy: 1e-9, "read whole, then it gives way")
        XCTAssertEqual(tl.caption(at: run.at + 0.01)?.row, run.row)
        let lands = Self.lands(tl, 40)
        for k in 1..<40 { XCTAssertEqual(lands[k] - lands[k - 1], tl.step, accuracy: 1e-9) }
    }

    // MARK: - The end (device review, 2026-12-13: "the ending was extremely abrupt")

    /// A ritardando: the last RIT_KEYS keystrokes slow, each a little more, until the last lands
    /// RIT_STEP after the one before, so the final squares land with weight.
    func test_end_aRitardando_theLastKeystrokesSlowToRitStep() {
        let b = Self.synthetic(372, spacing: 3)
        let tl = Self.timeline(b)
        let lands = Self.lands(tl, 372)
        let rises = zip(lands.dropFirst(), lands).map { $0 - $1 }
        let k = Self.n.ritKeys
        for rise in rises.dropLast(k) { XCTAssertEqual(rise, tl.step, accuracy: 1e-9) }
        let tail = Array(rises.suffix(k))
        for i in 1..<k { XCTAssertGreaterThan(tail[i], tail[i - 1], "ritardando keystroke \(i)") }
        XCTAssertGreaterThan(tail[0], tl.step)
        XCTAssertEqual(tail[k - 1], Self.n.ritStep, accuracy: 1e-9)
        // A long room's step is short, and its ending slows from it the same way.
        let long = Self.timeline(Self.synthetic(1871, spacing: 5))
        let l = Self.lands(long, 1871)
        XCTAssertEqual(l[1870] - l[1869], Self.n.ritStep, accuracy: 1e-9)
        XCTAssertEqual(l[1863] - l[1862], long.step, accuracy: 1e-9)
    }

    /// With no finish to tell as the last keystroke lands, the finished board still holds END_HOLD
    /// wall seconds.
    func test_end_withNoFinishToTell_theFinishedBoardStillHoldsEndHold() {
        let b = Self.synthetic(372, spacing: 3)
        let rows = b.rows.filter { $0.rendered?.pick.slot != "finish" }
        let tl = EndgameClock.Timeline(rows: rows, log: b.log, numbers: Self.n, speed: 1)
        XCTAssertEqual(tl.total, tl.landed + Self.n.endHold, accuracy: 1e-9)
        let fast = EndgameClock.Timeline(rows: rows, log: b.log, numbers: Self.n, speed: 2)
        XCTAssertEqual(fast.wall(fast.total - fast.landed), Self.n.endHold, accuracy: 1e-9, "in wall seconds")
    }

    /// The four shapes: the first letter, the end zone the finish has alone, the last letter's
    /// landing and the finished board's hold.
    func test_shapes_theBoardKeepsPace_andTheEndLands() {
        for key in Self.shapes {
            let b = Self.told(key)
            let tl = Self.timeline(b)
            XCTAssertEqual(tl.uFirst(1), Self.n.start, accuracy: 1e-9, key)
            // Past the end zone the finish is alone.
            for u in stride(from: tl.endZone, to: tl.total, by: 0.05) {
                if let c = tl.caption(at: u) {
                    XCTAssertEqual(b.rows[c.row].rendered?.pick.slot, "finish", "\(key) at \(u)")
                }
            }
            // The last letter lands at RIT_STEP, or the play's own slower step.
            let n = Double(b.log.count)
            XCTAssertEqual(
                tl.uFirst(n) - tl.uFirst(n - 1), max(Self.n.ritStep, tl.step), accuracy: 1e-9, key)
            XCTAssertEqual(tl.wall(tl.total - tl.landed), Self.n.endHold, accuracy: 1e-9, key)
        }
    }

    // MARK: - One rate

    func test_rate_everyKeystrokeTakesTheSameStep_atTheTargetRate_theFirstAfterStart() {
        // 372 keystrokes 3 s apart: no gap earns a beat, and 372 / 8 sits between the bounds.
        let b = Self.synthetic(372, spacing: 3)
        let tl = Self.timeline(b)
        let lands = Self.lands(tl, 372)
        XCTAssertEqual(lands[0], Self.n.start, accuracy: 1e-9)
        XCTAssertEqual(tl.keyPlay, 372.0 / 8, accuracy: 1e-9)
        XCTAssertEqual(tl.step, 1.0 / 8, accuracy: 1e-9)
        XCTAssertTrue(tl.beats.isEmpty)
        // All but the ritardando's last few (test_end_aRitardando_theLastKeystrokesSlowToRitStep).
        for k in 1..<(lands.count - Self.n.ritKeys) {
            XCTAssertEqual(lands[k] - lands[k - 1], 1.0 / 8, accuracy: 1e-9, "keystroke \(k + 1)")
        }
    }

    func test_rate_aShortSolveIsHeldToTheFloor_aLongOneToTheCeiling() {
        // The spec's arithmetic: 41 keystrokes play in 12 s, 1,871 reach the ceiling at 75 s.
        let short = Self.timeline(Self.synthetic(41, spacing: 1))
        XCTAssertEqual(short.keyPlay, 12, accuracy: 1e-9)
        XCTAssertEqual(short.step, 12.0 / 41, accuracy: 1e-9)
        let s = Self.lands(short, 41)
        XCTAssertEqual(s[1] - s[0], 12.0 / 41, accuracy: 1e-9)

        let long = Self.timeline(Self.synthetic(1871, spacing: 5))
        XCTAssertEqual(long.keyPlay, 75, accuracy: 1e-9)
        let l = Self.lands(long, 1871)
        XCTAssertEqual(l[100] - l[99], 75.0 / 1871, accuracy: 1e-9)

        // Exactly at the bounds the target rate stands.
        XCTAssertEqual(Self.timeline(Self.synthetic(96, spacing: 1)).step, 1.0 / 8, accuracy: 1e-9)
        XCTAssertEqual(Self.timeline(Self.synthetic(600, spacing: 1)).step, 1.0 / 8, accuracy: 1e-9)
    }

    // MARK: - Beats and stamps

    func test_beats_aGapOfGapOrMoreIsOneBeat_stampedWithItsLength() {
        // 50 s more after every 100th keystroke: three gaps of 53 s in 372 keystrokes.
        let b = Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 50)
        let tl = Self.timeline(b)
        XCTAssertEqual(tl.beats.count, 3)
        let lands = Self.lands(tl, 372)
        for beat in tl.beats {
            let k = Int(beat.pos)
            XCTAssertEqual(lands[k - 1] - lands[k - 2], Self.n.beat, accuracy: 1e-9)
            XCTAssertEqual(beat.seconds, 53, accuracy: 1e-9)
            XCTAssertEqual(beat.u0, lands[k - 2], accuracy: 1e-9)
            XCTAssertEqual(beat.u1, lands[k - 1], accuracy: 1e-9)
            // The stamp shows from the jump for STAMP wall seconds, then goes.
            XCTAssertEqual(tl.stamp(at: beat.u0 + 0.01)?.seconds ?? 0, 53, accuracy: 1e-9)
            XCTAssertEqual(tl.stamp(at: beat.u0 + 0.5)?.age ?? 0, 0.5, accuracy: 1e-9)
            XCTAssertNotNil(tl.stamp(at: beat.u0 + Self.n.stamp - 0.01))
            XCTAssertNil(tl.stamp(at: beat.u0 + Self.n.stamp + 0.01))
        }
        XCTAssertNil(tl.stamp(at: 1))
    }

    func test_beats_aGapJustUnderTheThresholdIsAnOrdinaryStep() {
        // 3 + 41.9 = 44.9 s: under GAP, no beat. 3 + 42 = 45: a beat.
        XCTAssertTrue(
            Self.timeline(Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 41.9)).beats
                .isEmpty)
        XCTAssertEqual(
            Self.timeline(Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 42)).beats
                .count, 3)
    }

    func test_beats_togetherKeepToTheirShare_everyOneShrinkingByTheSameFactor() {
        // 1,871 keystrokes with a gap after every 30th: 62 gaps, 24.8 s of beats asked for, 7.5 s
        // allowed. Every beat shrinks by the same factor and none goes under a keystroke's step.
        let b = Self.synthetic(1871, spacing: 5, gapEvery: 30, gapSeconds: 400)
        let tl = Self.timeline(b)
        XCTAssertEqual(tl.beats.count, 62)
        let each = Self.n.beatShare * tl.keyPlay / 62
        for beat in tl.beats {
            XCTAssertEqual(beat.u1 - beat.u0, max(tl.step, each), accuracy: 1e-9)
        }
        let extra = tl.beats.reduce(0) { $0 + ($1.u1 - $1.u0) }
        XCTAssertLessThanOrEqual(extra, Self.n.beatShare * tl.keyPlay + 1e-9)
        // The spec's arithmetic: at most 82.5 s with beats.
        XCTAssertLessThanOrEqual(tl.keyPlay + extra - 62 * tl.step, 82.5 + 1e-9)

        // Under the share a beat keeps its full length.
        let few = Self.timeline(Self.synthetic(1871, spacing: 5, gapEvery: 600, gapSeconds: 400))
        XCTAssertEqual(few.beats.count, 3)
        for beat in few.beats { XCTAssertEqual(beat.u1 - beat.u0, Self.n.beat, accuracy: 1e-9) }
    }

    func test_stamp_readsPlusMSS_floored_andSpeaksItsMinutesAndSecondsInWords() {
        XCTAssertEqual(EndgameStamp.text(53), "+0:53")
        XCTAssertEqual(EndgameStamp.text(160.9), "+2:40", "floored as the spoken form is")
        XCTAssertEqual(EndgameStamp.text(0.4), "+0:01", "never nothing")
        XCTAssertEqual(EndgameStamp.spoken(160), "Skipped 2 minutes 40 seconds of quiet")
        XCTAssertEqual(EndgameStamp.spoken(65), "Skipped 1 minute 5 seconds of quiet")
        XCTAssertEqual(EndgameStamp.spoken(50), "Skipped 50 seconds of quiet")
        XCTAssertEqual(EndgameStamp.spoken(60), "Skipped 1 minute of quiet")
        XCTAssertEqual(EndgameStamp.spoken(61), "Skipped 1 minute 1 second of quiet")
        XCTAssertEqual(EndgameStamp.spoken(120), "Skipped 2 minutes of quiet")
        XCTAssertEqual(EndgameStamp.spoken(242.9), "Skipped 4 minutes 2 seconds of quiet")
        XCTAssertEqual(EndgameStamp.spoken(0.4), "Skipped 1 second of quiet")
    }

    // MARK: - Captions

    func test_captions_appearOnTheFrameTheirPositionIsReached_andLightTheirSquaresWhileTheyStand() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let tl = Self.timeline(b)
        let run = Self.runs(b, tl)[0]
        XCTAssertEqual(run.pos, 151)
        XCTAssertEqual(run.at, tl.uFirst(151), accuracy: 1e-9)
        XCTAssertEqual(tl.caption(at: run.at - 0.01)?.row, nil, "the opening has faded by then")
        XCTAssertEqual(tl.caption(at: run.at)?.row, run.row)
        XCTAssertEqual(tl.caption(at: run.at)?.age ?? -1, 0, accuracy: 1e-9)
        XCTAssertEqual(run.read, EndgameClock.readTime(words: 12, Self.n), accuracy: 1e-9)
        XCTAssertEqual(tl.lit(at: run.at + 0.01), run.row)
        XCTAssertEqual(tl.lit(at: run.at + run.read - 0.01), run.row)
        XCTAssertEqual(tl.lit(at: run.at + run.read + 0.01), -1)
        // The board keeps moving under it.
        XCTAssertGreaterThan(tl.pos(run.at + 1), tl.pos(run.at) + 5)
    }

    func test_captions_fadeAfterStanding_overFade_andTheStripStaysEmptyUntilTheNext() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let tl = Self.timeline(b)
        let run = Self.runs(b, tl)[0]
        XCTAssertEqual(tl.caption(at: run.at + run.read - 0.01)?.opacity ?? 0, 1, accuracy: 1e-9)
        XCTAssertEqual(tl.lit(at: run.at + run.read + 0.01), -1, "the outline goes as it fades")
        let half = tl.caption(at: run.at + run.read + Self.n.fade / 2)
        XCTAssertEqual(half?.row, run.row)
        XCTAssertEqual(half?.opacity ?? 0, 0.5, accuracy: 1e-6)
        XCTAssertNil(tl.caption(at: run.at + run.read + Self.n.fade + 0.01))
        XCTAssertNil(tl.caption(at: run.at + run.read + 5))
    }

    func test_captions_theFinishNeverFades_andIsUpOnTheFramePlayEnds() {
        for key in Self.rooms {
            let b = Self.room(key)
            let tl = Self.timeline(b)
            let last = tl.captions.last!
            XCTAssertEqual(b.rows[last.row].rendered?.pick.slot, "finish", key)
            XCTAssertEqual(last.row, b.rows.lastIndex(where: \.isPick), key)
            XCTAssertEqual(tl.caption(at: tl.total)?.row, last.row, key)
            XCTAssertEqual(tl.caption(at: last.at + last.read + 60)?.opacity ?? 0, 1, key)
        }
    }

    /// A moment is up for its standing time and the fade and no longer. It is up for less only
    /// when the next takes its place.
    func test_captions_noneIsUpLongerThanItsStandingTimeAndTheFade_inAnyRoom() {
        for key in Self.rooms {
            let b = Self.room(key)
            let tl = Self.timeline(b)
            var up: [Int: Double] = [:]
            let step = 1.0 / 240
            var u = 0.0
            while u <= tl.total {
                if let c = tl.caption(at: u) { up[c.row, default: 0] += step }
                u += step
            }
            for (i, c) in tl.captions.enumerated().dropLast() {
                XCTAssertLessThanOrEqual(
                    up[c.row] ?? 0, c.read + Self.n.fade + 2 * step, "\(key) row \(c.row)")
                let next = tl.captions[i + 1].at - c.at
                XCTAssertGreaterThanOrEqual(
                    up[c.row] ?? 0, min(c.read, next) - 2 * step, "\(key) row \(c.row)")
            }
        }
    }

    /// Nothing a moment does stops the board: between two keystrokes landing there is at most one
    /// keystroke's step, a beat, a told silence's beat, START or the ritardando's RIT_STEP.
    func test_pace_noMomentStopsOrSlowsTheBoard_inEveryRoom() {
        for key in Self.rooms + Self.shapes {
            let b = Self.told(key)
            let tl = Self.timeline(b)
            let most = max(tl.step, Self.n.beat, Self.n.quietBeat, Self.n.start, Self.n.ritStep) + 1e-9
            let lands = Self.lands(tl, b.log.count)
            XCTAssertLessThanOrEqual(lands[0], most, key)
            for k in lands.indices.dropFirst() {
                XCTAssertLessThanOrEqual(lands[k] - lands[k - 1], most, "\(key) keystroke \(k + 1)")
            }
        }
    }

    // MARK: - The end

    // MARK: - The end

    func test_end_playEndsOnceTheFinishHasHeldEndHold_withTheFinishUp() {
        let b = Self.synthetic(372, spacing: 3)
        let tl = Self.timeline(b)
        let finish = tl.captions.last!
        XCTAssertEqual(tl.landed, tl.uFirst(372), accuracy: 1e-9)
        XCTAssertEqual(finish.read, Self.n.endHold, accuracy: 1e-9)
        XCTAssertEqual(tl.total, tl.landed + finish.read, accuracy: 1e-9)
        XCTAssertEqual(tl.pos(tl.total), 372, accuracy: 1e-9)
        XCTAssertEqual(b.rows[tl.caption(at: tl.total)!.row].rendered?.pick.slot, "finish")
        // The spec's arithmetic: a median game's 372 keystrokes land in about 47 s, the
        // ritardando adding about a second, and the finish holds on the finished board.
        let k = Double(Self.n.ritKeys)
        let slowing = (1...Self.n.ritKeys).reduce(0.0) { sum, j in
            sum + (Self.n.ritStep - 1.0 / 8) * pow(Double(j) / k, 2)
        }
        XCTAssertEqual(tl.landed, 0.3 + 371.0 / 8 + slowing, accuracy: 1e-9)
    }

    // MARK: - Positions and the row glide

    func test_positions_eachRowSitsWhereItsMomentFalls_inOrder() {
        for key in Self.rooms {
            let b = Self.room(key)
            let at = EndgameClock.positions(b.rows, b.log)
            XCTAssertEqual(at.count, b.rows.count)
            XCTAssertEqual(at.last, Double(b.log.count), key)
            for i in at.indices.dropFirst() { XCTAssertGreaterThanOrEqual(at[i], at[i - 1], key) }
            for (i, row) in b.rows.enumerated() {
                switch row {
                case .word(_, let event, _):
                    XCTAssertGreaterThanOrEqual(b.log.indexAt(at[i]), event + 1, "\(key) row \(i)")
                    XCTAssertEqual(
                        b.log.indexAt(at[i]),
                        max(b.log.landedBy(b.log.events[event].atSeconds), b.log.indexAt(at[max(0, i - 1)])),
                        "\(key) row \(i)")
                case .pick(_, let p):
                    XCTAssertEqual(
                        b.log.indexAt(at[i]), max(b.log.landedBy(p.pick.atSeconds), b.log.indexAt(at[max(0, i - 1)])),
                        "\(key) row \(i)")
                case .end: break
                }
            }
        }
    }

    func test_rows_arriveInOneGlideOfRowGlide_endingOnTheFrameTheBoardReachesThem() {
        for key in Self.rooms {
            let b = Self.room(key)
            let tl = Self.timeline(b)
            let feed = EndgameClock.Feed(tl, centres: b.centres, glide: Self.n.rowGlide)
            for (i, a) in tl.arrivals.enumerated() {
                XCTAssertGreaterThanOrEqual(tl.pos(a), tl.positions[i] - 1e-9, "\(key) row \(i)")
                // Every row, a pick's too, ends its glide as the board reaches its position.
                XCTAssertEqual(a, max(tl.uFirst(tl.positions[i]), i > 0 ? tl.arrivals[i - 1] : 0), accuracy: 1e-9, "\(key) row \(i)")
                if i + 1 < tl.arrivals.count, tl.arrivals[i + 1] - a >= Self.n.rowGlide {
                    XCTAssertEqual(feed.y(a), b.centres[i], accuracy: 1e-6, "\(key) row \(i)")
                }
            }
            // Away from an arrival's glide the log does not move.
            var u = 0.0
            while u < tl.total {
                let moving = tl.arrivals.contains {
                    u + 0.004 > $0 - Self.n.rowGlide - 1e-9 && u < $0 + 1e-9
                }
                if !moving {
                    XCTAssertEqual(feed.y(u), feed.y(u + 0.004), accuracy: 1e-9, "\(key) at \(u)")
                }
                u += 0.05
            }
            for i in tl.arrivals.indices.dropFirst() {
                XCTAssertLessThanOrEqual(tl.arrivals[i - 1], tl.arrivals[i], "\(key) row \(i)")
            }
        }
    }

    func test_rows_theGlideIsEaseOut_onTheCurveACaptionArrivesOn() {
        let glide = EndgameClock.Feed.Glide(t0: 2, t1: 2.18, from: 100, to: 144)
        for x in stride(from: 0.0, through: 1.0, by: 0.1) {
            let row = (EndgameClock.Feed.eval(glide, 2 + 0.18 * x) - 100) / 44
            XCTAssertEqual(row, EndgamePlayer.easeOut(x), accuracy: 1e-9)
        }
    }

    // MARK: - Speed

    func test_speed_scalesKeystrokesBeatsAndGlides_notTheStandingTime() {
        // A short line, so it can be read out of the end zone even at 4x.
        let b = Self.synthetic(
            372, spacing: 3, gapEvery: 100, gapSeconds: 50, picksAt: [150], text: "Ana placed it.")
        let one = Self.timeline(b)
        for s in EndgameSpeed.steps + [3, 4] {
            let tl = Self.timeline(b, speed: s)
            XCTAssertEqual(tl.speed, s)
            // Keystrokes and beats: the same play seconds, so 1/s the wall time.
            let span = one.uFirst(100) - one.uFirst(50)
            XCTAssertEqual(tl.uFirst(100) - tl.uFirst(50), span, accuracy: 1e-9)
            XCTAssertEqual(tl.wall(tl.uFirst(100) - tl.uFirst(50)), span / s, accuracy: 1e-9)
            XCTAssertEqual(
                tl.beats[0].u1 - tl.beats[0].u0, one.beats[0].u1 - one.beats[0].u0, accuracy: 1e-9)
            // A moment stands for its time in wall seconds at any speed, then fades in FADE.
            let run = Self.runs(b, tl)[0]
            XCTAssertEqual(run.read, Self.runs(b, one)[0].read, accuracy: 1e-9)
            var up = 0.0
            var u = run.at
            while let shown = tl.caption(at: u), shown.row == run.row {
                up += 1.0 / 480
                u += 1.0 / 480
            }
            XCTAssertEqual(tl.wall(up), run.read + Self.n.fade, accuracy: 0.01, "at \(s)x")
            XCTAssertEqual(tl.caption(at: run.at + 0.5 * s)?.age ?? 0, 0.5, accuracy: 1e-9)
            // The stamp stays up for STAMP in wall seconds too.
            let beat = tl.beats[0]
            XCTAssertNotNil(tl.stamp(at: beat.u0 + (Self.n.stamp - 0.01) * s))
            XCTAssertNil(tl.stamp(at: beat.u0 + (Self.n.stamp + 0.01) * s))
        }
    }

    func test_speed_readingDoesNotSpeedUp_soAtSpeedTheNextWaitsOrIsNotTold_neverCuttingTheFirst() {
        // Two picks 24 keystrokes apart: 3 s of play. "Ana placed it." stands 1.6 s. At 1x the
        // second is on time; at 2x it is due 1.5 wall seconds in and waits 0.1 s; at 3x it is due
        // 1 s in and waits 0.6 s. The first is read whole every time.
        let b = Self.synthetic(372, spacing: 3, picksAt: [150, 174], text: "Ana placed it.")
        for speed in [0.5, 1, 2, 3] {
            let tl = Self.timeline(b, speed: speed)
            let runs = Self.runs(b, tl)
            XCTAssertEqual(runs.count, 2, "\(speed)")
            guard runs.count == 2 else { continue }
            XCTAssertEqual(tl.wall(runs[0].light), 1.6, accuracy: 1e-9, "\(speed)")
            XCTAssertEqual(
                runs[1].at, max(tl.uFirst(175), runs[0].at + 1.6 * speed), accuracy: 1e-9, "\(speed)")
        }
    }

    // MARK: - Resume: the same position on a new clock

    func test_resume_atTheSameSpeed_goesOnExactlyAsThePlayWould() {
        for key in Self.rooms + ["collide", "three", "busy", "silence"] {
            let b =
                key == "collide"
                ? Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 50, picksAt: [150, 154, 154])
                : key == "three"
                    ? Self.synthetic(372, spacing: 3, picksAt: [150, 152, 154])
                    : key == "busy"
                        ? Self.synthetic(372, spacing: 3, picksAt: [369])
                        : key == "silence" ? EndgameLiveTests.silent() : Self.room(key)
            let tl = Self.timeline(b)
            var u = 0.137
            while u < tl.total {
                let state = tl.state(at: u)
                let next = EndgameClock.Timeline(
                    rows: b.rows, log: b.log, numbers: Self.n, speed: 1, resume: state)
                XCTAssertEqual(next.pos(next.resumedAt), tl.pos(u), accuracy: 1e-9, "\(key) at \(u)")
                XCTAssertEqual(next.total - next.resumedAt, tl.total - u, accuracy: 1e-6, "\(key) at \(u)")
                for d in [0.0, 0.05, 0.4, 1.3, 2.9, 6.1] where u + d <= tl.total {
                    let v = next.resumedAt + d
                    XCTAssertEqual(next.pos(v), tl.pos(u + d), accuracy: 1e-6, "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.caption(at: v)?.row, tl.caption(at: u + d)?.row, "\(key) at \(u) + \(d)")
                    XCTAssertEqual(
                        next.caption(at: v)?.age ?? -1, tl.caption(at: u + d)?.age ?? -1, accuracy: 1e-6,
                        "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.lit(at: v), tl.lit(at: u + d), "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.stamp(at: v)?.seconds, tl.stamp(at: u + d)?.seconds, "\(key) at \(u) + \(d)")
                }
                u += key == "big" ? 4.1 : 0.9
            }
        }
    }

    func test_resume_aChangeOfSpeedKeepsTheMomentsClockInWallSeconds() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let one = Self.timeline(b)
        let run = Self.runs(b, one)[0]
        // One wall second into the moment at 1x, a finger holds for 2x: it still has the rest of
        // its standing time to go, in wall seconds, not half of it.
        let state = one.state(at: run.at + 1)
        XCTAssertEqual(state.caption?.age ?? 0, 1, accuracy: 1e-9)
        let two = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: Self.n, speed: 2, resume: state)
        XCTAssertEqual(two.pos(two.resumedAt), one.pos(run.at + 1), accuracy: 1e-9)
        XCTAssertEqual(two.caption(at: two.resumedAt)?.age ?? 0, 1, accuracy: 1e-9)
        let left = run.read - 1
        XCTAssertEqual(two.lit(at: two.resumedAt + (left - 0.01) * 2), run.row)
        XCTAssertEqual(two.lit(at: two.resumedAt + (left + 0.01) * 2), -1)

        // And back: held at 2x for 1.5 wall seconds, lifted. Standing is not cut short.
        let fast = Self.timeline(b, speed: 2)
        let at2 = Self.runs(b, fast)[0].at
        let held = fast.state(at: at2 + 1.5 * 2)
        XCTAssertEqual(held.caption?.age ?? 0, 1.5, accuracy: 1e-9)
        let back = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: Self.n, speed: 1, resume: held)
        XCTAssertEqual(back.caption(at: back.resumedAt)?.age ?? 0, 1.5, accuracy: 1e-9)
        XCTAssertEqual(back.caption(at: back.resumedAt)?.opacity ?? 0, 1, accuracy: 1e-9)
        XCTAssertEqual(back.lit(at: back.resumedAt + run.read - 1.5 - 0.01), run.row)
    }

    /// A moment that has stood and gone stays gone on a play built again, whatever its standing
    /// time there, so it neither comes back nor stops the board.
    func test_resume_aMomentThatHasGone_staysGone() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let tl = Self.timeline(b)
        let run = Self.runs(b, tl)[0]
        let u = run.at + run.read + Self.n.fade + 0.5
        let state = tl.state(at: u)
        XCTAssertNil(state.caption)
        var longer = Self.n
        longer.readLead = 1.5
        let next = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: longer, speed: 1, resume: state)
        XCTAssertNil(next.caption(at: next.resumedAt))
        XCTAssertEqual(next.lit(at: next.resumedAt), -1)
        XCTAssertGreaterThan(next.pos(next.resumedAt + 1), next.pos(next.resumedAt) + 5, "nothing holds")
        // A moment still up is carried.
        XCTAssertEqual(tl.state(at: run.at + 1).caption?.index, run.row)
    }
}
