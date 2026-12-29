// The completion moment and the terminal facts (roadmap I2d), the pure Kotlin twin of apps/ios
// Sources/CrossyUI/CompletionMoment.swift. The celebration is the mosaic (apps/ios/DESIGN.md §8): on
// the store's transition into completed, every filled letter tints to its writer's roster color,
// holds for a breath, then melts into the settled record: a blurred color field under the returning
// ink (the wash-blur ratification, 2026-07-17). It fires on the status TRANSITION, exactly once
// (INV-3): never on render, never again on a reconnect into an already-completed room (a welcome
// snapshot of a completed game shows the terminal state without replaying the celebration).
//
// Everything here is pure value math so the exactly-once gate and the envelopes pin headlessly, the
// FlashEnvelope discipline: CelebrationGate is a fold over observed store states, MosaicEnvelope and
// ConfettiEnvelope are closed forms over elapsed seconds, and the confetti field is deterministically
// seeded. The Compose layer (RoomScreen) drives the gate from render transitions and samples the
// envelopes per frame through the camera transform; the tested character and the shipped render share
// one source of truth. ID-1: the mosaic and the confetti are each muteable by one AttributionSwitches
// constant, checked at the source so a muted switch derives nothing.

package crossy.ui

import crossy.design.AttributionSwitches
import crossy.design.IdentityRoster
import crossy.design.Motion
import crossy.design.RGBColor
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import kotlin.math.PI
import kotlin.math.pow
import kotlin.math.sin

/**
 * The room's lifecycle as the celebration reads it, mapped from the store's GameStatus at the view
 * boundary (the Presence pattern: :ui names its own plain type, protocol types stay in their ring).
 * Twin of the iOS RoomStatus.
 */
enum class RoomStatus {
    ONGOING,
    COMPLETED,
    ABANDONED,
    ;

    companion object {
        /** Map the wire status into the celebration's vocabulary. */
        fun from(status: GameStatus): RoomStatus = when (status) {
            GameStatus.ONGOING -> ONGOING
            GameStatus.COMPLETED -> COMPLETED
            GameStatus.ABANDONED -> ABANDONED
        }
    }
}

/**
 * The exactly-once celebration derivation (INV-3), a pure fold over observed (status, live) pairs:
 * the celebration fires on the ONE observation where the status turns completed after the store has
 * exposed a live ongoing board. A store that was never live-and-ongoing (a fresh connection whose
 * first snapshot is already terminal) shows the terminal state and never celebrates; a store that
 * already fired never fires again, whatever reconnects follow. The store applies snapshots atomically,
 * so the view never observes a transient ongoing-live pair inside a welcome-into-completed.
 *
 * Immutable, the FlashBook idiom: `observe` returns the next gate paired with whether it fired, so the
 * gate lives beside the render model as view state and a snapshot or resync provably cannot touch it.
 * Twin of the iOS mutating CelebrationGate.
 */
data class CelebrationGate(
    private val wasLiveOngoing: Boolean = false,
    private val fired: Boolean = false,
) {
    /** This phone has seen the room being solved, so its finish is one to play. A finished room it has not was
     *  opened finished: it has no ceremony (INV-3), and its board waits for its colours (FinishedOpening). */
    val sawSolve: Boolean get() = wasLiveOngoing

    /** The gate after one observation, and whether the celebration fired on it. */
    data class Step(val gate: CelebrationGate, val fired: Boolean)

    /** Feed one observed store state; the returned [Step] fires true exactly when the celebration
     *  fires. Idempotent for repeated identical observations. */
    fun observe(status: RoomStatus, live: Boolean): Step {
        if (status == RoomStatus.ONGOING) {
            // A live ongoing board arms the gate; a not-yet-live ongoing observation leaves it be.
            return Step(if (live) copy(wasLiveOngoing = true) else this, false)
        }
        if (status == RoomStatus.COMPLETED && wasLiveOngoing && !fired) {
            return Step(copy(fired = true), true)
        }
        return Step(this, false)
    }
}

