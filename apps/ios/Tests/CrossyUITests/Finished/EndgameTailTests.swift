import CoreGraphics
import XCTest

@testable import CrossyUI

// The timeline past its last row (EndgameTail): at rest Finished board stands one row down from the
// top with the row before it in sight, what follows runs on under the bar and scrolls, and one finger
// goes from the end of the page back into the solve without letting go. The board is finished all the
// way.

final class EndgameTailTests: XCTestCase {
    /// A Pro Max: the line half way down the page, the titles' row over it.
    private let tall = EndgameTail(line: 150, clear: 48, row: 44, hang: 27, end: 53, tail: 260, floor: 296)

    func test_atRestFinishedBoardStandsOneRowDown_withTheRowBeforeItAbove() {
        let line = 150 - tall.home
        XCTAssertEqual(line - 27, 48 + 44, "its row's top is one row under the titles")
    }

    func test_onAShortPageFinishedBoardGoesNoLowerThanTheLine_andTheRowBeforeStaysInSight() {
        let short = EndgameTail(line: 98, clear: 48, row: 44, hang: 27, end: 53, tail: 200, floor: 190)
        XCTAssertEqual(short.home, 0)
        XCTAssertGreaterThan(98 - 27, 48 + 12, "past the fade, some of the row before")
    }

    func test_theEndOfThePageComesClearOfTheBar_andNoFurther() {
        // The top of Finished board is at 150 - 27 with the page not drawn up at all.
        XCTAssertEqual(tall.most, 150 - 27 + 53 + 260 - 296)
        let brief = EndgameTail(line: 150, clear: 48, row: 44, hang: 27, end: 53, tail: 60, floor: 296)
        XCTAssertEqual(brief.most, brief.home, "all of it is in sight at rest, so there is nothing to scroll to")
    }

    func test_withNothingAfterFinishedBoardItRestsWhereItAlwaysDid() {
        let none = EndgameTail(line: 150, clear: 0, row: 44, hang: 27, end: 53, tail: 0, floor: 296)
        XCTAssertEqual(none, .none)
    }

    // MARK: - Under a finger

    func test_downThePageItGivesAtItsEnd() {
        XCTAssertEqual(tall.drag(from: 30, by: -60).past, 90)
        XCTAssertEqual(tall.drag(from: 30, by: -60).log, 0)
        let beyond = tall.drag(from: tall.most, by: -100)
        XCTAssertGreaterThan(beyond.past, tall.most)
        XCTAssertLessThan(beyond.past, tall.most + 40)
    }

    func test_upThePageTheSameFingerGoesOnIntoTheSolve() {
        XCTAssertEqual(tall.drag(from: 90, by: 60), .init(past: 30, log: 0))
        XCTAssertEqual(tall.drag(from: 90, by: 130), .init(past: 0, log: -40))
    }

    // MARK: - Let go

    func test_letGoShortOfHomeItComesHome_andPastItItStaysWhereItIs() {
        XCTAssertEqual(tall.lets(goAt: tall.home - 10), .past(tall.home))
        XCTAssertEqual(tall.lets(goAt: tall.home + 25), .past(tall.home + 25))
        XCTAssertEqual(tall.lets(goAt: 4000), .past(tall.most))
    }

    func test_thrownUpThePageItGoesIntoTheSolve() {
        XCTAssertEqual(tall.lets(goAt: -300), .log(-300))
    }

    /// The sentence opened or closed, or the titles came in.
    func test_whenThePageChangesWhoeverIsHomeStaysHome_andNobodyIsLeftPastTheEnd() {
        let shorter = EndgameTail(line: 150, clear: 0, row: 44, hang: 27, end: 53, tail: 150, floor: 296)
        XCTAssertEqual(shorter.keeps(tall.home, was: tall), shorter.home)
        XCTAssertEqual(shorter.keeps(tall.most, was: tall), shorter.most)
        XCTAssertEqual(tall.keeps(100, was: shorter), 100)
    }

    // MARK: - What a press says

    /// Whoever is pressed is told about under the sentence, which may stand under the bar.
    func test_aPressDrawsThePageUpUntilItsLineIsInSight_andNoFurther() {
        XCTAssertEqual(tall.shows(foot: 336, floor: 296, from: 31), 71, "the line ended 40 under the floor")
        XCTAssertEqual(tall.shows(foot: 280, floor: 296, from: 31), 31, "in sight already")
        XCTAssertEqual(tall.shows(foot: 936, floor: 296, from: 31), tall.most)
    }

    /// The sentence just opened begins in sight, however far down the page the way back stands.
    func test_openingTheSentenceKeepsItsBeginning() {
        XCTAssertEqual(tall.shows(foot: 336, floor: 296, head: 200, clear: 63, from: 31), 71)
        XCTAssertEqual(tall.shows(foot: 436, floor: 296, head: 130, clear: 63, from: 31), 98)
        XCTAssertEqual(tall.shows(foot: 436, floor: 296, head: 50, clear: 63, from: 31), 31, "never down")
    }

    /// With room for Finished board, the words and the way back, opening moves nothing out of sight.
    func test_openingAShortSentenceKeepsFinishedBoard() {
        // Finished board's letters start at 105, the sentence at 145, and the button ends 20 past the floor.
        let past = tall.shows(foot: 316, floor: 296, head: 145, clear: 58, from: 31)
        XCTAssertGreaterThanOrEqual(105 - (past - 31), 58)
        XCTAssertEqual(tall.shows(foot: 290, floor: 296, head: 145, clear: 58, from: 31), 31, "or nothing at all")
    }

    /// A screen reader's place is over the bar and under the titles.
    func test_aScreenReaderIsNeverLeftBehindTheBar_norUnderTheTitles() {
        XCTAssertEqual(tall.brings(head: 300, foot: 320, floor: 296, clear: 58, from: 31), 55)
        XCTAssertEqual(tall.brings(head: 20, foot: 44, floor: 296, clear: 58, from: 100), 62)
        XCTAssertEqual(tall.brings(head: -90, foot: -60, floor: 296, clear: 58, from: 100), tall.home)
        XCTAssertEqual(tall.brings(head: 100, foot: 124, floor: 296, clear: 58, from: 70), 70)
    }

    // MARK: - On its way

    func test_aGlideIsInterruptedWhereItStands() {
        var glide = EndgameTailGlide()
        glide.go(to: 100, at: 10, over: 0.4)
        XCTAssertEqual(glide.at(10), 0)
        XCTAssertEqual(glide.at(10.4), 100)
        let half = glide.at(10.2)
        XCTAssertGreaterThan(half, 0)
        XCTAssertLessThan(half, 100)
        glide.go(to: 0, at: 10.2, over: 0.4)
        XCTAssertEqual(glide.at(10.2), half, accuracy: 1e-9)
        glide.hold(at: 42)
        XCTAssertEqual(glide.at(99), 42)
        XCTAssertEqual(glide.to, 42)
    }
}
