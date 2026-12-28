// The disc and the one line that winds into it (vectors/long-player/winding.json): an even length of it for each square,
// so that a mini has one turn of it and a Sunday many. Pure.

package crossy.longplayer

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

internal const val TURN = PI * 2

internal class Winding(val half: Double, val rings: Int, val placed: Int, val unknown: Int) {
    private val line = Numbers.line

    /** Its radius. */
    val disc = half - Numbers.names.edge - (rings - 1) * Numbers.names.lines - Numbers.disc.under
    private val least = min(Numbers.label.r, Numbers.label.share * disc)

    /** How far out the line starts. */
    val outer = disc - line.edge
    private val inner = least + line.inner

    /** How many squares long it is, and with it the room the pin has. */
    val n = placed + (if (placed > 0 && unknown > 0) 1 else 0) + unknown

    /** From one turn to the next. */
    val pitch = min(line.most, sqrt(PI * (outer * outer - inner * inner) / (line.long * max(1, n))))

    /** How far out the line is after such a turn. */
    fun out(turn: Double): Double = outer - pitch * turn / TURN

    /** Where the end of a piece is, in radians from the top. */
    fun end(piece: Double): Double {
        val long = piece * line.long * pitch
        return (outer - sqrt(max(0.0, outer * outer - pitch * long / PI))) * TURN / pitch
    }

    /** The label's radius. */
    val label = max(least, min(Numbers.label.single * disc, out(end(n.toDouble())) - pitch / 2 - Numbers.label.apart))

    /** The brass pin's middle, from the disc's. Null where nothing is in the order. */
    val pin: Point? = if (placed == 0) null else {
        val last = end(placed.toDouble())
        val turn = last + (Numbers.pin.r + Numbers.pin.apart) / out(last)
        Point(sin(turn) * out(turn), -cos(turn) * out(turn))
    }
}
