// Crosstopher's eyes, as numbers: the Kotlin twin of apps/web/src/crosstopher/rig.ts and the iOS
// CrosstopherRig.swift, held to vectors/crosstopher (CrosstopherVectorTests). His body, glaze, grid
// and light are renders from his own Blender scene (docs/design/logo/app-icon/crosstopher/scene.py);
// his eyes are drawn from the same fields the scene cuts them with (`eye_fields`): a round bone
// inlay clipped by an upper and a lower lid, the pupil his own ink, one bone catchlight. Because they
// are numbers and not pictures, everything between the scene's expressions exists too: a gaze that
// follows a point, blinks, lids that ease from one face to the next.
//
// Pure: no clock, no randomness of its own (EyeRig takes `random`). Units are the scene's body
// units, on his face plane: x to our right, z up, the eye's centre at the origin. CrosstopherCamera
// places an eye on a plate; :ui's Crosstopher composable paints it.

package crossy.design.crosstopher

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** A 2D vector: a gaze `[x, z]`, or a point on a plate (fractions, y down). */
data class Vec2(val x: Double, val y: Double) {
    operator fun plus(o: Vec2) = Vec2(x + o.x, y + o.y)
    operator fun minus(o: Vec2) = Vec2(x - o.x, y - o.y)
    operator fun times(k: Double) = Vec2(x * k, y * k)
    operator fun div(k: Double) = Vec2(x / k, y / k)
    val length: Double get() = sqrt(x * x + y * y)

    companion object {
        val ZERO = Vec2(0.0, 0.0)
    }
}

/** One of his eyes. `L` is his right eye, on our left. */
enum class CrosstopherSide { L, R }

/** scene.py's EXPR, every entry, by its scene name. */
enum class CrosstopherExpression(val wire: String) {
    WATCHING("watching"),
    CURIOUS("curious"),
    SURPRISED("surprised"),
    DELIGHTED("delighted"),
    WINK("wink"),
    SLEEPY("sleepy"),
    ASLEEP("asleep"),
    SIDE_EYE("side-eye"),
    THINKING("thinking"),
    WORRIED("worried"),
    FOCUSED("focused"),
    STARSTRUCK("starstruck"),
    SMUG("smug"),
    SHY("shy"),
    EYE_ROLL("eye-roll"),
    WAKING("waking"),
    PEEK("peek"),
    AWAY("away"),
    AWAY_DOWN("away-down"),
    ;

    companion object {
        fun fromWire(wire: String): CrosstopherExpression? = entries.firstOrNull { it.wire == wire }
    }
}

/** The shipped icon's eyes (render.sh `common`) over scene.py's defaults, body units. His half width
 *  is 0.66. `X`, `Z` and `GAP` place the eyes on his face (CrosstopherCamera). */
object CrosstopherEyes {
    const val RADIUS = 0.22
    const val GAP = 0.54
    const val X = 0.1
    const val Z = 0.16
}

/** One eye, as the numbers that ease from frame to frame. */
data class EyeState(
    /** Gaze, -1..1 each: x to our right, z up. The pupil travels gx * (hw - pupil). */
    val gx: Double,
    val gz: Double,
    /** Pupil radius, as a share of the eye's. */
    val pr: Double,
    /** Eye height, as a share of its width. */
    val eh: Double,
    /** Eye size, as a share of the shipped eye. */
    val rk: Double,
    /** Upper and lower lid, each the share of the eye's height it covers from its side. */
    val lid: Double,
    val lo: Double,
    /** Upper lid tilt, degrees; positive tilts both lids down toward the middle. */
    val tilt: Double,
    /** Catchlight, and the second (starstruck) catchlight, 0..1, and their radius. */
    val hl: Double,
    val hl2: Double,
    val hlr: Double,
    /** 1 when the expression closes this eye. */
    val shut: Double,
    /** The closed eye's curve: 1 a smiling arc, -1 a hanging (sleeping) arc, 0 a line. */
    val bend: Double,
) {
    internal fun values(): DoubleArray = doubleArrayOf(gx, gz, pr, eh, rk, lid, lo, tilt, hl, hl2, hlr, shut, bend)

    internal companion object {
        /** The two gaze numbers lead `values()`; they ease on the saccade's clock. */
        const val GAZE_KEYS = 2

        fun of(v: DoubleArray) = EyeState(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12])
    }
}

