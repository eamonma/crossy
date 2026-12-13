import CoreGraphics
import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Story's head, how it is left and how it turns (owner's picks, 2026-12-13): the head is set in
// type, the times say "Last change" only when it reads differently from "Finished"; a pull down
// from the page's top closes Story as a sheet closes; a swipe sideways is a true pager, the next
// word's page following the finger and committing by distance or by a flick. Pure rules; the
// drawing is checked in simulator stills.

final class EndgameStoryMotionTests: XCTestCase {
    private func k(_ cell: Int, _ user: String, _ value: String?, _ at: Double, correct: Bool = false)
        -> EndgameKeystroke
    {
        EndgameKeystroke(
            cell: cell, userId: user, value: value, atSeconds: at, correct: correct, first: correct)
    }

    private func story(_ events: [EndgameKeystroke], finishedAt: Double?) -> EndgameWordStory {
        let clue = EndgameClue(number: 7, direction: .down)
        let log = EndgamePlayLog(EndgameKeystrokes(durationSeconds: 999, events: events, rows: []))
        return EndgameWordStory(
            replay: EndgameWordReplay(clue: clue, cells: [10, 11], log: log), finishedAt: finishedAt)
    }

    private let clock: (Double) -> String = { EndgameSentences.clockDigits($0) }

    // MARK: The times

    /// A change after the finish that the clock shows as the same second says nothing new.
    func test_theTimes_sayLastChangeOnlyWhenItReadsDifferentlyFromFinished() {
        let sameSecond = story(
            [k(10, "a", "A", 99.2, correct: true), k(11, "a", "B", 100.1, correct: true),
             k(11, "a", "B", 100.9, correct: true)],
            finishedAt: 100.1)
        XCTAssertEqual(
            EndgameStoryText.times(of: sameSecond, clock: clock),
            "\(Copy.endgame.word.firstLetter(time: "1:39")) \u{00B7} "
                + Copy.endgame.word.finishedAt(time: "1:40"))

        let later = story(
            [k(10, "a", "A", 99.2, correct: true), k(11, "a", "B", 100.1, correct: true),
             k(11, "b", "C", 160, correct: true)],
            finishedAt: 100.1)
        XCTAssertEqual(
            EndgameStoryText.times(of: later, clock: clock),
            "\(Copy.endgame.word.firstLetter(time: "1:39")) \u{00B7} "
                + "\(Copy.endgame.word.finishedAt(time: "1:40")) \u{00B7} "
                + Copy.endgame.word.lastChange(time: "2:40"))
    }

    // MARK: Which way a drag goes

