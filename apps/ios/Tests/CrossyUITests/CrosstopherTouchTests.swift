// Crosstopher on touch, the parts the vectors do not pin by number: which way a poke escalates and
// settles, which way a tilt sends his gaze, that tilt is capped, recentres and yields to a finger,
// and that the response curve reads at a glance (vectors/crosstopher/touch-*.json pin the numbers).

import XCTest
import simd

@testable import CrossyUI

final class CrosstopherTouchTests: XCTestCase {
    private let t = CrosstopherTouchTuning.shipped

    // MARK: - Poke

    func test_aFirstPokeIsABlinkOnly() {
        var poke = CrosstopherPoke()
        let out = poke.poke(at: 10, tuning: t, reduce: false)
        XCTAssertTrue(out.blink)
        XCTAssertNil(out.expression)
        XCTAssertNil(poke.expression(at: 10.01))
    }

    func test_aSecondPokeInARowWidensThenSettlesBack() {
        var poke = CrosstopherPoke()
        _ = poke.poke(at: 10, tuning: t, reduce: false)
        let out = poke.poke(at: 10.5, tuning: t, reduce: false)
        XCTAssertFalse(out.blink)
        XCTAssertEqual(poke.expression(at: 10.6), .surprised)
        XCTAssertNil(poke.expression(at: 10.5 + t.widenSec + 0.01))
    }

    func test_thePokeThatEarnsItIsASideEye_thenHeSettlesBack() {
        var poke = CrosstopherPoke()
        for i in 0..<t.sideEyeAfter { _ = poke.poke(at: 10 + Double(i) * 0.4, tuning: t, reduce: false) }
        let last = 10 + Double(t.sideEyeAfter - 1) * 0.4
        XCTAssertEqual(poke.expression(at: last + 0.1), .sideEye)
        XCTAssertNil(poke.expression(at: last + t.sideEyeSec + 0.01))
    }

    func test_aPauseLongerThanTheStreakStartsOver() {
        var poke = CrosstopherPoke()
        _ = poke.poke(at: 10, tuning: t, reduce: false)
        let out = poke.poke(at: 10 + t.streakSec + 0.1, tuning: t, reduce: false)
        XCTAssertTrue(out.blink)
        XCTAssertEqual(poke.count, 1)
    }

    /// Reduce Motion: never a blink (it would animate), at most an instant expression change.
    func test_underReduceMotionAPokeNeverBlinks() {
        var poke = CrosstopherPoke()
        XCTAssertFalse(poke.poke(at: 10, tuning: t, reduce: true).blink)
    }

    // MARK: - Follow

    func test_aFingerIsFollowed_aLiftHeldForABeat_thenTheGold() {
        let gold = SIMD2(150.0, 20)
        let toGold = CrosstopherTouch.follow(
            finger: nil, liftedSec: nil, held: nil, gold: gold, span: 180, reduce: false, tuning: t)
        let toFinger = CrosstopherTouch.follow(
            finger: SIMD2(0, 300), liftedSec: nil, held: nil, gold: gold, span: 180, reduce: false,
            tuning: t)
        XCTAssertGreaterThan(toGold.x, 0.3, "the gold is to his right")
        XCTAssertLessThan(toFinger.y, -0.5, "a finger below him: he looks down")
        let held = CrosstopherTouch.follow(
            finger: nil, liftedSec: t.returnSec / 2, held: toFinger, gold: gold, span: 180,
            reduce: false, tuning: t)
        XCTAssertEqual(held, toFinger)
        let back = CrosstopherTouch.follow(
            finger: nil, liftedSec: t.returnSec, held: toFinger, gold: gold, span: 180,
            reduce: false, tuning: t)
        XCTAssertEqual(back, toGold)
    }

    func test_underReduceMotionAFingerIsNotFollowed() {
        let gold = SIMD2(150.0, 20)
        let still = CrosstopherTouch.follow(
            finger: SIMD2(0, 300), liftedSec: nil, held: nil, gold: gold, span: 180, reduce: true,
            tuning: t)
        let toGold = CrosstopherTouch.follow(
            finger: nil, liftedSec: nil, held: nil, gold: gold, span: 180, reduce: false, tuning: t)
        XCTAssertEqual(still, toGold)
    }

    // MARK: - Tilt

    /// The top edge tipped toward you (a positive pitch): he looks up, at you.
    func test_tippingTheTopTowardYouLiftsHisGaze() {
        var tilt = CrosstopherTilt()
        for _ in 0..<30 { tilt.step(rate: SIMD2(0.5, 0), dt: 1 / 60, tuning: t, yield: 0) }
        for _ in 0..<60 { tilt.step(rate: .zero, dt: 1 / 60, tuning: t, yield: 0) }
        XCTAssertGreaterThan(tilt.offset.y, 0.02)
        XCTAssertEqual(tilt.offset.x, 0, accuracy: 1e-9)
    }

    /// The right edge swung away (a positive roll): the near edge is the left, so he looks left.
    func test_swingingTheRightEdgeAwayTurnsHisGazeLeft() {
        var tilt = CrosstopherTilt()
        for _ in 0..<30 { tilt.step(rate: SIMD2(0, 0.5), dt: 1 / 60, tuning: t, yield: 0) }
        for _ in 0..<60 { tilt.step(rate: .zero, dt: 1 / 60, tuning: t, yield: 0) }
        XCTAssertLessThan(tilt.offset.x, -0.02)
    }

    func test_tiltNeverPullsHisGazeFurtherThanItsTravel() {
        var tilt = CrosstopherTilt()
        for _ in 0..<240 { tilt.step(rate: SIMD2(3, 3), dt: 1 / 60, tuning: t, yield: 0) }
        XCTAssertLessThanOrEqual(simd_length(tilt.offset), t.tiltTravel * t.tiltGain + 1e-9)
    }

    private func reach(_ degrees: Double) -> Double {
        simd_length(CrosstopherTouch.tiltResponse(angle: SIMD2(degrees * .pi / 180, 0), tuning: t))
    }

    /// A linear 0.9 per radian was too faint for the owner to notice: ten degrees must read.
    func test_tenDegreesMovesHisGazeClearly_twentyReachesFullTravel_tremorNothing() {
        XCTAssertGreaterThanOrEqual(reach(10), 0.4)
        XCTAssertEqual(reach(20), t.tiltTravel * t.tiltGain, accuracy: 1e-9)
        XCTAssertEqual(reach(35), t.tiltTravel * t.tiltGain, accuracy: 1e-9)
        XCTAssertEqual(reach(0.5), 0, accuracy: 1e-12)
    }

    func test_aHeldAngleRecentres() {
        var tilt = CrosstopherTilt()
        for _ in 0..<30 { tilt.step(rate: SIMD2(0.8, 0), dt: 1 / 60, tuning: t, yield: 0) }
        let peak = tilt.offset.y
        for _ in 0..<Int(60 * t.tiltRecentreSec * 4) {
            tilt.step(rate: .zero, dt: 1 / 60, tuning: t, yield: 0)
        }
        XCTAssertLessThan(tilt.offset.y, peak * 0.1)
    }

    /// A finger beats tilt.
    func test_aFingerDownSilencesTilt() {
        var tilt = CrosstopherTilt()
        for _ in 0..<120 { tilt.step(rate: SIMD2(0.5, 0.5), dt: 1 / 60, tuning: t, yield: 1) }
        XCTAssertEqual(simd_length(tilt.offset), 0, accuracy: 1e-6)
    }
}
