// The porcelain animals (owner ruling 2026-12-19, Fable's 28 with Fable's defaults; ENDGAME.md 5.9 and
// docs/design/titles/animals/fable/README.md on the prototype branch): a small porcelain animal for
// every title kind, thrown from a tile in bisque and glazed at the name. Pure: a clock in, values
// out. :ui draws the stills (ui/src/main/assets/animals/, the 256 px dot-eyed set) in KilnCanvas.
//
// The arrival is Thrown: the deed's last tile is pulled up into the animal as on a wheel, turning,
// 30 bisque frames; it stands in bisque through the beat; at the name a clear glaze runs down it and it
// is white porcelain, in no one's colour, whoever its title names. The veto names nobody, so its animal
// stays bisque. A title with no squares brings its own spare tile to the caption band and is thrown from that.
//
// At rest each animal stands at four fifths size on the free black square nearest its deed's last
// square (the nearest to the middle for a squareless title), in the order the titles played, a tie to
// the lower square; it never covers a letter. A board with no black square left gets a shelf under it.
//
// Under Reduce Motion nothing is thrown: the animal is there at the name, glazed.

package crossy.store.endgame

import kotlin.math.min
import kotlin.math.roundToInt

object Animals {
    /** One kind's animal, as the shipped manifest says: whether its title has squares, and whether the
     *  clear glaze runs down it at its name. */
    data class Kind(val animal: String, val squares: Boolean, val glazes: Boolean = true)

    /** Every title kind's animal. Held to `animals/manifest.json` by AnimalsTests. */
    val KINDS: Map<String, Kind> = mapOf(
        "sprinter" to Kind("hare", squares = true),
        "headliner" to Kind("peacock", squares = true),
        "ice-breaker" to Kind("penguin", squares = true),
        "can-opener" to Kind("crab", squares = true),
        "saboteur" to Kind("cat", squares = true),
        "proofreader" to Kind("owl", squares = true),
        "referee" to Kind("zebra", squares = true),
        "house-sitter" to Kind("hen", squares = true),
        "bloodhound" to Kind("hound", squares = true),
        "closer" to Kind("tortoise", squares = true),
        "safecracker" to Kind("squirrel", squares = true),
        "cavalry" to Kind("horse", squares = true),
        "seesaw" to Kind("dachshund", squares = true),
        "pillow-fight" to Kind("goose", squares = true),
        "jinx" to Kind("parrot", squares = true),
        "potluck" to Kind("pelican", squares = true),
        "hinge" to Kind("butterfly", squares = true),
        "dominoes" to Kind("ladybird", squares = true),
        "all-hands" to Kind("octopus", squares = true),
        "hunt" to Kind("pig", squares = true),
        "second-wind" to Kind("whale", squares = true),
        "slow-cooker" to Kind("snail", squares = true),
        "blitz" to Kind("roadrunner", squares = true),
        "rush-hour" to Kind("bee", squares = true),
        "wave" to Kind("caterpillar", squares = true),
        "slow-burn" to Kind("camel", squares = true),
        "full-house" to Kind("chicks", squares = true),
        "veto" to Kind("ram", squares = true, glazes = false),
    )

    /** The stills' frame: 1.6 squares across, centred on the square. */
    const val FRAME = 1.6
    /** Where a figure's foot is in its still, down from the top, as a share of the frame. */
    const val FOOT_Y = 0.6554
    /** How far below its square's centre a figure's foot stands, in squares, while it is told. */
    const val SIT = 0.12
    /** At rest: four fifths size, and lower in its square, so it stays inside it. */
    const val REST_SCALE = 0.8
    const val REST_SIT = 0.3
    /** The thrown sheet: 30 bisque frames, six across. */
    const val FRAMES = 30
    const val COLUMNS = 6
    /** The throw takes this long, from this long after the deed's last tile is up. */
    const val RISE_FOR = 0.95
    private const val RISE_AFTER = 0.3
    /** The glaze runs down the figure over this long at the name. */
    const val POUR = 0.42
    /** Reduce Motion's crossfade in, at the name. */
    private const val CROSS = 0.3
    /** At rest the animals come up over this long as the board settles. */
    const val REST_UP = 0.6

    /** Whether [kind]'s animal is glazed at its name: every one but the veto's. */
    fun glazes(kind: String?): Boolean = KINDS[kind]?.glazes == true

    // At rest

    sealed interface Place {
        /** On this black square. */
        data class Block(val cell: Int) : Place

        /** On the shelf under the board, this many from the left. */
        data class Shelf(val index: Int) : Place
    }

