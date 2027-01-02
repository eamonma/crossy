// Who has the clue bar's words when a message, a vote's end and the clue want them at once (InPlace/ClueBarWords.swift).

import XCTest

@testable import CrossyUI

final class ClueBarWordsTests: XCTestCase {
    private func holder(
        list: Bool = false, message: Bool = false, result: Bool = false, call: Bool = false, small: Bool = false,
        person: Bool = false, ask: Bool = false
    ) -> ClueBarWords {
        .holder(
            isListOpen: list, hasMessage: message, hasVoteResult: result, hasCall: call, isCallStanding: call || small,
            hasPerson: person, hasAsk: ask)
    }

    func testAMessageFirst_thenWhatAVoteCameTo_thenTheClue() {
        XCTAssertEqual(holder(message: true, result: true), .message)
        XCTAssertEqual(holder(message: true), .message)
        XCTAssertEqual(holder(result: true), .voteResult)
        XCTAssertEqual(holder(), .clue)
    }

    func testWhatSomebodyElseDid_isAfterWhatTheRoomSays_theCallFirst_A14() {
        XCTAssertEqual(holder(message: true, call: true, person: true, ask: true), .message)
        XCTAssertEqual(holder(result: true, call: true), .voteResult)
        XCTAssertEqual(holder(call: true, person: true, ask: true), .call)
        XCTAssertEqual(holder(person: true, ask: true), .person)
        XCTAssertEqual(holder(ask: true), .ask)
    }

    func testASmallCallLeavesTheWordsToWhoeverIsPressed_andAnAskStillWaitsForIt() {
        XCTAssertEqual(holder(small: true, person: true), .person)
        XCTAssertEqual(holder(small: true, ask: true), .clue)
    }

    func testAnOpenClueListIsHeadedByItsClue() {
        XCTAssertEqual(holder(list: true, message: true, result: true, call: true, person: true, ask: true), .clue)
    }
}
