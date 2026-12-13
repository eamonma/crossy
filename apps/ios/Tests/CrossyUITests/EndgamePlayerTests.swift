import Foundation
import XCTest

@testable import CrossyUI

// The controller the surface draws from, on the Metronome clock (ENDGAME-SURFACE.md sections 2.3
// to 2.6): one answer a frame, the log and the board together. During play the board is the
// clock's own position and the log arrives row by row; under a finger or a glide the board is
// read off the log by one map, and where control changes hands the board never jumps.

@MainActor
final class EndgamePlayerTests: XCTestCase {
    private func player(_ key: String = "seven", speed: Double = 1) -> EndgamePlayer {
        let b = EndgameClockTests.room(key)
        let p = EndgamePlayer(log: b.log, rows: b.rows, speed: speed)
        p.layout(centres: b.centres)
        return p
    }

    private func synthetic(picksAt: [Int]) -> EndgamePlayer {
        let b = EndgameClockTests.synthetic(372, spacing: 3, gapEvery: 100, gapSeconds: 50, picksAt: picksAt)
        let p = EndgamePlayer(log: b.log, rows: b.rows)
        p.layout(centres: b.centres)
        return p
    }

    func test_opensAtRestOnTheFinishedBoard_withThePickDots() {
        let p = player()
        let f = p.frame(at: 0)
        XCTAssertEqual(f.lit, p.endRow)
        XCTAssertEqual(f.pos, Double(p.log.count))
        XCTAssertNil(f.caption, "no caption before a play")
        XCTAssertTrue(p.atRestOnFinish(at: 0))
    }

    func test_play_fromTheEndRowStartsAtTheTop_theBoardIsTheClocksOwnPosition_andEndsOnTime() {
        for key in EndgameClockTests.rooms {
            let p = player(key)
            let tl = p.timeline
            p.play(at: 100)
            XCTAssertTrue(p.isPlaying)
            XCTAssertFalse(p.atRestOnFinish(at: 100))
            var before = -1.0
            var t = 100.0
            while !p.frame(at: t).finished, t < 100 + tl.total + 5 {
                let f = p.frame(at: t)
                XCTAssertTrue(f.playing)
                XCTAssertEqual(f.pos, tl.pos(t - 100), accuracy: 1e-9, key)
                XCTAssertGreaterThanOrEqual(f.pos, before - 1e-9, key)
                XCTAssertEqual(f.lit, tl.lit(at: t - 100), key)
                // Lit squares during play are a caption's, and only a pick has one.
                if f.lit >= 0 { XCTAssertTrue(p.rows[f.lit].isPick, key) }
                XCTAssertEqual(f.caption?.row, tl.caption(at: t - 100)?.row, key)
                XCTAssertEqual(f.left, (tl.total - (t - 100)), accuracy: 1e-6, key)
                before = f.pos
                t += 1.0 / 60
            }
            XCTAssertEqual(t - 100, tl.total, accuracy: 1.0 / 30, key)
            XCTAssertEqual(p.frame(at: t).pos, Double(p.log.count), accuracy: 1e-9, key)
            p.settle(at: t)
            XCTAssertEqual(p.motion, .still)
            XCTAssertTrue(p.atRestOnFinish(at: t), key)
        }
    }

    func test_end_theFinishCaptionStaysUpAtRest_untilTheLogMoves() {
        let p = player()
        p.play(at: 0)
        let end = p.timeline.total
        let last = p.timeline.captions.last!
        p.settle(at: end + 0.01)
        let rest = p.frame(at: end + 5)
        XCTAssertFalse(rest.playing)
        XCTAssertEqual(rest.caption?.row, last.row)
        XCTAssertEqual(rest.caption?.opacity ?? 0, 1)
        XCTAssertEqual(rest.caption?.age ?? 0, end + 5 - last.at, accuracy: 1e-6, "its age runs on")
        XCTAssertEqual(rest.lit, p.endRow)
        p.beginDrag(at: end + 6)
        XCTAssertNil(p.frame(at: end + 6).caption)
        p.endDrag(predicted: 0, at: end + 6)
        p.settle(at: end + 7)
        XCTAssertNil(p.frame(at: end + 7).caption, "gone once the log has moved")
    }

