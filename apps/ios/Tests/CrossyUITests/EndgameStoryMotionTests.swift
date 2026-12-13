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

    /// Past a distance, or on a flick down, Story closes; short of it, or flung back up, it
    /// springs back.
    func test_aPullClosesPastADistanceOrOnAFlick_otherwiseSpringsBack() {
        let h: CGFloat = 420
        let far = EndgameStoryPull.distance(height: h)
        XCTAssertGreaterThan(far, 44)
        XCTAssertLessThan(far, h / 2)
        XCTAssertTrue(EndgameStoryPull.closes(pull: far + 1, velocity: 0, height: h))
        XCTAssertFalse(EndgameStoryPull.closes(pull: far - 20, velocity: 0, height: h))
        XCTAssertTrue(EndgameStoryPull.closes(pull: 24, velocity: 900, height: h), "a flick down")
        XCTAssertFalse(EndgameStoryPull.closes(pull: far + 40, velocity: -900, height: h), "flung back up")
        XCTAssertFalse(EndgameStoryPull.closes(pull: 0, velocity: 900, height: h), "nothing pulled")
        // Never further than a short page allows.
        XCTAssertLessThan(EndgameStoryPull.distance(height: 160), 160 / 2)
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
}
