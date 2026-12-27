import XCTest

@testable import CrossyUI

/// How the floor gets its first frame, whatever order what it needs comes in, and what happens when it does not
/// get one: once more from nothing, and then the list. It is never left as bare ground.
final class FloorStartTests: XCTestCase {
    private typealias Need = FloorStart.Need

    private func orders<Element>(_ all: [Element]) -> [[Element]] {
        guard let first = all.first else { return [[]] }
        return orders(Array(all.dropFirst())).flatMap { rest in
            (0...rest.count).map { i in Array(rest[..<i]) + [first] + Array(rest[i...]) }
        }
    }

    /// The puzzles may come before the window or after, and the shaders before either or last.
    func test_inEveryOrder_itDrawsOnceEverythingIsThere_andNotBefore() {
        XCTAssertEqual(orders(Need.allCases).count, 120)
        for order in orders(Need.allCases) {
            var start = FloorStart()
            for (index, need) in order.enumerated() {
                XCTAssertFalse(start.runs, "\(order) at \(index)")
                start.set(need, true)
            }
            XCTAssertTrue(start.runs, "\(order)")
        }
    }

    func test_atRestItStops_andAnythingNewDrawsAgain() {
        var start = ready()
        start.rests()
        XCTAssertFalse(start.runs)
        start.wake()
        XCTAssertTrue(start.runs)
    }

    func test_outOfTheWindowAndBack_itDrawsAgain_alsoWhenItWasAtRest() {
        var start = ready()
        start.drew(at: 1)
        start.rests()
        start.set(.window, false)
        start.wake()
        XCTAssertFalse(start.runs)
        start.set(.window, true)
        XCTAssertTrue(start.runs)
    }

    /// While there is nothing to draw, or nobody to see it, nothing is late.
    func test_itsTimeRunsOnlyWhileItIsWantedOnTheScreen() {
        var start = FloorStart()
        start.show(true)
        start.set(.window, true)
        start.set(.look, true)
        start.set(.size, true)
        for second in 0..<60 { XCTAssertNil(start.check(at: Double(second))) }
        XCTAssertEqual(start.waited(at: 60), 60, "a wait for the puzzles is a wait")
        start.set(.puzzles, true)
        XCTAssertNil(start.check(at: 60))
        start.show(false)
        XCTAssertNil(start.check(at: 100))
        XCTAssertEqual(start.waited(at: 100), 0)
        start.show(true)
        XCTAssertNil(start.check(at: 101))
        XCTAssertNil(start.check(at: 104))
    }

    /// The page is up and the view that draws is in no window: nothing there would ever say so.
    func test_theViewThatDrawsIsNotOnTheScreen_andThatIsLateToo() {
        var start = FloorStart()
        start.show(true)
        for need in [Need.puzzles, .look, .shaders] { start.set(need, true) }
        XCTAssertNil(start.check(at: 0))
        XCTAssertEqual(start.waited(at: 3), 3)
        XCTAssertEqual(start.check(at: 5.1), .again)
        XCTAssertEqual(start.check(at: 10.3), .giveUp)
    }

    func test_noFrameInAFewSeconds_isTriedOnceMoreFromNothing_andThenGivenUp() {
        var start = FloorStart()
        start.show(true)
        for need in Need.allCases where need != .shaders { start.set(need, true) }
        XCTAssertNil(start.check(at: 0))
        XCTAssertEqual(start.waited(at: 3), 3)
        XCTAssertNil(start.check(at: 4.9))
        XCTAssertEqual(start.check(at: 5.1), .again)
        XCTAssertNil(start.check(at: 5.2))
        XCTAssertNil(start.check(at: 10))
        XCTAssertEqual(start.check(at: 10.3), .giveUp)
        XCTAssertNil(start.check(at: 30), "once")
        XCTAssertFalse(start.runs)
        XCTAssertTrue(start.hasGivenUp)
    }

    /// A phone that compiles slowly is getting there, and is not started over for that. There is an end to it.
    func test_aStepDoneGivesItMoreTime_butNotForEver() {
        var start = FloorStart()
        start.show(true)
        for need in Need.allCases where need != .shaders { start.set(need, true) }
        XCTAssertNil(start.check(at: 0))
        for second in 1...11 {
            start.stepped(at: Double(second))
            XCTAssertNil(start.check(at: Double(second) + 0.5))
        }
        start.stepped(at: 12)
        XCTAssertEqual(start.check(at: 12.5), .again)
    }

    func test_whatCannotBeMadeIsNotWaitedFor() {
        var start = FloorStart()
        start.show(true)
        for need in Need.allCases where need != .shaders { start.set(need, true) }
        XCTAssertNil(start.check(at: 0))
        start.failed()
        XCTAssertEqual(start.check(at: 0.2), .again)
        start.failed()
        XCTAssertEqual(start.check(at: 0.4), .giveUp)
    }

    /// Asked for and never finished, or finished with an error, is no frame.
    func test_framesThatEndInAnErrorAreNotFrames_andARunOfThemLaterStartsOver() {
        var start = ready()
        XCTAssertNil(start.check(at: 0))
        for _ in 0..<3 { start.broke() }
        XCTAssertEqual(start.check(at: 0.1), .again)
        start.set(.shaders, true)
        start.drew(at: 1)
        start.broke()
        start.drew(at: 2)
        start.broke()
        XCTAssertNil(start.check(at: 3), "one bad frame among good ones is nothing")
        for _ in 0..<3 { start.broke() }
        XCTAssertEqual(start.check(at: 4), .giveUp)
    }

    /// Frames lost while the app was behind another are no reason to take a good floor away.
    func test_aFloorThatHasDrawnForLong_hasBothItsTriesAgain() {
        var start = ready()
        XCTAssertNil(start.check(at: 0))
        for _ in 0..<3 { start.broke() }
        XCTAssertEqual(start.check(at: 0.1), .again)
        start.set(.shaders, true)
        start.drew(at: 1)
        start.drew(at: 60)
        for _ in 0..<3 { start.broke() }
        XCTAssertEqual(start.check(at: 61), .again)
    }

    private func ready() -> FloorStart {
        var start = FloorStart()
        start.show(true)
        for need in Need.allCases { start.set(need, true) }
        return start
    }
}