    func test_play_fromARowStartsAtItsArrival_andTheLogDoesNotJump() {
        let p = player()
        p.land(on: 10)
        let before = p.frame(at: 0)
        p.play(at: 0)
        let after = p.frame(at: 0)
        XCTAssertEqual(after.y, before.y, accuracy: 0.05)
        XCTAssertEqual(after.playSecond, p.timeline.arrivals[10], accuracy: 1e-9)
    }

    func test_pause_glidesForwardOntoTheRowInFlight_neverBack_thenLightsIt() {
        for key in EndgameClockTests.rooms {
            let p = player(key)
            for share in [0.17, 0.41, 0.73] {
                p.land(on: 0)
                p.play(at: 0)
                let t = p.timeline.total * share
                let before = p.frame(at: t)
                p.pause(at: t)
                var last = before.pos
                var u = t
                var f = p.frame(at: u)
                XCTAssertEqual(f.pos, before.pos, accuracy: 1e-9, "\(key): the board does not jump")
                while case .gliding = p.motion, !f.finished {
                    XCTAssertGreaterThanOrEqual(f.pos, last - 1e-9, key)
                    XCTAssertEqual(f.lit, -1, "nothing is lit while the log moves")
                    last = f.pos
                    u += 1.0 / 120
                    f = p.frame(at: u)
                }
                XCTAssertLessThanOrEqual(u - t, EndgameTiming.glide * 0.6 + 1.0 / 60)
                p.settle(at: u)
                let rest = p.frame(at: u)
                XCTAssertGreaterThanOrEqual(rest.lit, 0)
                XCTAssertEqual(rest.pos, p.positions[rest.lit], accuracy: 1e-9)
                XCTAssertGreaterThanOrEqual(rest.pos, before.pos - 1e-9)
                XCTAssertGreaterThanOrEqual(rest.y, before.y - 1e-6, "\(key): never back")
            }
        }
    }

    func test_aGlide_theBoardIsReadOffTheLogAllTheWay() {
        let p = player()
        p.land(on: p.endRow)
        let target = p.step(1, at: 0)
        XCTAssertTrue(p.rows[target].isPick)
        var t = 0.0
        while t <= EndgameTiming.glide {
            let f = p.frame(at: t)
            XCTAssertEqual(f.pos, p.scrub(f.y), accuracy: 1e-9)
            XCTAssertEqual(f.lit, -1, "nothing is lit while the log moves")
            t += 1.0 / 120
        }
        p.settle(at: EndgameTiming.glide)
        XCTAssertEqual(p.frame(at: 1).lit, target)
        XCTAssertEqual(p.frame(at: 1).pos, p.positions[target])
    }

    func test_steps_formARing_andCountFromTheRowAGlideIsHeadedFor() {
        let p = player()
        let picks = p.rows.indices.filter { p.rows[$0].isPick }
        p.land(on: p.endRow)
        XCTAssertEqual(p.step(1, at: 0), picks[0])
        XCTAssertEqual(p.step(1, at: 0.05), picks[1])
        XCTAssertEqual(p.step(-1, at: 0.06, travel: false), picks[0])
        XCTAssertEqual(p.step(-1, at: 0.07, travel: false), p.endRow)
    }

    func test_aFingerTakingHoldDuringPlay_theBoardDoesNotJump_andADragIsAScrub() {
        for key in EndgameClockTests.rooms {
            let p = player(key)
            for share in [0.13, 0.37, 0.61, 0.88] {
                p.land(on: 0)
                p.play(at: 0)
                let t = p.timeline.total * share
                let playing = p.frame(at: t)
                p.beginDrag(at: t)
                XCTAssertFalse(p.isPlaying)
                let held = p.frame(at: t)
                XCTAssertTrue(held.instant)
                XCTAssertEqual(held.lit, -1)
                XCTAssertEqual(held.pos, playing.pos, accuracy: 1e-6, "\(key) at \(share)")
                XCTAssertEqual(held.pos, p.scrub(held.y), accuracy: 1e-9)
                var last = held.pos
                for dy in stride(from: 0.0, through: -300, by: -7) {
                    p.drag(by: dy)
                    let f = p.frame(at: t)
                    XCTAssertEqual(f.pos, p.scrub(f.y), accuracy: 1e-9)
                    XCTAssertGreaterThanOrEqual(f.pos, last - 1e-9, "a scrub down the log never runs back")
                    last = f.pos
                }
                p.endDrag(predicted: -300, at: t)
                p.settle(at: t + 1)
                let rest = p.frame(at: t + 1)
                XCTAssertGreaterThanOrEqual(rest.lit, 0, "it snaps to a row and lights it")
                XCTAssertEqual(rest.y, p.centres[rest.lit], accuracy: 1e-9)
            }
        }
    }

