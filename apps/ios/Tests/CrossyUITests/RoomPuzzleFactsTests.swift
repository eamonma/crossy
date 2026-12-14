import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// A live room's facts sheet reads the puzzle's title and byline off the REST game view
// (PROTOCOL.md §12: `puzzleTitle`, `puzzleAuthor`), the same words the demo room passes.
// The date is not on the wire, so a live room carries none rather than inventing one.

final class RoomPuzzleFactsTests: XCTestCase {
    private func gameView(title: String?, author: String?) throws -> GameView {
        func field(_ key: String, _ value: String?) -> String {
            value.map { #","\#(key)":"\#($0)""# } ?? ""
        }
        let json = """
            {"gameId":"g-1","createdBy":"u-1","createdAt":"2026-07-08T12:00:00.000Z",
             "name":"Sunday with the crew","inviteCode":"BQ7XKM2A",
             "puzzle":{"rows":1,"cols":1,"blocks":[],"circles":[],"shadedCircles":[],
                       "clues":{"across":[],"down":[]}}\(field("puzzleTitle", title))\(field("puzzleAuthor", author)),
             "members":[],"session":{"ws":"wss://session.example/games/g-1/ws"}}
            """
        return try JSONDecoder().decode(GameView.self, from: Data(json.utf8))
    }

    func test_aLiveRoomCarriesTheTitleAndAuthorFromTheGameView() throws {
        let facts = RoomPuzzleFacts(
            try gameView(title: "Sunday Themeless No. 42", author: "Robyn Weintraub"))
        XCTAssertEqual(facts.title, "Sunday Themeless No. 42")
        XCTAssertEqual(facts.author, "Robyn Weintraub")
        XCTAssertNil(facts.date)

        let content = RoomFactsContent.make(
            roomName: "Sunday with the crew", puzzleTitle: facts.title,
            puzzleAuthor: facts.author, puzzleDate: facts.date, completed: false,
            totalEvents: nil, participantCount: nil)
        XCTAssertEqual(content.detail, "Sunday Themeless No. 42 · Robyn Weintraub")
    }

    func test_aGameViewWithoutPuzzleMetadataCarriesNone() throws {
        let facts = RoomPuzzleFacts(try gameView(title: nil, author: nil))
        XCTAssertEqual(facts, .none)
    }

    func test_beforeTheFetchLandsThereAreNoFacts() {
        XCTAssertNil(RoomPuzzleFacts.none.title)
        XCTAssertNil(RoomPuzzleFacts.none.author)
        XCTAssertNil(RoomPuzzleFacts.none.date)
    }
}
