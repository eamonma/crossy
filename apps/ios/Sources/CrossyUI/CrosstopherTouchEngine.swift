// Crosstopher live to touch, on a plate: the wake, a finger anywhere on the screen, a poke on him,
// the phone's tilt, stepped once a frame into his eyes (CrosstopherTouch holds the rules and the
// numbers). Every point is in the screen's space, so a finger on a key beside his window is
// something he can look at. The view draws a plate set in any rect (Welcome's window) under the
// same Canvas pass as his eyes, as CrosstopherView does.

import CrossyDesign
import SwiftUI
import simd

#if os(iOS)
    import CoreMotion
#endif

/// His live state on one screen. A reference type the gesture writes and the timeline reads.
final class CrosstopherTouchEngine {
    var tuning = CrosstopherTouchTuning.shipped
    /// Reduce Motion: no following, no tilt, no blinks; a poke's expression changes at once.
    var reduce = false
    /// Where the arrival wake stands. Touch reads only once he is awake.
    var moment: WelcomeWake.Moment = .asleep
    /// His view's frame, screen points.
    var heroFrame: CGRect = .zero

    private let rig = EyeRig(expression: .asleep, blinkEvery: 0)
    private var tilt = CrosstopherTilt()
    private var poke = CrosstopherPoke()
    private var lastExpression = CrosstopherExpression.asleep
    private var last: Double?
    private var yield = 0.0
    private var finger: CGPoint?
    private var touchStart: (point: CGPoint, at: Double)?
    private var held: SIMD2<Double>?
    private var liftedAt: Double?
    private var hitArea = Path()
    private var measuredFor: CGRect?
    #if os(iOS)
        private let motion = CMMotionManager()
    #endif

    var awake: Bool { moment == .watching }

    var lowPower: Bool { ProcessInfo.processInfo.isLowPowerModeEnabled }

    // MARK: Input, screen points

    func touch(at p: CGPoint, now: Double) {
        if finger == nil { touchStart = (p, now) }
        finger = p
    }

    /// True when the lift ends a poke on him (the caller plays the haptic).
    @discardableResult
    func lift(at p: CGPoint, now: Double) -> Bool {
        defer {
            finger = nil
            touchStart = nil
            liftedAt = now
        }
        guard awake, let start = touchStart else { return false }
        let moved = hypot(p.x - start.point.x, p.y - start.point.y)
        guard moved <= tuning.tapSlop, now - start.at <= tuning.tapMaxSec,
            hitArea.contains(start.point)
        else { return false }
        if poke.poke(at: now, tuning: tuning, reduce: reduce).blink { rig.blink() }
        return true
    }

    // MARK: Frame

    /// His eyes this frame, for a plate drawn at `rect` in his view (view points).
    func frame(now: Double, rect: CGRect, set: PlateSet) -> [CrosstopherSide: EyeShape] {
        let dt = last.map { min(0.05, max(0, now - $0)) } ?? 1 / 60
        last = now
        let screen = rect.offsetBy(dx: heroFrame.minX, dy: heroFrame.minY)
        if measuredFor != screen { measure(rect: screen, set: set) }

        rig.reduce = reduce
        rig.timing.saccadeMs = tuning.saccadeMs
        rig.blinkEvery = awake ? 4.2 : 0

        let expression: CrosstopherExpression =
            switch moment {
            case .asleep: .asleep
            case .waking: .waking
            case .watching: poke.expression(at: now) ?? .watching
            }
        // Coming out of a side-eye he blinks, settling back.
        if lastExpression == .sideEye && expression != .sideEye && !reduce { rig.blink() }
        lastExpression = expression
        rig.setExpression(expression)

        let f = set.frames
        let centre = SIMD2(
            screen.minX + f.centre.x * screen.width, screen.minY + f.centre.y * screen.height)
        func from(_ p: CGPoint) -> SIMD2<Double> { SIMD2(p.x, p.y) - centre }
        let gold = SIMD2(
            screen.minX + WelcomeWake.gold.x * screen.width,
            screen.minY + WelcomeWake.gold.y * screen.height) - centre

        var gaze: SIMD2<Double>?
        if moment != .asleep {
            let following = awake ? finger.map(from) : nil
            let g = CrosstopherTouch.follow(
                finger: following, liftedSec: liftedAt.map { now - $0 }, held: awake ? held : nil,
                gold: gold, span: f.span * screen.width, reduce: reduce, tuning: tuning)
            if following != nil { held = g }
            gaze = g
        }

        let k = 1 - exp(-dt / max(0.01, tuning.fingerYieldSec))
        yield += ((finger != nil ? 1 : 0) - yield) * k
        let tilting = awake && !reduce && !lowPower
        setMotion(tilting)
        if tilting, let g = gaze {
            #if os(iOS)
                let r = motion.deviceMotion?.rotationRate
                tilt.step(rate: SIMD2(r?.x ?? 0, r?.y ?? 0), dt: dt, tuning: tuning, yield: yield)
            #endif
            gaze = g + tilt.offset
        } else {
            tilt.reset()
        }
        rig.look(gaze)
        rig.step(dt)
        return rig.shapes()
    }

