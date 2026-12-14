// Crosstopher's eyes, as numbers: the Swift twin of apps/web/src/crosstopher/rig.ts, held to
// vectors/crosstopher (CrosstopherVectorTests). His body, glaze, grid and light are renders from
// his own Blender scene (docs/design/logo/app-icon/crosstopher/scene.py); his eyes are drawn from
// the same fields the scene cuts them with (`eye_fields`): a round bone inlay clipped by an upper
// and a lower lid, the pupil his own ink, one bone catchlight. Because they are numbers and not
// pictures, everything between the scene's expressions exists too: a gaze that follows a point,
// blinks, lids that ease from one face to the next.
//
// Pure: no clock, no randomness of its own (EyeRig takes `random`). Units are the scene's body
// units, on his face plane: x to our right, z up, the eye's centre at the origin.
// CrosstopherCamera places an eye on a plate; CrosstopherView paints it.

import Foundation
import simd

/// One of his eyes. `L` is his right eye, on our left.
public enum CrosstopherSide: String, CaseIterable, Sendable {
    case L
    case R
}

/// scene.py's EXPR, every entry.
public enum CrosstopherExpression: String, CaseIterable, Sendable {
    case watching
    case curious
    case surprised
    case delighted
    case wink
    case sleepy
    case asleep
    case sideEye = "side-eye"
    case thinking
    case worried
    case focused
    case starstruck
    case smug
    case shy
    case eyeRoll = "eye-roll"
    case waking
    case peek
    case away
    case awayDown = "away-down"
}

/// The eye knobs an expression may override (scene.py's docstring names).
struct EyeKnobs {
    var look: Double = 5
    var lookAmt: Double = 0.8
    var pupilR: Double = 0.74
    var hlR: Double = 0.3
    var eyeH: Double = 1
    var rK: Double = 1
    var lid: Double = 0
    var lidLo: Double = 0
    var lidTilt: Double = 0
    var hl: Double = 1
    var hl2: Double = 0
    var kind: Kind = .open

    enum Kind { case open, arc, sleep }
}

/// The shipped icon's eyes (render.sh `common`) over scene.py's defaults, body units. His half
/// width is 0.66. `x`, `z` and `gap` place the eyes on his face (CrosstopherCamera).
public enum CrosstopherEyes {
    public static let radius = 0.22
    public static let gap = 0.54
    public static let x = 0.1
    public static let z = 0.16
}

/// One eye, as the numbers that ease from frame to frame.
public struct EyeState: Equatable, Sendable {
    /// Gaze, -1..1 each: x to our right, z up. The pupil travels gx * (hw - pupil).
    public var gx: Double
    public var gz: Double
    /// Pupil radius, as a share of the eye's.
    public var pr: Double
    /// Eye height, as a share of its width.
    public var eh: Double
    /// Eye size, as a share of the shipped eye.
    public var rk: Double
    /// Upper and lower lid, each the share of the eye's height it covers from its side.
    public var lid: Double
    public var lo: Double
    /// Upper lid tilt, degrees; positive tilts both lids down toward the middle.
    public var tilt: Double
    /// Catchlight, and the second (starstruck) catchlight, 0..1, and their radius.
    public var hl: Double
    public var hl2: Double
    public var hlr: Double
    /// 1 when the expression closes this eye.
    public var shut: Double
    /// The closed eye's curve: 1 a smiling arc, -1 a hanging (sleeping) arc, 0 a line.
    public var bend: Double

    static var keys: [WritableKeyPath<EyeState, Double>] {
        [
            \.gx, \.gz, \.pr, \.eh, \.rk, \.lid, \.lo, \.tilt, \.hl, \.hl2, \.hlr, \.shut, \.bend,
        ]
    }
}

public struct Catchlight: Equatable, Sendable {
    public var x: Double
    public var z: Double
    public var r: Double
    public var alpha: Double
}

/// The closed eye: a bone stroke along a circular arc (or a line), its ends at ±halfWidth.
public struct ClosedStroke: Equatable, Sendable {
    public struct Circle: Equatable, Sendable {
        public var cz: Double
        public var R: Double
        public var half: Double
    }
    /// 0 while the eye is open enough to draw the inlay; 1 once it is shut.
    public var alpha: Double
    /// The stroke's radius: half its inked thickness.
    public var stroke: Double
    public var halfWidth: Double
    /// Height of the stroke's two ends.
    public var zEnd: Double
    /// How far the middle rises above the ends (negative hangs below).
    public var sag: Double
    /// The arc's circle, or nil for a straight line.
    public var circle: Circle?
}