data class Catchlight(val x: Double, val z: Double, val r: Double, val alpha: Double)

/** The pupil: its centre and radius, body units. */
data class Pupil(val x: Double, val z: Double, val r: Double)

/** The closed eye: a bone stroke along a circular arc (or a line), its ends at ±halfWidth. */
data class ClosedStroke(
    /** 0 while the eye is open enough to draw the inlay; 1 once it is shut. */
    val alpha: Double,
    /** The stroke's radius: half its inked thickness. */
    val stroke: Double,
    val halfWidth: Double,
    /** Height of the stroke's two ends. */
    val zEnd: Double,
    /** How far the middle rises above the ends (negative hangs below). */
    val sag: Double,
    /** The arc's circle, or null for a straight line. */
    val circle: Circle?,
) {
    data class Circle(val cz: Double, val r: Double, val half: Double)
}

/** One eye, as drawn. */
data class EyeShape(
    val r: Double,
    val hw: Double,
    val hh: Double,
    /** The upper lid's edge is z = zTop + x * slope; the lower lid's is z = zBot. */
    val zTop: Double,
    val zBot: Double,
    val slope: Double,
    /** The share of the eye's height between the lids. */
    val aperture: Double,
    /** Whether the enamel inlay draws at all. */
    val inlay: Boolean,
    val pupil: Pupil,
    /** Always two: the catchlight and the starstruck second one. */
    val catchlights: List<Catchlight>,
    val closed: ClosedStroke,
)

object CrosstopherRig {
    private enum class Kind { OPEN, ARC, SLEEP }

    /** The eye knobs an expression may override (scene.py's docstring names). */
    private data class Knobs(
        var look: Double = 5.0,
        var lookAmt: Double = 0.8,
        var pupilR: Double = 0.74,
        var hlR: Double = 0.3,
        var eyeH: Double = 1.0,
        var rK: Double = 1.0,
        var lid: Double = 0.0,
        var lidLo: Double = 0.0,
        var lidTilt: Double = 0.0,
        var hl: Double = 1.0,
        var hl2: Double = 0.0,
        var kind: Kind = Kind.OPEN,
    )

    // MARK: - The expressions

