// PROTOTYPE, debug builds only. Glaze (the web prototype's node 1b.1.1, apps/web/src/demo/reveal/
// glaze.ts) on a phone: the deed's squares as porcelain tiles. The twin of the iOS lab's
// TitlesGlaze.swift; TitlesGlazeTiles.kt draws it.
//
// The title is Anvil's, flat type, step for step; only the squares change. With the deed they lift
// out of the board in the replay's order as bisque, plain unglazed porcelain with no colour, and hang
// there through the beat. With the name, glaze runs over them in the person's colour in the flood's
// order, and each drops back flush as its glaze lands, all within 600 ms of the name. A card's tiles
// leave with it in its gap; at rest every earned square is a glazed tile again, so the board shows
// where each title came from. A shared title glazes each of its squares in all of its people's
// colours, in equal diagonal bands, so no one's share is larger. A room title lifts its squares in
// bisque and glazes no one.
//
// Reduce Motion: nothing lifts, turns or drops. The tiles crossfade in as bisque with the deed, then
// crossfade to glaze at the name.

package crossy.app.titles

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

object Glaze {
    /** The drop back flush is over within this long of the name. */
    const val DROP_BUDGET = 0.6
    /** How dark a square's socket is, with its tile lifted out of it: the veil over the board there. */
    const val SOCKET = 0.92

    /** The porcelain stills, the web prototype's kiln/ copied into the debug assets. */
    val STILLS = listOf("bisque", "shade", "sheen", "shadow")
    fun stillPath(name: String) = "titles-proto/kiln/$name.webp"

    /** The lift runs with the replay's order and pace; the glaze with the flood's, a little quicker. */
    private data class Pace(val step: Double, val most: Double, val rise: Double)
    private val LIFT = Pace(0.12, 0.9, 0.34)
    private val GLAZE = Pace(0.05, 0.3, 0.16)
    /** Each tile drops this long after its glaze starts, over this long. */
    private const val DROP_AT = 0.1
    private const val DROP_FOR = 0.18
    /** Reduce Motion's crossfades. */
    private const val CROSS_IN = 0.45
    private const val CROSS_GLAZE = 0.3
    /** A room title's tiles settle back over the end of its card. */
    private const val ROOM_DOWN = 0.5

    data class Tile(
        val cell: Int,
        /** The tile's own opacity: up over its socket with the deed, away in the gap. */
        val opacity: Double,
        /** How far up out of the board, 0 flush to 1 up. Drawn by transform alone. */
        val lift: Double,
        /** How far glazed, 0 bisque to 1 glazed. */
        val glaze: Double,
        /** Whose colours the glaze takes: one person's, or a shared title's in equal bands. Empty while bisque. */
        val who: List<String>,
        /** A small hand-set turn while up, in degrees: the grid's own wobble. */
        val turn: Double,
    )

    /** One band of a shared glaze, as a share of the tile's diagonal from its top left corner. */
    data class Band(val from: Double, val to: Double)

    /** Equal lengths of the diagonal, one per colour: a shared title's people, no share larger. */
    fun bands(n: Int): List<Band> = (0 until max(0, n)).map { Band(it.toDouble() / n, (it + 1).toDouble() / n) }

    /** A small turn per square, the same every time: at most a degree and a half either way. */
    fun turnOf(cell: Int): Double {
        val x = sin(cell * 12.9898 + 4.1414) * 43758.5453
        return ((x - floor(x)) * 2 - 1) * 1.5
    }

    /** A drop under gravity: slow to leave, quick to land. */
    private fun easeIn(x: Double): Double {
        val c = Anvil.clamp01(x)
        return c * c * c
    }

    private fun sweep(cells: List<Int>, since: Double, reduced: Boolean, p: Pace) =
        Anvil.sweep(cells, since, reduced, p.step, p.most, p.rise)