/// One eye, as drawn.
public struct EyeShape: Equatable, Sendable {
    public var r: Double
    public var hw: Double
    public var hh: Double
    /// The upper lid's edge is z = zTop + x * slope; the lower lid's is z = zBot.
    public var zTop: Double
    public var zBot: Double
    public var slope: Double
    /// The share of the eye's height between the lids.
    public var aperture: Double
    /// Whether the enamel inlay draws at all.
    public var inlay: Bool
    public var pupil: (x: Double, z: Double, r: Double)
    /// Always two: the catchlight and the starstruck second one.
    public var catchlights: [Catchlight]
    public var closed: ClosedStroke

    public static func == (a: EyeShape, b: EyeShape) -> Bool {
        a.r == b.r && a.hw == b.hw && a.hh == b.hh && a.zTop == b.zTop && a.zBot == b.zBot
            && a.slope == b.slope && a.aperture == b.aperture && a.inlay == b.inlay
            && a.pupil == b.pupil && a.catchlights == b.catchlights && a.closed == b.closed
    }
}

public enum CrosstopherRig {
    // MARK: - The expressions

    private static func knobs(_ name: CrosstopherExpression, _ side: CrosstopherSide) -> EyeKnobs {
        var q = EyeKnobs()
        switch name {
        case .watching:
            break
        case .curious:
            q.look = 55; q.lookAmt = 0.85; q.pupilR = 0.7
        case .surprised:
            q.eyeH = 1.12; q.pupilR = 0.42; q.lookAmt = 0; q.hlR = 0.34; q.rK = 1.08
        case .delighted:
            q.kind = .arc
        case .wink:
            q.look = 0; q.lookAmt = 0.5
            if side == .L { q.kind = .arc }
        case .sleepy:
            q.lid = 0.46; q.look = -70; q.lookAmt = 0.6; q.pupilR = 0.6; q.hl = 0
        case .asleep:
            q.kind = .sleep
        case .sideEye:
            q.lid = 0.3; q.lidLo = 0.16; q.look = 0; q.lookAmt = 1; q.hl = 0
        case .thinking:
            q.look = 125; q.lookAmt = 0.95
        case .worried:
            q.lid = 0.2; q.lidTilt = -22; q.look = -80; q.lookAmt = 0.45; q.pupilR = 0.6
        case .focused:
            q.lid = 0.2; q.lidTilt = 16; q.lidLo = 0.1; q.look = -90; q.lookAmt = 0.35
            q.pupilR = 0.6
        case .starstruck:
            q.pupilR = 0.8; q.lookAmt = 0; q.hlR = 0.36; q.hl2 = 1
        case .smug:
            q.lidLo = 0.4; q.look = 0; q.lookAmt = 0.55; q.pupilR = 0.66
        case .shy:
            q.look = -140; q.lookAmt = 0.9; q.pupilR = 0.7; q.rK = 0.92
        case .eyeRoll:
            q.look = 90; q.lookAmt = 1; q.lid = 0.12; q.hl = 0
        case .waking:
            if side == .L {
                q.kind = .sleep
            } else {
                q.lid = 0.34; q.look = -10; q.lookAmt = 0.7; q.pupilR = 0.66
            }
        case .peek:
            if side == .L {
                q.kind = .sleep
            } else {
                q.look = 0; q.lookAmt = 0.8; q.pupilR = 0.72
            }
        case .away:
            q.look = 180; q.lookAmt = 0.9; q.pupilR = 0.72
        case .awayDown:
            q.look = -155; q.lookAmt = 0.9; q.pupilR = 0.7; q.lid = 0.12
        }
        return q
    }

    /// How far a real target may pull the gaze in each expression (1 = he looks where he is told,
    /// 0 = the expression owns the eyes). Not in the scene: the scene has no target.
    public static func follow(_ name: CrosstopherExpression) -> Double {
        switch name {
        case .watching: 1
        case .curious: 0.6
        case .surprised: 0.45
        case .delighted: 0
        case .wink: 0.5
        case .sleepy: 0.25
        case .asleep: 0
        case .sideEye: 0.7
        case .thinking: 0
        case .worried: 0.7
        case .focused: 0.85
        case .starstruck: 0.3
        case .smug: 0.6
        case .shy: 0
        case .eyeRoll: 0
        case .waking: 0.5
        case .peek: 0.8
        case .away: 0
        case .awayDown: 0
        }
    }

