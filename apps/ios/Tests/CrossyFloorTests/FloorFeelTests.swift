import CrossyFloor
import XCTest

/// What the hand feels: quiet, and more for what is harder.
final class FloorFeelTests: XCTestCase {
    func test_glassOnPorcelain_isNothingAtRest_growsWithSpeed_andStaysQuiet() {
        XCTAssertEqual(FloorFeel.drag(speed: 0, isOnGlaze: true).intensity, 0)
        var last: Float = 0
        for speed in stride(from: Float(20), through: 3000, by: 40) {
            let now = FloorFeel.drag(speed: speed, isOnGlaze: true).intensity
            XCTAssertGreaterThanOrEqual(now, last)
            XCTAssertLessThanOrEqual(now, 0.4)
            last = now
        }
        XCTAssertGreaterThan(last, 0.25)
    }

    func test_overAJointThereIsLessToFeel() {
        XCTAssertLessThan(
            FloorFeel.drag(speed: 500, isOnGlaze: false).intensity, FloorFeel.drag(speed: 500, isOnGlaze: true).intensity)
    }

    func test_theTableIsTheHeaviest_andAJointTheSharpest() {
        let table = FloorFeel.taps(for: .table(1))
        let joint = FloorFeel.taps(for: .joint(1))
        let animal = FloorFeel.taps(for: .climbs)
        XCTAssertGreaterThan(table[0].intensity, joint[0].intensity)
        XCTAssertGreaterThan(joint[0].sharpness, table[0].sharpness)
        XCTAssertGreaterThan(animal.count, 1, "small feet, more than one")
        for tap in table + joint + animal { XCTAssertTrue((0...1).contains(tap.intensity) && (0...1).contains(tap.sharpness)) }
    }
}
