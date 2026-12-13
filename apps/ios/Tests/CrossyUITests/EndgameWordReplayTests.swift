import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// A word's replay (ENDGAME-SURFACE.md section 5): its keystrokes, what stands in each square at a
// step, and its flashes, over a small hand-made log. Story's goes, rows and clock are
// EndgameWordStoryTests; which word a tap opens is EndgameBoardTapTests.

final class EndgameWordReplayTests: XCTestCase {
    private func k(_ cell: Int, _ user: String, _ value: String?, _ at: Double, correct: Bool = false)
        -> EndgameKeystroke
    {
        EndgameKeystroke(
            cell: cell, userId: user, value: value, atSeconds: at, correct: correct, first: correct)
    }

    // Squares 0, 1, 2 are the word; 9 is elsewhere.
    private lazy var log = EndgamePlayLog(
        EndgameKeystrokes(
            durationSeconds: 200,
            events: [
                k(0, "a", "X", 1),
                k(9, "a", "Q", 2),
                k(1, "a", "A", 3, correct: true),
                k(0, "b", "C", 100, correct: true),
                k(2, "b", "T", 101),
                k(2, "b", nil, 102),
                k(2, "a", "R", 103, correct: true),
            ], rows: []))

    private var replay: EndgameWordReplay {
        EndgameWordReplay(
            clue: EndgameClue(number: 1, direction: .across), cells: [0, 1, 2], log: log)
    }

    func test_holdsOnlyTheWordsKeystrokes_inOrder() {
        XCTAssertEqual(replay.events, [0, 2, 3, 4, 5, 6])
        XCTAssertEqual(replay.typed, 5)
        XCTAssertEqual(replay.people, 2)
        XCTAssertEqual(replay.span?.first, 1)
        XCTAssertEqual(replay.span?.last, 103)
    }

    func test_theStripShowsWhatStandsAndTheTriesBefore_newestFirst_erasedMarked() {
        let full = replay.events.count
        let first = replay.tape(0, step: full)
        XCTAssertEqual(first.standing?.value, "C")
        XCTAssertEqual(first.tries.map(\.0.value), ["X"])
        XCTAssertEqual(first.tries.map(\.erased), [false])
        let third = replay.tape(2, step: full)
        XCTAssertEqual(third.standing?.value, "R")
        XCTAssertEqual(third.tries.map(\.0.value), ["T"])
        XCTAssertEqual(third.tries.map(\.erased), [true])
        // Mid-replay, before the erasure.
        XCTAssertEqual(replay.tape(2, step: 4).standing?.value, "T")
        XCTAssertNil(replay.tape(2, step: 0).standing)
    }

    func test_flashesAsInPlay_anErasureOrAnotherPersonsLetter() {
        XCTAssertNil(replay.flash(atStep: 1))
        // b writes over a's X in square 0.
        XCTAssertEqual(replay.flash(atStep: 3)?.userId, "b")
        // b erases b's own T: an erasure flashes.
        XCTAssertEqual(replay.flash(atStep: 5)?.value, nil)
        XCTAssertNotNil(replay.flash(atStep: 5))
        // a writes R into an empty square: no flash.
        XCTAssertNil(replay.flash(atStep: 6))
    }
}
