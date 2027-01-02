// A press of the Pencil on what is written on (PenPress), by the numbers of a real hand: presses lasted 38 to 62 ms and slid
// up to 11.1 points; of 101 strokes on a board one was as quick, and it went 33 points; the shortest went 8 in 108 ms.

import XCTest

@testable import CrossyUI

final class PenPressTests: XCTestCase {
    func test_pressesOfARealHandArePresses() {
        for (ms, far) in [(42, 10.3), (50, 9.5), (42, 4.7), (38, 4.0), (62, 3.6), (46, 9.5), (58, 7.5), (42, 11.1), (62, 0)] {
            XCTAssertTrue(PenPress.isOne(seconds: Double(ms) / 1000, farthest: far), "\(ms) \(far)")
        }
    }

    func test_strokesOfARealHandAreNone() {
        for (ms, far) in [(108, 8.1), (38, 32.6), (83, 18.5), (96, 22.3), (104, 29.7), (171, 52.8), (292, 31.2)] {
            XCTAssertFalse(PenPress.isOne(seconds: Double(ms) / 1000, farthest: far), "\(ms) \(far)")
        }
    }
}
