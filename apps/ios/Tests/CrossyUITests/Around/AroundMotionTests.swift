import CoreGraphics
import XCTest

@testable import CrossyUI

// The one thing that moves as the board steps back (apps/web/src/around/camera.ts): under the fingers
// exactly, on a spring without them, and either at any moment.

final class AroundMotionTests: XCTestCase {
    /// Run the springs until nothing moves.
    private func settle(_ motion: inout AroundMotion, from now: Double) -> Double {
        var t = now
        for _ in 0..<600 {
            t += 1.0 / 120
            if !motion.step(to: t) { return t }
        }
        XCTFail("it never came to rest")
        return t
    }

    func test_itGoesAwayAndComesBack_andRestsExactlyAtEitherEnd() {
        var m = AroundMotion()
        XCTAssertTrue(m.isAtBoard)
        m.go(toBoard: false, still: false, at: 0)
        XCTAssertFalse(m.isAtBoard)
        let t = settle(&m, from: 0)
        XCTAssertEqual(m.depth, 0)
        XCTAssertTrue(m.isAway)
        XCTAssertLessThan(t, 0.7, "quick")
        m.go(toBoard: true, still: false, at: t)
        _ = settle(&m, from: t)
        XCTAssertEqual(m.depth, 1)
        XCTAssertTrue(m.isAtBoard)
    }

    /// Somebody came or went while the board was at its own size, and nothing was drawn meanwhile. Nobody is
    /// seen walking to their new place as the board steps back.
    func test_aPlaceThatChangedAtTheBoard_isTakenAtOnce() {
        var m = AroundMotion()
        m.stand(["you": 0.42, "maya": 2.42])
        m.stand(["you": 0.42, "maya": 1.42, "theo": 3.42])
        XCTAssertEqual(m.walk("maya"), 1.42)
        m.go(toBoard: false, still: false, at: 0)
        _ = m.step(to: 0.01)
        XCTAssertEqual(m.walk("maya"), 1.42, "still, as the board goes")
        let t = settle(&m, from: 0.01)
        // With everybody in sight they walk there.
        m.stand(["you": 0.42, "maya": 2.42])
        XCTAssertEqual(m.walk("maya"), 1.42)
        _ = settle(&m, from: t)
        XCTAssertEqual(m.walk("maya") ?? 0, 2.42, accuracy: 1e-9)
    }

    // MARK: - The free colours

    private let near = AroundPlaces.Colour(walk: 0.7, after: 0, side: 1)
    private let far = AroundPlaces.Colour(walk: 2.4, after: 1, side: 1)

    func test_theColoursComeInOneWave_andTurnRoundWhereverTheyAre() {
        var fan = AroundFan()
        XCTAssertTrue(fan.isIn)
        fan.go(out: true, still: false)
        XCTAssertFalse(fan.isIn)
        // Not before the board is back.
        _ = fan.step(to: 0, depth: 0.6)
        XCTAssertTrue(fan.step(to: 0.1, depth: 0.6))
        XCTAssertEqual(fan.way(near).way, 0)
        var t = 0.1
        var moved = (near: 0.0, far: 0.0)
        func frame() -> Double {
            t += 1.0 / 60
            _ = fan.step(to: t, depth: 0)
            let now = (near: fan.way(near).way, far: fan.way(far).way)
            let most = max(abs(now.near - moved.near), abs(now.far - moved.far))
            moved = now
            return most
        }
        for _ in 0..<7 { XCTAssertLessThan(frame(), 0.3, "nothing jumps") }
        XCTAssertGreaterThan(moved.near, moved.far, "the nearest first")
        let half = moved.near
        fan.go(out: false, still: false)
        XCTAssertEqual(fan.way(near).way, half, "from where it is")
        for _ in 0..<3 { XCTAssertLessThan(frame(), 0.3) }
        fan.go(out: true, still: false)
        for _ in 0..<70 { XCTAssertLessThan(frame(), 0.3) }
        XCTAssertEqual(moved.near, 1)
        XCTAssertEqual(moved.far, 1)
        fan.go(out: false, still: false)
        for _ in 0..<60 { XCTAssertLessThan(frame(), 0.3) }
        XCTAssertTrue(fan.isIn)
        XCTAssertFalse(fan.step(to: t + 1, depth: 0))
    }

    func test_withReduceMotionTheColoursFadeWhereTheyStand() {
        var fan = AroundFan()
        fan.go(out: true, still: true)
        for i in 1...8 {
            _ = fan.step(to: Double(i) / 60, depth: 0)
            XCTAssertEqual(fan.way(near).way, 1)
            XCTAssertEqual(fan.way(near).shows, fan.way(far).shows)
        }
        XCTAssertTrue(fan.way(far).shows > 0 && fan.way(far).shows < 1)
    }

    func test_itTurnsRoundFromWhereItStands() {
        var m = AroundMotion()
        m.go(toBoard: false, still: false, at: 0)
        for i in 1...12 { _ = m.step(to: Double(i) / 120) }
        let half = m.depth
        XCTAssertTrue(half > 0 && half < 1)
        m.go(toBoard: true, still: false, at: 0.1)
        XCTAssertEqual(m.depth, half, "a press moves nothing at once")
    }