    private fun knobs(name: CrosstopherExpression, side: CrosstopherSide): Knobs {
        val q = Knobs()
        when (name) {
            CrosstopherExpression.WATCHING -> Unit
            CrosstopherExpression.CURIOUS -> { q.look = 55.0; q.lookAmt = 0.85; q.pupilR = 0.7 }
            CrosstopherExpression.SURPRISED -> {
                q.eyeH = 1.12; q.pupilR = 0.42; q.lookAmt = 0.0; q.hlR = 0.34; q.rK = 1.08
            }
            CrosstopherExpression.DELIGHTED -> q.kind = Kind.ARC
            CrosstopherExpression.WINK -> {
                q.look = 0.0; q.lookAmt = 0.5
                if (side == CrosstopherSide.L) q.kind = Kind.ARC
            }
            CrosstopherExpression.SLEEPY -> {
                q.lid = 0.46; q.look = -70.0; q.lookAmt = 0.6; q.pupilR = 0.6; q.hl = 0.0
            }
            CrosstopherExpression.ASLEEP -> q.kind = Kind.SLEEP
            CrosstopherExpression.SIDE_EYE -> {
                q.lid = 0.3; q.lidLo = 0.16; q.look = 0.0; q.lookAmt = 1.0; q.hl = 0.0
            }
            CrosstopherExpression.THINKING -> { q.look = 125.0; q.lookAmt = 0.95 }
            CrosstopherExpression.WORRIED -> {
                q.lid = 0.2; q.lidTilt = -22.0; q.look = -80.0; q.lookAmt = 0.45; q.pupilR = 0.6
            }
            CrosstopherExpression.FOCUSED -> {
                q.lid = 0.2; q.lidTilt = 16.0; q.lidLo = 0.1; q.look = -90.0; q.lookAmt = 0.35
                q.pupilR = 0.6
            }
            CrosstopherExpression.STARSTRUCK -> {
                q.pupilR = 0.8; q.lookAmt = 0.0; q.hlR = 0.36; q.hl2 = 1.0
            }
            CrosstopherExpression.SMUG -> { q.lidLo = 0.4; q.look = 0.0; q.lookAmt = 0.55; q.pupilR = 0.66 }
            CrosstopherExpression.SHY -> { q.look = -140.0; q.lookAmt = 0.9; q.pupilR = 0.7; q.rK = 0.92 }
            CrosstopherExpression.EYE_ROLL -> { q.look = 90.0; q.lookAmt = 1.0; q.lid = 0.12; q.hl = 0.0 }
            CrosstopherExpression.WAKING ->
                if (side == CrosstopherSide.L) {
                    q.kind = Kind.SLEEP
                } else {
                    q.lid = 0.34; q.look = -10.0; q.lookAmt = 0.7; q.pupilR = 0.66
                }
            CrosstopherExpression.PEEK ->
                if (side == CrosstopherSide.L) {
                    q.kind = Kind.SLEEP
                } else {
                    q.look = 0.0; q.lookAmt = 0.8; q.pupilR = 0.72
                }
            CrosstopherExpression.AWAY -> { q.look = 180.0; q.lookAmt = 0.9; q.pupilR = 0.72 }
            CrosstopherExpression.AWAY_DOWN -> {
                q.look = -155.0; q.lookAmt = 0.9; q.pupilR = 0.7; q.lid = 0.12
            }
        }
        return q
    }

    /** How far a real target may pull the gaze in each expression (1 = he looks where he is told,
     *  0 = the expression owns the eyes). Not in the scene: the scene has no target. */
    fun follow(name: CrosstopherExpression): Double = when (name) {
        CrosstopherExpression.WATCHING -> 1.0
        CrosstopherExpression.CURIOUS -> 0.6
        CrosstopherExpression.SURPRISED -> 0.45
        CrosstopherExpression.DELIGHTED -> 0.0
        CrosstopherExpression.WINK -> 0.5
        CrosstopherExpression.SLEEPY -> 0.25
        CrosstopherExpression.ASLEEP -> 0.0
        CrosstopherExpression.SIDE_EYE -> 0.7
        CrosstopherExpression.THINKING -> 0.0
        CrosstopherExpression.WORRIED -> 0.7
        CrosstopherExpression.FOCUSED -> 0.85
        CrosstopherExpression.STARSTRUCK -> 0.3
        CrosstopherExpression.SMUG -> 0.6
        CrosstopherExpression.SHY -> 0.0
        CrosstopherExpression.EYE_ROLL -> 0.0
        CrosstopherExpression.WAKING -> 0.5
        CrosstopherExpression.PEEK -> 0.8
        CrosstopherExpression.AWAY -> 0.0
        CrosstopherExpression.AWAY_DOWN -> 0.0
    }

    /** The eye an expression asks for, at rest. */
    fun eyeTarget(name: CrosstopherExpression, side: CrosstopherSide): EyeState {
        val q = knobs(name, side)
        return EyeState(
            gx = cos(rad(q.look)) * q.lookAmt,
            gz = sin(rad(q.look)) * q.lookAmt,
            pr = q.pupilR, eh = q.eyeH, rk = q.rK, lid = q.lid, lo = q.lidLo, tilt = q.lidTilt,
            hl = q.hl, hl2 = q.hl2, hlr = q.hlR,
            shut = if (q.kind == Kind.OPEN) 0.0 else 1.0,
            bend = when (q.kind) {
                Kind.ARC -> 1.0
                Kind.SLEEP -> -1.0
                Kind.OPEN -> 0.0
            },
        )
    }

