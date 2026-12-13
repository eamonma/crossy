import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The play's clock, Metronome (ENDGAME-SURFACE.md sections 2.3, 2.5 and 2.6, numbers in section
// 7): one keystroke rate a play held between a floor and a ceiling, a long gap as one stamped
// beat, captions read in wall seconds, a collision as the one automatic stop, rows that arrive in
// a glide, and a change of speed that goes on from the same position without cutting a read short.
// Synthetic rooms and the endgame fixtures only.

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
        XCTAssertEqual(n.readRate, 2.8)
        XCTAssertEqual(n.lightMin, 2)
        XCTAssertEqual(n.arrive, 0.22)
        XCTAssertEqual(n.fade, 0.3)
        XCTAssertEqual(n.stamp, 1.2)
        XCTAssertEqual(n.press, 0.12)
        XCTAssertEqual(n.openStep, 0.75)
        XCTAssertEqual(n.ritKeys, 6)
        XCTAssertEqual(n.ritStep, 0.5)
        XCTAssertEqual(n.endMin, 1)
        XCTAssertEqual(n.holdCap, 0.5)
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

    /// The opening reads under a moving board: a caption due during its read appears beside it,
    /// on time, as any pair does (device review 2026-12-13: "the start was extremely slow").
    func test_opening_aCaptionDueDuringItsReadPairsWithIt_theBoardKeepsPace() {
        let b = Self.synthetic(
            372, spacing: 3, picksAt: [3],
            text: "Ana and Bo placed twelve squares in a run of a minute and then stopped.")
        let tl = Self.timeline(b)
        let first = tl.captions[0]
        let run = Self.runs(b, tl)[0]
        XCTAssertEqual(run.pos, 4)
        XCTAssertEqual(run.at, tl.uFirst(4), accuracy: 1e-9)
        XCTAssertLessThan(run.at, first.at + first.light)
        XCTAssertTrue(tl.holds.isEmpty)
        let lands = Self.lands(tl, 5)
        for k in 1..<5 { XCTAssertEqual(lands[k] - lands[k - 1], tl.step, accuracy: 1e-9) }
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

    /// The finished board holds, its last words lit under the finish, until the finish has been
    /// read (and a caption read beside it has been read and gone); then play ends. It used to
    /// end on the frame the last keystroke landed, the finish's squares lit for that one frame.
    func test_end_theFinishedBoardHolds_litUnderTheFinish_untilItHasBeenRead() {
        for key in Self.shapes + Self.rooms {
            let b = Self.told(key)
            let tl = Self.timeline(b)
            let finish = tl.captions.last!
            let landed = tl.uFirst(Double(b.log.count))
            XCTAssertEqual(tl.landed, landed, accuracy: 1e-9, key)
            XCTAssertEqual(finish.at, landed, accuracy: 1e-9, "\(key): the finish lands with the last letter")
            let beside = tl.captions.dropLast().last.map { $0.at + $0.light + Self.n.fade } ?? 0
            XCTAssertEqual(
                tl.total, max(landed + max(finish.read, Self.n.endMin), beside), accuracy: 1e-9, key)
            for u in stride(from: landed, to: tl.total, by: 0.05) {
                XCTAssertEqual(tl.pos(u), Double(b.log.count), accuracy: 1e-9, key)
                XCTAssertEqual(tl.lit(at: u), finish.row, "\(key) at \(u)")
            }
            XCTAssertEqual(tl.caption(at: tl.total)?.row, finish.row, key)
        }
    }

    /// With no caption being read as the last keystroke lands, the finished board still holds a
    /// beat, END_MIN wall seconds.
    func test_end_withNothingBeingRead_theFinishedBoardStillHoldsEndMin() {
        let b = Self.synthetic(372, spacing: 3)
        let rows = b.rows.filter { $0.rendered?.pick.slot != "finish" }
        let tl = EndgameClock.Timeline(rows: rows, log: b.log, numbers: Self.n, speed: 1)
        XCTAssertEqual(tl.total, tl.landed + Self.n.endMin, accuracy: 1e-9)
        let fast = EndgameClock.Timeline(rows: rows, log: b.log, numbers: Self.n, speed: 2)
        XCTAssertEqual(fast.wall(fast.total - fast.landed), Self.n.endMin, accuracy: 1e-9, "in wall seconds")
    }

    /// The four shapes: the first letter, how long the board ever stands still for a caption,
    /// and how long the finished board holds (the report's table).
    func test_shapes_theBoardKeepsPace_andTheEndLands() {
        for key in Self.shapes {
            let b = Self.told(key)
            let tl = Self.timeline(b)
            XCTAssertEqual(tl.uFirst(1), Self.n.start, accuracy: 1e-9, key)
            // No hold is longer than HOLD_CAP, and none comes but for a third caption.
            for hold in tl.holds {
                XCTAssertLessThanOrEqual(tl.wall(hold.u1 - hold.u0), Self.n.holdCap + 1e-9, key)
                XCTAssertEqual(
                    tl.collisions.first { $0.row == hold.row }?.paired, false, "\(key) row \(hold.row)")
            }
            // Never more than two read at once.
            for u in stride(from: 0, to: tl.total, by: 0.05) {
                XCTAssertLessThanOrEqual(tl.litRows(at: u).count, 2, "\(key) at \(u)")
            }
            // The last letter lands at RIT_STEP, or the play's own slower step, once any hold
            // for the finish is through.
            let n = Double(b.log.count)
            let held = tl.holds.filter { $0.u0 >= tl.uFirst(n - 1) - 1e-9 }.reduce(0) { $0 + $1.u1 - $1.u0 }
            XCTAssertEqual(
                tl.uFirst(n) - tl.uFirst(n - 1) - held, max(Self.n.ritStep, tl.step), accuracy: 1e-9,
                key)
            XCTAssertGreaterThanOrEqual(tl.total - tl.landed, Self.n.endMin - 1e-9, key)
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
        XCTAssertTrue(tl.holds.isEmpty)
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

    func test_captions_appearOnTheFrameTheirPositionIsReached_andLightTheirSquaresForTheirReadTime() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let tl = Self.timeline(b)
        let run = Self.runs(b, tl)[0]
        XCTAssertEqual(run.pos, 151)
        XCTAssertEqual(run.at, tl.uFirst(151), accuracy: 1e-9)
        XCTAssertEqual(tl.caption(at: run.at - 0.01)?.row, nil, "the opening has faded by then")
        XCTAssertEqual(tl.caption(at: run.at)?.row, run.row)
        XCTAssertEqual(tl.caption(at: run.at)?.age ?? -1, 0, accuracy: 1e-9)
        let words = Double(EndgamePace.wordsIn(b.rows[run.row].rendered!.text))
        XCTAssertEqual(run.read, max(2.0, words / 2.8), accuracy: 1e-9)
        XCTAssertEqual(tl.lit(at: run.at + 0.01), run.row)
        XCTAssertEqual(tl.lit(at: run.at + run.read - 0.01), run.row)
        XCTAssertEqual(tl.lit(at: run.at + run.read + 0.01), -1)
        // The board keeps moving under it.
        XCTAssertGreaterThan(tl.pos(run.at + 1), tl.pos(run.at) + 5)
    }

    func test_captions_theReadTimeIsTheLongerOfTwoSecondsAndItsWordsOverTheRate() {
        XCTAssertEqual(EndgameClock.readTime("Ana put it in.", Self.n), 2, accuracy: 1e-9)
        let twelve = "one two three four five six seven eight nine ten eleven twelve"
        XCTAssertEqual(EndgameClock.readTime(twelve, Self.n), 12 / 2.8, accuracy: 1e-9)
        // Words are runs of non-space characters, however they are spaced.
        XCTAssertEqual(
            EndgameClock.readTime("  one\ttwo  three four five six seven \n eight   ", Self.n), 8 / 2.8,
            accuracy: 1e-9)
        XCTAssertEqual(EndgameClock.readTime("one two three four five", Self.n), 2, accuracy: 1e-9)
    }

    func test_captions_fadeAfterReading_overFade_andTheSlotStaysEmptyUntilTheNext() {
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

    func test_captions_theLastNeverFades_andIsUpOnTheFramePlayEnds() {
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

    /// Up alone or beside another, a caption is up for its read time and the fade and no longer.
    /// It is up for less only when a third takes its place (A's rule, the read cut short).
    func test_captions_noneIsUpLongerThanItsReadTimeAndTheFade_inAnyRoom() {
        for key in Self.rooms {
            let b = Self.room(key)
            let tl = Self.timeline(b)
            var up: [Int: Double] = [:]
            let step = 1.0 / 240
            var u = 0.0
            while u <= tl.total {
                for c in [tl.caption(at: u), tl.partner(at: u)].compactMap({ $0 }) {
                    up[c.row, default: 0] += step
                }
                u += step
            }
            for (i, c) in tl.captions.enumerated().dropLast() {
                XCTAssertLessThanOrEqual(
                    up[c.row] ?? 0, c.read + Self.n.fade + 2 * step, "\(key) row \(c.row)")
                let third = i + 2 < tl.captions.count ? tl.captions[i + 2].at - c.at : .infinity
                XCTAssertGreaterThanOrEqual(
                    up[c.row] ?? 0, min(c.read, third) - 2 * step, "\(key) row \(c.row)")
            }
        }
    }

    // MARK: - Collision: a third caption, the one automatic stop

    /// A third caption due while two are read holds play on the keystroke before its own, once
    /// the keystrokes between have slowed, for at most HOLD_CAP (EndgamePairTests has the rule).
    func test_collision_aThirdHoldsPlayOnTheKeystrokeBefore_thenItsOwnLandsWithIt() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150, 152, 154])
        let tl = Self.timeline(b)
        let runs = Self.runs(b, tl)
        XCTAssertEqual(runs.count, 3)
        XCTAssertEqual(tl.holds.count, 1)
        let hold = tl.holds[0]
        XCTAssertEqual(hold.row, runs[2].row)
        XCTAssertEqual(tl.pos(hold.u0), 154, accuracy: 1e-9)
        XCTAssertEqual(tl.pos(hold.u1), 154, accuracy: 1e-9)
        XCTAssertEqual(tl.pos((hold.u0 + hold.u1) / 2), 154, accuracy: 1e-9)
        // Then the caption's own keystroke lands with it.
        XCTAssertEqual(tl.uFirst(155), runs[2].at, accuracy: 1e-9)
        XCTAssertEqual(tl.lit(at: runs[2].at - 0.01), runs[1].row)
        XCTAssertEqual(tl.lit(at: runs[2].at + 0.01), runs[2].row)
    }

    func test_collision_isTheOnlyStillStretch_inEveryRoom() {
        for key in Self.rooms {
            let b = Self.room(key)
            let tl = Self.timeline(b)
            // Walk the play at 240 Hz to the last keystroke. Between two keystrokes landing,
            // whatever time no collision holds is at most one keystroke's step, one beat, START,
            // the opening's OPEN_STEP or the ritardando's RIT_STEP. After the last, the finished
            // board holds (test_end_theFinishedBoardHolds_litUnderTheFinish_untilItHasBeenRead).
            let step = 1.0 / 240
            let most =
                max(tl.step, Self.n.beat, Self.n.start, Self.n.openStep, Self.n.ritStep) + 3 * step
            var start = 0.0
            var index = b.log.indexAt(tl.pos(0))
            var u = step
            var collisions = 0.0
            while u <= tl.landed + step {
                let now = b.log.indexAt(tl.pos(u))
                if now != index || u > tl.landed {
                    let held = tl.holds.reduce(0.0) { $0 + max(0, min(u, $1.u1) - max(start, $1.u0)) }
                    collisions += held
                    XCTAssertLessThanOrEqual(u - start - held, most, "\(key): still from \(start) to \(u)")
                    start = u
                    index = now
                }
                u += step
            }
            let total = tl.holds.reduce(0.0) { $0 + $1.u1 - $1.u0 }
            XCTAssertEqual(collisions, total, accuracy: 1e-6, key)
        }
    }

    // MARK: - The end

    func test_end_playEndsOnceTheFinishHasBeenRead_withTheFinishUp() {
        let b = Self.synthetic(372, spacing: 3)
        let tl = Self.timeline(b)
        let finish = tl.captions.last!
        XCTAssertEqual(tl.landed, tl.uFirst(372), accuracy: 1e-9)
        XCTAssertEqual(tl.total, tl.landed + finish.read, accuracy: 1e-9)
        XCTAssertEqual(tl.pos(tl.total), 372, accuracy: 1e-9)
        XCTAssertEqual(b.rows[tl.caption(at: tl.total)!.row].rendered?.pick.slot, "finish")
        // The spec's arithmetic: a median game's 372 keystrokes land in about 47 s, the
        // ritardando adding about a second, and the finish is read on the finished board.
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
            var c = 0
            for (i, a) in tl.arrivals.enumerated() {
                XCTAssertGreaterThanOrEqual(tl.pos(a), tl.positions[i] - 1e-9, "\(key) row \(i)")
                // A pick row ends its glide on its caption's appearance.
                if b.rows[i].isPick {
                    XCTAssertEqual(a, tl.captions[c].at, accuracy: 1e-9, "\(key) row \(i)")
                    c += 1
                }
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

    func test_speed_scalesKeystrokesBeatsAndGlides_notTheReadTime() {
        let b = Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 50, picksAt: [150])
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
            // A caption reads for its read time in wall seconds at any speed, then fades in FADE.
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

    func test_speed_moreSpeedMovesCollisions_sinceReadingDoesNotSpeedUp() {
        // Two picks 24 keystrokes apart: 3 s of play. At 1x the first has been read (2 s or so);
        // at 2x only 1.5 wall seconds pass, so the second appears beside it.
        let b = Self.synthetic(372, spacing: 3, picksAt: [150, 174], text: "Ana placed it.")
        XCTAssertEqual(Self.timeline(b).collisions.count, 0)
        XCTAssertEqual(Self.timeline(b, speed: 2).collisions.map(\.paired), [true])
        XCTAssertEqual(Self.timeline(b, speed: 0.5).collisions.count, 0)
        // A third close behind waits at 2x, and not at 1x.
        let c = Self.synthetic(372, spacing: 3, picksAt: [150, 174, 180], text: "Ana placed it.")
        XCTAssertTrue(Self.timeline(c).collisions.allSatisfy(\.paired))
        XCTAssertTrue(Self.timeline(c, speed: 2).collisions.contains { !$0.paired })
    }

    // MARK: - Resume: the same position on a new clock

    func test_resume_atTheSameSpeed_goesOnExactlyAsThePlayWould() {
        for key in Self.rooms + ["collide", "three", "busy"] {
            let b =
                key == "collide"
                ? Self.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 50, picksAt: [150, 154, 154])
                : key == "three"
                    ? Self.synthetic(372, spacing: 3, picksAt: [150, 152, 154])
                    : key == "busy" ? Self.synthetic(372, spacing: 3, picksAt: [369]) : Self.room(key)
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
                    XCTAssertEqual(next.caption(at: v)?.slot, tl.caption(at: u + d)?.slot, "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.partner(at: v)?.row, tl.partner(at: u + d)?.row, "\(key) at \(u) + \(d)")
                    XCTAssertEqual(
                        next.partner(at: v)?.age ?? -1, tl.partner(at: u + d)?.age ?? -1, accuracy: 1e-6,
                        "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.partner(at: v)?.slot, tl.partner(at: u + d)?.slot, "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.litRows(at: v), tl.litRows(at: u + d), "\(key) at \(u) + \(d)")
                    XCTAssertEqual(next.stamp(at: v)?.seconds, tl.stamp(at: u + d)?.seconds, "\(key) at \(u) + \(d)")
                }
                u += key == "big" ? 4.1 : 0.9
            }
        }
    }

    func test_resume_aChangeOfSpeedKeepsTheCaptionsReadClockInWallSeconds() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let one = Self.timeline(b)
        let run = Self.runs(b, one)[0]
        // One wall second into the caption at 1x, a finger holds for 2x: the caption still has
        // the rest of its read time to go, in wall seconds, not half of it.
        let state = one.state(at: run.at + 1)
        XCTAssertEqual(state.caption?.age ?? 0, 1, accuracy: 1e-9)
        let two = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: Self.n, speed: 2, resume: state)
        XCTAssertEqual(two.pos(two.resumedAt), one.pos(run.at + 1), accuracy: 1e-9)
        XCTAssertEqual(two.caption(at: two.resumedAt)?.age ?? 0, 1, accuracy: 1e-9)
        let left = run.read - 1
        XCTAssertEqual(two.lit(at: two.resumedAt + (left - 0.01) * 2), run.row)
        XCTAssertEqual(two.lit(at: two.resumedAt + (left + 0.01) * 2), -1)

        // And back: held at 2x for 1.5 wall seconds, lifted. Reading is not cut short.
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

    func test_resume_midCollision_holdsNoLongerThanWhatIsLeftOfTheCap() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150, 152, 154])
        let one = Self.timeline(b)
        let hold = one.holds[0]
        let mid = (hold.u0 + hold.u1) / 2
        let state = one.state(at: mid)
        XCTAssertEqual(state.held, one.wall(mid - hold.u0), accuracy: 1e-9)
        for s in [0.5, 1.0, 2.0, 4.0] {
            let next = EndgameClock.Timeline(
                rows: b.rows, log: b.log, numbers: Self.n, speed: s, resume: state)
            XCTAssertEqual(next.pos(next.resumedAt), 154, accuracy: 1e-9)
            // Still on the keystroke before until the third's own lands with it.
            let third = Self.runs(b, next)[2]
            let held = next.holds.filter { $0.u1 > next.resumedAt + 1e-9 }
            XCTAssertEqual(held.count, 1, "at \(s)x")
            XCTAssertEqual(next.pos(held[0].u1), 154, accuracy: 1e-6, "at \(s)x")
            XCTAssertLessThanOrEqual(
                next.wall(held[0].u1 - held[0].u0) + state.held, Self.n.holdCap + 1e-9, "at \(s)x")
            XCTAssertEqual(next.pos(third.at), 155, accuracy: 1e-6, "at \(s)x")
            XCTAssertEqual(next.uFirst(155), third.at, accuracy: 1e-9, "at \(s)x")
        }
    }

    /// A caption that has been read and has gone stays gone on a play built again, even where its
    /// read time there is longer (a roster that lands mid-play lengthens a name), so it neither
    /// comes back nor holds the board.
    func test_resume_aCaptionThatHasGone_staysGone_whateverItsNewReadTime() {
        let b = Self.synthetic(372, spacing: 3, picksAt: [150])
        let tl = Self.timeline(b)
        let run = Self.runs(b, tl)[0]
        let u = run.at + run.read + Self.n.fade + 0.5
        let state = tl.state(at: u)
        XCTAssertEqual(state.caption?.gone, true)
        var slower = Self.n
        slower.readRate /= 4
        let next = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: slower, speed: 1, resume: state)
        XCTAssertNil(next.caption(at: next.resumedAt))
        XCTAssertEqual(next.lit(at: next.resumedAt), -1)
        XCTAssertGreaterThan(next.pos(next.resumedAt + 1), next.pos(next.resumedAt) + 5, "nothing holds")
        // A caption still up is not gone.
        XCTAssertEqual(tl.state(at: run.at + 1).caption?.gone, false)
    }
}