    func test_aPinchHasTheBoardExactly_andGivesALittlePastItsEnds() {
        var m = AroundMotion()
        m.hold(ratio: 0.6, at: 0)
        _ = m.pinch(0.8, at: 0.1)
        XCTAssertEqual(m.depth, 0.5, accuracy: 0.0001, "half the way from 1 to 0.6")
        _ = m.pinch(0.4, at: 0.2)
        XCTAssertLessThan(m.depth, 0)
        XCTAssertGreaterThan(m.depth, -0.3)
        _ = m.pinch(1.3, at: 0.3)
        XCTAssertGreaterThan(m.depth, 1)
        XCTAssertLessThan(m.depth, 1.3)
    }

    func test_threeTenthsOfTheWayIsEnough_whicheverWayThatIs() {
        for (scale, away) in [(0.95, false), (0.86, true)] {
            var m = AroundMotion()
            m.hold(ratio: 0.6, at: 0)
            _ = m.pinch(scale, at: 0.2)
            XCTAssertEqual(m.release(at: 0.4), away, "\(scale)")
        }
        for (scale, away) in [(1.1, true), (1.3, false)] {
            var m = AroundMotion()
            m.go(toBoard: false, still: false, at: 0)
            _ = settle(&m, from: 0)
            m.hold(ratio: 0.6, at: 5)
            _ = m.pinch(scale, at: 5.2)
            XCTAssertEqual(m.release(at: 5.4), away, "\(scale)")
        }
    }

    func test_aFlickIsEnoughToo_andFingersThatStoppedThrowNothing() {
        func let_(go at: Double) -> Bool {
            var m = AroundMotion()
            m.hold(ratio: 0.6, at: 0)
            for i in 1...6 { _ = m.pinch(1 - Double(i) * 0.018, at: Double(i) * 0.016) }
            return m.release(at: at)
        }
        XCTAssertTrue(let_(go: 0.1), "moving as they lifted")
        XCTAssertFalse(let_(go: 0.4), "still as they lifted")
    }

    func test_fingersTakeItMidWay_fromWhereItStands() {
        var m = AroundMotion()
        m.go(toBoard: false, still: false, at: 0)
        for i in 1...10 { _ = m.step(to: Double(i) / 120) }
        let was = m.depth
        m.hold(ratio: 0.6, at: 0.1)
        _ = m.pinch(1, at: 0.12)
        XCTAssertEqual(m.depth, was, accuracy: 0.0001)
        XCTAssertTrue(m.step(to: 0.2), "held")
        XCTAssertEqual(m.depth, was, accuracy: 0.0001, "and no spring pulls under a finger")
    }

    func test_reduceMotionFadesAndNothingTravels() {
        var m = AroundMotion()
        m.go(toBoard: false, still: true, at: 0)
        var seen: Set<Double> = []
        var least = 1.0
        var t = 0.0
        while m.step(to: t), t < 2 {
            seen.insert(m.depth)
            least = min(least, m.opacity)
            t += 1.0 / 120
        }
        seen.insert(m.depth)
        XCTAssertEqual(seen, [0, 1], "at one end or the other, never between")
        XCTAssertLessThan(least, 0.15)
        XCTAssertEqual(m.opacity, 1)
        XCTAssertLessThan(t, 0.3)
    }

    func test_somebodyWhosePlaceChangedWalksTheShortWay() throws {
        var m = AroundMotion()
        m.stand(["a": 0.2, "b": 2])
        m.go(toBoard: false, still: false, at: 0)
        let t = settle(&m, from: 0)
        XCTAssertEqual(m.walk("a"), 0.2)
        m.stand(["a": 3.8, "c": 1])
        XCTAssertNil(m.walk("b"))
        XCTAssertEqual(m.walk("c"), 1, "somebody new stands where they stand")
        _ = m.step(to: t)
        for i in 1...4 { _ = m.step(to: t + Double(i) / 60) }
        let on = try XCTUnwrap(m.walk("a"))
        XCTAssertLessThan(on, 0.2)
        XCTAssertGreaterThan(on, -0.2)
    }

    // MARK: - The board's camera on the way

    func test_theCameraIsTheBoardsOwnAtTheBoard_andTheSmallBoardsAway() throws {
        let layout = SolveLayout.make(
            screen: CGSize(width: 440, height: 956), safeArea: SolveSafeArea(top: 106, bottom: 34))
        let viewport = layout.gridViewport.size
        let own = GridCamera.initial(
            viewport: viewport, rows: 15, cols: 15, occlusion: layout.gridOcclusion(rows: 15, cols: 15))
        let back = try XCTUnwrap(
            AroundPlaces.stepBack(
                board: layout.boardFrame(rows: 15, cols: 15), room: layout.boardBand, people: 4))
        XCTAssertEqual(own.steppedBack(back, depth: 1, cols: 15), own)
        let away = own.steppedBack(back, depth: 0, cols: 15)
        XCTAssertEqual(away.frame(rows: 15, cols: 15).midX, back.middle.x, accuracy: 0.01)
        XCTAssertEqual(away.frame(rows: 15, cols: 15).midY, back.middle.y, accuracy: 0.01)
        XCTAssertEqual(away.frame(rows: 15, cols: 15).width, back.size.width, accuracy: 0.01)
        let half = own.steppedBack(back, depth: 0.5, cols: 15)
        XCTAssertEqual(half.scale, (own.scale + away.scale) / 2, accuracy: 0.0001)
    }
}