    /// A drag picks its axis once it has travelled; sideways must clearly lead, so a slanted
    /// drag down stays the page's scroll and never turns the word.
    func test_aDragPicksOneAxis_andSidewaysMustLead() {
        XCTAssertNil(EndgameStoryDrag.axis(CGSize(width: 4, height: 3)), "too short to say")
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: -40, height: 6)), .across)
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: 6, height: 40)), .down)
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: 30, height: 30)), .down, "a diagonal scrolls")
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: 30, height: -24)), .down)
    }

    /// A pull starts only down the page, from its top, on the down axis: it never fights the
    /// page's own scroll, and never a sideways turn.
    func test_aPullStartsOnlyDownward_fromThePagesTop() {
        XCTAssertTrue(EndgameStoryDrag.pulls(axis: .down, translation: CGSize(width: 2, height: 14), atTop: true))
        XCTAssertFalse(
            EndgameStoryDrag.pulls(axis: .down, translation: CGSize(width: 2, height: 14), atTop: false),
            "a page scrolled down scrolls back first")
        XCTAssertFalse(
            EndgameStoryDrag.pulls(axis: .down, translation: CGSize(width: 2, height: -14), atTop: true),
            "up is the scroll's")
        XCTAssertFalse(
            EndgameStoryDrag.pulls(axis: .across, translation: CGSize(width: 40, height: 14), atTop: true))
    }

    // MARK: Turning the page

    /// Past half the width the word turns; short of it the page springs back. A swipe left turns
    /// to the next word, right to the previous.
    func test_aSwipeTurnsPastHalfTheWidth_otherwiseSpringsBack() {
        let w: CGFloat = 390
        XCTAssertEqual(EndgameStoryPaging.turn(translation: -200, velocity: 0, width: w), 1)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: 200, velocity: 0, width: w), -1)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: -150, velocity: 0, width: w), 0)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: 150, velocity: -100, width: w), 0)
    }

    /// A flick turns however short the swipe; a flick back toward where the page rests cancels
    /// it, however far it went.
    func test_aFlickTurns_andAFlickBackCancels() {
        let w: CGFloat = 390
        XCTAssertEqual(EndgameStoryPaging.turn(translation: -30, velocity: -600, width: w), 1)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: 30, velocity: 600, width: w), -1)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: -300, velocity: 600, width: w), 0)
        XCTAssertEqual(EndgameStoryPaging.turn(translation: 300, velocity: -600, width: w), 0)
    }

    /// On a turn the new word's page takes the place its neighbour held under the finger, so
    /// nothing jumps; the page it left sits on the other side.
    func test_aTurnHandsOverWhereTheNeighbourStood() {
        let w: CGFloat = 390
        // Dragged 150 left: the next page stood at 240, and is now the page, at 240.
        XCTAssertEqual(EndgameStoryPaging.handoff(offset: -150, turn: 1, width: w), 240)
        XCTAssertEqual(EndgameStoryPaging.handoff(offset: 150, turn: -1, width: w), -240)
        // A chevron: from rest, the next word comes in from a whole width away.
        XCTAssertEqual(EndgameStoryPaging.handoff(offset: 0, turn: 1, width: w), w)
        XCTAssertEqual(EndgameStoryPaging.handoff(offset: -150, turn: 0, width: w), -150)
    }

    /// The page settles from where it was let go, carrying the finger's speed, and lands on its
    /// place without passing it; it can be caught anywhere on the way.
    func test_theSettle_startsWhereLetGo_landsWithoutOvershoot() {
        let flung = EndgameStorySettle(from: 240, velocity: -6000, at: 10)
        XCTAssertEqual(flung.offset(at: 10), 240, accuracy: 1e-9)
        var last = CGFloat(240)
        for i in 1...120 {
            let x = flung.offset(at: 10 + Double(i) / 120)
            XCTAssertGreaterThanOrEqual(x, -1e-6, "never past its place")
            XCTAssertLessThanOrEqual(x, last + 1e-6, "always on its way")
            last = x
        }
        XCTAssertFalse(flung.done(at: 10.05))
        XCTAssertTrue(flung.done(at: 11))
        XCTAssertEqual(flung.offset(at: 11), 0, accuracy: 0.5)

        // Let go moving away from its place: it slows, turns and comes back, never past it.
        let back = EndgameStorySettle(from: -100, velocity: -800, at: 0)
        XCTAssertLessThan(back.offset(at: 0.02), -100)
        for i in 1...120 { XCTAssertLessThanOrEqual(back.offset(at: Double(i) / 120), 1e-6) }
    }

    // MARK: Pulling Story closed

    /// The page follows the finger down one to one and never rises above its place.
    func test_thePullFollowsTheFingerDown_only() {
        XCTAssertEqual(EndgameStoryPull.offset(80), 80)
        XCTAssertEqual(EndgameStoryPull.offset(-30), 0)
    }

    // The pull, made forgiving (device review 2026-12-13: "the drag bar seems finnicky and
    // maybe very precise?"). UIKit picks where a sheet goes from where the finger's motion
    // would carry it: the release velocity projected by a scroll view's deceleration. Story uses
    // the fast rate's projection (UIScrollView.DecelerationRate.fast, 0.99 a millisecond, about
    // a tenth of a second of travel), a line at a fifth of the sheet (48 to 100 pt; it was a
    // quarter, 56 to 140), and a flick of 500 pt/s (it was 700).

    func test_thePullsNumbers_closeToUIKitsSheet() {
        XCTAssertEqual(EndgameStoryPull.flick, 500)
        XCTAssertEqual(EndgameStoryPull.projection, 0.099, accuracy: 1e-9)
        XCTAssertEqual(EndgameStoryPull.distance(height: 257), 257 * 0.2, accuracy: 1e-9, "a 17e's Story")
        XCTAssertEqual(EndgameStoryPull.distance(height: 160), 48, "a thumb's travel at least")
        XCTAssertEqual(EndgameStoryPull.distance(height: 900), 100, "a short reach at most")
        XCTAssertLessThan(EndgameStoryPull.distance(height: 257), 64, "less than it was")
    }

    /// Past the line, or carried past it by the finger's motion, or on a flick down, Story
    /// closes; short of it, or flung back up, it springs back.
    func test_aPullClosesPastTheLineWhereTheFingerWouldCarryIt_orOnAFlick() {
        let h: CGFloat = 257
        let line = EndgameStoryPull.distance(height: h)
        XCTAssertTrue(EndgameStoryPull.closes(pull: line + 1, velocity: 0, height: h))
        XCTAssertFalse(EndgameStoryPull.closes(pull: line - 8, velocity: 0, height: h))
        // 30 pt pulled, still moving down at 250 pt/s: it would carry past the line.
        XCTAssertTrue(EndgameStoryPull.closes(pull: 30, velocity: 250, height: h))
        XCTAssertFalse(EndgameStoryPull.closes(pull: 30, velocity: 100, height: h))
        // Slowing back up as it is let go: short of the line.
        XCTAssertFalse(EndgameStoryPull.closes(pull: line + 4, velocity: -200, height: h))
        XCTAssertTrue(EndgameStoryPull.closes(pull: 12, velocity: 500, height: h), "a flick down")
        XCTAssertFalse(EndgameStoryPull.closes(pull: line + 40, velocity: -500, height: h), "flung back up")
        XCTAssertFalse(EndgameStoryPull.closes(pull: 0, velocity: 900, height: h), "nothing pulled")
    }

    /// A slightly diagonal pull still counts as down: sideways must lead by twice as much to be
    /// a turn (it was 1.4 times).
    func test_aSlantedPullStillCountsAsDown() {
        XCTAssertEqual(EndgameStoryDrag.lean, 2)
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: 15, height: 10)), .down, "was a turn")
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: -18, height: 10)), .down)
        XCTAssertEqual(EndgameStoryDrag.axis(CGSize(width: 25, height: 10)), .across)
    }

    /// The grabber is a full-width strip at the sheet's top, at least 44 pt and the whole
    /// pager line: a pull from it closes Story wherever the page is scrolled.
    func test_theGrabber_isAFullWidthStripOverThePagerLine_andPullsFromAnyScroll() {
        let grabber = EndgameStoryDrag.grabber
        XCTAssertGreaterThanOrEqual(grabber, 44)
        XCTAssertGreaterThanOrEqual(grabber, StoryMetrics.lineTop + StoryMetrics.line)
        XCTAssertTrue(EndgameStoryDrag.onGrabber(y: 0))
        XCTAssertTrue(EndgameStoryDrag.onGrabber(y: grabber - 1))
        XCTAssertFalse(EndgameStoryDrag.onGrabber(y: grabber + 1))
        let down = CGSize(width: 3, height: 14)
        XCTAssertTrue(EndgameStoryDrag.pulls(axis: .down, translation: down, atTop: false, onGrabber: true))
        XCTAssertFalse(EndgameStoryDrag.pulls(axis: .down, translation: down, atTop: false, onGrabber: false))
        XCTAssertFalse(
            EndgameStoryDrag.pulls(
                axis: .across, translation: CGSize(width: 40, height: 4), atTop: true, onGrabber: true))
    }

    /// A drag that began as the page's scroll and reaches the top still going down becomes the
    /// pull there and then, from where the finger is: no dead zone, no jump.
    func test_aScrollReachingTheTop_handsOffToThePull() {
        XCTAssertTrue(EndgameStoryDrag.handsOff(axis: .down, pulling: false, atTop: true, moving: 3))
        XCTAssertFalse(EndgameStoryDrag.handsOff(axis: .down, pulling: false, atTop: false, moving: 3))
        XCTAssertFalse(EndgameStoryDrag.handsOff(axis: .down, pulling: false, atTop: true, moving: -3), "going up")
        XCTAssertFalse(EndgameStoryDrag.handsOff(axis: .down, pulling: true, atTop: true, moving: 3), "already")
        XCTAssertFalse(EndgameStoryDrag.handsOff(axis: .across, pulling: false, atTop: true, moving: 3))
    }

    /// How far the pull has come, for what it reveals underneath: none at rest, whole at the
    /// distance that closes it.
    func test_thePullsProgress() {
        let h: CGFloat = 420
        XCTAssertEqual(EndgameStoryPull.progress(0, height: h), 0)
        XCTAssertEqual(EndgameStoryPull.progress(EndgameStoryPull.distance(height: h) * 3, height: h), 1)
        XCTAssertEqual(
            EndgameStoryPull.progress(EndgameStoryPull.distance(height: h) / 2, height: h), 0.5, accuracy: 1e-9)
    }

    // MARK: The sheet's motion (device review 2026-12-13: "the sheet animation & animation easing")

    /// Open and close ride one spring, a native sheet's: critically damped, no overshoot, there
    /// in about 0.35 s and settled by 0.45. The sheet rises from below the screen's bottom edge
    /// (`travel`) and goes back down past it, on the same curve mirrored.
    func test_theSheet_opensAndClosesOnOneCriticallyDampedSpring_symmetric() {
        XCTAssertEqual(EndgameSheetSpring.response, 0.35)
        let travel: CGFloat = 340
        let open = EndgameSheetSpring(from: travel, to: 0, velocity: 0, at: 5)
        let close = EndgameSheetSpring(from: 0, to: travel, velocity: 0, at: 5)
        XCTAssertEqual(open.offset(at: 5), travel)
        var last = travel
        for i in 1...60 {
            let t = 5 + Double(i) / 120
            let y = open.offset(at: t)
            XCTAssertLessThanOrEqual(y, last + 1e-6, "always on its way")
            XCTAssertGreaterThanOrEqual(y, -1e-6, "never past its place")
            XCTAssertEqual(close.offset(at: t), travel - y, accuracy: 1e-6, "the close mirrors the open")
            last = y
        }
        // Visibly there in about 0.35 s, settled by 0.45.
        XCTAssertLessThan(open.offset(at: 5.35), travel * 0.02)
        XCTAssertTrue(open.done(at: 5.45))
        XCTAssertFalse(open.done(at: 5.2))
    }

    /// Let go, the sheet goes on from where the finger left it at the finger's speed: nothing
    /// jumps or starts over. A flick faster than the spring could take without passing its place
    /// lands instead of overshooting.
    func test_theSheet_aReleaseCarriesTheFingersSpeed_neverJumps_neverOvershoots() {
        let travel: CGFloat = 340
        let flung = EndgameSheetSpring(from: 80, to: travel, velocity: 900, at: 0)
        XCTAssertEqual(flung.offset(at: 0), 80, accuracy: 1e-9)
        XCTAssertEqual(flung.velocity(at: 0), 900, accuracy: 1e-6)
        // Leaving the finger at its speed: the first millisecond moves as the finger was.
        let dt = 1.0 / 1000
        XCTAssertEqual((flung.offset(at: dt) - 80) / CGFloat(dt), 900, accuracy: 90, "moving as the finger was")
        for i in 1...240 { XCTAssertLessThanOrEqual(flung.offset(at: Double(i) / 240), travel + 1e-6) }

        let hard = EndgameSheetSpring(from: 300, to: travel, velocity: 6000, at: 0)
        for i in 1...240 { XCTAssertLessThanOrEqual(hard.offset(at: Double(i) / 240), travel + 1e-6) }

        // Springing back from a short pull, it rises to its place without passing it.
        let back = EndgameSheetSpring(from: 30, to: 0, velocity: 120, at: 0)
        XCTAssertGreaterThan(back.offset(at: 0.01), 30, "still going down for a moment")
        for i in 1...240 { XCTAssertGreaterThanOrEqual(back.offset(at: Double(i) / 240), -1e-6) }
    }

    /// The log's fade and the board's dimming are read off the sheet's own place, so they run on
    /// its timing exactly: fully open, the log is gone and the board dimmed; fully down, the log
    /// is back and the dimming gone.
    func test_theLogAndTheBoard_followTheSheetsPlace() {
        let travel: CGFloat = 340
        XCTAssertEqual(EndgameSheetSpring.presence(offset: 0, travel: travel), 1)
        XCTAssertEqual(EndgameSheetSpring.presence(offset: travel, travel: travel), 0)
        XCTAssertEqual(EndgameSheetSpring.presence(offset: travel / 4, travel: travel), 0.75, accuracy: 1e-9)
        XCTAssertEqual(EndgameSheetSpring.presence(offset: -10, travel: travel), 1)
        let open = EndgameSheetSpring(from: travel, to: 0, velocity: 0, at: 0)
        for i in 0...24 {
            let t = Double(i) / 60
            XCTAssertEqual(
                open.presence(at: t, travel: travel),
                EndgameSheetSpring.presence(offset: open.offset(at: t), travel: travel), accuracy: 1e-12)
        }
    }
}