    /** Each square's place in a sweep's order: when it starts, seconds in. */
    private fun starts(cells: List<Int>, p: Pace): Map<Int, Double> {
        val gap = if (cells.size <= 1) 0.0 else min(p.step, p.most / (cells.size - 1))
        return cells.withIndex().associate { (i, c) -> c to i * gap }
    }

    /** The tiles at rest: every earned square glazed, a square earned twice in the glaze it took last. */
    private fun restTiles(seq: Anvil.Sequence, since: Double, reduced: Boolean): List<Tile> {
        val at = LinkedHashMap<Int, Anvil.Card>()
        for (c in seq.cards) if (c.kind == Anvil.CardKind.REVEAL) for (cell in c.cells) at[cell] = c
        val show = if (reduced) Anvil.clamp01(since / CROSS_IN) else Anvil.easeOut(min(1.0, since / 0.6))
        return at.map { (cell, card) -> Tile(cell, show, 0.0, 1.0, card.userIds, 0.0) }
    }

    /** Every tile on the board now. */
    fun tiles(seq: Anvil.Sequence, pos: Anvil.Position, t: Double, reduced: Boolean): List<Tile> {
        if (pos.phase == Anvil.Phase.REST) return restTiles(seq, pos.since, reduced)
        val card = pos.card
        if (pos.phase == Anvil.Phase.LEAD || card == null) return emptyList()
        if (card.kind != Anvil.CardKind.REVEAL && card.kind != Anvil.CardKind.ROOM) return emptyList()
        val cells = card.cells.distinct()
        if (cells.isEmpty()) return emptyList()
        val gapOut = if (pos.phase == Anvil.Phase.GAP) (if (reduced) 0.0 else 1 - Anvil.easeOut(pos.progress * 1.4)) else 1.0

        if (card.kind == Anvil.CardKind.ROOM) {
            // Up in bisque with the card, back down before it goes; no one's colour.
            val since = t - card.start
            val len = card.end - card.start
            val up = sweep(cells, since, reduced, LIFT)
            val down = if (reduced) 0.0 else Anvil.easeInOut((since - (len - ROOM_DOWN - 0.3)) / 0.3)
            return cells.map { cell ->
                val u = up[cell] ?: 0.0
                val lift = if (reduced) 0.0 else u * (1 - down)
                Tile(
                    cell,
                    opacity = (if (reduced) Anvil.fade(since, 0.0, CROSS_IN, false) else min(1.0, u * 3)) * gapOut,
                    lift = lift, glaze = 0.0, who = emptyList(),
                    turn = if (reduced) 0.0 else turnOf(cell) * lift,
                )
            }
        }

        // The reveal's landing: the name, or alone, the title.
        val deed = card.step(Anvil.Step.DEED) ?: return emptyList()
        val landing = card.steps.last()
        val sinceDeed = t - deed.start
        if (sinceDeed < 0) return emptyList()
        val sinceLand = t - landing.start
        val up = sweep(cells, sinceDeed, false, LIFT)
        val glazeStart = starts(cells, GLAZE)
        val glazed = sweep(cells, sinceLand, false, GLAZE)
        return cells.map { cell ->
            val g = when {
                sinceLand < 0 -> 0.0
                reduced -> Anvil.fade(sinceLand, 0.0, CROSS_GLAZE, false)
                else -> glazed[cell] ?: 0.0
            }
            val who = if (g > 0) card.userIds else emptyList()
            if (reduced) {
                Tile(cell, Anvil.fade(sinceDeed, 0.0, CROSS_IN, false) * gapOut, 0.0, g, who, 0.0)
            } else {
                val u = up[cell] ?: 0.0
                val dropT = if (sinceLand < 0) 0.0 else (sinceLand - (glazeStart[cell] ?: 0.0) - DROP_AT) / DROP_FOR
                val lift = u * (1 - easeIn(dropT))
                Tile(cell, min(1.0, u * 3) * gapOut, lift, g, who, turnOf(cell) * lift)
            }
        }
    }
}
