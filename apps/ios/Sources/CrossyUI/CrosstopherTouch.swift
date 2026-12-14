// Crosstopher on touch (docs/design/brand.md, 2026-12-14: "the 'all' is good interaction wise"):
// his eyes follow a finger anywhere on the screen and go back to the gold when it lifts; a tap on
// him gets eyes only, a blink, then a startled widen, then a side-eye on the third in a row; the
// phone's tilt drifts his gaze, as if he were looking out of a window you hold. A finger beats
// tilt; a poke wins over both. His body never moves. Under Reduce Motion his eyes are still (no
// following, no tilt, no blink; a poke's expression changes at once); under Low Power Mode tilt is
// off. Pure: no clock, no sensors; the engine (CrosstopherTouchEngine) feeds it times and rates.
// The numbers are pinned in vectors/crosstopher/touch-*.json, so every platform can hold to them.

import Foundation
import simd

/// Every number of the touch model, at the shipped values (the vectors' "shipped tuning").
public struct CrosstopherTouchTuning: Equatable, Sendable {
    // Follow
    /// How far from his face a finger takes his eyes to their stops, in face widths.
    public var reach = 1.6
    /// After a lift, how long he keeps looking where the finger was before going back, seconds.
    public var returnSec = 0.45
    /// The rig's gaze time constant while he tracks, ms.
    public var saccadeMs = 90.0

    // Poke
    /// Points around his body that still count as him.
    public var hitSlop = 10.0
    /// How far a tap may wander, points, and how long it may last, seconds.
    public var tapSlop = 10.0
    public var tapMaxSec = 0.4
    /// Pokes this close together or closer are in a row, seconds.
    public var streakSec = 1.5
    /// The poke in a row that earns a side-eye.
    public var sideEyeAfter = 3
    /// How long the widen and the side-eye hold before he settles back, seconds.
    public var widenSec = 0.5
    public var sideEyeSec = 1.5
    /// The poke's light haptic, its intensity.
    public var haptic = 0.5

    // Tilt
    /// Scales the whole response.
    public var tiltGain = 1.0
    /// His gaze's travel at full tilt, in stops.
    public var tiltTravel = 0.7
    /// The tilt that reaches full travel, degrees.
    public var tiltFullDeg = 20.0
    /// The response's exponent: under 1 lifts small tilts (10 degrees reads as 0.45).
    public var tiltCurve = 0.6
    /// Tilt under this is hand tremor and moves nothing, degrees.
    public var tiltDeadDeg = 1.0
    /// Smoothing on the gaze offset, seconds.
    public var tiltSmoothSec = 0.2
    /// How long a held angle takes to become the new level, seconds.
    public var tiltRecentreSec = 8.0
    /// How fast tilt yields to a finger and comes back after it, seconds.
    public var fingerYieldSec = 0.2

    public init() {}

    public static let shipped = CrosstopherTouchTuning()
}

public enum CrosstopherTouch {
    /// Where he looks: toward a finger while one is down; where it lifted for `returnSec`; else
    /// toward the gold. Points are `dx, dy` from his face (y down); `span` is his face's width in
    /// the same unit. Reduce Motion: always the gold.
    public static func follow(
        finger: SIMD2<Double>?, liftedSec: Double?, held: SIMD2<Double>?, gold: SIMD2<Double>,
        span: Double, reduce: Bool, tuning t: CrosstopherTouchTuning
    ) -> SIMD2<Double> {
        let reach = t.reach * span
        if !reduce {
            if let finger {
                return CrosstopherRig.gazeToward(dx: finger.x, dy: finger.y, reach: reach)
            }
            if let liftedSec, liftedSec < t.returnSec, let held { return held }
        }
        return CrosstopherRig.gazeToward(dx: gold.x, dy: gold.y, reach: reach)
    }

    /// A tilt, already in gaze axes (radians), to a gaze offset that keeps its direction: a dead
    /// zone for tremor, then a curve that lifts small tilts, full travel at `tiltFullDeg`.
    public static func tiltResponse(angle v: SIMD2<Double>, tuning t: CrosstopherTouchTuning)
        -> SIMD2<Double>
    {
        let len = simd_length(v)
        guard len > 0 else { return .zero }
        let degrees = len * 180 / .pi
        let span = max(0.1, t.tiltFullDeg - t.tiltDeadDeg)
        let u = min(1, max(0, degrees - t.tiltDeadDeg) / span)
        let reach = min(1, t.tiltTravel * t.tiltGain) * pow(u, max(0.05, t.tiltCurve))
        return v / len * reach
    }
}

/// A poke's escalation: the first a blink, the next a startled widen, the `sideEyeAfter`-th a
/// side-eye; each holds, then he settles back to watching.
public struct CrosstopherPoke: Sendable {
    public struct Outcome: Equatable, Sendable {
        public var blink: Bool
        public var expression: CrosstopherExpression?
    }

    public private(set) var count = 0
    private var last = -Double.infinity
    private var held: CrosstopherExpression?
    private var until = -Double.infinity

    public init() {}

    public mutating func poke(at t: Double, tuning: CrosstopherTouchTuning, reduce: Bool) -> Outcome {
        count = t - last <= tuning.streakSec ? count + 1 : 1
        last = t
        if count >= tuning.sideEyeAfter {
            held = .sideEye
            until = t + tuning.sideEyeSec
            return Outcome(blink: false, expression: .sideEye)
        }
        if count >= 2 {
            held = .surprised
            until = t + tuning.widenSec
            return Outcome(blink: false, expression: .surprised)
        }
        // A blink animates; under Reduce Motion the first poke shows nothing.
        return Outcome(blink: !reduce, expression: nil)
    }

    /// The expression a poke holds at `t`, nil once he has settled back.
    public func expression(at t: Double) -> CrosstopherExpression? {
        t < until ? held : nil
    }
}

/// The phone's tilt as a small gaze offset. Gyro rates (rad/s: x about the screen's right axis, y
/// about its up axis) integrate into a leaky angle, so a held angle becomes the new level and he
/// drifts back to the gold. He keeps looking at you through the window: the top edge toward you
/// and he looks up; the right edge away and he looks left.
public struct CrosstopherTilt: Sendable {
    /// The leaky angles, radians: pitch (about x) and roll (about y).
    public private(set) var angle = SIMD2<Double>(0, 0)
    /// The gaze offset, smoothed.
    public private(set) var offset = SIMD2<Double>(0, 0)

    public init() {}

    /// One step: `yield` 0..1 is how far a finger has silenced tilt.
    public mutating func step(
        rate: SIMD2<Double>, dt: Double, tuning t: CrosstopherTouchTuning, yield: Double
    ) {
        angle += rate * dt
        angle *= exp(-dt / max(0.05, t.tiltRecentreSec))
        var raw = CrosstopherTouch.tiltResponse(angle: SIMD2(-angle.y, angle.x), tuning: t)
        raw *= 1 - min(1, max(0, yield))
        let k = 1 - exp(-dt / max(0.01, t.tiltSmoothSec))
        offset += (raw - offset) * k
        if simd_length(offset) < 1e-7 && raw == .zero { offset = .zero }
    }

    public mutating func reset() {
        angle = .zero
        offset = .zero
    }
}
