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
        for _ in 0..<9 { times.done(error: nil, isWhole: true, seconds: 0.009) }
        XCTAssertNil(times.takeDraw(over: 10))
        times.done(error: nil, isWhole: true, seconds: 0.1)
        XCTAssertEqual(times.takeDraw(over: 10), 0.009)
        XCTAssertNil(times.takeDraw(over: 10))
    }

    func test_aFrameThatEndsInAnErrorIsCounted_andItsErrorKept() {
        struct Lost: Error {}
        let times = FloorTimes()
        times.asked()
        times.asked()
        times.done(error: nil, isWhole: true, seconds: 0.001)
        times.done(error: Lost(), isWhole: false, seconds: 0)
        times.presented(at: 0)
        XCTAssertTrue(times.takeDone() == (0, 1), "whole, and passed over by the screen")
        times.presented(at: 12)
        XCTAssertTrue(times.takeDone() == (1, 0))
        let counts = times.counts
        XCTAssertEqual([counts.asked, counts.whole, counts.presented, counts.broken], [2, 1, 1, 1])
        XCTAssertEqual(counts.error?.contains("Lost"), true)
        times.done(error: Lost(), isWhole: false, seconds: 0)
        times.done(error: nil, isWhole: true, seconds: 0.001)
        XCTAssertTrue(times.takeDone() == (0, 0), "a whole one ends the run")
    }
}
