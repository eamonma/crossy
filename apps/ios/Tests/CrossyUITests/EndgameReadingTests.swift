import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Reading a moment's line (ENDGAME-SURFACE.md section 2.8, "Reading a line"): a line stands the
// time its words take, whatever its tier; it is never cut short of that; a line due while another
// is read waits a little or is not told; a silence rests the board for as long as its line takes
// to read; and ten to go is told inside the end zone. Synthetic rooms only.

final class EndgameReadingTests: XCTestCase {
    static let n = EndgameClockNumbers.ios

    /// A pick on a synthetic log: at keystroke `k`, its line `words` words long.
    struct Spec {
        let k: Int
        var words = 4
        var beat = false
        var kind = "run"
        /// A run told live over the squares of keystrokes `k - run + 1` to `k`.
        var run = 0
    }

    static func line(_ words: Int) -> String { Array(repeating: "word", count: words).joined(separator: " ") }

    /// 372 keystrokes three solve seconds apart (a step of 0.125 s at 1x), `gaps` longer, with an
    /// opening, a finish and the picks of `specs`.
    static func room(_ specs: [Spec], count: Int = 372, gaps: [Int: Double] = [:])
        -> EndgameClockTests.Built
    {
        var events: [EndgameKeystroke] = []
        var t = 2.0
        for k in 0..<count {
            if k > 0 { t += gaps[k] ?? 3 }
            events.append(
                EndgameKeystroke(
                    cell: k, userId: "a", value: "A", atSeconds: t, correct: true, first: true))
        }
        let log = EndgamePlayLog(EndgameKeystrokes(durationSeconds: t, events: events, rows: []))
        func pick(_ slot: String, _ kind: String, _ s: Spec) -> RenderedPick {
            let at = events[s.k].atSeconds
            let from = s.run > 0 ? events[s.k - s.run + 1].atSeconds - 1 : at
            return RenderedPick(
                pick: EndgamePick(
                    slot: slot, kind: kind, atSeconds: at, playFromSeconds: from,
                    cells: s.run > 0 ? Array((s.k - s.run + 1)...s.k) : [s.k], sentences: [],
                    tier: s.beat ? .beat : .full),
                parts: [], text: line(s.words), clues: [])
        }
        var picks = [pick("opening", "first-letter", Spec(k: 0, words: 3, beat: true))]
        for s in specs {
            picks.append(pick(s.kind == "ten-to-go" ? "togo" : s.kind == "silence" ? "stall" : "run", s.kind, s))
        }
        picks.append(pick("finish", "last-square", Spec(k: count - 1, words: 6)))
        let rows = EndgameRows.rows(log: log, finished: [], picks: picks, words: [:])
        return EndgameClockTests.Built(
            key: "reading", log: log, rows: rows,
            centres: rows.indices.map { 22.0 + 44.0 * Double($0) })
    }

    static func row(_ b: EndgameClockTests.Built, at k: Int) -> Int {
        b.rows.firstIndex {
            $0.rendered?.pick.slot != "opening" && $0.rendered?.pick.slot != "finish"
                && $0.rendered?.pick.atSeconds == b.log.events[k].atSeconds
        }!
    }

    static func caption(_ b: EndgameClockTests.Built, _ tl: EndgameClock.Timeline, at k: Int)
        -> EndgameClock.Caption?
    {
        let r = row(b, at: k)
        return tl.captions.first { $0.row == r }
    }

    // MARK: - A line stands its reading time

