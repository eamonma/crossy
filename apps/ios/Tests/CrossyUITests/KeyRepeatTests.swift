import XCTest

@testable import CrossyUI

// Held Backspace (design/solve/UX.md, 17.6): the repeat's timing as a pure state machine
// over an injected clock. The first delete is the press path's, at touch-down; the model
// only says when each later step is due. Idle, armed (held, waiting out the delay),
// repeating (one step per interval); down arms, tick(now) reports a due step, up and
// cancel return to idle.

final class KeyRepeatTests: XCTestCase {
    func test_idle_neverStepsUntilAKeyGoesDown_heldBackspace() {
        var model = KeyRepeat()
        XCTAssertEqual(model.phase, .idle)
        XCTAssertNil(model.nextDeadline)
        XCTAssertFalse(model.tick(now: 0))
        XCTAssertFalse(model.tick(now: 100))
        XCTAssertEqual(model.phase, .idle)
    }

    func test_down_armsForTheDelay_thenTheFirstRepeatIsDue_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 10)
        XCTAssertEqual(model.phase, .armed(firesAt: 10 + KeyRepeat.delay))
        XCTAssertEqual(model.nextDeadline, 10 + KeyRepeat.delay)
        XCTAssertFalse(model.tick(now: 10.1), "a tap's hold never repeats")
        XCTAssertFalse(model.tick(now: 10.349))
        XCTAssertTrue(model.tick(now: 10 + KeyRepeat.delay))
        XCTAssertEqual(model.phase, .repeating(nextAt: 10 + KeyRepeat.delay + KeyRepeat.interval))
    }

    func test_constants_areTheContracts350msAnd12PerSecond_heldBackspace() {
        XCTAssertEqual(KeyRepeat.delay, 0.35)
        XCTAssertEqual(KeyRepeat.interval, 0.083)
        XCTAssertEqual(1 / KeyRepeat.interval, 12, accuracy: 0.1)
    }

    func test_repeating_stepsOncePerInterval_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 0)
        XCTAssertTrue(model.tick(now: KeyRepeat.delay))
        let next = KeyRepeat.delay + KeyRepeat.interval
        XCTAssertFalse(model.tick(now: next - 0.001))
        XCTAssertTrue(model.tick(now: next))
        XCTAssertFalse(model.tick(now: next), "one step per deadline")
        XCTAssertTrue(model.tick(now: next + KeyRepeat.interval))
    }

    /// A clock ticked every millisecond for a second of held key: the delay, then about
    /// twelve steps a second.
    func test_heldForOneSecond_stepsAtAboutTwelvePerSecondAfterTheDelay_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 0)
        var steps: [Double] = []
        for ms in 0...1350 {
            let now = Double(ms) / 1000
            if model.tick(now: now) { steps.append(now) }
        }
        XCTAssertEqual(steps.first ?? -1, 0.35, accuracy: 0.0011)
        // 0.35 s to 1.35 s: the first step and twelve more.
        XCTAssertEqual(steps.count, 13)
        for (a, b) in zip(steps, steps.dropFirst()) {
            XCTAssertEqual(b - a, KeyRepeat.interval, accuracy: 0.0011)
        }
    }

    /// A late tick (a stalled main thread) fires one step, never a burst to catch up.
    func test_lateTick_firesOneStepAndReschedulesFromNow_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 0)
        XCTAssertTrue(model.tick(now: 2))
        XCTAssertFalse(model.tick(now: 2))
        XCTAssertEqual(model.phase, .repeating(nextAt: 2 + KeyRepeat.interval))
    }

    func test_up_stopsFromEitherHeldPhase_heldBackspace() {
        var armed = KeyRepeat()
        armed.down(at: 0)
        armed.up()
        XCTAssertEqual(armed.phase, .idle)
        XCTAssertFalse(armed.tick(now: 1))

        var repeating = KeyRepeat()
        repeating.down(at: 0)
        XCTAssertTrue(repeating.tick(now: 0.4))
        repeating.up()
        XCTAssertEqual(repeating.phase, .idle)
        XCTAssertNil(repeating.nextDeadline)
        XCTAssertFalse(repeating.tick(now: 5))
    }

    /// Cancel is every stop that is not the finger lifting: a second key, the app
    /// resigning, the deck leaving, a step that changed nothing.
    func test_cancel_stopsFromEitherHeldPhase_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 0)
        model.cancel()
        XCTAssertEqual(model.phase, .idle)
        XCTAssertFalse(model.tick(now: 1))

        model.down(at: 1)
        XCTAssertTrue(model.tick(now: 1.4))
        model.cancel()
        XCTAssertFalse(model.tick(now: 9))
    }

    /// A fresh press re-arms from its own touch-down: a quick second press does not
    /// inherit the first hold's progress.
    func test_freshDown_rearmsFromItsOwnTime_heldBackspace() {
        var model = KeyRepeat()
        model.down(at: 0)
        XCTAssertTrue(model.tick(now: 0.5))
        model.up()
        model.down(at: 0.6)
        XCTAssertFalse(model.tick(now: 0.7))
        XCTAssertFalse(model.tick(now: 0.6 + KeyRepeat.delay - 0.001))
        XCTAssertTrue(model.tick(now: 0.6 + KeyRepeat.delay))
    }
}