    /// The eye an expression asks for, at rest.
    public static func eyeTarget(_ name: CrosstopherExpression, _ side: CrosstopherSide) -> EyeState {
        let q = knobs(name, side)
        return EyeState(
            gx: cos(rad(q.look)) * q.lookAmt,
            gz: sin(rad(q.look)) * q.lookAmt,
            pr: q.pupilR, eh: q.eyeH, rk: q.rK, lid: q.lid, lo: q.lidLo, tilt: q.lidTilt,
            hl: q.hl, hl2: q.hl2, hlr: q.hlR,
            shut: q.kind == .open ? 0 : 1,
            bend: q.kind == .arc ? 1 : q.kind == .sleep ? -1 : 0)
    }

    /// The eye an expression asks for while he looks toward `gaze` (nil: the expression's own):
    /// the expression's gaze pulled toward the target by its follow. A shut eye keeps its own.
    public static func aimedTarget(
        _ name: CrosstopherExpression, _ side: CrosstopherSide, gaze: SIMD2<Double>?
    ) -> EyeState {
        var t = eyeTarget(name, side)
        if t.shut == 0, let gaze {
            let f = follow(name)
            t.gx = lerp(t.gx, gaze.x, f)
            t.gz = lerp(t.gz, gaze.y, f)
        }
        return t
    }

    // MARK: - The shape

    /// Below this aperture the eye reads as a closed line, which fades in as the lids meet.
    static let slit = 0.13
    /// Below this aperture the enamel is too thin to draw.
    static let openMin = 0.02

    /// Where everything in one eye goes. `blink` (0..1) brings the lids together, mostly from
    /// above, as does the expression closing the eye.
    public static func eyeShape(_ s: EyeState, _ side: CrosstopherSide, blink: Double) -> EyeShape {
        let sign: Double = side == .L ? -1 : 1
        let r = CrosstopherEyes.radius * s.rk
        let hw = r
        let hh = r * s.eh
        let shut = clamp(s.shut, 0, 1)
        let ap0 = max(0, 1 - s.lid - s.lo)
        let closing = max(clamp(blink, 0, 1), shut)
        let lid = s.lid + ap0 * closing * 0.8
        let lo = s.lo + ap0 * closing * 0.2
        let aperture = max(0, 1 - lid - lo)
        let zTop = hh * (1 - 2 * lid)
        let zBot = -hh * (1 - 2 * lo)

        // The pupil, as eye_fields places it: held under the expression's own upper lid.
        let pr = r * s.pr
        let px = s.gx * (hw - pr)
        let pz = min(s.gz * (hh - pr), hh * (1 - 2 * s.lid) - pr * 0.55)
        let hr = pr * s.hlr

        // The closed stroke: a line where the lids meet, bending into the scene's arc as it shuts.
        let bend = s.bend * smoothstep(0.55, 1, shut)
        let ab = abs(bend)
        let smiling = bend >= 0
        let ra = r * 0.82
        let half = rad(smiling ? 62 : 58)
        let cz = smiling ? -0.45 * r : 0.35 * r
        // A line's round caps carry it to 0.93 r, as wide as the eye it closes.
        let halfWidth = lerp(r * 0.81, ra * sin(half), ab)
        let zEnd = lerp((zTop + zBot) / 2, cz + (smiling ? 1 : -1) * ra * cos(half), ab)
        let sag = (smiling ? 1 : -1) * ra * (1 - cos(half)) * ab
        var circle: ClosedStroke.Circle?
        if abs(sag) > 1e-9 {
            let R = (halfWidth * halfWidth + sag * sag) / (2 * abs(sag))
            circle = .init(
                cz: zEnd + sag - (sag > 0 ? 1 : -1) * R, R: R, half: asin(min(1, halfWidth / R)))
        }

        return EyeShape(
            r: r, hw: hw, hh: hh, zTop: zTop, zBot: zBot,
            slope: tan(rad(s.tilt)) * sign,
            aperture: aperture,
            inlay: aperture > openMin,
            pupil: (px, pz, pr),
            catchlights: [
                Catchlight(x: px - pr * 0.38, z: pz + pr * 0.38, r: hr, alpha: s.hl),
                Catchlight(x: px + pr * 0.36, z: pz - pr * 0.36, r: hr * 0.5, alpha: s.hl * s.hl2),
            ],
            closed: ClosedStroke(
                alpha: aperture < slit ? 1 - aperture / slit : 0,
                stroke: lerp(0.12, 0.2, ab) * r,
                halfWidth: halfWidth, zEnd: zEnd, sag: sag, circle: circle))
    }

