// Capitals written by nobody, for the hands bench (debug builds only): each letter's lines, a little different for each
// seed. Nobody's own writing is ever put in this project. The twin of iOS MadeUpLetters.

package crossy.app

import crossy.hand.Hand
import crossy.hand.HandPoint
import crossy.hand.text
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

private typealias Spot = Pair<Double, Double>

internal object MadeUpHands {
    /** The letter as a hand's text. The same seed writes the same letter. */
    fun text(letter: Char, seed: Int): String? {
        val lines = LINES[letter] ?: return null
        val dice = Random(seed * 31 + letter.code)
        fun about(size: Double) = (dice.nextDouble() * 2 - 1) * size
        val tall = 0.6 + about(0.06)
        val wide = tall * (0.74 + about(0.1)) * if (letter in "MW") 1.2 else 1.0
        val (slant, turn) = about(0.16) to about(0.07)
        val (midX, midY) = 0.5 + about(0.05) to 0.54 + about(0.05)
        var time = 0.0
        return Hand(
            lines.map { line ->
                // The ends of a line not quite where they were meant, and less pressed on than its middle.
                val (offX, offY) = about(0.035) to about(0.035)
                time += 0.1
                line.mapIndexed { i, (u, v) ->
                    val along = i.toDouble() / maxOf(1, line.size - 1)
                    val (x, y) = u - 0.5 + offX to v - 0.5 + offY
                    val pressed = min(1.0, min(along, 1 - along) * 6 + 0.45)
                    time += 0.03
                    HandPoint(midX + x * wide - y * tall * slant, midY + y * tall + x * wide * turn, 0.035 + 0.04 * pressed, time)
                }
            },
        ).text()
    }

    /** Straight from each of these to the next, with a place half way. */
    private fun line(vararg at: Double): List<Spot> {
        val spots = at.toList().chunked(2) { (x, y) -> x to y }
        return spots.zipWithNext { a, b -> listOf(a, (a.first + b.first) / 2 to (a.second + b.second) / 2) }.flatten() + spots.last()
    }

    /** Part of an oval, in degrees: 0 is the right, 90 the foot. */
    private fun arc(x: Double, y: Double, rx: Double, ry: Double, from: Double, to: Double): List<Spot> = (0..8).map {
        val angle = (from + (to - from) * it / 8) * PI / 180
        x + rx * cos(angle) to y + ry * sin(angle)
    }

    /** In a letter one unit wide and one tall. */
    private val LINES: Map<Char, List<List<Spot>>> = mapOf(
        'A' to listOf(line(0.5, 0.0, 0.0, 1.0), line(0.5, 0.0, 1.0, 1.0), line(0.2, 0.62, 0.8, 0.62)),
        'B' to listOf(
            line(0.08, 0.0, 0.08, 1.0),
            line(0.08, 0.0, 0.4, 0.0) + arc(0.4, 0.24, 0.42, 0.24, -80.0, 90.0) + line(0.08, 0.48, 0.45, 0.48) + arc(0.45, 0.74, 0.5, 0.26, -80.0, 90.0) + line(0.3, 1.0, 0.08, 1.0),
        ),
        'C' to listOf(arc(0.55, 0.5, 0.52, 0.5, -48.0, -312.0)),
        'D' to listOf(line(0.08, 0.0, 0.08, 1.0), line(0.08, 0.0, 0.35, 0.0) + arc(0.35, 0.5, 0.62, 0.5, -80.0, 90.0) + line(0.2, 1.0, 0.08, 1.0)),
        'E' to listOf(line(0.1, 0.0, 0.1, 1.0), line(0.1, 0.0, 0.92, 0.0), line(0.1, 0.48, 0.78, 0.48), line(0.1, 1.0, 0.95, 1.0)),
        'F' to listOf(line(0.1, 0.0, 0.1, 1.0), line(0.1, 0.0, 0.95, 0.0), line(0.1, 0.47, 0.78, 0.47)),
        'G' to listOf(arc(0.52, 0.5, 0.5, 0.5, -48.0, -350.0) + line(1.0, 0.56, 0.62, 0.56)),
        'H' to listOf(line(0.08, 0.0, 0.08, 1.0), line(0.92, 0.0, 0.92, 1.0), line(0.08, 0.5, 0.92, 0.5)),
        'I' to listOf(line(0.5, 0.0, 0.5, 1.0)),
        'J' to listOf(line(0.72, 0.0, 0.72, 0.65) + arc(0.4, 0.7, 0.32, 0.3, 10.0, 170.0)),
        'K' to listOf(line(0.1, 0.0, 0.1, 1.0), line(0.9, 0.0, 0.12, 0.55), line(0.35, 0.42, 0.95, 1.0)),
        'L' to listOf(line(0.12, 0.0, 0.12, 1.0, 0.9, 1.0)),
        'M' to listOf(line(0.05, 1.0, 0.12, 0.0, 0.5, 0.7, 0.88, 0.0, 0.95, 1.0)),
        'N' to listOf(line(0.08, 1.0, 0.08, 0.0, 0.92, 1.0, 0.92, 0.0)),
        'O' to listOf(arc(0.5, 0.5, 0.5, 0.5, -95.0, -450.0)),
        'P' to listOf(line(0.1, 0.0, 0.1, 1.0), line(0.1, 0.0, 0.45, 0.0) + arc(0.45, 0.27, 0.47, 0.27, -80.0, 90.0) + line(0.3, 0.54, 0.1, 0.54)),
        'Q' to listOf(arc(0.5, 0.48, 0.5, 0.48, -95.0, -450.0), line(0.6, 0.7, 1.0, 1.05)),
        'R' to listOf(
            line(0.1, 0.0, 0.1, 1.0),
            line(0.1, 0.0, 0.45, 0.0) + arc(0.45, 0.25, 0.45, 0.25, -80.0, 90.0) + line(0.14, 0.5, 0.4, 0.5, 0.95, 1.0),
        ),
        'S' to listOf(arc(0.5, 0.25, 0.42, 0.25, -30.0, -270.0) + arc(0.5, 0.75, 0.45, 0.25, -75.0, 150.0)),
        'T' to listOf(line(0.0, 0.0, 1.0, 0.0), line(0.5, 0.0, 0.5, 1.0)),
        'U' to listOf(line(0.06, 0.0, 0.06, 0.55) + arc(0.5, 0.6, 0.44, 0.4, 180.0, 0.0) + line(0.94, 0.5, 0.94, 0.0)),
        'V' to listOf(line(0.02, 0.0, 0.5, 1.0, 0.98, 0.0)),
        'W' to listOf(line(0.0, 0.0, 0.25, 1.0, 0.5, 0.3, 0.75, 1.0, 1.0, 0.0)),
        'X' to listOf(line(0.05, 0.0, 0.95, 1.0), line(0.95, 0.0, 0.05, 1.0)),
        'Y' to listOf(line(0.03, 0.0, 0.5, 0.5), line(0.97, 0.0, 0.5, 0.5, 0.5, 1.0)),
        'Z' to listOf(line(0.05, 0.0, 0.95, 0.0, 0.05, 1.0, 0.97, 1.0)),
    )
}