/**
 * The mosaic's clock (DESIGN.md §8: tint, hold, settle), pure math over elapsed seconds, the
 * FlashEnvelope pattern. The rise is the celebration spring's response from the motion grammar (§7:
 * celebration is the register allowed to breathe); hold and settle are starting values for the device
 * tuning pass. iOS carries seconds; the twin carries Motion's integer milliseconds converted to the
 * seconds clock (reactionNow) here, exactly as GridFlash does. Twin of the Swift MosaicEnvelope.
 */
object MosaicEnvelope {
    /** The tint: ink to the writers' colors, on the celebration spring's response. */
    const val RISE_SECONDS: Double = Motion.Springs.celebrationResponseMs / 1000.0

    /** The hold: one breath at full tint. */
    const val HOLD_SECONDS: Double = 1.6

    /** The settle: back to ink, a slow exhale, longer than the rise. */
    const val SETTLE_SECONDS: Double = 0.9

    /** The blurred field's fade-in delay after the settle begins: the crisp cells start letting go
     *  first, then the field breathes in behind them (web: transition-delay 120ms on the melt). */
    const val BLUR_DELAY_SECONDS: Double = 0.12

    /** The blurred field's fade-in window, 0 to full over 900ms with an ease-out (web: 900ms
     *  cubic-bezier(0.22, 0.61, 0.36, 1); the pure cubic ease-out here matches its feel). */
    const val BLUR_FADE_SECONDS: Double = 0.9

    /** The whole envelope, the window the mosaic retires against: the crisp settle (SETTLE_SECONDS)
     *  and the delayed blur fade-in both land inside it; the blur lands last, so the envelope ends
     *  when the settled record is fully worn. */
    const val DURATION_SECONDS: Double =
        RISE_SECONDS + HOLD_SECONDS + BLUR_DELAY_SECONDS + BLUR_FADE_SECONDS

    /**
     * Tint intensity `elapsed` seconds after the trigger, in [0, 1]: an ease-out rise, a flat hold,
     * an ease-in-out settle, zero outside the envelope. Under Reduce Motion the eased rise and settle
     * are replaced by a single step (full tint held for the whole envelope, then cleared, no animated
     * motion), mirroring the Motion.kt doctrine that every animation has a reduced-motion equivalent
     * that does not move (the GridFlash FlashEnvelope twin). The mosaic still shows the attribution
     * color under Reduce Motion (it is the celebration's headline, kept like iOS keeps it); it just
     * does not animate.
     */
    fun intensity(elapsed: Double, reduceMotion: Boolean = false): Double {
        if (elapsed <= 0.0) return 0.0
        if (elapsed >= DURATION_SECONDS) return 0.0
        if (reduceMotion) return 1.0
        if (elapsed < RISE_SECONDS) {
            val t = elapsed / RISE_SECONDS
            return 1.0 - (1.0 - t).pow(3)
        }
        if (elapsed < RISE_SECONDS + HOLD_SECONDS) return 1.0
        val t = (elapsed - RISE_SECONDS - HOLD_SECONDS) / SETTLE_SECONDS
        if (t >= 1.0) return 0.0
        // Ease-in-out: the settle leaves the hold as gently as it lands on ink.
        val eased = if (t < 0.5) 4.0 * t * t * t else 1.0 - (-2.0 * t + 2.0).pow(3) / 2.0
        return 1.0 - eased
    }