    /// `n + 1` points along a closed stroke, end to end, in body units: the path the view inks.
    public static func closedPoints(_ c: ClosedStroke, n: Int = 20) -> [SIMD2<Double>] {
        (0...n).map { i in
            let f = Double(i) / Double(n)
            guard let circle = c.circle else {
                return SIMD2(-c.halfWidth + 2 * c.halfWidth * f, c.zEnd)
            }
            let t = -circle.half + 2 * circle.half * f
            return SIMD2(circle.R * sin(t), circle.cz + (c.sag > 0 ? 1 : -1) * circle.R * cos(t))
        }
    }

    // MARK: - Time

    /// A blink's timing, in ms: the lids close, hold, open.
    public static let blinkCloseMs = 70.0
    public static let blinkHoldMs = 34.0
    public static let blinkOpenMs = 130.0
    public static var blinkTotalMs: Double { blinkCloseMs + blinkHoldMs + blinkOpenMs }

    /// How shut a blink is `t` ms after it began: 0 before and after, 1 at its hold.
    public static func blinkAt(_ t: Double) -> Double {
        if t <= 0 { return 0 }
        if t < blinkCloseMs { return smoothstep(0, 1, t / blinkCloseMs) }
        if t <= blinkCloseMs + blinkHoldMs { return 1 }
        if t < blinkTotalMs {
            return 1 - smoothstep(0, 1, (t - blinkCloseMs - blinkHoldMs) / blinkOpenMs)
        }
        return 0
    }

    public struct Timing: Equatable, Sendable {
        /// Time constant of a gaze shift, ms: an eye covers ~95% of a jump in this.
        public var saccadeMs: Double
        /// The same for the lids and every other shape.
        public var lidsMs: Double
        public init(saccadeMs: Double, lidsMs: Double) {
            self.saccadeMs = saccadeMs
            self.lidsMs = lidsMs
        }
    }

    public static let timing = Timing(saccadeMs: 90, lidsMs: 170)

    /// Ease one eye toward a target over `dtMs`. Exponential approach, so it is continuous at any
    /// frame rate and interruptible at any point. A shutting eye keeps its gaze, so it opens
    /// looking at what it last saw. Reduce Motion: the target, at once.
    public static func stepEye(
        _ cur: EyeState, toward target: EyeState, dtMs: Double, timing: Timing, reduce: Bool
    ) -> EyeState {
        var t = target
        if target.shut >= 1 {
            t.gx = cur.gx
            t.gz = cur.gz
        }
        if reduce { return t }
        let kG = 1 - exp(-dtMs / (timing.saccadeMs / 3))
        let kL = 1 - exp(-dtMs / (timing.lidsMs / 3))
        var next = cur
        for key in EyeState.keys {
            let k = key == \EyeState.gx || key == \EyeState.gz ? kG : kL
            let v = cur[keyPath: key] + (t[keyPath: key] - cur[keyPath: key]) * k
            next[keyPath: key] = abs(t[keyPath: key] - v) < 1e-4 ? t[keyPath: key] : v
        }
        return next
    }

    /// The gaze toward a point `dx`, `dy` from his face (y down, any unit). `reach`: how far
    /// away, in the same unit, his eyes hit their stops. Never quite at the stop, so the pupil
    /// keeps a sliver of white.
    public static func gazeToward(dx: Double, dy: Double, reach: Double) -> SIMD2<Double> {
        let d = (dx * dx + dy * dy).squareRoot()
        if d == 0 { return SIMD2(0, 0) }
        let amt = min(1, d / reach) * 0.92
        return SIMD2(dx / d * amt, -dy / d * amt)
    }

    // MARK: - Arithmetic

    static func rad(_ d: Double) -> Double { d * .pi / 180 }
    static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double { min(hi, max(lo, v)) }
    static func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }
    static func smoothstep(_ a: Double, _ b: Double, _ x: Double) -> Double {
        let t = clamp((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)
    }
}

