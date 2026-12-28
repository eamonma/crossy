// The pieces of the line, a new one each time another hand takes over (vectors/long-player/line.json). INV-6: numbers for
// people and for squares, and no letter. Pure.

package crossy.longplayer

import kotlin.math.max

/** [slot]: null for a colour nobody remembers. [from]: its first square's place in the order, and [to] the one after its
 *  last. */
internal data class Piece(val slot: Int?, val from: Int, val to: Int)
internal class Pieces(val pieces: List<Piece>, val unknown: Int)

/** [people]: the slot each wore. [white]: how many squares are not black. */
internal fun lineOf(people: List<Int?>, squares: List<Int?>, order: List<Int>, white: Int): Pieces {
    val pieces = ArrayList<Piece>()
    var hand: Int? = null
    for ((i, cell) in order.withIndex()) {
        val who = squares.getOrNull(cell)
        if (i > 0 && who == hand) pieces[pieces.size - 1] = pieces.last().copy(to = i + 1)
        else pieces += Piece(who?.let(people::getOrNull), i, i + 1)
        hand = who
    }
    return Pieces(pieces, max(0, white - order.size))
}