    func test_aTapDuringPlayGoesToTheNextCaptionsAppearance_orTheEnd() {
        let p = player()
        p.play(at: 0)
        let captions = p.timeline.captions
        p.skip(at: 0.1)
        XCTAssertEqual(p.frame(at: 0.1).playSecond, captions[0].at, accuracy: 1e-9)
        p.skip(at: 0.2)
        XCTAssertEqual(p.frame(at: 0.2).playSecond, captions[1].at, accuracy: 1e-9)
        XCTAssertEqual(p.frame(at: 0.2).caption?.row, captions[1].row)
        for _ in 2..<captions.count { p.skip(at: 0.3) }
        XCTAssertEqual(p.frame(at: 0.3).playSecond, captions.last!.at, accuracy: 1e-9)
        p.skip(at: 0.4)
        XCTAssertTrue(p.frame(at: 0.4).finished)
    }

    // MARK: - Speed

    func test_speed_theChosenSpeedScalesPlay_andTheTimeLeftIsInWallSeconds() {
        for s in EndgameSpeed.steps {
            let p = player("seven", speed: s)
            XCTAssertEqual(p.chosenSpeed, s)
            XCTAssertEqual(p.rate, s)
            XCTAssertEqual(p.length, p.timeline.total / s, accuracy: 1e-9)
            p.play(at: 0)
            XCTAssertEqual(p.frame(at: 0).left, p.length, accuracy: 1e-6)
            let f = p.frame(at: 2)
            XCTAssertEqual(f.playSecond, 2 * s, accuracy: 1e-9)
            XCTAssertEqual(f.left, p.length - 2, accuracy: 1e-6)
            XCTAssertTrue(p.frame(at: p.length + 0.01).finished, "at \(s)x")
            XCTAssertFalse(p.frame(at: p.length - 0.05).finished, "at \(s)x")
        }
    }

    func test_speed_aChangeMidPlay_theBoardAndTheLogStayPut() {
        for key in EndgameClockTests.rooms {
            let p = player(key)
            p.play(at: 0)
            var t = 0.0
            for s in [2.0, 0.5, 1.5, 0.75, 1] {
                t += 3.3
                let before = p.frame(at: t)
                p.choose(speed: s, at: t)
                XCTAssertEqual(p.chosenSpeed, s)
                let after = p.frame(at: t)
                XCTAssertEqual(after.pos, before.pos, accuracy: 1e-6, "\(key) to \(s)x")
                XCTAssertEqual(after.y, before.y, accuracy: 0.05, "\(key) to \(s)x")
                XCTAssertEqual(after.caption?.row, before.caption?.row, "\(key) to \(s)x")
                XCTAssertEqual(after.caption?.age ?? 0, before.caption?.age ?? 0, accuracy: 1e-6)
                XCTAssertGreaterThanOrEqual(p.frame(at: t + 1).pos, before.pos - 1e-9)
                XCTAssertTrue(p.isPlaying)
            }
        }
    }

    func test_hold_playsAtTwiceTheChosenSpeed_neverPastFour_andGoesBackOnLift() {
        let p = player("seven", speed: 1.5)
        p.play(at: 0)
        p.boost(true, at: 2)
        XCTAssertTrue(p.boosted)
        XCTAssertEqual(p.rate, 3)
        XCTAssertEqual(p.chosenSpeed, 1.5, "a hold changes no choice")
        let a = p.frame(at: 2.5).playSecond
        let b = p.frame(at: 3.5).playSecond
        XCTAssertEqual(b - a, 3, accuracy: 1e-6)
        p.boost(false, at: 4)
        XCTAssertEqual(p.rate, 1.5)
        let c = p.frame(at: 5).playSecond
        let d = p.frame(at: 6).playSecond
        XCTAssertEqual(d - c, 1.5, accuracy: 1e-6)

        let fast = player("seven", speed: 2)
        fast.play(at: 0)
        fast.boost(true, at: 1)
        XCTAssertEqual(fast.rate, 4)
        // A hold outside play (a word's replay) still reads the doubled rate.
        let idle = player("seven", speed: 1)
        idle.boost(true, at: 0)
        XCTAssertEqual(idle.rate, 2)
        idle.boost(false, at: 1)
        XCTAssertEqual(idle.rate, 1)
    }

