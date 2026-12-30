import CrossyFloor
import XCTest

@testable import CrossyUI

final class FloorHockeyWordsTests: XCTestCase {
    func test_everyAnimalHasAName_andStandsUnderTheWayItPlays() {
        for kind in EndgameAnimals.kinds.keys { XCTAssertNotNil(FloorHockeyWords.animal(kind), kind) }
        let ways = FloorHockeyWords.players(Array(EndgameAnimals.kinds.keys))
        XCTAssertEqual(ways.count, 4)
        XCTAssertEqual(ways.flatMap(\.animals).count, EndgameAnimals.kinds.count)
        for way in ways {
            XCTAssertEqual(Set(way.animals.map { HockeyStyle.of($0.kind) }).count, 1)
            XCTAssertEqual(way.animals.map(\.name), way.animals.map(\.name).sorted())
        }
    }

    func test_aCrewWithTwoAnimals_choosesBetweenThoseAlone_andAKindThisBuildDoesNotKnowIsLeftOut() {
        let ways = FloorHockeyWords.players(["sprinter", "closer", "a title of next year"])
        XCTAssertEqual(ways.flatMap(\.animals).map(\.name), ["Tortoise", "Hare"])
    }

    func test_theScoreIsSaidWhole_alsoWithNoAnimal() {
        XCTAssertEqual(
            FloorHockeyWords.spoken(.init(kind: "sprinter", score: HockeyScore(mine: 3, theirs: 2))), "You 3, Hare 2")
        XCTAssertEqual(FloorHockeyWords.spoken(.init(kind: nil, score: HockeyScore(mine: 0, theirs: 1))), "You 0, Far mallet 1")
    }
}
