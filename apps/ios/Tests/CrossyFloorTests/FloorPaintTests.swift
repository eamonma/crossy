import CrossyFloor
import XCTest

/// Colours come up in slabs that are there already, and nothing else changes.
final class FloorPaintTests: XCTestCase {
    func test_theFirstColoursAreThere_andLaterOnesComeUp() {
        var world = Floors.world()
        world.paint([true, false, false, false])
        XCTAssertEqual(world.painted[0], 1)
        XCTAssertEqual(world.painted[1], 0)
        XCTAssertTrue(world.runOut())
        let was = world.crystal.at
        world.paint([true, true, false, false])
        world.step(1 / 60)
        XCTAssertGreaterThan(world.painted[1], 0)
        XCTAssertLessThan(world.painted[1], 0.5)
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.painted, [1, 1, 0, 0])
        XCTAssertEqual(world.crystal.at, was)
    }
}
