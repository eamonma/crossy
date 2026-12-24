import XCTest

@testable import CrossySlop

final class ScenesTests: XCTestCase {
    /// Friends in one room get the same jokes on the web and on a phone. The numbers are what
    /// apps/web/src/slop/looks/pick.ts and kit/deal.ts give.
    func test_aDeckIsDealtAsOnTheWeb() {
        let deck = "abcdefghi".map(String.init)
        func dealt(_ id: String) -> String {
            (0..<12).map { SlopDeal.card(deck, SlopDeal.seed(id), $0) }.joined()
        }
        XCTAssertEqual(SlopDeal.seed("a1"), 2_359_132_431)
        XCTAssertEqual(dealt("a1"), "fagbihecdfag")
        XCTAssertEqual(dealt("6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"), "eacfbdihgeac")
    }

    func test_aStepThatGoesOnLongTurnsToItsQuietCards() {
        var scenes = SlopScenes(.finding)
        var suits = [scenes.now.suit]
        for _ in 0..<6 {
            scenes.next(.finding)
            suits.append(scenes.now.suit)
        }
        XCTAssertEqual(suits, [.finding, .finding, .finding, .quiet, .finding, .quiet, .finding])
        XCTAssertEqual(scenes.now.n, 4)
        scenes.next(.ready)
        XCTAssertEqual(scenes.now.suit, .ready)
        XCTAssertEqual(scenes.now.id, 7)
    }

    /// A refusal is between Slop and whoever typed the words, so the art never tells one end from another.
    func test_howAPuzzleCameToNothingIsOneStep() {
        for line in WaitScreen.Line.allCases where line.isOver { XCTAssertEqual(SlopSuit(line), .over) }
        XCTAssertEqual(WaitScreen.Line.allCases.filter(\.isOver).count, 4)
    }
}
