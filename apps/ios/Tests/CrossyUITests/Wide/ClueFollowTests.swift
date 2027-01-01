import XCTest

@testable import CrossyUI

// A list of clues follows the clue you are on and keeps the two after it in sight (design/solve/FRAME.md W5, which
// holds on an iPad too).

final class ClueFollowTests: XCTestCase {
    private let ids = (1...20).map { "\($0)A" }

    private func seen(_ range: ClosedRange<Int>) -> Set<String> { Set(range.map { "\($0)A" }) }

    func test_aClueInSightWithTwoAfterItMovesNothing_W5() {
        XCTAssertNil(ClueFollow.target("5A", in: ids, seen: seen(3...7)))
        XCTAssertNil(ClueFollow.target("3A", in: ids, seen: seen(3...7)))
    }

    func test_aClueNearTheFootOrOutOfSightIsBroughtToTheMiddle_W5() {
        XCTAssertEqual(ClueFollow.target("6A", in: ids, seen: seen(3...7)), "6A")
        XCTAssertEqual(ClueFollow.target("12A", in: ids, seen: seen(3...7)), "12A")
        XCTAssertEqual(ClueFollow.target("1A", in: ids, seen: seen(3...7)), "1A")
    }

    func test_theLastCluesHaveFewerAfterThem_W5() {
        XCTAssertNil(ClueFollow.target("20A", in: ids, seen: seen(16...20)))
        XCTAssertNil(ClueFollow.target("19A", in: ids, seen: seen(16...20)))
        XCTAssertEqual(ClueFollow.target("19A", in: ids, seen: seen(15...19)), "19A")
    }

    /// As the room opens nothing has been measured yet.
    func test_withNothingMeasuredItGoesThere_andAClueThatIsNotThereGoesNowhere() {
        XCTAssertEqual(ClueFollow.target("5A", in: ids, seen: []), "5A")
        XCTAssertNil(ClueFollow.target("99A", in: ids, seen: seen(3...7)))
    }

    /// Whoever is on a clue out of sight is over the list or under it, the nearest first.
    func test_peopleOutOfSightAreOverTheListOrUnderIt() {
        let on = ["1A", "2A", "5A", "9A", "20A"]
        XCTAssertEqual(ClueFollow.beyond(ids, seen: seen(3...7), over: true) { on.contains($0) }, ["2A", "1A"])
        XCTAssertEqual(ClueFollow.beyond(ids, seen: seen(3...7), over: false) { on.contains($0) }, ["9A", "20A"])
        XCTAssertEqual(ClueFollow.beyond(ids, seen: [], over: true) { on.contains($0) }, [])
    }
}
