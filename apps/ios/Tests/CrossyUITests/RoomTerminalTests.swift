import CrossyCopy
import XCTest

@testable import CrossyUI

// The terminal states' rendered truth: the deck retires on completed and
// abandoned (mutation was already refused by the store and InputActions; this is
// what the room shows). The ended and removed lines are in the catalog (room.ended,
// common.removedByHost, room.removed.back); the completion word stays here, left for
// later with the completion moment. The stats card's derivations moved with the card
// into the room-facts card (RoomFactsCardTests).

final class RoomTerminalTests: XCTestCase {
    // MARK: - The frozen deck

    func test_deckRetiresOnTerminalStatus_selectionStaysForBrowsing_section8() {
        XCTAssertFalse(RoomTerminal.deckRetired(status: .ongoing))
        XCTAssertTrue(RoomTerminal.deckRetired(status: .completed))
        XCTAssertTrue(RoomTerminal.deckRetired(status: .abandoned))
    }

    // MARK: - The lexicon (ID-5, EXPERIENCE.md §5)

    // The room's removed line is the lobby's DENIED sentence: one key for the concept.
    func test_theRemovedLineIsTheLobbysSentence_ID5() {
        XCTAssertEqual(Copy.common.removedByHost, ArrivalCopy.sentence(forCode: "DENIED"))
    }

    func test_completionWordIsSolvedTogether_ID5() {
        XCTAssertEqual(RoomTerminal.completedNotice, "Solved together")
    }
}