    /**
     * The settled record's BLURRED field intensity `elapsed` seconds after the trigger: dark through
     * the rise and the hold (the bloom's crisp field is the celebration, unchanged), then an ease-out
     * fade from 0 to 1 across [BLUR_FADE_SECONDS], entering [BLUR_DELAY_SECONDS] after the settle
     * begins, then 1 forever. This is the melt (the wash-blur ratification): the crisp field and the
     * tinted glyphs let go on [intensity]'s settle while the blurred field breathes in beneath the
     * returning ink, and the record STANDS as the blur, never back to plain ink (the
     * flash-then-disappear fix's shape, worn by the field instead of a crisp wash). Under Reduce
     * Motion the fade is a single step at the envelope's end (the crisp record held through the
     * envelope, then the settled blur, no animated motion), the [intensity] reduced-motion doctrine.
     */
    fun settledWashIntensity(elapsed: Double, reduceMotion: Boolean = false): Double {
        if (reduceMotion) return if (elapsed >= DURATION_SECONDS) 1.0 else 0.0
        val start = RISE_SECONDS + HOLD_SECONDS + BLUR_DELAY_SECONDS
        if (elapsed <= start) return 0.0
        val t = (elapsed - start) / BLUR_FADE_SECONDS
        if (t >= 1.0) return 1.0
        // Ease-out: the field breathes in fast and lands softly (the web melt's bezier feel).
        return 1.0 - (1.0 - t).pow(3)
    }
}

/**
 * The mosaic's palette: writer attribution to roster color, one entry per cell that holds a sequenced
 * letter with a writer. Derived entirely from the store's sequenced cells (DESIGN.md §8), never from
 * the optimistic overlay; a cleared cell keeps its clearer as `by` with no value and must not tint.
 * ID-1: the completion mosaic is muteable by a single constant; a muted switch derives nothing, so no
 * draw pass can leak a tint. Twin of the iOS GridMosaic.
 */
object GridMosaic {
    /** The crisp field's weight during the BLOOM, under the tinted glyph, scaled by the envelope's
     *  intensity. Louder than the teammate wash (0.10): the mosaic is the celebration. The settled
     *  record no longer wears this weight: it melts into the blurred field at [SETTLED_WASH_ALPHA]
     *  (the wash-blur ratification). */
    const val WASH_ALPHA: Float = 0.30f

    /** The settled record's weight: the blurred color field's alpha over the ground. Ratified at 0.5 on
     *  all three platforms (the wash-blur study, 2026-07-17). */
    const val SETTLED_WASH_ALPHA: Float = 0.50f

    /** The blurred field's gaussian radius as a fraction of the cell module: 20/36 of a cell
     *  (~0.56 x cell), the ONE shared token, so the field scales with the camera and reads at the
     *  same softness on all three platforms. Radius in px is this fraction times the cell edge. */
    const val BLUR_RADIUS_CELL_FRACTION: Float = 20f / 36f

    /** Edge saturation, in blur radii: a frame-edge cell's tint rect extends this far outward past
     *  the frame before blurring, and the blurred layer clips back to the board bounds, so the field
     *  stays saturated at the frame instead of fading into the transparent surround. */
    const val BLUR_OVERSCAN_RADII: Float = 1.5f

    /** The board edges a cell's blurred tint rect extends past (the [BLUR_OVERSCAN_RADII] overscan):
     *  only the outer frame's sides, so interior geometry never bleeds. Pure, so the geometry pins
     *  headlessly beside the envelope math. */
    data class BlurOverscan(val left: Boolean, val top: Boolean, val right: Boolean, val bottom: Boolean)

    fun blurOverscan(cell: Int, rows: Int, cols: Int): BlurOverscan {
        val col = cell % cols
        val row = cell / cols
        return BlurOverscan(
            left = col == 0,
            top = row == 0,
            right = col == cols - 1,
            bottom = row == rows - 1,
        )
    }