    func test_read_aLineNeedsReadLeadAndItsWordsAtReadRate_betweenStandMinAndStandMax() {
        XCTAssertEqual(Self.n.readLead, 0.5)
        XCTAssertEqual(Self.n.readRate, 2.8)
        XCTAssertEqual(Self.n.standMin, 1.6)
        XCTAssertEqual(Self.n.standMax, 4.5)
        XCTAssertEqual(EndgameClock.words("Quiet for 2:43."), 3)
        XCTAssertEqual(EndgameClock.words("  Jules placed  the first square in 5 Across. "), 8)
        XCTAssertEqual(EndgameClock.readTime(words: 3, Self.n), 1.6, accuracy: 1e-9, "the floor")
        XCTAssertEqual(EndgameClock.readTime(words: 4, Self.n), 0.5 + 4 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(EndgameClock.readTime(words: 8, Self.n), 0.5 + 8 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(EndgameClock.readTime(words: 13, Self.n), 4.5, accuracy: 1e-9, "the cap")
    }

    func test_read_aBeatStandsItsWordsTime_likeAnyLine_neverAFixedGlance() {
        let b = Self.room([Spec(k: 100, words: 8, beat: true), Spec(k: 200, words: 8)])
        let tl = EndgameClockTests.timeline(b)
        let beat = Self.caption(b, tl, at: 100)!
        let full = Self.caption(b, tl, at: 200)!
        XCTAssertEqual(beat.read, 0.5 + 8 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(full.read, beat.read, accuracy: 1e-9)
        let short = Self.room([Spec(k: 100, words: 3, beat: true)])
        XCTAssertEqual(
            Self.caption(short, EndgameClockTests.timeline(short), at: 100)!.read, 1.6, accuracy: 1e-9)
    }

    func test_read_theStripsLineIsThePicksFirstSentence_asRendered() {
        let pick = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: 10, playFromSeconds: 8, cells: [1],
            sentences: [
                EndgameSentence(key: "quiet.gap", args: ["span": .object(["duration": .number(163)])]),
                EndgameSentence(
                    key: "quiet.next",
                    args: [
                        "user": .object(["user": .string("a")]),
                        "clue": .object(["clue": .object(["number": .number(5), "direction": .string("across")])]),
                    ]),
            ])
        let told = EndgameSentences.render(pick) { _ in "Ana Maria" }!
        XCTAssertEqual(told.lead, "Quiet for 2:43.")
        XCTAssertEqual(EndgameClock.words(told.lead), 3)
        XCTAssertGreaterThan(EndgameClock.words(told.text), 3)
    }

    // MARK: - Crowding: never cut short, a short wait, or not told

    func test_crowd_noLineIsCutShortOfItsReadingTime_andNoTwoAreUpAtOnce_atAnySpeed() {
        let crowded = Self.room(
            [100, 108, 118, 124, 150, 152, 154, 200, 216, 232, 248].enumerated().map { i, k in
                Spec(k: k, words: 3 + (i * 2) % 7, beat: i % 3 != 0)
            })
        var rooms = [crowded]
        for key in EndgameClockTests.rooms + EndgameClockTests.shapes { rooms.append(EndgameClockTests.told(key)) }
        for b in rooms {
            for speed in [0.5, 1, 1.5, 2, 4] {
                let tl = EndgameClockTests.timeline(b, speed: speed)
                for (i, c) in tl.captions.enumerated() {
                    let pick = b.rows[c.row].rendered!
                    if pick.pick.slot == "finish" { continue }
                    let need = EndgameClock.readTime(words: EndgameClock.words(pick.lead), Self.n)
                    XCTAssertGreaterThanOrEqual(
                        tl.wall(c.light), need - 1e-6, "\(b.key) at \(speed)x row \(c.row)")
                    if i + 1 < tl.captions.count {
                        XCTAssertLessThanOrEqual(
                            c.at + c.light, tl.captions[i + 1].at + 1e-6, "\(b.key) at \(speed)x row \(c.row)")
                    }
                }
            }
        }
    }

    func test_crowd_aLineDueWhileAnotherIsReadWaitsForIt_atMostWaitMost_andTheBoardKeepsPace() {
        XCTAssertEqual(Self.n.waitMost, 1.0)
        // 8 words stand 3.36 s. The next is due 2.75 s in: it waits 0.6 s.
        let b = Self.room([Spec(k: 150, words: 8), Spec(k: 172, words: 4)])
        let tl = EndgameClockTests.timeline(b)
        let first = Self.caption(b, tl, at: 150)!
        let second = Self.caption(b, tl, at: 172)!
        XCTAssertEqual(first.at, tl.uFirst(151), accuracy: 1e-9)
        XCTAssertEqual(first.light, first.read, accuracy: 1e-9, "read whole")
        XCTAssertEqual(second.at, first.at + first.read, accuracy: 1e-9)
        XCTAssertEqual(second.read, 0.5 + 4 / 2.8, accuracy: 1e-9)
        let lands = EndgameClockTests.lands(tl, 300)
        for k in 2..<300 { XCTAssertEqual(lands[k] - lands[k - 1], tl.step, accuracy: 1e-9, "\(k)") }
    }

    func test_crowd_pastWaitMost_theLaterOfTwoOfATierIsNotTold_andKeepsItsRow() {
        // Due 1.25 s in: it would wait 2.1 s.
        let b = Self.room([Spec(k: 150, words: 8), Spec(k: 160, words: 4)])
        let tl = EndgameClockTests.timeline(b)
        XCTAssertNotNil(Self.caption(b, tl, at: 150))
        XCTAssertNil(Self.caption(b, tl, at: 160))
        XCTAssertEqual(b.rows.filter(\.isPick).count, 4)
        let beats = Self.room([Spec(k: 150, words: 8, beat: true), Spec(k: 160, words: 4, beat: true)])
        let bt = EndgameClockTests.timeline(beats)
        XCTAssertNotNil(Self.caption(beats, bt, at: 150))
        XCTAssertNil(Self.caption(beats, bt, at: 160))
    }

    func test_crowd_aBeatGivesWayToAFullMoment_wholly_neverFlashedAndCut() {
        // The beat needs 3.36 s and a full moment is due 1.25 s in.
        let b = Self.room([Spec(k: 150, words: 8, beat: true), Spec(k: 160, words: 4)])
        let tl = EndgameClockTests.timeline(b)
        XCTAssertNil(Self.caption(b, tl, at: 150), "a beat never delays a full moment")
        XCTAssertEqual(Self.caption(b, tl, at: 160)!.at, tl.uFirst(161), accuracy: 1e-9)
        // With room to be read first, both are told.
        let apart = Self.room([Spec(k: 150, words: 8, beat: true), Spec(k: 180, words: 4)])
        let at = EndgameClockTests.timeline(apart)
        XCTAssertNotNil(Self.caption(apart, at, at: 150))
        XCTAssertEqual(Self.caption(apart, at, at: 180)!.at, at.uFirst(181), accuracy: 1e-9)
    }

    func test_crowd_aMomentToldLiveOpensPartway_toLetTheLineBeforeItBeRead() {
        // A run over keystrokes 160 to 185, told live; a 3-word beat lands ten keystrokes before.
        let b = Self.room([Spec(k: 150, words: 3, beat: true), Spec(k: 185, words: 6, run: 26)])
        let tl = EndgameClockTests.timeline(b)
        let beat = Self.caption(b, tl, at: 150)!
        let run = Self.caption(b, tl, at: 185)!
        XCTAssertEqual(beat.light, 1.6, accuracy: 1e-9, "the beat is read whole")
        XCTAssertTrue(run.live)
        XCTAssertEqual(run.at, beat.at + beat.light, accuracy: 1e-9, "the run opens as the beat goes")
        XCTAssertGreaterThan(run.open, 161, "partway into its stretch")
        XCTAssertEqual(
            run.at + run.light, tl.uFirst(186) + Self.n.resolve, accuracy: 1e-9,
            "and still goes RESOLVE after its event")
    }

    func test_crowd_aMomentToldLiveBehindALongLine_opensUpToWaitMostAfterItsEvent() {
        // An 8-word line stands 3.36 s. A run over keystrokes 155 to 170 is told live: it is due
        // 0.6 s in, and its last square lands 2.5 s in. It opens as the line goes, 0.86 s after
        // its event, and is read whole.
        let b = Self.room([Spec(k: 150, words: 8), Spec(k: 170, words: 6, run: 16)])
        let tl = EndgameClockTests.timeline(b)
        let first = Self.caption(b, tl, at: 150)!
        let run = Self.caption(b, tl, at: 170)!
        XCTAssertEqual(run.at, first.at + first.read, accuracy: 1e-9)
        XCTAssertEqual(run.light, 0.5 + 6 / 2.8, accuracy: 1e-9)
        // One whose event ends sooner would open more than WAIT_MOST after it: not told.
        let late = Self.room([Spec(k: 150, words: 8), Spec(k: 166, words: 6, run: 12)])
        XCTAssertNil(Self.caption(late, EndgameClockTests.timeline(late), at: 166))
    }

    func test_speed_readingDoesNotSpeedUp_soFasterPlayTellsFewerLines_eachWhole() {
        let b = Self.room([Spec(k: 100, words: 8, beat: true), Spec(k: 130, words: 6, beat: true)])
        let slow = EndgameClockTests.timeline(b, speed: 1)
        XCTAssertNotNil(Self.caption(b, slow, at: 100))
        XCTAssertNotNil(Self.caption(b, slow, at: 130))
        // At 4x the second is due 0.94 s into a 3.36 s read: past WAIT_MOST, so it is not told.
        let fast = EndgameClockTests.timeline(b, speed: 4)
        let first = Self.caption(b, fast, at: 100)!
        XCTAssertEqual(fast.wall(first.light), 0.5 + 8 / 2.8, accuracy: 1e-9)
        XCTAssertNil(Self.caption(b, fast, at: 130))
    }

    // MARK: - Quiet

    static func quiet(_ b: EndgameClockTests.Built) -> EndgamePick {
        b.rows.compactMap(\.rendered).first { $0.pick.kind == "silence" }!.pick
    }

    func test_quiet_theBoardRestsQuietBeat_andItsLineStandsThroughTheRestAndResolve() {
        XCTAssertEqual(Self.n.quietBeat, 1.8)
        let b = Self.room([Spec(k: 150, words: 3, kind: "silence")], gaps: [150: 163])
        let tl = EndgameClockTests.timeline(b)
        let c = Self.caption(b, tl, at: 150)!
        XCTAssertTrue(c.live)
        XCTAssertEqual(c.at, tl.uFirst(150), accuracy: 1e-9, "as the board goes quiet")
        XCTAssertEqual(tl.uFirst(151) - tl.uFirst(150), 1.8, accuracy: 1e-9)
        XCTAssertEqual(c.read, 1.8 + Self.n.resolve, accuracy: 1e-9)
        XCTAssertNil(tl.stamp(at: tl.uFirst(150) + 0.5), "its line says it, no stamp says it twice")
        // At any speed the line stands through the rest and RESOLVE after it.
        for speed in [0.5, 2.0, 4.0] {
            let s = EndgameClockTests.timeline(b, speed: speed)
            let q = Self.caption(b, s, at: 150)!
            XCTAssertTrue(q.live, "\(speed)")
            XCTAssertEqual(q.read, max(1.6, 1.8 / speed + Self.n.resolve), accuracy: 1e-9, "\(speed)")
        }
    }

    func test_quiet_itsSpanLandsInTheFirstQuietCountOfTheRest_easingOut_thenStandsStill() {
        XCTAssertEqual(EndgameLive.quietCount, 0.6)
        let log = EndgameLiveTests.log { $0[40].gap = 600 }
        let at = log.events[40].atSeconds
        let pick = EndgamePick(
            slot: "stall", kind: "silence", atSeconds: at, playFromSeconds: at, cells: [40],
            sentences: [EndgameSentence(key: "quiet.gap", args: ["span": EndgameLiveTests.span(600)])])
        func span(_ pos: Double) -> Double {
            guard case .object(let m)? = EndgameLive.told(pick, log: log, at: pos).sentences[0].args["span"],
                case .number(let s)? = m["duration"]
            else { return -1 }
            return s
        }
        // Ease-out: well past half the span a quarter of the way through the count.
        XCTAssertGreaterThan(span(40.15), 300)
        XCTAssertLessThan(span(40.15), 600)
        XCTAssertGreaterThan(span(40.3), span(40.15))
        // Landed by QUIET_COUNT of the rest, and still for what is left of it.
        XCTAssertEqual(span(40.6), 600)
        XCTAssertEqual(span(40.8), 600)
        XCTAssertEqual(span(40.99), 600)
        XCTAssertEqual(EndgameLive.told(pick, log: log, at: 41), pick)
    }

    func test_quiet_theClockThePillReadsRunsWithTheLine() {
        let b = Self.room([Spec(k: 150, words: 3, kind: "silence")], gaps: [150: 163])
        let tl = EndgameClockTests.timeline(b)
        let from = b.log.events[149].atSeconds
        XCTAssertEqual(tl.clock(b.log, at: 150), from, accuracy: 1e-9)
        XCTAssertEqual(tl.clock(b.log, at: 150.6), from + 163, accuracy: 1e-6, "landed with the line")
        XCTAssertEqual(tl.clock(b.log, at: 150.9), from + 163, accuracy: 1e-6)
        XCTAssertGreaterThan(tl.clock(b.log, at: 150.15), from + 163 * 0.5)
        // Anywhere else it is the solve clock at the board.
        XCTAssertEqual(tl.clock(b.log, at: 100.5), b.log.toSeconds(100.5), accuracy: 1e-9)
    }

    func test_quiet_aSilenceThatIsNotToldTakesThePlainBeatAndItsStamp() {
        // A 13-word line opens just before the quiet: the silence cannot be told behind it.
        let b = Self.room(
            [Spec(k: 146, words: 13), Spec(k: 150, words: 3, kind: "silence")], gaps: [150: 163])
        let tl = EndgameClockTests.timeline(b)
        XCTAssertNil(Self.caption(b, tl, at: 150))
        XCTAssertEqual(tl.uFirst(151) - tl.uFirst(150), Self.n.beat, accuracy: 1e-9)
        XCTAssertEqual(tl.stamp(at: tl.uFirst(150) + 0.1)?.seconds, 163)
    }

    func test_quiet_aSilenceToldAsABeat_opensAsTheQuietBegins_onThePlainBeat_withNoStamp() {
        let b = Self.room([Spec(k: 150, words: 3, beat: true, kind: "silence")], gaps: [150: 163])
        let tl = EndgameClockTests.timeline(b)
        let c = Self.caption(b, tl, at: 150)!
        XCTAssertFalse(c.live)
        XCTAssertEqual(c.at, tl.uFirst(150), accuracy: 1e-9, "as the board goes quiet")
        XCTAssertEqual(tl.uFirst(151) - tl.uFirst(150), Self.n.beat, accuracy: 1e-9, "a beat slows nothing")
        XCTAssertEqual(c.read, 1.6, accuracy: 1e-9)
        XCTAssertNil(tl.stamp(at: tl.uFirst(150) + 0.1), "its line says it")
        XCTAssertEqual(EndgameLive.told(Self.quiet(b), log: b.log, at: 150.5), Self.quiet(b), "as sent")
    }

    // MARK: - Ten to go

    func test_tenToGo_isToldInsideTheEndZone_whenItCanBeReadBeforeTheLastLetter() {
        // Ten squares left with ten keystrokes to play: 2.2 s to the last letter at 1x.
        let b = Self.room([
            Spec(k: 361, words: 3, beat: true, kind: "ten-to-go"), Spec(k: 355, words: 3, beat: true),
        ])
        let tl = EndgameClockTests.timeline(b)
        let c = Self.caption(b, tl, at: 361)!
        XCTAssertGreaterThan(c.at, tl.endZone, "inside the end zone")
        XCTAssertEqual(c.at, tl.uFirst(362), accuracy: 1e-9)
        XCTAssertLessThanOrEqual(c.at + c.light, tl.landed + 1e-9, "gone before the finish")
        XCTAssertEqual(c.read, 1.6, accuracy: 1e-9)
        XCTAssertNil(Self.caption(b, tl, at: 355), "no other moment opens in the end zone")
        // At 2x the last ten play in 1.1 s: it cannot be read, so it is not told.
        XCTAssertNil(Self.caption(b, EndgameClockTests.timeline(b, speed: 2), at: 361))
    }
}
