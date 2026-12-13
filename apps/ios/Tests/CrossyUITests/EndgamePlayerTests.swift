import Foundation
import XCTest

@testable import CrossyUI

// The controller the surface draws from: one answer a frame, the log and the board together. These
// hold "the board and the log are one position" through every motion the surface can be in (play,
// a glide, a finger, rest), not only through the pacing functions underneath.

@MainActor
final class EndgamePlayerTests: XCTestCase {
    private func player(_ key: String = "seven") -> EndgamePlayer {
        let st = EndgamePaceTests.room(key)
        let p = EndgamePlayer(log: st.log, rows: st.rows, numbers: EndgamePaceTests.numbers)
        p.layout(centres: st.centres)
        return p
    }

    /// Off the rest of a pick that plays its lead-in under itself, a frame's board is exactly
    /// what a scrub shows at the frame's log place.
    private func assertOnePosition(
        _ p: EndgamePlayer, _ f: EndgamePlayer.Frame, file: StaticString = #filePath, line: UInt = #line
    ) {
        if f.lit >= 0 { return }
        let scrub = EndgamePace.boardAt(p.schedule, p.log, p.centres, f.y)
        if f.pos == scrub { return }
        // The instant the log leaves a pick it rested on: the pick's moment, never behind.
        XCTAssertTrue(p.rows[EndgamePace.locate(p.centres, f.y).row].isPick, file: file, line: line)
        XCTAssertGreaterThanOrEqual(f.pos, scrub, file: file, line: line)
    }

    func test_opensAtRestOnTheFinishedBoard_withThePickDots() {
        let p = player()
        let f = p.frame(at: 0)
        XCTAssertEqual(f.lit, p.endRow)
        XCTAssertEqual(f.pos, Double(p.log.count))
        XCTAssertTrue(p.atRestOnFinish(at: 0))
    }

    func test_play_fromTheEndRowStartsAtTheTop_andEveryFrameIsOnePosition() {
        let p = player()
        p.play(at: 100)
        XCTAssertTrue(p.isPlaying)
        XCTAssertFalse(p.atRestOnFinish(at: 100))
        var before = -1.0
        var t = 100.0
        var frames = 0
        while t < 100 + p.schedule.total + 1 {
            let f = p.frame(at: t)
            assertOnePosition(p, f)
            XCTAssertGreaterThanOrEqual(f.pos, before - 1e-9)
            before = f.pos
            // Lit squares belong to the row at rest on the line, and only a pick or the end row
            // rests during play.
            if f.lit >= 0 {
                XCTAssertFalse(p.rows[f.lit].isWord)
                XCTAssertEqual(f.y, p.centres[f.lit], accuracy: 1e-6)
            }
            frames += 1
            t += 1.0 / 120
        }
        XCTAssertGreaterThan(frames, 1000)
        XCTAssertTrue(p.frame(at: t).finished)
        p.settle(at: t)
        XCTAssertEqual(p.motion, .still)
        XCTAssertTrue(p.atRestOnFinish(at: t))
    }

    func test_play_fromARowStartsAtItsArrival_andTheLogDoesNotJump() {
        let p = player()
        p.land(on: 10)
        let before = p.frame(at: 0)
        p.play(at: 0)
        let after = p.frame(at: 0)
        XCTAssertEqual(after.y, before.y, accuracy: 1e-6)
        XCTAssertEqual(after.playSecond, p.schedule.legs[10].arrive, accuracy: 1e-9)
    }

