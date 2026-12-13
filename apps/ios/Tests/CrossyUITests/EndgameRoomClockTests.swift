import CrossyCopy
import XCTest

@testable import CrossyUI

// The room's time pill is Paper's clock (design/post-game/ENDGAME-SURFACE.md section 6). Paper
// sets no head line: while the replay is away from the finished board the pill shows the
// playhead's solve time, ticking as the replay runs, and at rest it shows the room's final time
// as it always has. Nothing the head line said is lost to a screen reader: the pill's value reads
// the replay's moment, and the play button's hint says how long the replay runs.

final class EndgameRoomClockTests: XCTestCase {
    private func reading(
        playing: Bool = false, pos: Double = 186, count: Int = 186, wordOpen: Bool = false,
        clock: Double = 1237, placed: Int = 186, total: Int = 186
    ) -> EndgameReplayClock? {
        EndgameReplayClock.reading(
            playing: playing, pos: pos, count: count, wordOpen: wordOpen, clock: clock,
            placed: placed, total: total)
    }

    // At rest on the finished board the pill is the room's own final time: no replay reading.
    func test_atRestOnTheFinishedBoard_thePillKeepsTheFinalTime() {
        XCTAssertNil(reading())
    }

    // During play the pill reads the playhead's solve clock, in whole seconds.
    func test_duringPlay_thePillReadsThePlayhead() {
        XCTAssertEqual(
            reading(playing: true, pos: 40, clock: 312.8, placed: 31),
            EndgameReplayClock(seconds: 312, placed: 31, total: 186))
        // Play reaching the last keystroke still reads the replay until it settles.
        XCTAssertEqual(reading(playing: true, clock: 1237)?.seconds, 1237)
    }

    // Paused, or scrubbed, away from the end: the board shows an earlier moment, so the pill does.
    func test_pausedAwayFromTheEnd_thePillReadsThePlayhead() {
        XCTAssertEqual(reading(pos: 12.5, clock: 61, placed: 9)?.seconds, 61)
    }

    // A word open in Story shows the finished board with that word replaying, so the pill keeps
    // the final time.
    func test_aWordOpen_thePillKeepsTheFinalTime() {
        XCTAssertNil(reading(playing: false, pos: 40, wordOpen: true, clock: 300))
    }

    // What the pill shows: the replay's clock in the pill's own digits, else the final time.
    func test_thePillShows_theReplaysClock_elseTheFinalTime() {
        let replay = EndgameReplayClock(seconds: 312, placed: 31, total: 186)
        XCTAssertEqual(EndgameReplayClock.shown(final: "20:37", replay: replay), "5:12")
        XCTAssertEqual(EndgameReplayClock.shown(final: "20:37", replay: nil), "20:37")
        XCTAssertEqual(
            EndgameReplayClock.shown(
                final: "1:02:03", replay: EndgameReplayClock(seconds: 3725, placed: 1, total: 2)),
            "1:02:05")
    }

    // VoiceOver: the pill's label stays the solved line with the final time; its value reads the
    // replay's moment, the clock and the squares in place the head line used to give.
    func test_thePillsValue_readsTheReplaysMoment() {
        let replay = EndgameReplayClock(seconds: 312, placed: 31, total: 186)
        XCTAssertEqual(
            replay.spoken,
            Copy.endgame.board.moment(time: "5:12", placed: 31, total: 186))
        XCTAssertNil(EndgameReplayClock.spokenValue(nil))
        XCTAssertEqual(EndgameReplayClock.spokenValue(replay), replay.spoken)
    }

    // The replay's length moves to the play button's hint: how long it plays from the top at rest,
    // and how long is left once it is under way.
    func test_thePlayButtonsHint_saysHowLongTheReplayRuns() {
        XCTAssertEqual(
            EndgameReplayClock.playHint(underWay: false, length: 59.2, left: 59.2),
            Copy.endgame.play.length(time: "1:00"))
        XCTAssertEqual(
            EndgameReplayClock.playHint(underWay: true, length: 60, left: 30.4),
            Copy.endgame.play.left(time: "0:31"))
    }
}
