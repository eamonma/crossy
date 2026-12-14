import Foundation
import XCTest

import CrossyProtocol

// The Live Activity's tap target: tapping the island or the lock-screen card returns to the
// room it is about. The widget builds the link from the game id the activity was requested
// with; the app's one URL router reads it back. The builder lives in CrossyProtocol because
// that is the one package product the widget links.

final class SolveActivityLinkTests: XCTestCase {
    func test_theLinkForARoomNamesThatRoom() throws {
        let gameId = "7d9f34a2-4b1e-4c3a-9d2f-8a6b5c4d3e2f"
        let url = try XCTUnwrap(SolveActivityLink.url(gameId: gameId))
        XCTAssertEqual(url.absoluteString, "crossy://room/\(gameId)")
        XCTAssertEqual(SolveActivityLink.gameId(from: url), gameId)
    }

    /// No game id (a fixture room, an activity requested before the id rode the attributes)
    /// is no link: the tap just opens the app.
    func test_noGameIdIsNoLink() {
        XCTAssertNil(SolveActivityLink.url(gameId: nil))
        XCTAssertNil(SolveActivityLink.url(gameId: ""))
    }

    func test_onlyTheRoomShapeReadsBack() throws {
        func gameId(_ string: String) throws -> String? {
            SolveActivityLink.gameId(from: try XCTUnwrap(URL(string: string)))
        }
        XCTAssertNil(try gameId("crossy://room"))
        XCTAssertNil(try gameId("crossy://room/"))
        XCTAssertNil(try gameId("crossy://play/g-1"))
        XCTAssertNil(try gameId("https://crossy.party/room/g-1"))
    }
}
