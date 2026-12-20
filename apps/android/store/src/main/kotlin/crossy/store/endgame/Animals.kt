// The porcelain animals (owner ruling 2026-12-19, Fable's 28 with Fable's defaults; ENDGAME.md 5.9 and
// docs/design/titles/animals/fable/README.md on the prototype branch): a small porcelain animal for
// every title kind, thrown from a tile in bisque and glazed at the name. Pure: a clock in, values
// out. :ui draws the stills (ui/src/main/assets/animals/, the 256 px dot-eyed set) in KilnCanvas.
//
// The arrival is Thrown: the deed's last tile is pulled up into the animal as on a wheel, turning,
// 30 bisque frames; it stands in bisque through the beat; at the name the glaze runs down it. One
// person's title glazes it in their colour; a shared title in each named person's colour in equal
// bands; the room's moment in everyone's colours, its squares left bisque; the veto glazes nobody. A
// title with no squares brings its own spare tile to the caption band and is thrown from that.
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
    /** Whom an animal wears. */
    enum class Wears { ONE, SHARED, ROOM, NOBODY }

    /** One kind's animal, as the shipped manifest says: what it wears, whether its title has squares,
     *  and the span of the figure its glaze covers, left to right, for the bands. */
    data class Kind(val animal: String, val wears: Wears, val squares: Boolean, val glazedFrom: Double, val glazedTo: Double)

    private fun k(animal: String, wears: Wears, squares: Boolean, from: Double, to: Double) = Kind(animal, wears, squares, from, to)
    private val ONE = Wears.ONE
    private val SHARED = Wears.SHARED
    private val ROOM = Wears.ROOM

    /** Every title kind's animal. Held to `animals/manifest.json` by AnimalsTests. */
    val KINDS: Map<String, Kind> = mapOf(
        "sprinter" to k("hare", ONE, true, 0.237, 0.7904),
        "headliner" to k("peacock", ONE, true, 0.25, 0.7878),
        "ice-breaker" to k("penguin", ONE, true, 0.2839, 0.7292),
        "can-opener" to k("crab", ONE, true, 0.2148, 0.776),
        "saboteur" to k("cat", ONE, true, 0.3477, 0.6445),
        "proofreader" to k("owl", ONE, true, 0.3216, 0.6888),
        "referee" to k("zebra", ONE, true, 0.2565, 0.7318),
        "house-sitter" to k("hen", ONE, true, 0.2708, 0.7331),
        "bloodhound" to k("hound", ONE, true, 0.2604, 0.7305),
        "closer" to k("tortoise", ONE, true, 0.375, 0.7083),
        "safecracker" to k("squirrel", ONE, true, 0.293, 0.7292),
        "cavalry" to k("horse", ONE, true, 0.2708, 0.7266),
        "seesaw" to k("dachshund", SHARED, true, 0.2148, 0.7839),
        "pillow-fight" to k("goose", SHARED, true, 0.3216, 0.7461),
        "jinx" to k("parrot", SHARED, true, 0.3555, 0.6419),
        "potluck" to k("pelican", SHARED, true, 0.2396, 0.7878),
        "hinge" to k("butterfly", ONE, true, 0.2214, 0.763),
        "dominoes" to k("ladybird", ONE, true, 0.2565, 0.793),
        "all-hands" to k("octopus", ROOM, true, 0.2109, 0.7878),
        "hunt" to k("pig", ROOM, true, 0.2383, 0.7565),
        "second-wind" to k("whale", ROOM, true, 0.25, 0.7917),
        "slow-cooker" to k("snail", ROOM, false, 0.388, 0.7266),
        "blitz" to k("roadrunner", ROOM, false, 0.2266, 0.7734),
        "rush-hour" to k("bee", ROOM, true, 0.2305, 0.7214),
        "wave" to k("caterpillar", ROOM, true, 0.2122, 0.7826),
        "slow-burn" to k("camel", ROOM, false, 0.2305, 0.7682),
        "full-house" to k("chicks", ROOM, false, 0.2305, 0.7682),
        "veto" to k("ram", Wears.NOBODY, false, 0.2435, 0.7331),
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

    /** Whom [kind]'s animal wears: its title's people, everyone for the room's, nobody for the veto. */
    fun wears(kind: String?, userIds: List<String>, members: List<String>): List<String> = when (KINDS[kind]?.wears) {
        Wears.NOBODY -> emptyList()
        Wears.ROOM -> members
        else -> userIds.ifEmpty { members }
    }

    /** One band of a shared glaze, as a share of the glazed span, left to right. */
    data class Band(val from: Double, val to: Double)

    /** Equal bands, one a person. */
    fun bands(n: Int): List<Band> = (0 until maxOf(0, n)).map { Band(it.toDouble() / n, (it + 1).toDouble() / n) }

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
        /** Whose colours the glaze is, in bands; empty stays bisque. */
        val wears: List<String>,
        /** Its little landing squash as the glaze lands. */
        val sx: Double,
        val sy: Double,
    )

    /** [card]'s animal at [t] on the reveal's clock, or null while it is not on the stage. */
    fun arrival(seq: Reveal.Sequence, card: Reveal.Card, t: Double, members: List<String>, reduced: Boolean): Arrival? {
        if (card.kind != Reveal.CardKind.TITLE || card.titleKind !in KINDS) return null
        val pos = Reveal.position(seq, t)
        if (pos.card !== card || (pos.phase != Reveal.Phase.CARD && pos.phase != Reveal.Phase.GAP)) return null
        val out = if (pos.phase == Reveal.Phase.GAP) (if (reduced) 0.0 else 1 - Reveal.easeOut(pos.progress * 1.4)) else 1.0
        if (out <= 0) return null
        val cell = card.cells.lastOrNull()
        val wears = wears(card.titleKind, card.userIds, members)
        val landing = card.steps.last().start
        if (reduced) {
            if (t < landing) return null
            val k = Reveal.clamp01((t - landing) / CROSS)
            return Arrival(cell, null, k * out, k * out, 1.0, wears, 1.0, 1.0)
        }
        val r = (t - riseAt(card)) / RISE_FOR
        if (r <= 0) return null
        val pour = if (wears.isEmpty()) 0.0 else Reveal.clamp01((t - pourAt(card)) / POUR)
        if (r < 1) {
            val frame = min(FRAMES - 1, (r * (FRAMES - 1)).roundToInt())
            return Arrival(cell, frame, out, Reveal.easeOut(r) * out, pour, wears, 1.0, 1.0)
        }
        val land = if (t > landing) Reveal.bump(t - pourAt(card) - 0.3, 0.24, 0.06) else 0.0
        return Arrival(cell, null, out, out, pour, wears, 1 + 0.03 * land, 1 - 0.05 * land)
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
