import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The replay's honest rules on iOS (ENDGAME-SURFACE.md sections 2.3 and 2.5): a moment plays only
// when play crosses its start going forward; the last stretch belongs to the finish, which holds
// END_HOLD and waits for nothing; a moment stands its line's reading time, one at a time in the
// strip (EndgameReadingTests holds the reading rules); and the board is veiled only for a moment
// the person stopped on.

final class EndgameReplayRulesTests: XCTestCase {
    static let n = EndgameClockNumbers.ios

    static func synthetic(_ picksAt: [Int], text: String = "Ana and Bo placed twelve squares.")
        -> EndgameClockTests.Built
    {
        EndgameClockTests.synthetic(372, spacing: 3, picksAt: picksAt, text: text)
    }

    static func row(_ b: EndgameClockTests.Built, slot: String = "run", at k: Int) -> Int {
        b.rows.firstIndex { $0.rendered?.pick.slot == slot && $0.rendered?.pick.atSeconds == b.log.events[k].atSeconds }!
    }

    // MARK: - Rewind: a moment plays only when play crosses its start going forward

    func test_rewind_playFromAfterAMomentsStart_showsNothingForIt() {
        let b = Self.synthetic([150])
        let run = Self.row(b, at: 150)
        // The run lands at position 151. Play from 152: it has passed.
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, from: 152)
        XCTAssertFalse(tl.captions.contains { $0.row == run })
        for u in stride(from: tl.uFirst(152), to: tl.total, by: 0.05) {
            XCTAssertNotEqual(tl.caption(at: u)?.row, run, "at \(u)")
            XCTAssertNotEqual(tl.lit(at: u), run, "at \(u)")
        }
    }

    func test_rewind_playFromExactlyAMomentsStart_showsNothingForIt() {
        let b = Self.synthetic([150])
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, from: 151)
        XCTAssertFalse(tl.captions.contains { $0.row == Self.row(b, at: 150) })
    }

    func test_rewind_playFromBeforeAMoment_crossesIt_soItPlays() {
        let b = Self.synthetic([150])
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, from: 140)
        let run = tl.captions.first { $0.row == Self.row(b, at: 150) }
        XCTAssertEqual(run?.at ?? -1, tl.uFirst(151), accuracy: 1e-9)
        // The opening, long passed, does not.
        XCTAssertFalse(tl.captions.contains { b.rows[$0.row].rendered?.pick.slot == "opening" })
    }

    func test_rewind_aPlayBuiltAgainKeepsItsStart_andNeverBringsAPassedMomentBack() {
        let b = Self.synthetic([150, 250])
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, from: 152)
        let u = tl.uFirst(200)
        let next = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: Self.n, speed: 2, resume: tl.state(at: u))
        XCTAssertFalse(next.captions.contains { $0.row == Self.row(b, at: 150) })
        XCTAssertTrue(next.captions.contains { $0.row == Self.row(b, at: 250) })
    }

    func test_rewind_aPlayBuiltAgainMidMoment_keepsItUp_withItsAge() {
        let b = Self.synthetic([150])
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n)
        let run = tl.captions.first { $0.row == Self.row(b, at: 150) }!
        let u = run.at + 1
        let next = EndgameClock.Timeline(
            rows: b.rows, log: b.log, numbers: Self.n, speed: 2, resume: tl.state(at: u))
        let up = next.caption(at: next.resumedAt)
        XCTAssertEqual(up?.row, run.row)
        XCTAssertEqual(up?.age ?? 0, 1, accuracy: 1e-6, "in wall seconds")
        XCTAssertEqual(next.captions.first { $0.row == run.row }?.read ?? 0, run.read, accuracy: 1e-9)
    }

    @MainActor
    func test_rewind_playAtRestOnAMomentsRow_replaysItFromItsLeadIn() {
        let b = Self.synthetic([150])
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        let row = Self.row(b, at: 150)
        p.land(on: row)
        p.play(at: 10)
        let lead = b.log.toPosition(b.rows[row].rendered!.pick.playFromSeconds)
        XCTAssertEqual(p.frame(at: 10).pos, lead, accuracy: 1e-9, "from just before its start")
        XCTAssertLessThan(lead, 151)
        var t = 10.0
        while t < 20, p.frame(at: t).caption?.row != row { t += 1.0 / 60 }
        XCTAssertEqual(p.frame(at: t).caption?.row, row, "it plays as play crosses it")
    }

    @MainActor
    func test_rewind_playAtRestAfterAMoment_neverShowsIt() {
        let b = Self.synthetic([150])
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        let run = Self.row(b, at: 150)
        let after = b.rows.firstIndex { $0.isWord && $0.t > b.log.events[150].atSeconds }!
        p.land(on: after)
        p.play(at: 10)
        var t = 10.0
        while t < 70, !p.frame(at: t).finished {
            XCTAssertNotEqual(p.frame(at: t).caption?.row, run, "at \(t)")
            XCTAssertNotEqual(p.frame(at: t).lit, run, "at \(t)")
            t += 1.0 / 30
        }
    }

    // MARK: - The end belongs to the finish

    func test_endZone_noMomentButTheFinishStandsInTheLast12KeystrokesOrTheLast4Seconds() {
        let b = Self.synthetic([200, 300, 330, 365])
        for speed in [0.5, 1, 2] {
            let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, speed: speed)
            let zone = min(tl.uFirst(Double(b.log.count - 12)), tl.landed - Self.n.zone * speed)
            XCTAssertEqual(tl.endZone, zone, accuracy: 1e-9, "speed \(speed)")
            for c in tl.captions where b.rows[c.row].rendered?.pick.slot != "finish" {
                XCTAssertLessThanOrEqual(c.at + c.light, zone + 1e-9, "speed \(speed) row \(c.row)")
            }
        }
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n)
        let shown = Set(tl.captions.map(\.row))
        XCTAssertTrue(shown.contains(Self.row(b, at: 200)))
        XCTAssertTrue(shown.contains(Self.row(b, at: 300)))
        // 330 opens before the zone but cannot finish before it; 365 opens in it.
        XCTAssertFalse(shown.contains(Self.row(b, at: 330)))
        XCTAssertFalse(shown.contains(Self.row(b, at: 365)))
        XCTAssertTrue(shown.contains(Self.row(b, slot: "finish", at: 371)))
        // A moment kept out of the play keeps its row.
        XCTAssertEqual(b.rows.filter(\.isPick).count, 6)
    }

    func test_end_theFinishedBoardHoldsEndHold_forTheFinishAlone_neverWaitingForAnEarlierCaption() {
        let long = "Ana and Bo placed twelve squares in a run of a minute and then wrote it all over again."
        let b = Self.synthetic([360, 368], text: long)
        for speed in [0.5, 1, 2] {
            let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n, speed: speed)
            XCTAssertEqual(tl.wall(tl.total - tl.landed), Self.n.endHold, accuracy: 1e-9)
            let finish = Self.row(b, slot: "finish", at: 371)
            for u in stride(from: tl.landed, to: tl.total, by: 0.05) {
                XCTAssertEqual(tl.caption(at: u)?.row, finish, "at \(u)")
                XCTAssertEqual(tl.lit(at: u), finish, "at \(u)")
            }
            XCTAssertEqual(tl.caption(at: tl.total)?.row, finish)
        }
        XCTAssertEqual(Self.n.endHold, 2.5)
    }

    func test_end_everyRoomsFinishedBoardHoldsEndHold() {
        for key in EndgameClockTests.rooms + EndgameClockTests.shapes {
            let b = EndgameClockTests.told(key)
            let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n)
            XCTAssertEqual(tl.wall(tl.total - tl.landed), Self.n.endHold, accuracy: 1e-9, key)
            for c in tl.captions where b.rows[c.row].rendered?.pick.slot != "finish" {
                XCTAssertLessThanOrEqual(c.at + c.light, tl.endZone + 1e-9, "\(key) row \(c.row)")
            }
        }
    }

    // MARK: - A moment stands its reading time

    func test_stand_aMomentAtAnInstantStandsItsLinesReadingTime() {
        let brief = Self.synthetic([150], text: "Ana ran.")
        let short = EndgameClock.Timeline(rows: brief.rows, log: brief.log, numbers: Self.n)
        let long = Self.synthetic(
            [150], text: String(repeating: "Ana and Bo placed twelve squares in a run. ", count: 4))
        let lt = EndgameClock.Timeline(rows: long.rows, log: long.log, numbers: Self.n)
        let a = short.captions.first { $0.row == Self.row(long, at: 150) }!
        let c = lt.captions.first { $0.row == Self.row(long, at: 150) }!
        XCTAssertEqual(a.read, Self.n.standMin, accuracy: 1e-9, "two words: the floor")
        XCTAssertEqual(c.read, Self.n.standMax, accuracy: 1e-9, "thirty-six words: the cap")
    }

    func test_stand_heldBetweenOnePointSixAndFourPointFive() {
        XCTAssertEqual(Self.n.standMin, 1.6)
        XCTAssertEqual(Self.n.standMax, 4.5)
        XCTAssertEqual(EndgameClock.standTime(need: 2, liveSpan: nil, Self.n).stand, 2)
        XCTAssertFalse(EndgameClock.standTime(need: 2, liveSpan: nil, Self.n).live)
        // Live: its own play and RESOLVE, never under its reading time.
        XCTAssertEqual(EndgameClock.standTime(need: 2, liveSpan: 0.1, Self.n).stand, 2)
        XCTAssertEqual(EndgameClock.standTime(need: 2, liveSpan: 1.5, Self.n).stand, 2.7, accuracy: 1e-9)
        XCTAssertTrue(EndgameClock.standTime(need: 2, liveSpan: 1.5, Self.n).live)
        XCTAssertTrue(EndgameClock.standTime(need: 2, liveSpan: 3.2, Self.n).live)
        // Longer than STAND_MAX allows: told at its end, for its reading time.
        XCTAssertEqual(EndgameClock.standTime(need: 2, liveSpan: 3.4, Self.n).stand, 2)
        XCTAssertFalse(EndgameClock.standTime(need: 2, liveSpan: 3.4, Self.n).live)
        for key in EndgameClockTests.rooms + EndgameClockTests.shapes {
            let b = EndgameClockTests.told(key)
            let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n)
            for c in tl.captions {
                XCTAssertGreaterThanOrEqual(c.read, Self.n.standMin - 1e-9, "\(key) row \(c.row)")
                // A silence stands through its rest and RESOLVE; nothing else passes the cap.
                let most = max(Self.n.standMax, Self.n.quietBeat + Self.n.resolve)
                XCTAssertLessThanOrEqual(c.read, most + 1e-9, "\(key) row \(c.row)")
            }
        }
    }

    // MARK: - One at a time, and nothing stops the board

    func test_strip_oneLineAtATime_eachReadWhole_andTheBoardKeepsPace() {
        // "Ana and Bo placed twelve squares." stands 2.64 s. 152 and 154 are due inside it and
        // past WAIT_MOST: not told. 170 is due 2.5 s in and waits. 200 is on time.
        let b = Self.synthetic([150, 152, 154, 170, 200])
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: Self.n)
        let lands = EndgameClockTests.lands(tl, 300)
        for k in 2..<300 { XCTAssertEqual(lands[k] - lands[k - 1], tl.step, accuracy: 1e-9, "\(k)") }
        let need = EndgameClock.readTime(words: 6, Self.n)
        func cap(_ k: Int) -> EndgameClock.Caption? {
            let r = Self.row(b, at: k)
            return tl.captions.first { $0.row == r }
        }
        XCTAssertEqual(cap(150)!.at, tl.uFirst(151), accuracy: 1e-9)
        XCTAssertEqual(cap(150)!.light, need, accuracy: 1e-9, "read whole")
        XCTAssertNil(cap(152))
        XCTAssertNil(cap(154))
        XCTAssertEqual(cap(170)!.at, cap(150)!.at + need, accuracy: 1e-9, "it waits for the one up")
        XCTAssertEqual(tl.caption(at: cap(170)!.at - 0.01)?.row, Self.row(b, at: 150))
        XCTAssertEqual(tl.caption(at: cap(170)!.at + 0.01)?.row, Self.row(b, at: 170))
        XCTAssertEqual(tl.lit(at: cap(170)!.at + 0.01), Self.row(b, at: 170))
        // One far enough off is told on time.
        XCTAssertEqual(cap(200)!.at, tl.uFirst(201), accuracy: 1e-9)
        // A moment kept out of the play keeps its row.
        XCTAssertEqual(b.rows.filter(\.isPick).count, 7)
    }

    // MARK: - The strip on a phone

    func test_strip_isOneLineUnderTheBoard_under56Tall_inFifteenToSeventeenPoint() {
        XCTAssertEqual(EndgameStrip.sizes, [17, 16, 15])
        let band = EndgamePaperNumbers.ios.runningLine
        XCTAssertLessThan(band, 56)
        // Its last resort, two lines at fifteen points at the most it grows with the text size,
        // still fits the band, so a line is never clipped.
        XCTAssertGreaterThanOrEqual(band, 2 * EndgameType.line(15 * EndgameStrip.most, .headline))
    }

    /// The page keeps no caption room: the line sits in the middle of what shows on a phone.
    func test_strip_thePageNeverClears_theLineIsTheMiddleOfWhatShows() {
        let phones: [(CGSize, SolveSafeArea)] = [
            (CGSize(width: 393, height: 852), SolveSafeArea(top: 59, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 62, bottom: 34)),
        ]
        for (screen, safe) in phones {
            let place = EndgameSurface.page(in: SolveLayout.make(screen: screen, safeArea: safe))
            let p = EndgamePaperPage(
                numbers: .ios, width: place.frame.width, height: place.frame.height,
                safeBottom: place.safeBottom, margin: 60, textScale: 1, wideTags: false)
            XCTAssertEqual(p.line(longest: 60, sentence: 22), p.glassTop / 2, accuracy: 1e-9, "\(screen)")
        }
    }

    // MARK: - The veil

    func test_veil_noneWhilePlaying_theOutlineIsTheHighlight_onlyAMomentAtRestIsVeiled() {
        XCTAssertEqual(StageModule.veil(strong: false, dark: false, playing: true), 0)
        XCTAssertEqual(StageModule.veil(strong: false, dark: true, playing: true), 0)
        XCTAssertEqual(StageModule.veil(strong: false, dark: false, playing: false), 0.36)
        XCTAssertEqual(StageModule.veil(strong: false, dark: true, playing: false), 0.42)
        // A word open in Story keeps its strong veil.
        XCTAssertEqual(StageModule.veil(strong: true, dark: false, playing: true), 0.70)
    }
}
