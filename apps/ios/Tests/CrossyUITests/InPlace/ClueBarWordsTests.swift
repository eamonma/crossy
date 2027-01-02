// Who has the clue bar's words when a message, a vote's end and the clue want them at once (InPlace/ClueBarWords.swift).

import XCTest

@testable import CrossyUI

final class ClueBarWordsTests: XCTestCase {
    private func holder(list: Bool = false, message: Bool = false, result: Bool = false) -> ClueBarWords {
        .holder(isListOpen: list, hasMessage: message, hasVoteResult: result)
    }

    func testAMessageFirst_thenWhatAVoteCameTo_thenTheClue() {
        XCTAssertEqual(holder(message: true, result: true), .message)
        XCTAssertEqual(holder(message: true), .message)
        XCTAssertEqual(holder(result: true), .voteResult)
        XCTAssertEqual(holder(), .clue)
    }

    func testAnOpenClueListIsHeadedByItsClue() {
        XCTAssertEqual(holder(list: true, message: true, result: true), .clue)
    }
}