    /** Where each title's animal stands at rest (vectors/endgame/titles/rest-spots.json), for titles
     *  as sent, each its kind and its deed's squares in the order sent. Titles with squares stand first,
     *  each aiming at its deed's last square; then the squareless, at the board's middle. Each takes
     *  the free black square nearest (squared distance between centres, a tie to the lower square), or
     *  the next place on the shelf when none is left. A kind with no animal stands nowhere: null. */
    fun rest(titles: List<Pair<String?, List<Int>>>, board: Kiln.Board): List<Place?> {
        val free = board.blocks.sorted().toMutableList()
        val out = arrayOfNulls<Place>(titles.size)
        var shelf = 0
        // Doubled square units keep every centre whole: a square at (2c + 1, 2r + 1), the middle at
        // (cols, rows).
        fun place(i: Int, x: Int, y: Int) {
            val best = free.minWithOrNull(
                compareBy<Int> { b -> (2 * (b % board.cols) + 1 - x).let { it * it } + (2 * (b / board.cols) + 1 - y).let { it * it } }.thenBy { it },
            )
            out[i] = if (best == null) Place.Shelf(shelf++) else {
                free.remove(best)
                Place.Block(best)
            }
        }
        val known = titles.withIndex().filter { it.value.first in KINDS }
        for ((i, t) in known) {
            val last = t.second.lastOrNull() ?: continue
            place(i, 2 * (last % board.cols) + 1, 2 * (last / board.cols) + 1)
        }
        for ((i, t) in known) if (t.second.isEmpty()) place(i, board.cols, board.rows)
        return out.toList()
    }

    // The arrival

    private fun starts(n: Int, step: Double, most: Double): List<Double> {
        val gap = if (n <= 1) 0.0 else min(step, most / (n - 1))
        return (0 until maxOf(1, n)).map { it * gap }
    }

    /** When the throw starts: once the deed's last tile is up. */
    fun riseAt(card: Reveal.Card): Double {
        val deed = card.step(Reveal.Step.DEED) ?: return card.start
        return deed.start + starts(card.cells.size, 0.12, 0.9).last() + RISE_AFTER
    }

    /** When the glaze starts down the figure: as the name's glaze reaches the deed's last tile. */
    private fun pourAt(card: Reveal.Card): Double = card.steps.last().start + starts(card.cells.size, 0.05, 0.3).last()

    data class Arrival(
        /** The square it stands on, or null for a squareless title's spare tile in the caption band. */
        val cell: Int?,
        /** The thrown frame while it is made, 0 to 29; null once it stands. */
        val frame: Int?,
        val opacity: Double,
        /** Its shadow's strength. */
        val shadow: Double,
        /** How far the glaze has run down it, 0 bisque to 1 glazed. */
        val pour: Double,
        /** Its little landing squash as the glaze lands. */
        val sx: Double,
        val sy: Double,
    )

    /** [card]'s animal at [t] on the reveal's clock, or null while it is not on the stage. */
    fun arrival(seq: Reveal.Sequence, card: Reveal.Card, t: Double, reduced: Boolean): Arrival? {
        if (card.kind != Reveal.CardKind.TITLE || card.titleKind !in KINDS) return null
        val pos = Reveal.position(seq, t)
        if (pos.card !== card || (pos.phase != Reveal.Phase.CARD && pos.phase != Reveal.Phase.GAP)) return null
        val out = if (pos.phase == Reveal.Phase.GAP) (if (reduced) 0.0 else 1 - Reveal.easeOut(pos.progress * 1.4)) else 1.0
        if (out <= 0) return null
        val cell = card.cells.lastOrNull()
        val glazes = glazes(card.titleKind)
        val landing = card.steps.last().start
        if (reduced) {
            if (t < landing) return null
            val k = Reveal.clamp01((t - landing) / CROSS)
            return Arrival(cell, null, k * out, k * out, if (glazes) 1.0 else 0.0, 1.0, 1.0)
        }
        val r = (t - riseAt(card)) / RISE_FOR
        if (r <= 0) return null
        val pour = if (!glazes) 0.0 else Reveal.clamp01((t - pourAt(card)) / POUR)
        if (r < 1) {
            val frame = min(FRAMES - 1, (r * (FRAMES - 1)).roundToInt())
            return Arrival(cell, frame, out, Reveal.easeOut(r) * out, pour, 1.0, 1.0)
        }
        val land = if (t > landing) Reveal.bump(t - pourAt(card) - 0.3, 0.24, 0.06) else 0.0
        return Arrival(cell, null, out, out, pour, 1 + 0.03 * land, 1 - 0.05 * land)
    }

    /** How much of the deed's last tile still shows as the animal is made from it. */
    fun clayLeft(card: Reveal.Card, t: Double, reduced: Boolean = false): Double {
        if (reduced || card.titleKind !in KINDS) return 1.0
        val r = (t - riseAt(card)) / RISE_FOR
        return if (r <= 0) 1.0 else 1 - Reveal.easeOut(r / 0.3)
    }

    /** A squareless title's spare tile in the caption band: up with the deed, gone as it is thrown. */
    data class Spare(val opacity: Double, val lift: Double)

    fun spare(card: Reveal.Card, t: Double, reduced: Boolean): Spare {
        val deed = card.step(Reveal.Step.DEED)
        if (reduced || deed == null || card.cells.isNotEmpty() || card.titleKind !in KINDS) return Spare(0.0, 0.0)
        val q = t - deed.start
        if (q < 0) return Spare(0.0, 0.0)
        val up = Reveal.easeOut(q / 0.34)
        val r = (t - riseAt(card)) / RISE_FOR
        val going = if (r > 0) 1 - Reveal.easeOut(r / 0.3) else 1.0
        return Spare(min(1.0, up * 3) * going, up)
    }
}
