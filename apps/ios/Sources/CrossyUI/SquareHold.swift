// Hold a square (design/solve/REBUS.md R2): a press held about 450 ms on a playable square opens a
// rebus entry there. The board already owns a tap, a pan, a pinch and a swipe, so the hold is a
// pure fold over one touch's samples that the board feeds alongside them: a finger that moves
// more than a few points first is a pan or a swipe and never a hold, a second finger is a pinch,
// and the tap that the held finger's lift would make is the hold's, so the lift does nothing more
// (it never also turns the cursor).

import CoreGraphics
import Foundation

struct SquareHold: Equatable, Sendable {
    /// How long a still press must stand: about the system's own long press.
    static let duration: TimeInterval = 0.45
    /// How far a finger may wander and still be holding, in points.
    static let slop: CGFloat = 8

    private var start: CGPoint?
    private var startedAt: TimeInterval = 0
    private var active = false
    private var cancelled = false
    private var fired = false
    private var tapTaken = false

    /// A sample of the touch. The first sample of a touch starts it fresh.
    mutating func touch(at point: CGPoint, time: TimeInterval) {
        guard active else {
            self = SquareHold()
            active = true
            start = point
            startedAt = time
            return
        }
        guard let start, !cancelled else { return }
        if hypot(point.x - start.x, point.y - start.y) > Self.slop { cancelled = true }
    }

    /// Whether a finger is down: the next sample continues this touch.
    var isTouching: Bool { active }

    /// A second finger, or anything else that makes this touch not a hold.
    mutating func cancel() {
        cancelled = true
    }

    /// Where the hold landed, once, when the finger has stood still long enough.
    mutating func due(at time: TimeInterval) -> CGPoint? {
        guard active, !cancelled, !fired, let start, time - startedAt >= Self.duration - 0.0001
        else { return nil }
        fired = true
        return start
    }

    /// The finger lifted. True when this touch was a hold.
    @discardableResult
    mutating func lift() -> Bool {
        active = false
        return fired
    }

    /// Whether the tap this touch would make belongs to the hold.
    var swallowsTap: Bool { fired && !tapTaken }

    /// A tap arrived: true when it is the held finger's, which then does nothing more.
    mutating func takeTap() -> Bool {
        guard swallowsTap else { return false }
        tapTaken = true
        return true
    }
}
