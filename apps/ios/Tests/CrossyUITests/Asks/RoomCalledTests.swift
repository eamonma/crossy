import CrossyProtocol
import XCTest

@testable import CrossyUI

// The caller's own line with the faces of whoever is away (design/solve/ASKING.md A8).

@MainActor
final class RoomCalledTests: XCTestCase {
    private let called = RoomNotice.roomCalled(
        label: "36 Down", clue: ClueName(number: 36, direction: .down), away: [AskSample.member("leon")])

    func test_A8_theSameWordsAsACall_forSixSeconds_andACallAloneForTwoAndAHalf() {
        XCTAssertEqual(called.text, RoomNotice.flareSent(label: "36 Down").text)
        XCTAssertEqual(called.seconds, 6)
        XCTAssertEqual(RoomNotice.flareSent(label: "36 Down").seconds, 2.5)
    }

    /// Pressing a face is what the line is for, and ends it. The words are for the clue bar with the faces beside
    /// them.
    func test_A8_theFacesAreBesideTheWords_inTheRoomsOwnPlace() {
        let model = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "g")
        model.post(called)
        XCTAssertEqual(model.said?.away?.people.map(\.userId), ["leon"])
        XCTAssertEqual(model.said?.away?.clue, ClueName(number: 36, direction: .down))
        model.post(.flareSent(label: "36 Down"))
        XCTAssertNil(model.said?.away)
    }
}
