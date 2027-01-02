// The lines through full clues (PageStrikes): full and never right (INV-6), in the colour of whoever wrote the last square.

import XCTest

@testable import CrossyUI

final class PageStrikesTests: XCTestCase {
    private let clues = ClueBook(
        across: [ClueEntry(number: 1, text: "One", cells: [0, 1, 2], isAcross: true)],
        down: [ClueEntry(number: 1, text: "Two", cells: [0, 3, 6], isAcross: false)])

    private func letters(_ text: [Int: (String, String)]) -> [Int: PageStrikes.Letter] {
        text.mapValues { PageStrikes.Letter(value: $0.0, by: $0.1) }
    }

    func test_aClueIsStruckWhenItsLastSquareIsFilled_byWhoeverFilledIt_INV6() {
        var strikes = PageStrikes()
        strikes.follow(letters([0: ("X", "ana"), 2: ("Q", "ben")]), clues: clues, at: 1)
        XCTAssertEqual(strikes.all, [:])
        // The middle one, and whatever it is: nobody is told whether it is right.
        strikes.follow(letters([0: ("X", "ana"), 1: ("Z", "cy"), 2: ("Q", "ben")]), clues: clues, at: 2)
        XCTAssertEqual(strikes.all, ["1A": .init(by: "cy", since: 2)])
        XCTAssertTrue(strikes.isMoving)
        strikes.settle(before: 3)
        XCTAssertFalse(strikes.isMoving)
        XCTAssertEqual(strikes.all["1A"]?.by, "cy")
    }

    func test_aSquareClearedTakesTheLineAway() {
        var strikes = PageStrikes()
        let full = letters([0: ("A", "ana"), 1: ("B", "ana"), 2: ("C", "ana"), 3: ("D", "ben"), 6: ("E", "ben")])
        strikes.follow(full, clues: clues, at: 1)
        XCTAssertEqual(Set(strikes.all.keys), ["1A", "1D"])
        XCTAssertFalse(strikes.isMoving, "they were there when the page was opened")
        var less = full
        less[0] = nil
        strikes.follow(less, clues: clues, at: 2)
        XCTAssertEqual(strikes.all, [:])
        less[0] = .init(value: "Z", by: "cy")
        strikes.follow(less, clues: clues, at: 3)
        XCTAssertEqual(strikes.all.mapValues(\.by), ["1A": "cy", "1D": "cy"])
    }

    func test_aLetterWrittenOverIsTheLastSquare_andIsNotDrawnAgain() {
        var strikes = PageStrikes()
        var board = letters([0: ("A", "ana"), 1: ("B", "ana"), 2: ("C", "ana")])
        strikes.follow(board, clues: clues, at: 1)
        XCTAssertEqual(strikes.all["1A"]?.by, "ana")
        board[1] = .init(value: "Z", by: "ben")
        strikes.follow(board, clues: clues, at: 2)
        XCTAssertEqual(strikes.all["1A"], .init(by: "ben", since: nil))
    }
}