    /** The eye an expression asks for while he looks toward `gaze` (null: the expression's own): the
     *  expression's gaze pulled toward the target by its follow. A shut eye keeps its own. */
    fun aimedTarget(name: CrosstopherExpression, side: CrosstopherSide, gaze: Vec2?): EyeState {
        val t = eyeTarget(name, side)
        if (t.shut != 0.0 || gaze == null) return t
        val f = follow(name)
        return t.copy(gx = lerp(t.gx, gaze.x, f), gz = lerp(t.gz, gaze.y, f))
    }

    // MARK: - The shape

    /** Below this aperture the eye reads as a closed line, which fades in as the lids meet. */
    const val SLIT = 0.13

    /** Below this aperture the enamel is too thin to draw. */
    const val OPEN_MIN = 0.02

    /** Where everything in one eye goes. `blink` (0..1) brings the lids together, mostly from above,
     *  as does the expression closing the eye. */
    fun eyeShape(s: EyeState, side: CrosstopherSide, blink: Double): EyeShape {
        val sign = if (side == CrosstopherSide.L) -1.0 else 1.0
        val r = CrosstopherEyes.RADIUS * s.rk
        val hw = r
        val hh = r * s.eh
        val shut = clamp(s.shut, 0.0, 1.0)
        val ap0 = max(0.0, 1 - s.lid - s.lo)
        val closing = max(clamp(blink, 0.0, 1.0), shut)
        val lid = s.lid + ap0 * closing * 0.8
        val lo = s.lo + ap0 * closing * 0.2
        val aperture = max(0.0, 1 - lid - lo)
        val zTop = hh * (1 - 2 * lid)
        val zBot = -hh * (1 - 2 * lo)

        // The pupil, as eye_fields places it: held under the expression's own upper lid.
        val pr = r * s.pr
        val px = s.gx * (hw - pr)
        val pz = min(s.gz * (hh - pr), hh * (1 - 2 * s.lid) - pr * 0.55)
        val hr = pr * s.hlr

        // The closed stroke: a line where the lids meet, bending into the scene's arc as it shuts.
        val bend = s.bend * smoothstep(0.55, 1.0, shut)
        val ab = abs(bend)
        val smiling = bend >= 0
        val ra = r * 0.82
        val half = rad(if (smiling) 62.0 else 58.0)
        val cz = if (smiling) -0.45 * r else 0.35 * r
        val up = if (smiling) 1.0 else -1.0
        // A line's round caps carry it to 0.93 r, as wide as the eye it closes.
        val halfWidth = lerp(r * 0.81, ra * sin(half), ab)
        val zEnd = lerp((zTop + zBot) / 2, cz + up * ra * cos(half), ab)
        val sag = up * ra * (1 - cos(half)) * ab
        val circle = if (abs(sag) > 1e-9) {
            val radius = (halfWidth * halfWidth + sag * sag) / (2 * abs(sag))
            ClosedStroke.Circle(
                cz = zEnd + sag - (if (sag > 0) 1.0 else -1.0) * radius,
                r = radius,
                half = asin(min(1.0, halfWidth / radius)),
            )
        } else {
            null
        }

        return EyeShape(
            r = r, hw = hw, hh = hh, zTop = zTop, zBot = zBot,
            slope = tan(rad(s.tilt)) * sign,
            aperture = aperture,
            inlay = aperture > OPEN_MIN,
            pupil = Pupil(px, pz, pr),
            catchlights = listOf(
                Catchlight(px - pr * 0.38, pz + pr * 0.38, hr, s.hl),
                Catchlight(px + pr * 0.36, pz - pr * 0.36, hr * 0.5, s.hl * s.hl2),
            ),
            closed = ClosedStroke(
                alpha = if (aperture < SLIT) 1 - aperture / SLIT else 0.0,
                stroke = lerp(0.12, 0.2, ab) * r,
                halfWidth = halfWidth, zEnd = zEnd, sag = sag, circle = circle,
            ),
        )
    }