    func test_pause_stopsWhereTheLogIsAndSettlesOnARow_thenLightsIt() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        p.pause(at: 7.3)
        let gliding = p.frame(at: 7.3)
        XCTAssertFalse(gliding.playing)
        XCTAssertEqual(gliding.lit, -1)
        let end = 7.3 + EndgameTiming.glide
        XCTAssertTrue(p.frame(at: end).finished)
        p.settle(at: end)
        let rest = p.frame(at: end)
        XCTAssertGreaterThanOrEqual(rest.lit, 0)
        XCTAssertEqual(rest.pos, p.schedule.at[rest.lit])
        XCTAssertEqual(EndgamePace.litCells(p.rows[rest.lit]).isEmpty, p.rows[rest.lit].isEnd)
    }

    func test_aGlide_theBoardFollowsTheLogAllTheWay() {
        let p = player()
        p.land(on: p.endRow)
        let target = p.step(1, at: 0)
        XCTAssertTrue(p.rows[target].isPick)
        var t = 0.0
        while t <= EndgameTiming.glide {
            let f = p.frame(at: t)
            XCTAssertEqual(f.pos, EndgamePace.boardAt(p.schedule, p.log, p.centres, f.y))
            XCTAssertEqual(f.lit, -1, "nothing is lit while the log moves")
            t += 1.0 / 120
        }
        p.settle(at: EndgameTiming.glide)
        XCTAssertEqual(p.frame(at: 1).lit, target)
    }

    func test_steps_formARing_andCountFromTheRowAGlideIsHeadedFor() {
        let p = player()
        let picks = p.rows.indices.filter { p.rows[$0].isPick }
        p.land(on: p.endRow)
        XCTAssertEqual(p.step(1, at: 0), picks[0])
        // A second press mid-glide counts from where the first is going.
        XCTAssertEqual(p.step(1, at: 0.05), picks[1])
        XCTAssertEqual(p.step(-1, at: 0.06, travel: false), picks[0])
        XCTAssertEqual(p.step(-1, at: 0.07, travel: false), p.endRow)
    }

    func test_aFingerTakesOverAtOnce_pausesPlay_andTheBoardIsTheScrub() {
        let p = player()
        p.land(on: 0)
        p.play(at: 0)
        p.beginDrag(at: 4)
        XCTAssertFalse(p.isPlaying)
        let start = p.frame(at: 4)
        for dy in stride(from: 0.0, through: -400, by: -7) {
            p.drag(by: dy)
            let f = p.frame(at: 4)
            XCTAssertTrue(f.instant)
            XCTAssertEqual(f.lit, -1)
            XCTAssertEqual(
                f.pos, EndgamePace.boardAt(p.schedule, p.log, p.centres, f.y, snap: EndgamePlayer.atRest))
        }
        XCTAssertGreaterThan(p.frame(at: 4).y, start.y)
        p.endDrag(predicted: -460, at: 5)
        p.settle(at: 6)
        let rest = p.frame(at: 6)
        XCTAssertGreaterThanOrEqual(rest.lit, 0, "it snaps to a row and lights it")
        XCTAssertEqual(rest.y, p.centres[rest.lit], accuracy: 1e-9)
    }

    func test_aTapDuringPlaySkipsAhead_andAPressHoldsPlay() {
        let p = player()
        // From the finished board, play starts at the top: play second 0 at time 0.
        p.play(at: 0)
        let picks = p.rows.indices.filter { p.rows[$0].isPick }
        let second = p.schedule.legs[picks[1]]
        // Between holds, a tap jumps to the next pick's arrival.
        let t = second.start
        p.skip(at: t)
        XCTAssertEqual(p.frame(at: t).playSecond, second.arrive, accuracy: 1e-9)
        // A press holds the play second still for as long as it lasts.
        p.hold(true, at: t + 0.1)
        XCTAssertEqual(p.frame(at: t + 2).playSecond, second.arrive + 0.1, accuracy: 1e-9)
        p.hold(false, at: t + 2)
        XCTAssertEqual(p.frame(at: t + 2.5).playSecond, second.arrive + 0.6, accuracy: 1e-9)
    }

    func test_aNewLayoutKeepsTheLogOnItsRow() {
        let p = player()
        p.land(on: 12)
        p.layout(centres: p.centres.map { $0 * 1.5 + 10 })
        XCTAssertEqual(p.frame(at: 0).lit, 12)
    }

    // MARK: - Taking up an old player's place

    // The surface builds its model again when the roster or the ground changes, and a new model
    // has a new player. The new player takes up the old one's place and motion, so a name landing
    // mid-play moves nothing on screen.

    func test_resume_atRest_keepsTheRowAndTheMeasuredLayout() {
        let old = player()
        old.land(on: 12)
        let new = player()
        new.layout(centres: new.centres.map { $0 * 3 })
        new.resume(from: old, at: 0)
        XCTAssertEqual(new.centres, old.centres, "the log's layout is the old one's until it is measured again")
        XCTAssertEqual(new.frame(at: 0), old.frame(at: 0))
        XCTAssertEqual(new.frame(at: 0).lit, 12)
    }

    func test_resume_inPlay_carriesOnFrameForFrame() {
        let old = player()
        old.land(on: 10)
        old.play(at: 0)
        let new = player()
        new.resume(from: old, at: 3)
        XCTAssertTrue(new.isPlaying)
        for t in stride(from: 3.0, through: 9, by: 0.25) {
            XCTAssertEqual(new.frame(at: t), old.frame(at: t))
        }
    }

    /// A name sets how long play holds on its sentence, so the new schedule is not the old one.
    /// Play carries on from the same place on the log, and a press still holds it.
    func test_resume_inPlayOnAnotherSchedule_carriesOnFromTheSamePlaceOnTheLog() {
        let st = EndgamePaceTests.room("seven")
        let old = player()
        old.land(on: 10)
        old.play(at: 0)
        var slower = EndgamePaceTests.numbers
        slower.readRate /= 2
        let new = EndgamePlayer(log: st.log, rows: st.rows, numbers: slower)
        XCTAssertNotEqual(new.schedule, old.schedule)
        new.resume(from: old, at: 3)
        XCTAssertTrue(new.isPlaying)
        XCTAssertEqual(new.centres, old.centres)
        let was = old.frame(at: 3)
        let now = new.frame(at: 3)
        XCTAssertEqual(now.y, was.y, accuracy: 1e-6)
        XCTAssertEqual(now.ink, was.ink)
        XCTAssertGreaterThan(new.frame(at: 4).y, now.y, "it plays on")

        old.hold(true, at: 3)
        let held = EndgamePlayer(log: st.log, rows: st.rows, numbers: slower)
        held.resume(from: old, at: 3.5)
        XCTAssertEqual(held.frame(at: 5).y, held.frame(at: 3.5).y, accuracy: 1e-6)
    }

    /// Play that has reached the finished board lands there rather than starting over.
    func test_resume_inPlayAtTheVeryEnd_landsOnTheFinishedBoard() {
        let st = EndgamePaceTests.room("seven")
        let old = player()
        old.play(at: 0)
        var slower = EndgamePaceTests.numbers
        slower.readRate /= 2
        let new = EndgamePlayer(log: st.log, rows: st.rows, numbers: slower)
        new.resume(from: old, at: old.schedule.total + 0.05)
        XCTAssertFalse(new.isPlaying)
        XCTAssertTrue(new.atRestOnFinish(at: old.schedule.total + 0.05))
    }

    func test_resume_heldUnderAPress_staysHeld_andTheReleaseLetsItGo() {
        let old = player()
        old.play(at: 0)
        old.hold(true, at: 2)
        let new = player()
        new.resume(from: old, at: 3)
        XCTAssertEqual(new.frame(at: 4).playSecond, 2, accuracy: 1e-9)
        new.hold(false, at: 5)
        XCTAssertEqual(new.frame(at: 6).playSecond, 3, accuracy: 1e-9)
    }

    func test_resume_midGlide_landsWhereTheGlideWasGoing() {
        let old = player()
        old.land(on: old.endRow)
        let target = old.step(1, at: 0)
        let new = player()
        new.resume(from: old, at: 0.1)
        XCTAssertEqual(new.frame(at: 0.15), old.frame(at: 0.15))
        new.settle(at: EndgameTiming.glide)
        XCTAssertEqual(new.frame(at: 1).lit, target)
    }

    func test_resume_underAFinger_theDragCarriesOn() {
        let old = player()
        old.land(on: 12)
        old.beginDrag(at: 0)
        old.drag(by: -60)
        let new = player()
        new.resume(from: old, at: 0.5)
        new.drag(by: -120)
        old.drag(by: -120)
        XCTAssertEqual(new.frame(at: 1), old.frame(at: 1))
    }

    func test_resume_beforeTheLogIsMeasured_stillOnTheStandIn() {
        let st = EndgamePaceTests.room("seven")
        let old = EndgamePlayer(log: st.log, rows: st.rows, numbers: EndgamePaceTests.numbers)
        old.land(on: 5)
        let new = EndgamePlayer(log: st.log, rows: st.rows, numbers: EndgamePaceTests.numbers)
        new.resume(from: old, at: 0)
        XCTAssertEqual(new.frame(at: 0).lit, 5)
        // The measured layout, when it comes, keeps the row.
        new.layout(centres: st.centres)
        XCTAssertEqual(new.frame(at: 0).lit, 5)
    }

    /// A log whose rows differ (a pick this build cannot say): the same row by identity, playing
    /// if it was playing.
    func test_resume_intoOtherRows_findsTheSameRow_andPlaysIfItWasPlaying() {
        let st = EndgamePaceTests.room("seven")
        let old = player()
        let dropped = try! XCTUnwrap(st.rows.firstIndex { $0.isPick })
        let row = try! XCTUnwrap(st.rows.indices.last { $0 > dropped && st.rows[$0].isWord })
        old.land(on: row)
        var fewer = st.rows
        fewer.remove(at: dropped)
        let new = EndgamePlayer(log: st.log, rows: fewer, numbers: EndgamePaceTests.numbers)
        new.resume(from: old, at: 0)
        XCTAssertEqual(new.frame(at: 0).lit, row - 1)
        XCTAssertEqual(new.rows[row - 1], st.rows[row])

        old.play(at: 0)
        let playing = EndgamePlayer(log: st.log, rows: fewer, numbers: EndgamePaceTests.numbers)
        playing.resume(from: old, at: 1)
        XCTAssertTrue(playing.isPlaying)
    }
}

extension EndgameRow {
    var isEnd: Bool { if case .end = self { true } else { false } }
}
