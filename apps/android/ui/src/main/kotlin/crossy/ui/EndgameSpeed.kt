// The play's speed (design/post-game/ENDGAME-SURFACE.md section 2.6), the twin of iOS EndgameSpeed.
// Pure apart from the remembered choice, which the app keeps in its private preferences.
//
// A tap on the control steps up one of five speeds, round to the slowest after the fastest. A still
// touch on the board during play holds the play at twice the chosen speed, never past 4x, for as long
// as it lasts; the control then reads the doubled speed in full ink. Speed scales play seconds; what
// is read stays in wall seconds (the player's own rule).

package crossy.ui

import crossy.store.endgame.Player
import crossy.ui.copy.Copy
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs

/** Where the chosen speed is remembered on the device. */
interface EndgameSpeedMemory {
    /** The stored choice, or null when this device never made one. */
    fun read(): Double?
    fun write(speed: Double)

    companion object {
        /** Remembers nothing: previews, tests and the demo room. */
        val NONE: EndgameSpeedMemory = object : EndgameSpeedMemory {
            override fun read(): Double? = null
            override fun write(speed: Double) {}
        }
    }
}

object EndgameSpeed {
    /** SPEEDS: the control's steps, in the order a tap walks them. */
    val STEPS: List<Double> = listOf(0.5, 0.75, 1.0, 1.5, 2.0)

    /** Until the viewer changes it. */
    const val STANDARD = Player.STANDARD_SPEED

    /** HOLD: the most a hold may reach. */
    const val MOST = Player.MOST_SPEED

    /** Where the choice is remembered, the key iOS uses. */
    const val KEY = "endgame.play.speed"

    private const val EPS = 1e-9

    /** The step a tap moves to: up one, round to the slowest after the fastest. */
    fun next(after: Double): Double = STEPS.firstOrNull { it > after + EPS } ?: STEPS.first()

    /** A hold plays at twice the chosen speed, never past [MOST]. */
    fun boosted(chosen: Double): Double = Player.boostedSpeed(chosen)

    /** What the control reads: the chosen speed, or twice it while a finger holds. */
    data class Reading(val speed: Double, val quiet: Boolean)

    /** Quiet only at an unheld 1x; a hold is full ink whatever it comes to. */
    fun reading(chosen: Double, held: Boolean): Reading =
        if (held) Reading(boosted(chosen), quiet = false) else Reading(chosen, quiet = abs(chosen - STANDARD) < EPS)

    /** "1.5×": the rate as the locale writes a decimal, in endgame.play.speedValue. */
    fun label(speed: Double, locale: Locale = Locale.getDefault()): String {
        val format = NumberFormat.getNumberInstance(locale).apply {
            minimumFractionDigits = 0
            maximumFractionDigits = 2
        }
        return Copy.endgame.play.speedValue(speed = format.format(speed))
    }

    /** The widest label a control can show, for a slot that never changes width. */
    fun widest(locale: Locale = Locale.getDefault()): String =
        (STEPS + MOST).map { label(it, locale) }.maxByOrNull { it.length } ?: label(STANDARD, locale)

    /** What a screen reader says for the control: "Playback speed" and its value. */
    data class Spoken(val label: String, val value: String)

    fun spoken(chosen: Double, held: Boolean, locale: Locale = Locale.getDefault()): Spoken = Spoken(
        Copy.endgame.play.speed,
        if (held) Copy.endgame.play.boosted(speed = label(boosted(chosen), locale)) else label(chosen, locale),
    )

    /** A screen reader's adjust: one step up or down, stopping at either end. A hold is no gesture a
     *  screen reader can make, so this is its way to 2x. */
    fun adjusted(speed: Double, by: Int): Double = when {
        by > 0 -> STEPS.firstOrNull { it > speed + EPS } ?: STEPS.last()
        by < 0 -> STEPS.lastOrNull { it < speed - EPS } ?: STEPS.first()
        else -> speed
    }

    /** The remembered choice; 1x until changed, and 1x for anything that is not a step. */
    fun stored(memory: EndgameSpeedMemory): Double {
        val value = memory.read() ?: return STANDARD
        return STEPS.firstOrNull { abs(it - value) < EPS } ?: STANDARD
    }

    /** Remember a step. Anything else (a hold's doubled speed) is never remembered. */
    fun store(speed: Double, memory: EndgameSpeedMemory) {
        if (STEPS.any { abs(it - speed) < EPS }) memory.write(speed)
    }
}