    /** `n + 1` points along a closed stroke, end to end, in body units `(x, z)`: the path inked. */
    fun closedPoints(c: ClosedStroke, n: Int = 20): List<Vec2> = (0..n).map { i ->
        val f = i.toDouble() / n
        val circle = c.circle ?: return@map Vec2(-c.halfWidth + 2 * c.halfWidth * f, c.zEnd)
        val t = -circle.half + 2 * circle.half * f
        Vec2(circle.r * sin(t), circle.cz + (if (c.sag > 0) 1.0 else -1.0) * circle.r * cos(t))
    }

    // MARK: - Time

    /** A blink's timing, in ms: the lids close, hold, open. */
    const val BLINK_CLOSE_MS = 70.0
    const val BLINK_HOLD_MS = 34.0
    const val BLINK_OPEN_MS = 130.0
    const val BLINK_TOTAL_MS = BLINK_CLOSE_MS + BLINK_HOLD_MS + BLINK_OPEN_MS

    /** How shut a blink is `t` ms after it began: 0 before and after, 1 at its hold. */
    fun blinkAt(t: Double): Double = when {
        t <= 0 -> 0.0
        t < BLINK_CLOSE_MS -> smoothstep(0.0, 1.0, t / BLINK_CLOSE_MS)
        t <= BLINK_CLOSE_MS + BLINK_HOLD_MS -> 1.0
        t < BLINK_TOTAL_MS -> 1 - smoothstep(0.0, 1.0, (t - BLINK_CLOSE_MS - BLINK_HOLD_MS) / BLINK_OPEN_MS)
        else -> 0.0
    }

    data class Timing(
        /** Time constant of a gaze shift, ms: an eye covers ~95% of a jump in this. */
        val saccadeMs: Double,
        /** The same for the lids and every other shape. */
        val lidsMs: Double,
    )

    val timing = Timing(saccadeMs = 90.0, lidsMs = 170.0)

    /** Ease one eye toward a target over `dtMs`. Exponential approach, so it is continuous at any frame
     *  rate and interruptible at any point. A shutting eye keeps its gaze, so it opens looking at what
     *  it last saw. Reduce Motion: the target, at once. */
    fun stepEye(cur: EyeState, target: EyeState, dtMs: Double, timing: Timing, reduce: Boolean): EyeState {
        val t = if (target.shut >= 1) target.copy(gx = cur.gx, gz = cur.gz) else target
        if (reduce) return t
        val kG = 1 - exp(-dtMs / (timing.saccadeMs / 3))
        val kL = 1 - exp(-dtMs / (timing.lidsMs / 3))
        val c = cur.values()
        val g = t.values()
        val next = DoubleArray(c.size) { i ->
            val k = if (i < EyeState.GAZE_KEYS) kG else kL
            val v = c[i] + (g[i] - c[i]) * k
            if (abs(g[i] - v) < 1e-4) g[i] else v
        }
        return EyeState.of(next)
    }

    /** The gaze toward a point `dx`, `dy` from his face (y down, any unit). `reach`: how far away, in
     *  the same unit, his eyes hit their stops. Never quite at the stop, so the pupil keeps a sliver
     *  of white. */
    fun gazeToward(dx: Double, dy: Double, reach: Double): Vec2 {
        val d = sqrt(dx * dx + dy * dy)
        if (d == 0.0) return Vec2.ZERO
        val amt = min(1.0, d / reach) * 0.92
        return Vec2(dx / d * amt, -dy / d * amt)
    }

    // MARK: - Arithmetic

    internal fun rad(d: Double): Double = d * PI / 180
    internal fun clamp(v: Double, lo: Double, hi: Double): Double = min(hi, max(lo, v))
    internal fun lerp(a: Double, b: Double, t: Double): Double = a + (b - a) * t
    internal fun smoothstep(a: Double, b: Double, x: Double): Double {
        val t = clamp((x - a) / (b - a), 0.0, 1.0)
        return t * t * (3 - 2 * t)
    }
}

