// Who has the clue bar's words while the room says something in it (InPlace/ClueBarSays.swift).

import XCTest

@testable import CrossyUI

@MainActor
final class DynamicClueBarTests: XCTestCase {
    private let bar = DynamicClueBar()

    private func said(_ id: Int = 1, undo: Bool = false, fails: Bool = false, way: String? = nil) -> PlaceMessage {
        PlaceMessage(id: id, text: "Said", hasUndo: undo, isFailure: fails, way: way)
    }

    func testTheNextKeyGivesTheClueBack_andWordsWithNothingToPressAreOver() {
        bar.stand(said())
        XCTAssertTrue(bar.isSaying)
        XCTAssertTrue(bar.goOn(from: said()))
    }

    func testAButtonAndAFailureStaySmallAtTheEnd() {
        for one in [said(undo: true), said(fails: true), said(way: "Puzzles")] {
            bar.stand(one)
            XCTAssertFalse(bar.goOn(from: one))
            XCTAssertFalse(bar.isSaying, "whoever types has their clue")
            XCTAssertGreaterThan(bar.tile, 44)
            XCTAssertFalse(bar.goOn(from: one), "another key takes nothing more")
            bar.open(one)
            XCTAssertTrue(bar.isSaying)
            XCTAssertEqual(bar.tile, 0)
        }
    }

    /// The person pressed a × to read their clue.
    func testWhatIsOverAndDoneWithNeverHasTheWords_andItsUndoIsSmallFromTheStart() {
        let one = PlaceMessage(id: 1, text: "Dismissed", hasUndo: true, standsAside: true)
        bar.stand(one)
        XCTAssertFalse(bar.isSaying)
        XCTAssertTrue(bar.isSmall(one))
        XCTAssertGreaterThan(bar.tile, 44)
        XCTAssertFalse(bar.goOn(from: one), "a key does not end it")
        bar.stand(said(2))
        XCTAssertTrue(bar.isSaying)
        bar.stand(one)
        XCTAssertFalse(bar.isSaying, "and it comes back as it was")
    }

    func testANewerMessageHasTheWords_andNoMessageGivesThemBack() {
        let one = said(undo: true)
        bar.stand(one)
        _ = bar.goOn(from: one)
        bar.stand(said(2))
        XCTAssertTrue(bar.isSaying)
        XCTAssertEqual(bar.tile, 0)
        bar.stand(nil)
        XCTAssertFalse(bar.isSaying)
    }

    /// The clue is under the words as a finger takes them away, and stays if they go.
    func testTheClueComesBackAsAFingerTakesTheWordsAway() {
        let one = said(undo: true)
        bar.stand(one)
        bar.take(one, by: 40)
        XCTAssertTrue(bar.isSaying)
        bar.take(one, by: -90)
        XCTAssertFalse(bar.isSaying)
        bar.take(one, by: 0)
        XCTAssertTrue(bar.isSaying)
    }
}