    /**
     * Colors by cell. `writers` maps a cell to the userId whose sequenced letter it holds; slotting
     * follows the presence rule (Presence.marks): the wire color is authoritative, the user-id hash is
     * the fallback, and the local player tints like everyone else (the mosaic is the whole room's
     * fingerprint). ID-1 gated: a muted switch yields an empty palette.
     */
    fun colors(
        writers: Map<Int, String>,
        participants: List<Participant>,
        ground: GridGround,
        completionMosaicEnabled: Boolean = AttributionSwitches.completionMosaicEnabled,
    ): Map<Int, RGBColor> {
        if (!completionMosaicEnabled) return emptyMap()
        val roster = participants.associateBy { it.userId }
        val out = HashMap<Int, RGBColor>(writers.size)
        for ((cell, by) in writers) {
            val identity = IdentityRoster.colorForWireColor(roster[by]?.color ?: "")
                ?: IdentityRoster.color(by)
            out[cell] = ground.rosterColor(identity)
        }
        return out
    }
}

/**
 * One mosaic in flight: the palette and the trigger instant, snapshotted by the room and consumed by the
 * grid's per-frame draw pass against the render clock (reactionNow). The endgame's board takes over as it
 * settles. Twin of the iOS MosaicWash.
 */
data class MosaicWash(
    val colors: Map<Int, RGBColor>,
    /** The monotonic seconds clock (reactionNow) at the celebration trigger. */
    val startedAt: Double,
)

/**
 * The completion confetti (owner ask 2026-07-11, amending §8's no-confetti line): a restrained drift
 * over the room in its roster colors, riding the celebration's one instant beside the mosaic. It
 * never blocks a touch and is skipped entirely under Reduce Motion (the mosaic still lands; a static
 * confetto is just litter). The field is pure math, deterministically seeded, so the whole drift pins
 * headlessly. Twin of the iOS ConfettiFleck/ConfettiEnvelope/ConfettiField.
 */
data class ConfettiFleck(
    /** Spawn x in unit stage width. */
    val unitX: Double,
    /** Seconds after the trigger before this fleck enters. */
    val delay: Double,
    /** Seconds this fleck takes to cross the stage. */
    val fall: Double,
    /** Sway amplitude in unit stage width. */
    val sway: Double,
    /** Sway angular rate, radians per second. */
    val swayRate: Double,
    /** Sway phase offset, radians. */
    val phase: Double,
    /** Spin rate, radians per second (signed). */
    val spin: Double,
    /** Long edge, dp. */
    val size: Double,
    /** Index into the field's palette. */
    val colorIndex: Int,
)

/** One fleck's render state at an instant, in unit stage coordinates. */
data class ConfettiPose(
    val unitX: Double,
    val unitY: Double,
    val rotation: Double,
    val alpha: Double,
)

/** The drift's constants and per-fleck kinematics. Analytic over elapsed time (no per-frame
 *  integration), the MosaicEnvelope discipline: a dropped frame costs smoothness, never trajectory. */
object ConfettiEnvelope {
    const val FLECK_COUNT: Int = 90

    /** Spawn stagger window. */
    const val MAX_DELAY: Double = 0.5
    const val FALL_MIN: Double = 1.7
    const val FALL_MAX: Double = 2.4

    /** The whole drift is over by here; the overlay unmounts on this clock. */
    const val DURATION_SECONDS: Double = MAX_DELAY + FALL_MAX

    /**
     * Pose `elapsed` seconds after the trigger, null while the fleck has not entered or after it has
     * finished. Enters just above the stage (unitY < 0), exits just below (unitY > 1), fades in fast
     * and out over its last fifth. Twin of the iOS ConfettiEnvelope.pose.
     */
    fun pose(fleck: ConfettiFleck, elapsed: Double): ConfettiPose? {
        val t = elapsed - fleck.delay
        // The end check tolerates one ulp of float noise; p clamps so the exit pose is exact.
        if (t < 0.0 || t > fleck.fall + 1e-9) return null
        val p = minOf(1.0, t / fleck.fall)
        // Ease-in fall: gathering speed reads as gravity without integration.
        val unitY = -0.06 + 1.14 * (0.55 * p + 0.45 * p * p)
        val unitX = fleck.unitX + fleck.sway * sin(fleck.swayRate * t + fleck.phase)
        val alpha = minOf(1.0, t / 0.2) * maxOf(0.0, minOf(1.0, (1.0 - p) / 0.2))
        return ConfettiPose(
            unitX = unitX,
            unitY = unitY,
            rotation = fleck.phase + fleck.spin * t,
            alpha = alpha,
        )
    }
}

