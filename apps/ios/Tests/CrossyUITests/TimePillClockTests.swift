import XCTest

@testable import CrossyUI

// The time pill's own time (DESIGN.md D29, PROTOCOL.md section 4): once a room is solved its
// time is the frozen stats' headline, active time with idle collapsed, the same number the facts
// sheet and the web's room clock show. The endgame's replay runs on the same active axis (the
// keystrokes' solve clock), so the replay lands on the time the pill keeps at rest instead of
// jumping to the wall clock's span.

final class TimePillClockTests: XCTestCase {
    private let firstFill = "2026-12-12T20:00:00.000Z"
    // Two sittings: an hour and ten minutes of idle collapses out of the wall span.
    private let completed = "2026-12-12T21:30:37.000Z"

    // D29: a solved room's pill reads the stats' active time, never the wall clock's span.
    func test_aSolvedRoom_readsTheStatsActiveTime_d29() {
        XCTAssertEqual(
            TimePillClock.time(
                headlineSeconds: 1237, firstFillAt: firstFill, completedAt: completed,
                now: Date()),
            "20:37")
    }

    // D29: the replay's last moment and the pill at rest read one time, so play ending does not
    // move the pill.
    func test_theReplaysEnd_andThePillAtRest_readOneTime_d29() {
        let rest = TimePillClock.time(
            headlineSeconds: 1237, firstFillAt: firstFill, completedAt: completed, now: Date())
        let end = EndgameReplayClock.reading(
            playing: true, pos: 186, count: 186, wordOpen: false, clock: 1237.4, placed: 186,
            total: 186)
        XCTAssertEqual(EndgameReplayClock.shown(final: rest, replay: end), rest)
    }

    // The fixtures keep the wall span their solve clock collapses (D29), so the demo's finished
    // room can carry stats as the server freezes them: a room over two sittings spans more wall
    // time than it played; a room in one sitting spans exactly what it played.
    func test_theFixtures_keepTheirWallSpanAndSittings_d29() {
        let apart = EndgameFixtures.room("sittings")
        XCTAssertEqual(apart.sittingCount, 2)
        XCTAssertGreaterThan(
            apart.wallSeconds, apart.keystrokes.durationSeconds + EndgameFixtures.sittingGapMs / 1000)
        let solo = EndgameFixtures.room("solo")
        XCTAssertEqual(solo.sittingCount, 1)
        XCTAssertEqual(solo.wallSeconds, solo.keystrokes.durationSeconds, accuracy: 1e-6)
    }

    // Before stats exist (a room still solving, an ended room, a completion a beat before its
    // stats land) the pill keeps the ambient clock: wall time from the first fill, frozen at the
    // terminal instant (ID-2).
    func test_withoutStats_thePillKeepsTheAmbientClock() {
        XCTAssertEqual(
            TimePillClock.time(
                headlineSeconds: nil, firstFillAt: firstFill, completedAt: completed,
                now: Date()),
            "1:30:37")
        XCTAssertEqual(
            TimePillClock.time(
                headlineSeconds: nil, firstFillAt: firstFill, completedAt: nil,
                now: AmbientClock.parse("2026-12-12T20:05:09.000Z")!),
            "5:09")
    }
}