/**
 * Both eyes over time: the expression, an optional gaze target, blinks on his own clock and tiny
 * shifts of fixation. Step it once a frame; read [shapes] to draw. Randomness is injected, so a test
 * pins every beat.
 */
class EyeRig(
    expression: CrosstopherExpression = CrosstopherExpression.WATCHING,
    var reduce: Boolean = false,
    /** Seconds between blinks, on average; 0 never blinks on his own. */
    var blinkEvery: Double = 4.2,
    private val random: () -> Double = { Math.random() },
) {
    var expression: CrosstopherExpression = expression
        private set
    var timing: CrosstopherRig.Timing = CrosstopherRig.timing
    private val cur = mutableMapOf(
        CrosstopherSide.L to CrosstopherRig.eyeTarget(expression, CrosstopherSide.L),
        CrosstopherSide.R to CrosstopherRig.eyeTarget(expression, CrosstopherSide.R),
    )
    private var gaze: Vec2? = null
    private var blinkT = -1.0
    private var secondBlinkIn = -1.0
    private var nextBlink = 1.5 + random() * 3
    private var microT = 1.0
    private var micro = Vec2.ZERO

    /** How shut the current blink is, 0..1. */
    val blinkAmount: Double get() = if (blinkT < 0) 0.0 else CrosstopherRig.blinkAt(blinkT)

    /** Where he is looking now (his left eye, on our right). */
    val gazeNow: Vec2 get() = cur.getValue(CrosstopherSide.R).let { Vec2(it.gx, it.gz) }

    fun setExpression(name: CrosstopherExpression) {
        expression = name
    }

    /** Look toward a gaze vector (each -1..1), or null to let the expression decide. A long jump
     *  sometimes brings a blink with it, as eyes do. */
    fun look(g: Vec2?) {
        if (g == null) {
            gaze = null
            return
        }
        val from = gaze ?: gazeNow
        if ((g - from).length > 0.9 && random() < 0.55) blink()
        gaze = Vec2(CrosstopherRig.clamp(g.x, -1.0, 1.0), CrosstopherRig.clamp(g.y, -1.0, 1.0))
    }

    fun blink(double: Boolean = false) {
        if (reduce || blinkT >= 0) return
        blinkT = 0.0
        secondBlinkIn = if (double) 90.0 else -1.0
    }

    /** Advance by `dt` seconds. True when anything drawn changed. */
    fun step(dt: Double): Boolean {
        val ms = dt * 1000
        var moved = false
        microT -= dt
        if (microT <= 0) {
            microT = 0.9 + random() * 2.4
            micro = if (reduce) Vec2.ZERO else Vec2((random() - 0.5) * 0.07, (random() - 0.5) * 0.05)
        }
        if (reduce) micro = Vec2.ZERO
        for (side in CrosstopherSide.entries) {
            var t = CrosstopherRig.aimedTarget(expression, side, gaze)
            if (t.shut == 0.0) t = t.copy(gx = t.gx + micro.x, gz = t.gz + micro.y)
            val before = cur.getValue(side)
            val next = CrosstopherRig.stepEye(before, t, ms, timing, reduce)
            if (next != before) moved = true
            cur[side] = next
        }
        if (reduce) {
            if (blinkT >= 0) moved = true
            blinkT = -1.0
            secondBlinkIn = -1.0
            return moved
        }
        if (blinkEvery > 0) {
            nextBlink -= dt
            if (nextBlink <= 0) {
                nextBlink = blinkEvery * (0.55 + random() * 0.9)
                blink(double = random() < 0.14)
            }
        }
        if (blinkT >= 0) {
            blinkT += ms
            moved = true
            if (blinkT >= CrosstopherRig.BLINK_TOTAL_MS) blinkT = -1.0
        } else if (secondBlinkIn >= 0) {
            secondBlinkIn -= ms
            if (secondBlinkIn < 0) blink()
        }
        return moved
    }

    fun shapes(): Map<CrosstopherSide, EyeShape> {
        val b = blinkAmount
        return CrosstopherSide.entries.associateWith { CrosstopherRig.eyeShape(cur.getValue(it), it, b) }
    }
}
