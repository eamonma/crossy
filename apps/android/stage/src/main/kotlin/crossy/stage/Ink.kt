// A letter can be read, by day and by night, whatever color somebody gave it for one of the two.

package crossy.stage

import kotlin.math.abs

/** For each light. Null is the ink the app writes letters with. */
data class StageInk(val day: String?, val night: String?)

/** How light what a letter stands on is. [isOwn]: it is the app's own paper. */
internal class Ground private constructor(private val day: Double, private val night: Double, private val isOwn: Boolean) {
    private constructor(lightness: Double) : this(lightness, lightness, isOwn = false)
    constructor(color: String) : this(lightness(color))

    /** For a letter whose middle is on this, with its own [color] where that can be read on half of what it [reaches]
     *  or more. */
    fun ink(color: String?, reaches: List<Ground>): StageInk {
        fun on(lightness: Ground.() -> Double): String? {
            if (color != null && 2 * reaches.count { abs(lightness(color) - it.lightness()) >= APART } >= reaches.size) return color
            return if (isOwn) null else if (lightness() > 0.5) DARK_INK else LIGHT_INK
        }
        return StageInk(day = on { day }, night = on { night })
    }

    companion object {
        val OWN_PAPER = Ground(day = 1.0, night = 0.19, isOwn = true)
        val IN_THE_DARK = Ground(0.05)

        /** A black square with no color of its own. */
        val BLACK = Ground(0.1)

        private const val DARK_INK = "#1c1a17"
        private const val LIGHT_INK = "#f1eee6"

        /** What is less far apart than this cannot be told apart at the size of a square on a phone. */
        private const val APART = 0.25

        private fun lightness(color: String): Double {
            fun part(at: Int) = color.substring(at, at + 2).toInt(16) / 255.0
            return 0.3 * part(1) + 0.59 * part(3) + 0.11 * part(5)
        }
    }
}
