// Calling the room from a phone (design/solve/FLARE.md F1 to F5): who has the button, the
// hold that sends, the tap that only teaches, what goes on the wire and the rest after it.
// Pure, with time as data; the call key's gesture only reports touches into it.

import XCTest

@testable import CrossyUI

final class FlareCallTests: XCTestCase {
    // MARK: - F2 Who has it

    func test_onlyASeatedPlayerInAnOngoingGameHasTheButton_F2() {
        XCTAssertTrue(FlareCall.isOffered(isSeated: true, status: .ongoing))
        XCTAssertFalse(FlareCall.isOffered(isSeated: false, status: .ongoing), "a spectator")
        XCTAssertFalse(FlareCall.isOffered(isSeated: true, status: .completed))
        XCTAssertFalse(FlareCall.isOffered(isSeated: true, status: .abandoned))
    }

    func test_theButtonLeavingMidHoldSendsNothing_F2() {
        var call = FlareCall()
        call.holdBegan(at: 0)
        call.cancel()
        XCTAssertEqual(call.holdTicked(at: 1), .none)
        XCTAssertEqual(call.holdEnded(at: 1), .none)
        XCTAssertFalse(call.isResting(at: 1))
    }

    // MARK: - F3 Hold to send

    func test_aHoldOfHalfASecondSendsExactlyOnce_F3() {
        var call = FlareCall()
        call.holdBegan(at: 10)
        XCTAssertEqual(call.holdTicked(at: 10.3), .none)
        XCTAssertEqual(call.holdTicked(at: 10.5), .send)
        XCTAssertEqual(call.holdTicked(at: 10.6), .none, "never a second send from one hold")
        XCTAssertEqual(call.holdEnded(at: 10.8), .none)
    }

    func test_theFillTracksTheHold_F3() {
        var call = FlareCall()
        XCTAssertEqual(call.progress(at: 0), 0)
        call.holdBegan(at: 0)
        XCTAssertEqual(call.progress(at: 0.25), 0.5, accuracy: 1e-9)
        XCTAssertEqual(call.progress(at: 2), 1)
        _ = call.holdEnded(at: 0.3)
        XCTAssertEqual(call.progress(at: 0.4), 0, "the fill drains when the hold ends")
    }

    func test_releasingEarlyCancelsAndSendsNothing_F3() {
        var call = FlareCall()
        call.holdBegan(at: 0)
        XCTAssertEqual(call.holdEnded(at: 0.4), .none)
        XCTAssertFalse(call.isResting(at: 0.5))
    }

    func test_aPlainTapSendsNothingAndShowsTheHint_F3() {
        var call = FlareCall()
        call.holdBegan(at: 0)
        XCTAssertEqual(call.holdEnded(at: 0.1), .hint)
        XCTAssertFalse(call.isResting(at: 0.2))
    }

    func test_aReleaseAfterTheHoldTimeSendsEvenIfNoTickLanded_F3() {
        var call = FlareCall()
        call.holdBegan(at: 0)
        XCTAssertEqual(call.holdEnded(at: 0.6), .send)
    }

    func test_assistiveActivationSendsAtOnce_F3() {
        var call = FlareCall()
        XCTAssertEqual(call.activate(at: 3), .send)
        XCTAssertTrue(call.isResting(at: 3.1))
    }

    // MARK: - F5 After sending

    func test_afterSendingTheButtonRestsAboutEightSecondsAndDoesNotSend_F5() {
        var call = FlareCall()
        call.holdBegan(at: 0)
        XCTAssertEqual(call.holdTicked(at: 0.5), .send)
        XCTAssertTrue(call.isResting(at: 1))
        XCTAssertTrue(call.isResting(at: 8.4))
        call.holdBegan(at: 2)
        XCTAssertEqual(call.holdTicked(at: 3), .none, "no second send while resting")
        XCTAssertEqual(call.holdEnded(at: 3), .none, "and no hint either: the face says it rests")
        XCTAssertEqual(call.activate(at: 4), .none)
        XCTAssertFalse(call.isResting(at: 8.6))
        XCTAssertEqual(call.activate(at: 8.6), .send)
    }

    func test_theRestOutlastsTheServersLimit_F5() {
        XCTAssertEqual(FlareCall.restSeconds, 8, accuracy: 0.5)
        XCTAssertGreaterThan(FlareCall.restSeconds, 5, "one per 5 s on the server, never met")
        XCTAssertEqual(FlareCall.sentLineSeconds, 2.5, accuracy: 0.1)
    }

    // MARK: - F4 What it sends

    /// 0 1 # 3 4 / 5 # 7 8 9 / 10 11 12 # 14 / 15 16 17 18 19
    private let puzzle = GridPuzzle(rows: 4, cols: 5, blocks: [2, 6, 13])

    func test_itSendsTheCursorsSquareAndDirection_F4() {
        let target = FlareCall.target(
            selection: GridSelection(cell: 8, isAcross: false), puzzle: puzzle, clues: .empty)
        XCTAssertEqual(target, GridSelection(cell: 8, isAcross: false))
    }

    func test_withNoWordInTheCurrentDirectionItSendsTheOther_F4() {
        // Square 5 runs alone across (a block at 6) and down the left column.
        let target = FlareCall.target(
            selection: GridSelection(cell: 5, isAcross: true), puzzle: puzzle, clues: .empty)
        XCTAssertEqual(target, GridSelection(cell: 5, isAcross: false))
    }

    func test_theCluesDecideWhereAWordRuns_F4() {
        let clues = ClueBook(
            across: [ClueEntry(number: 1, text: "A", cells: [0, 1], isAcross: true)],
            down: [ClueEntry(number: 1, text: "D", cells: [0, 5, 10, 15], isAcross: false)])
        // Square 1 runs alone down (a block below it at 6): no Down clue, so Across goes.
        XCTAssertEqual(
            FlareCall.target(
                selection: GridSelection(cell: 1, isAcross: false), puzzle: puzzle, clues: clues),
            GridSelection(cell: 1, isAcross: true))
    }
}