/// Both eyes over time: the expression, an optional gaze target, blinks on his own clock and tiny
/// shifts of fixation. Step it once a frame; read `shapes()` to draw.
public final class EyeRig {
    public private(set) var expression: CrosstopherExpression
    private var cur: [CrosstopherSide: EyeState]
    private var gaze: SIMD2<Double>?
    private var blinkT = -1.0
    private var secondBlinkIn = -1.0
    private var nextBlink: Double
    private var microT = 1.0
    private var micro = SIMD2<Double>(0, 0)
    private let random: () -> Double
    /// Seconds between blinks, on average; 0 never blinks on his own.
    public var blinkEvery: Double
    public var reduce: Bool
    public var timing = CrosstopherRig.timing

    public init(
        expression: CrosstopherExpression = .watching, reduce: Bool = false,
        blinkEvery: Double = 4.2, random: @escaping () -> Double = { Double.random(in: 0..<1) }
    ) {
        self.expression = expression
        self.reduce = reduce
        self.random = random
        self.blinkEvery = blinkEvery
        cur = [
            .L: CrosstopherRig.eyeTarget(expression, .L),
            .R: CrosstopherRig.eyeTarget(expression, .R),
        ]
        nextBlink = 1.5 + random() * 3
    }

    /// How shut the current blink is, 0..1.
    public var blinkAmount: Double { blinkT < 0 ? 0 : CrosstopherRig.blinkAt(blinkT) }

    /// Where he is looking now (his left eye, on our right).
    public var gazeNow: SIMD2<Double> {
        let r = cur[.R]!
        return SIMD2(r.gx, r.gz)
    }

    public func setExpression(_ name: CrosstopherExpression) { expression = name }

    /// Look toward a gaze vector (each -1..1), or nil to let the expression decide. A long jump
    /// sometimes brings a blink with it, as eyes do.
    public func look(_ g: SIMD2<Double>?) {
        guard let g else {
            gaze = nil
            return
        }
        let from = gaze ?? gazeNow
        if simd_length(g - from) > 0.9 && random() < 0.55 { blink() }
        gaze = SIMD2(CrosstopherRig.clamp(g.x, -1, 1), CrosstopherRig.clamp(g.y, -1, 1))
    }

    public func blink(double: Bool = false) {
        if reduce || blinkT >= 0 { return }
        blinkT = 0
        secondBlinkIn = double ? 90 : -1
    }

    /// Advance by `dt` seconds. True when anything drawn changed.
    @discardableResult
    public func step(_ dt: Double) -> Bool {
        let ms = dt * 1000
        var moved = false
        microT -= dt
        if microT <= 0 {
            microT = 0.9 + random() * 2.4
            micro = reduce ? .zero : SIMD2((random() - 0.5) * 0.07, (random() - 0.5) * 0.05)
        }
        if reduce { micro = .zero }
        for side in CrosstopherSide.allCases {
            var t = CrosstopherRig.aimedTarget(expression, side, gaze: gaze)
            if t.shut == 0 {
                t.gx += micro.x
                t.gz += micro.y
            }
            let before = cur[side]!
            let next = CrosstopherRig.stepEye(
                before, toward: t, dtMs: ms, timing: timing, reduce: reduce)
            if next != before { moved = true }
            cur[side] = next
        }
        if reduce {
            if blinkT >= 0 { moved = true }
            blinkT = -1
            secondBlinkIn = -1
            return moved
        }
        if blinkEvery > 0 {
            nextBlink -= dt
            if nextBlink <= 0 {
                nextBlink = blinkEvery * (0.55 + random() * 0.9)
                blink(double: random() < 0.14)
            }
        }
        if blinkT >= 0 {
            blinkT += ms
            moved = true
            if blinkT >= CrosstopherRig.blinkTotalMs { blinkT = -1 }
        } else if secondBlinkIn >= 0 {
            secondBlinkIn -= ms
            if secondBlinkIn < 0 { blink() }
        }
        return moved
    }

    public func shapes() -> [CrosstopherSide: EyeShape] {
        let b = blinkAmount
        return [
            .L: CrosstopherRig.eyeShape(cur[.L]!, .L, blink: b),
            .R: CrosstopherRig.eyeShape(cur[.R]!, .R, blink: b),
        ]
    }
}
