// A solved puzzle's back, laid out: every word, drop and piece with its place, as plain data (Bake). INV-6: names, a
// title and who placed what, and never a letter of the solution. Pure.

package crossy.longplayer

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** What a back is made from: what the floor is sent, and its words as the reader's language has them. */
data class BackFacts(
    /** "No. 47". */
    val number: String,
    val title: String,
    /** The day, and how long it took where that is known. */
    val facts: List<String>,
    val there: There,
    val rows: Int,
    val cols: Int,
    /** A row to each, `#` where a square is black. */
    val mask: List<String>,
    /** The slot each of those who placed a square wore. */
    val slots: List<Int?>,
    val squares: List<Int?>,
    val order: List<Int>,
)

/** Where words stand, from the puzzle's middle: the start of their foot, or round the middle. */
sealed interface On
data class Straight(val x: Double, val y: Double) : On

/** [own]: they are drawn in the phone's own face. */
data class PlacedWords(val words: String, val high: Double, val on: On, val own: Boolean)
internal class PlacedDrop(val x: Double, val y: Double, val slot: Int?)

class Plan internal constructor(
    /** Its sides, the longer 1000. */
    val wide: Double,
    val tall: Double,
    /** How much smaller all of it is drawn, about the middle, on a very narrow puzzle. */
    val scale: Double,
    internal val winding: Winding,
    internal val pieces: List<Piece>,
    val words: List<PlacedWords>,
    /** The drops of colour before the names. */
    internal val drops: List<PlacedDrop>,
)

fun planOf(back: BackFacts, own: OwnWidth): Plan {
    val longer = max(back.rows, back.cols).toDouble()
    val wide = back.cols / longer * 1000
    val tall = back.rows / longer * 1000
    val half = max(Numbers.slab.least, min(wide, tall) / 2)
    val scale = min(wide, tall) / 2 / half
    val line = lineOf(back.slots, back.squares, back.order, white = back.mask.sumOf { row -> row.count { it != '#' } })
    val rings = ringsOf(back.there, half, own)
    val winding = Winding(half, rings.rings, back.order.size, line.unknown)

    val high = Numbers.names.high
    val number = Numbers.number
    fun place(words: String, high: Double, on: On) = PlacedWords(words, high, on, own = !canCut(words))
    return Plan(
        wide, tall, scale, winding, line.pieces,
        words = rings.said.map { place(it.words, high, it.round) } +
            labelOf(back.title, back.facts, winding.label, own).map { place(it.words, it.high, Straight(-widthOf(it.words, it.high, own) / 2, it.y)) } +
            place(back.number, number.high, Straight(number.x - wide / 2 / scale, number.y - tall / 2 / scale)),
        drops = rings.said.flatMap { said ->
            val on = measuredOn(said.round.r, said.round.foot, high)
            said.drops.map { drop ->
                val a = drop.at * PI / 180
                PlacedDrop(cos(a) * on, sin(a) * on, drop.slot)
            }
        },
    )
}
