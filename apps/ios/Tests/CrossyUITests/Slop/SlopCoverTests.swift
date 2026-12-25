import CrossySlop
import XCTest

@testable import CrossyUI

/// What is under the foil is never on the screen before the foil is over it, however long the foil takes.
@MainActor
final class SlopCoverTests: XCTestCase {
    private func joke(_ n: Int, ask: String = "a") -> SlopUnder {
        var scenes = SlopScenes(.finding)
        for _ in 0..<n { scenes.next(.finding) }
        return .joke(ask: ask, scenes.now)
    }
    private let board = SlopUnder.board(ask: "a")

    func test_thePictureIsNotShownWhileTheFoilIsNotReady() {
        let cover = SlopCover()
        XCTAssertNil(cover.shown(joke(0), isFoiled: true))
        let sheet = cover.lay(for: joke(0))
        XCTAssertNil(cover.shown(joke(0), isFoiled: true))
        XCTAssertTrue(cover.isOwed)
        cover.isWhole(sheet)
        XCTAssertEqual(cover.shown(joke(0), isFoiled: true), joke(0))
        XCTAssertFalse(cover.isOwed)
    }

    func test_aNewJokeWaitsUnderTheLastOneUntilItsOwnSheetIsWhole() {
        let cover = SlopCover()
        cover.isWhole(cover.lay(for: joke(0)))
        XCTAssertEqual(cover.shown(joke(1), isFoiled: true), joke(0))
        XCTAssertTrue(cover.needsSheet(for: joke(1)))
        let sheet = cover.lay(for: joke(1))
        XCTAssertFalse(cover.needsSheet(for: joke(1)))
        XCTAssertEqual(cover.shown(joke(1), isFoiled: true), joke(0))
        cover.isWhole(sheet)
        XCTAssertEqual(cover.shown(joke(1), isFoiled: true), joke(1))
    }

    func test_theWordOfAnEarlierSheetIsNotTakenForThisOne() {
        let cover = SlopCover()
        let first = cover.lay(for: joke(0))
        let second = cover.lay(for: joke(1))
        cover.isWhole(first)
        XCTAssertNil(cover.shown(joke(1), isFoiled: true))
        cover.isWhole(second)
        XCTAssertEqual(cover.shown(joke(1), isFoiled: true), joke(1))
    }

    func test_thePatternsWaitForTheirSheet_andThenChangeUnderIt() {
        let cover = SlopCover()
        cover.isWhole(cover.lay(for: joke(0)))
        XCTAssertEqual(cover.shown(board, isFoiled: true), joke(0))
        cover.isWhole(cover.lay(for: board))
        XCTAssertEqual(cover.shown(board, isFoiled: true), board)
        XCTAssertFalse(cover.needsSheet(for: board))
    }

    func test_anotherAskIsAnotherPicture() {
        let cover = SlopCover()
        cover.isWhole(cover.lay(for: joke(0)))
        XCTAssertTrue(cover.needsSheet(for: joke(0, ask: "b")))
        XCTAssertEqual(cover.shown(joke(0, ask: "b"), isFoiled: true), joke(0))
    }

    func test_withNoFoilWantedEverythingShowsAtOnce() {
        XCTAssertEqual(SlopCover().shown(joke(0), isFoiled: false), joke(0))
    }

    /// What was bare stays the picture under the next sheet: an ask that ended, and another in the same room.
    func test_whatStoodBareIsStillThereUnderTheNextSheet() {
        let cover = SlopCover()
        cover.isWhole(cover.lay(for: joke(0)))
        cover.stoodBare(joke(3))
        XCTAssertEqual(cover.shown(joke(0, ask: "b"), isFoiled: true), joke(3))
        XCTAssertTrue(cover.needsSheet(for: joke(0, ask: "b")))
    }

    /// A phone that cannot draw foil has the picture whole, as with Reduce Motion, and not metal for ever.
    func test_whereFoilCannotBeDrawnThereIsNone() {
        let cover = SlopCover()
        XCTAssertFalse(cover.isImpossible)
        cover.giveUp()
        XCTAssertTrue(cover.isImpossible)
    }
}