    func test_hold_aCaptionStillReadsForItsTimeInWallSeconds_heldOrNot() {
        let p = synthetic(picksAt: [150])
        let tl = p.timeline
        let run = tl.captions.first { p.rows[$0.row].rendered?.pick.slot == "run" }!
        p.play(at: 0)
        // Half a second into the run's caption a finger holds; 0.8 s later it lifts.
        let t0 = run.at + 0.5
        p.boost(true, at: t0)
        XCTAssertEqual(p.frame(at: t0).caption?.age ?? 0, 0.5, accuracy: 1e-6)
        p.boost(false, at: t0 + 0.8)
        XCTAssertEqual(p.frame(at: t0 + 0.8).caption?.age ?? 0, 1.3, accuracy: 1e-6)
        // The caption's squares stay lit for exactly its read time in wall seconds.
        let off = run.at + run.read
        XCTAssertEqual(p.frame(at: off - 0.01).lit, run.row)
        XCTAssertEqual(p.frame(at: off + 0.01).lit, -1)
        XCTAssertEqual(p.frame(at: off - 0.01).caption?.opacity ?? 0, 1, accuracy: 1e-9)
    }

    func test_layout_aNewLayoutKeepsTheLogOnItsRow() {
        let p = player()
        p.land(on: 12)
        p.layout(centres: p.centres.map { $0 * 1.5 + 10 })
        XCTAssertEqual(p.frame(at: 0).lit, 12)
    }

    // MARK: - Taking up an old player's place

    // The surface builds its model again when the roster or the ground changes, and a new model
    // has a new player. The new player takes up the old one's speed, place and motion, so a name
    // landing mid-play moves nothing on screen.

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

    func test_resume_atRestAfterAPlay_keepsTheFinishCaptionUp() {
        let old = player()
        old.play(at: 0)
        old.settle(at: old.length + 0.01)
        let new = player()
        new.resume(from: old, at: old.length + 1)
        XCTAssertEqual(new.frame(at: old.length + 2), old.frame(at: old.length + 2))
        XCTAssertNotNil(new.frame(at: old.length + 2).caption)
    }

    func test_resume_inPlay_carriesOnFrameForFrame() {
        let old = player()
        old.land(on: 10)
        old.play(at: 0)
        let new = player()
        new.resume(from: old, at: 3)
        XCTAssertTrue(new.isPlaying)
        for t in stride(from: 3.0, through: 9, by: 0.25) {
            let a = new.frame(at: t)
            let b = old.frame(at: t)
            XCTAssertEqual(a.pos, b.pos, accuracy: 1e-6, "at \(t)")
            XCTAssertEqual(a.y, b.y, accuracy: 0.05, "at \(t)")
            XCTAssertEqual(a.lit, b.lit, "at \(t)")
            XCTAssertEqual(a.caption?.row, b.caption?.row, "at \(t)")
            XCTAssertEqual(a.caption?.age ?? 0, b.caption?.age ?? 0, accuracy: 1e-6, "at \(t)")
            XCTAssertEqual(a.left, b.left, accuracy: 1e-6, "at \(t)")
        }
    }

