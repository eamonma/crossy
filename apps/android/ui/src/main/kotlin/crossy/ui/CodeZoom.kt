// The camera sheet's zoom and tap to focus, as numbers (CodeSheet, CodeSheetModel; twin of iOS
// CodeZoom.swift). The code a phone reads is often on a TV or a projector across the room, small in
// the frame, so the window zooms and focuses where it is told:
//
//   pinch        follows the fingers, from 1x to the lesser of the camera's reach and 8x
//   double-tap   1x to 2x, and anywhere past 1x back to 1x
//   a reader     steps 1x, 2x, 4x, 8x within the reach (TalkBack's adjustable slider)
//   tap          focus and meter there at once; the lens frees itself after a few seconds
//
// No buttons over the picture (owner ruling 2026-12-19): while two fingers pinch, a small readout
// says the factor and fades a beat after they lift; a tap leaves a small mark that is gone within a
// second. 1x is the main camera's own picture (CameraX's zoom ratio 1), and the camera reports how
// far it goes.

package crossy.ui

import androidx.compose.runtime.Immutable
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

@Immutable
data class CodeZoom(
    /** The most this camera zooms, capped at [CEILING]. 1x until the camera has said. */
    val reach: Float = 1f,
    val factor: Float = 1f,
    /** Whether the camera eases to the factor (a double-tap or a reader's step) or takes it at once
     *  (a pinch, which the lens follows frame by frame). */
    val ramps: Boolean = false,
    val pinching: Boolean = false,
    /** The factor the pinch started from: the fingers scale it. */
    private val anchor: Float = 1f,
) {
    /** The camera says how far it zooms. */
    fun reached(most: Float): CodeZoom {
        val reach = min(CEILING, max(1f, most))
        return copy(reach = reach, factor = min(reach, max(1f, factor)))
    }

    fun pinchBegan(): CodeZoom = copy(anchor = factor, pinching = true, ramps = false)

    /** The fingers' spread against where they began. */
    fun pinched(scale: Float): CodeZoom {
        val from = if (pinching) this else pinchBegan()
        return from.copy(factor = from.clamped(from.anchor * scale), ramps = false)
    }

    fun pinchEnded(): CodeZoom = copy(pinching = false)

    fun doubleTapped(): CodeZoom = copy(factor = if (factor <= 1f + SLACK) min(2f, reach) else 1f, ramps = true)

    /** One step in, to the next of 1x, 2x, 4x, 8x the camera reaches, or to the reach itself. */
    fun stepIn(): CodeZoom = copy(factor = ladder.firstOrNull { it > factor + SLACK } ?: factor, ramps = true)

    fun stepOut(): CodeZoom = copy(factor = ladder.lastOrNull { it < factor - SLACK } ?: 1f, ramps = true)

    /** The factor to a tenth, a whole one without its decimal: "1", "2.6", "8". ASCII digits. */
    val readout: String
        get() {
            val tenths = (factor * 10).roundToInt()
            val whole = tenths / 10
            val tenth = tenths % 10
            return if (tenth == 0) whole.toString() else whole.toString() + "." + tenth.toString()
        }

    private val ladder: List<Float> get() = STEPS.filter { it < reach } + reach

    private fun clamped(value: Float): Float = min(reach, max(1f, value))

    companion object {
        /** Past this a phone's zoom is digital mush, however far the camera says it goes. */
        const val CEILING = 8f

        /** How long the readout outlasts the fingers. */
        const val READOUT_LINGER_MS = 700L

        /** A screen reader's steps, before the reach caps them. */
        private val STEPS = listOf(1f, 2f, 4f, 8f)

        /** Within this of 1x is 1x, so a pinch that lands a hair over still double-taps to 2x. */
        private const val SLACK = 0.05f
    }
}

/** Where a tap asked the camera to focus and meter: a point of the picture from its top left, 0 to 1
 *  each way. Each tap is its own, even at the same place, so the camera sees every one. */
@Immutable
data class CodeFocus(val x: Float, val y: Float, internal val serial: Int) {
    companion object {
        /** How long the mark stays where the tap landed. */
        const val MARK_LINGER_MS = 900L

        /** How long the tapped focus and exposure hold before the lens goes back to finding them by
         *  itself. Long enough to read a bright TV in a dim room, the reason to tap at all. */
        const val HOLD_MS = 5000L

        /** The tap's place in the picture, held to its edges; null for a picture with no size. */
        fun point(x: Float, y: Float, width: Float, height: Float): Pair<Float, Float>? {
            if (width <= 0f || height <= 0f) return null
            return min(1f, max(0f, x / width)) to min(1f, max(0f, y / height))
        }
    }
}
