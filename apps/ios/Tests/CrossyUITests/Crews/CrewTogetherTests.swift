import CrossyProtocol
import XCTest

@testable import CrossyUI

// The twin of apps/web/src/crews/together.test.ts, and who may do what on a crew's page.

final class CrewTogetherTests: XCTestCase {
    private func page(_ ns: [Int], _ next: String?) -> CrewGames {
        CrewGames(
            games: ns.map { n in
                CrewPuzzleSolved(
                    face: Sample.face("g\(n)"), solve: CrewSolve(seconds: 60, by: [], others: 0),
                    completedAt: Date(timeIntervalSince1970: Double(n) * 60).ISO8601Format(), open: true)
            }, nextBefore: next)
    }
    private func ids(_ games: CrewGames) -> String {
        games.games.map(\.face.gameId).joined(separator: " ")
    }

    func test_anOlderPage_goesUnderTheList_andNothingIsListedTwice() {
        let all = page([5, 4], "t4").with(older: page([4, 3], nil))
        XCTAssertEqual(ids(all), "g5 g4 g3")
        XCTAssertNil(all.nextBefore)
    }

    func test_readAgain_keepsTheOlderPagesSomebodyAskedFor() {
        let again = page([6, 5], "t5").readAgain(over: page([5, 4, 3, 2], "t2"))
        XCTAssertEqual(ids(again), "g6 g5 g4 g3 g2")
        XCTAssertEqual(again.nextBefore, "t2")
        XCTAssertEqual(ids(page([2, 1], nil).readAgain(over: page([2, 1, 0], "x"))), "g2 g1")
        XCTAssertEqual(page([3], "t3").readAgain(over: page([3], "t3")).nextBefore, "t3")
    }

    func test_whoeverHasBeenInLongest_removesPeople_andNeverThemselves() {
        let wes = Sample.person("wes", "Wes", asked: true)
        let crew = Sample.crew()
        XCTAssertTrue(crew.canRemove(Sample.theo, as: "maya"))
        XCTAssertFalse(crew.canRemove(Sample.maya, as: "maya"))
        XCTAssertFalse(crew.canRemove(Sample.maya, as: "theo"))
        XCTAssertFalse(crew.canRemove(wes, as: "maya"))
        XCTAssertTrue(crew.canTakeBack(wes, as: "maya"))
        XCTAssertFalse(crew.canTakeBack(wes, as: "theo"))
        XCTAssertTrue(Sample.crew(asked: ["wes"]).canTakeBack(wes, as: "theo"))
    }

    func test_onceTheReaderHasLeft_theNextToHaveComeInRemovesPeople() {
        let crew = Sample.crew(
            name: nil,
            [
                Sample.person("maya", "Maya", joined: "2026-12-22T19:00:00.000Z"),
                Sample.person("theo", "Theo", joined: "2026-12-22T21:00:00.000Z"),
                Sample.person("priya", "Priya", joined: "2026-12-22T20:00:00.000Z"),
                Sample.person("wes", "Wes", asked: true),
            ])
        XCTAssertEqual(crew.successor(of: "maya"), "priya")
        XCTAssertNil(Sample.crew(name: nil, [Sample.maya]).successor(of: "maya"))
    }
}
