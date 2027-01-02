import XCTest

@testable import CrossyUI

// The celebration fires on the store's status TRANSITION, exactly once (INV-3):
// never on render, never again on a reconnect into an already-completed game. The
// gate is a pure fold over observed (status, live) pairs, so every scripted store
// transition pins headlessly; RoomFinishTests has the finish that it opens.

final class CelebrationGateTests: XCTestCase {
    func test_liveTransitionToCompleted_firesExactlyOnce_INV3() {
        var gate = CelebrationGate()
        XCTAssertFalse(gate.observe(status: .ongoing, live: false))  // connecting
        XCTAssertFalse(gate.observe(status: .ongoing, live: true))  // welcome
        XCTAssertTrue(gate.observe(status: .completed, live: true))  // gameCompleted
        XCTAssertFalse(gate.observe(status: .completed, live: true))
        XCTAssertFalse(gate.observe(status: .completed, live: true))
    }

    // A welcome snapshot of an already-completed game shows the terminal state
    // without replaying the celebration: the store was never live over an ongoing
    // board, so the gate never opens.
    func test_reconnectIntoCompletedGame_neverCelebrates_INV3() {
        var gate = CelebrationGate()
        XCTAssertFalse(gate.observe(status: .ongoing, live: false))  // connecting
        XCTAssertFalse(gate.observe(status: .completed, live: true))  // welcome, terminal
        XCTAssertFalse(gate.observe(status: .completed, live: true))
    }

    // Completion inside a resync gap arrives by snapshot, not event; the solver
    // was in the live room, so the celebration still fires, once.
    func test_completionLearnedFromResyncSnapshot_firesOnce_INV3() {
        var gate = CelebrationGate()
        XCTAssertFalse(gate.observe(status: .ongoing, live: true))
        XCTAssertFalse(gate.observe(status: .ongoing, live: false))  // resyncing
        XCTAssertTrue(gate.observe(status: .completed, live: true))  // sync snapshot
        XCTAssertFalse(gate.observe(status: .completed, live: true))
    }

    // After the celebration, a drop and reconnect welcome re-expose the completed
    // board; the gate stays shut forever.
    func test_reconnectAfterCelebration_neverReplays_INV3() {
        var gate = CelebrationGate()
        _ = gate.observe(status: .ongoing, live: true)
        XCTAssertTrue(gate.observe(status: .completed, live: true))
        XCTAssertFalse(gate.observe(status: .completed, live: false))  // reconnecting
        XCTAssertFalse(gate.observe(status: .completed, live: true))  // welcome again
    }

    func test_abandonedIsTerminalWithoutCelebration_INV3() {
        var gate = CelebrationGate()
        XCTAssertFalse(gate.observe(status: .ongoing, live: true))
        XCTAssertFalse(gate.observe(status: .abandoned, live: true))
        XCTAssertFalse(gate.observe(status: .abandoned, live: true))
    }

    // The gate is a fold over observations, so re-feeding the same state (two
    // onChange observers read one store) can never double-fire: firing is a
    // transition fact, not a render fact.
    func test_repeatedIdenticalObservationsAreIdempotent_INV3() {
        var gate = CelebrationGate()
        for _ in 0..<3 {
            XCTAssertFalse(gate.observe(status: .ongoing, live: true))
        }
        XCTAssertTrue(gate.observe(status: .completed, live: true))
        for _ in 0..<5 {
            XCTAssertFalse(gate.observe(status: .completed, live: true))
        }
    }
}