    /// A name sets a sentence's read time, so the new play is not the old one. It goes on from
    /// the same position with the caption up keeping its age, and a hold stays held.
    func test_resume_inPlayOnAnotherClock_carriesOnFromTheSamePosition() {
        let b = EndgameClockTests.room("seven")
        let old = player()
        old.land(on: 10)
        old.play(at: 0)
        var slower = EndgameClockNumbers.ios
        slower.readRate /= 2
        let new = EndgamePlayer(log: b.log, rows: b.rows, numbers: slower)
        new.resume(from: old, at: 3)
        XCTAssertTrue(new.isPlaying)
        XCTAssertEqual(new.centres, old.centres)
        let was = old.frame(at: 3)
        let now = new.frame(at: 3)
        XCTAssertEqual(now.pos, was.pos, accuracy: 1e-6)
        XCTAssertEqual(now.y, was.y, accuracy: 0.05)
        XCTAssertEqual(now.ink, was.ink)
        XCTAssertEqual(now.caption?.row, was.caption?.row)
        XCTAssertEqual(now.caption?.age ?? 0, was.caption?.age ?? 0, accuracy: 1e-6)
        XCTAssertGreaterThan(new.frame(at: 4).pos, now.pos, "it plays on")

        old.boost(true, at: 3)
        let held = EndgamePlayer(log: b.log, rows: b.rows, numbers: slower)
        held.resume(from: old, at: 3.5)
        XCTAssertTrue(held.boosted)
        XCTAssertEqual(held.rate, 2)
        XCTAssertEqual(held.frame(at: 3.5).pos, old.frame(at: 3.5).pos, accuracy: 1e-6)
    }

    /// Play that has reached the finished board lands there rather than starting over.
    func test_resume_inPlayAtTheVeryEnd_landsOnTheFinishedBoard() {
        let b = EndgameClockTests.room("seven")
        let old = player()
        old.play(at: 0)
        var slower = EndgameClockNumbers.ios
        slower.readRate /= 2
        let new = EndgamePlayer(log: b.log, rows: b.rows, numbers: slower)
        new.resume(from: old, at: old.length + 0.05)
        XCTAssertFalse(new.isPlaying)
        XCTAssertTrue(new.atRestOnFinish(at: old.length + 0.05))
    }

    func test_resume_takesTheSpeedAndTheHold_andTheLiftLetsItGo() {
        let old = player("seven", speed: 1.5)
        old.play(at: 0)
        old.boost(true, at: 2)
        let new = player()
        new.resume(from: old, at: 3)
        XCTAssertEqual(new.chosenSpeed, 1.5)
        XCTAssertEqual(new.rate, 3)
        XCTAssertEqual(new.length, old.length, accuracy: 1e-9)
        XCTAssertEqual(new.frame(at: 4).playSecond - new.frame(at: 3).playSecond, 3, accuracy: 1e-6)
        new.boost(false, at: 5)
        XCTAssertEqual(new.frame(at: 7).playSecond - new.frame(at: 6).playSecond, 1.5, accuracy: 1e-6)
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
        let b = EndgameClockTests.room("seven")
        let old = EndgamePlayer(log: b.log, rows: b.rows)
        old.land(on: 5)
        let new = EndgamePlayer(log: b.log, rows: b.rows)
        new.resume(from: old, at: 0)
        XCTAssertEqual(new.frame(at: 0).lit, 5)
        // The measured layout, when it comes, keeps the row.
        new.layout(centres: b.centres)
        XCTAssertEqual(new.frame(at: 0).lit, 5)
    }

    /// A log whose rows differ (a pick this build cannot say): the same row by identity, playing
    /// if it was playing.
    func test_resume_intoOtherRows_findsTheSameRow_andPlaysIfItWasPlaying() throws {
        let b = EndgameClockTests.room("seven")
        let old = player()
        let dropped = try XCTUnwrap(b.rows.firstIndex { $0.isPick })
        let row = try XCTUnwrap(b.rows.indices.last { $0 > dropped && b.rows[$0].isWord })
        old.land(on: row)
        var fewer = b.rows
        fewer.remove(at: dropped)
        let new = EndgamePlayer(log: b.log, rows: fewer)
        new.resume(from: old, at: 0)
        XCTAssertEqual(new.frame(at: 0).lit, row - 1)
        XCTAssertEqual(new.rows[row - 1], b.rows[row])

        old.play(at: 0)
        let playing = EndgamePlayer(log: b.log, rows: fewer)
        playing.resume(from: old, at: 1)
        XCTAssertTrue(playing.isPlaying)
    }

    func test_head_theSquaresInPlaceAndTheClockFollowTheBoard() {
        let p = player()
        p.play(at: 0)
        for t in stride(from: 0.0, through: p.length, by: 0.7) {
            let f = p.frame(at: t)
            XCTAssertEqual(f.placed, p.log.placed[p.log.indexAt(f.pos)])
            XCTAssertEqual(f.clock, p.log.toSeconds(f.pos), accuracy: 1e-9)
        }
    }
}
