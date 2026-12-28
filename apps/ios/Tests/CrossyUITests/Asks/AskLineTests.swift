import XCTest

@testable import CrossyUI

// The line that says somebody asked (design/solve/ASKING.md A14).

final class AskLineTests: XCTestCase {
    private let clue = AskSample.clues.across[1]
    private let greg = AskSample.member("greg", "Greg Olsen")
    private let away = GridSelection(cell: 8, isAcross: false)

    func test_A14_standsFiveSeconds() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: true, at: 100)
        line.expire(at: 104.9)
        XCTAssertNotNil(line.showing)
        line.expire(at: 105)
        XCTAssertNil(line.showing)
    }

    func test_A14_aPressGoesToTheFirstEmptySquare_andOffersTheWayBack() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: true, at: 0)
        let there = GridSelection(cell: 4, isAcross: true)
        XCTAssertEqual(line.action(selection: away, filled: [3], at: 1), .go(there))
        XCTAssertEqual(line.press(selection: away, filled: [3], at: 4), there)
        XCTAssertEqual(line.action(selection: there, filled: [3], at: 5), .back(away))
        line.expire(at: 7.9)
        XCTAssertNotNil(line.showing, "the way back stands four seconds")
        XCTAssertEqual(line.press(selection: there, filled: [3], at: 7.9), away)
        XCTAssertNil(line.showing)
    }

    func test_A14_offersNoWayToTheClueTheReaderIsOn() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: true, at: 0)
        XCTAssertEqual(line.action(selection: GridSelection(cell: 5, isAcross: true), filled: [], at: 1), .none)
    }

    func test_A14_takesTurnsWithACall_whichIsFirst() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: false, at: 0)
        XCTAssertNil(line.showing)
        line.turn(isFree: true, at: 5.3)
        XCTAssertEqual(line.showing?.since, 5.3, "its five seconds begin with its turn")
        line.turn(isFree: false, at: 6)
        XCTAssertNil(line.showing)
        line.turn(isFree: true, at: 11)
        XCTAssertNotNil(line.showing)
    }

    func test_A14_oneThatWaitedTooLong_isNotSaid() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: false, at: 0)
        line.turn(isFree: true, at: 60)
        XCTAssertNil(line.showing)
    }

    func test_A12_twoPeopleAskingTheSame_areOneLine() {
        var line = AskLine()
        line.arrive(clue, by: greg, isFree: true, at: 0)
        line.arrive(clue, by: AskSample.member("ana", "Ana"), isFree: true, at: 2)
        XCTAssertEqual(line.showing?.people.map(\.userId), ["ana", "greg"])
        XCTAssertEqual(line.showing?.since, 2)
    }
}