    func stopMotion() {
        setMotion(false)
        tilt.reset()
    }

    private func setMotion(_ on: Bool) {
        #if os(iOS)
            guard motion.isDeviceMotionAvailable else { return }
            if on && !motion.isDeviceMotionActive {
                motion.deviceMotionUpdateInterval = 1 / 60
                motion.startDeviceMotionUpdates()
            } else if !on && motion.isDeviceMotionActive {
                motion.stopDeviceMotionUpdates()
            }
        #endif
    }

    // MARK: Geometry

    /// His box through the plate's camera, widened by the hit slop: where a tap is a poke.
    private func measure(rect: CGRect, set: PlateSet) {
        measuredFor = rect
        let P = CrosstopherCamera.projector(set.manifest.geometry)
        let a = CrosstopherCamera.halfWidth
        var corners: [CGPoint] = []
        for x in [-a, a] {
            for y in [CrosstopherCamera.faceY, 0.3] {
                for z in [-a, a] {
                    let p = P(x, y, z)
                    corners.append(
                        CGPoint(x: rect.minX + p.x * rect.width, y: rect.minY + p.y * rect.height))
                }
            }
        }
        var hull = Path()
        let ring = Self.convexHull(corners)
        if let first = ring.first {
            hull.move(to: first)
            for p in ring.dropFirst() { hull.addLine(to: p) }
            hull.closeSubpath()
        }
        hitArea = hull.strokedPath(StrokeStyle(lineWidth: 2 * tuning.hitSlop, lineJoin: .round))
        hitArea.addPath(hull)
    }

    static func convexHull(_ points: [CGPoint]) -> [CGPoint] {
        let p = points.sorted { $0.x == $1.x ? $0.y < $1.y : $0.x < $1.x }
        guard p.count > 2 else { return p }
        func cross(_ o: CGPoint, _ a: CGPoint, _ b: CGPoint) -> CGFloat {
            (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
        }
        var lower: [CGPoint] = []
        for q in p {
            while lower.count >= 2, cross(lower[lower.count - 2], lower[lower.count - 1], q) <= 0 {
                lower.removeLast()
            }
            lower.append(q)
        }
        var upper: [CGPoint] = []
        for q in p.reversed() {
            while upper.count >= 2, cross(upper[upper.count - 2], upper[upper.count - 1], q) <= 0 {
                upper.removeLast()
            }
            upper.append(q)
        }
        return Array(lower.dropLast() + upper.dropLast())
    }
}

/// A plate set drawn live in a placed rect, his eyes from the touch engine. Decorative: VoiceOver
/// reads the screen's own words.
struct CrosstopherTouchView: View {
    let setName: String
    let engine: CrosstopherTouchEngine
    /// The plate's rect in a view of a size.
    let place: (CGSize) -> CGRect

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let set = CrosstopherPlates.set(setName)
        let theme: CrosstopherTheme = colorScheme == .dark ? .dark : .light
        let engine = self.engine
        let place = self.place
        // Under Reduce Motion he is still, but a poke's expression still changes: a slow tick.
        TimelineView(.animation(minimumInterval: reduceMotion ? 0.25 : nil)) { timeline in
            Canvas { context, size in
                guard let set else { return }
                let rect = place(size)
                let shapes = engine.frame(
                    now: timeline.date.timeIntervalSinceReferenceDate, rect: rect, set: set)
                if let plate = set.plate[theme] {
                    context.draw(Image(decorative: plate, scale: 1), in: rect)
                }
                guard set.hasBody(theme) else { return }
                let look = CrosstopherView.look(theme)
                for side in CrosstopherSide.allCases {
                    guard let g = shapes[side] else { continue }
                    CrosstopherView.drawEye(&context, g, frame: set.frames[side], rect: rect, look: look)
                }
            }
        }
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: {
            engine.heroFrame = $0
        }
        .accessibilityHidden(true)
    }
}