/**
 * The confetti field: flecks plus their palette, built once per celebration. Colors come from the
 * room's roster (the people are the only color, §1). An empty palette yields an empty field, so a room
 * with no one to color simply does not drift. Twin of the iOS ConfettiField.
 */
data class ConfettiField(
    val flecks: List<ConfettiFleck>,
    val colors: List<RGBColor>,
) {
    val isEmpty: Boolean get() = flecks.isEmpty()

    companion object {
        /** iOS's default seed; the same seed always builds the same drift so tests pin real values. */
        const val DEFAULT_SEED: Long = 0xC0FE_1D0L

        /**
         * SplitMix64: tiny, deterministic, pure (no platform randomness), so the same seed always
         * builds the same drift and tests pin real values. Twin of the iOS ConfettiField.SplitMix64;
         * the golden-ratio and mix constants are written as their two's-complement Long literals
         * (Kotlin has no unsigned Long literal above Long.MAX) so the arithmetic matches Swift's
         * wrapping UInt64 math bit for bit.
         */
        private class SplitMix64(var state: Long) {
            fun next(): Long {
                state += -0x61c8864680b583ebL // 0x9E3779B97F4A7C15
                var z = state
                z = (z xor (z ushr 30)) * -0x40a7b892e31b1a47L // 0xBF58476D1CE4E5B9
                z = (z xor (z ushr 27)) * -0x6b2fb644ecceee15L // 0x94D049BB133111EB
                return z xor (z ushr 31)
            }

            /** Uniform in [0, 1). */
            fun unit(): Double = (next() ushr 11).toDouble() * (1.0 / 9_007_199_254_740_992.0)

            fun range(lo: Double, hi: Double): Double = lo + unit() * (hi - lo)
        }

        fun make(colors: List<RGBColor>, seed: Long = DEFAULT_SEED): ConfettiField {
            if (colors.isEmpty()) return ConfettiField(emptyList(), emptyList())
            val rng = SplitMix64(seed)
            val flecks = (0 until ConfettiEnvelope.FLECK_COUNT).map { i ->
                ConfettiFleck(
                    unitX = rng.range(-0.02, 1.02),
                    delay = rng.range(0.0, ConfettiEnvelope.MAX_DELAY),
                    fall = rng.range(ConfettiEnvelope.FALL_MIN, ConfettiEnvelope.FALL_MAX),
                    sway = rng.range(0.008, 0.035),
                    swayRate = rng.range(1.6, 3.4),
                    phase = rng.range(0.0, 2.0 * PI),
                    spin = rng.range(-3.0, 3.0),
                    size = rng.range(5.0, 9.0),
                    colorIndex = i % colors.size,
                )
            }
            return ConfettiField(flecks, colors)
        }
    }
}

/** The mosaic's writer attribution, from sequenced cells only (DESIGN.md §8: derived entirely from
 *  the event log): a cell maps to its writer iff it holds a sequenced letter. The optimistic overlay
 *  never tints (a pending command that raced completion will be rejected, not celebrated), and a
 *  cleared cell keeps its clearer as `by` with no value, so it is excluded. Twin of the iOS
 *  CrossyGridView.sequencedWriters. */
fun sequencedWriters(cells: Map<Int, crossy.protocol.Cell>): Map<Int, String> {
    val out = HashMap<Int, String>()
    for ((index, cell) in cells) {
        if (cell.v == null) continue
        val by = cell.by ?: continue
        out[index] = by
    }
    return out
}
