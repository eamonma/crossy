import XCTest

@testable import CrossyUI

final class FloorTimesTests: XCTestCase {
    func test_itSaysTheRate_theLateOnes_andEveryFrameDrawn() {
        let times = FloorTimes()
        times.frame(apart: nil, due: 1 / 120, step: 0.001)
        for i in 0..<100 { times.frame(apart: i == 50 ? 2 / 120 : 1 / 120, due: 1 / 120, step: i == 7 ? 0.004 : 0.001) }
        let told = times.told
        XCTAssertEqual(told.rate, 100 / (101 / 120), accuracy: 0.1)
        XCTAssertEqual(told.late, 1)
        XCTAssertEqual(told.step.mid, 1, accuracy: 1e-6)
        XCTAssertEqual(told.step.worst, 4, accuracy: 1e-6)
        XCTAssertEqual(told.drawn, 101)
    }

    func test_itAnswersForTheChipOnlyOnceThereAreEnoughFrames_andThenStartsOver() {
        let times = FloorTimes()
        for _ in 0..<9 { times.drew(0.009) }
        XCTAssertNil(times.takeDraw(over: 10))
        times.drew(0.1)
        XCTAssertEqual(times.takeDraw(over: 10), 0.009)
        XCTAssertNil(times.takeDraw(over: 10))
    }
}
