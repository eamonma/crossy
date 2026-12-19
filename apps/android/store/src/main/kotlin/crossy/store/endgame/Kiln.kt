// The board fired late (owner ruling 2026-12-19; design/post-game/ENDGAME.md 5.9): what the whole
// board's porcelain does from the finish to rest. Pure: a clock in, tiles out. :ui's KilnCanvas draws
// it in one canvas. Twin of the web's and iOS's fired-late board.
//
// At the finish the board turns to bisque, unglazed porcelain kiln tiles, in one wave from the top
// left: each square's tile comes up, turns a little and drops back flush, clay; each block's comes up
// in Crosstopher's ink glaze. The bisque is also the quiet phone's plain state: it says no one's
// colour. Through the reveal each title glazes its own squares at the name (Reveal.tiles), and they
// stay glazed. Under the closing line the rest of the board glazes in one wave, each square in its
// first solver's colour thinned over bone, a dip rather than a rise. Then the board rests on the flat
// mosaic, the endgame's own board, with the titles' squares kept glazed: the rest of the porcelain
// fades as the stage gives the page back. Never a fully glazed board at rest (it reads as coloured
// grid tiles, which the brand rejects).
//
// The quiet phone, with a TV in the room, keeps its bisque until the TV's reveal is over, then glazes
// in one wave and rests the same way.
//
// Under Reduce Motion nothing lifts or turns and nothing sweeps: every tile crossfades at one moment.

package crossy.store.endgame

import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin

object Kiln {
    /** The finish: the last letter lands, then this long before the wave starts. */
    const val F0 = 0.2
    /** A wave's spread across the board, corner to corner. */
    const val SPREAD = 1.05
    /** Each tile's own jitter on the wave (the bloom's). */
    const val JITTER = 0.13
    /** A tile's wave: up, glazed at the top, back down flush. */
    const val RISE = 0.34
    const val GLAZE_AT = 0.36
    const val GLAZE_FOR = 0.22
    const val DROP_AT = 0.46
    const val DROP_FOR = 0.24
    /** A bisque wave hangs for less: nothing happens at the top. */
    const val BISQUE_DROP_AT = 0.3
    /** The glaze waves lift only this far: a dip, not a rise. */
    const val DIP = 0.45
    /** The closing wave starts this long into the closing line, and spreads this much quicker. */
    const val CLOSING_AT = 0.15
    const val CLOSING_SPREAD = 0.8
    /** Reduce Motion's crossfades. */
    private const val CROSS = 0.3

    data class Board(val cols: Int, val rows: Int, val blocks: Set<Int>) {
        val count: Int get() = cols * rows
    }

    /** What a tile is glazed in. */
    sealed interface Coat {
        /** Bisque: unglazed. */
        data object Clay : Coat

        /** A block's: Crosstopher's ink. */
        data object Ink : Coat

        /** A square's own, under the closing wave: its first solver's colour, thin over bone. */
        data class Own(val userId: String?) : Coat

        /** A title's: its people's colours, full, in equal bands. */
        data class Worn(val userIds: List<String>) : Coat
    }

    data class Tile(
        val cell: Int,
        val opacity: Double,
        /** 0 flush to 1 up. */
        val lift: Double,
        /** 0 bisque to 1 glazed in [coat]. */
        val glaze: Double,
        val coat: Coat,
        /** A small turn while up, in degrees. */
        val turn: Double,
    )

    /** One moment of the board: the flush tiles, under the stage's veil, and the lifted ones over it. */
    data class Frame(val under: List<Tile>, val over: List<Tile>)

    private fun frac(x: Double) = x - floor(x)
    private fun hash(cell: Int) = frac(sin(cell * 78.233 + 1.7) * 43758.5453)

    /** When a square's tile starts in a wave from the top left, seconds after the wave starts. Under
     *  Reduce Motion there is no wave: every tile at once. */
    fun delay(cell: Int, board: Board, spread: Double, reduced: Boolean): Double {
        if (reduced) return 0.0
        val col = cell % board.cols
        val row = cell / board.cols
        return (col + row).toDouble() / (board.cols + board.rows) * spread + hash(cell) * JITTER
    }

    /** The last tile of a wave is flush this long after the wave starts. */
    fun waveLength(spread: Double): Double = spread + JITTER + DROP_AT + DROP_FOR

    /** One tile's part in a wave: how far up at the top, what it takes there (null keeps it bisque),
     *  what it had before (null: bisque, or no tile yet), and whether it was there already. */
    private data class Dip(val peak: Double, val to: Coat?, val from: Coat?, val present: Boolean)

    private fun done(cell: Int, coat: Coat?, opacity: Double = 1.0) =
        Tile(cell, opacity, 0.0, if (coat == null || coat == Coat.Clay) 0.0 else 1.0, coat ?: Coat.Clay, 0.0)

    /** One square's tile [local] seconds after the wave reached it. */
    private fun waveTile(cell: Int, local: Double, dip: Dip, reduced: Boolean): Tile {
        if (local <= 0) return if (dip.present) done(cell, dip.from) else done(cell, null, 0.0)
        if (reduced) {
            // Nothing lifts or turns: the tile crossfades in, then its glaze crossfades over.
            val inn = if (dip.present) 1.0 else min(1.0, local / CROSS)
            val at = if (dip.present) 0.0 else CROSS
            val g = Reveal.clamp01((local - at) / CROSS)
            if (dip.to == null) return done(cell, dip.from, inn)
            if (dip.from != null && g < 0.5) return done(cell, dip.from).copy(glaze = 1 - g * 2)
            return done(cell, dip.to, inn).copy(glaze = if (dip.from != null) (g - 0.5) * 2 else g)
        }
        val u = Reveal.easeOut(local / RISE)
        val dropAt = if (dip.to == null) BISQUE_DROP_AT else DROP_AT
        val lift = dip.peak * u * (1 - easeIn((local - dropAt) / DROP_FOR))
        val opacity = if (dip.present) 1.0 else min(1.0, u * 3)
        val turn = Reveal.turnOf(cell) * lift
        if (dip.to == null) {
            val from = dip.from
            return Tile(cell, opacity, lift, if (from == null) 0.0 else 1 - Reveal.easeOut(local / RISE), from ?: Coat.Clay, turn)
        }
        // A glaze over another: the old one runs off on the way up, the new one runs on at the top.
        if (dip.from != null && local < GLAZE_AT) {
            return Tile(cell, opacity, lift, 1 - Reveal.easeOut(local / GLAZE_AT), dip.from, turn)
        }
        return Tile(cell, opacity, lift, Reveal.easeOut((local - GLAZE_AT) / GLAZE_FOR), dip.to, turn)
    }

    private fun wave(board: Board, t: Double, start: Double, reduced: Boolean, spread: Double = SPREAD, dipOf: (Int) -> Dip): List<Tile> =
        (0 until board.count).map { cell -> waveTile(cell, t - start - delay(cell, board, spread, reduced), dipOf(cell), reduced) }

    private fun bisqueWave(board: Board): (Int) -> Dip = { cell ->
        Dip(1.0, if (cell in board.blocks) Coat.Ink else null, null, false)
    }

    /** The finish: every tile of the board [since] seconds after the last square. */
    fun finish(board: Board, since: Double, reduced: Boolean): List<Tile> = wave(board, since, F0, reduced, dipOf = bisqueWave(board))

    /** Each earned square, in the coat of the title that took it last; the room's moment rests none
     *  (ruling 51). */
    private fun worn(cards: List<Reveal.Card>): Map<Int, Coat> {
        val out = LinkedHashMap<Int, Coat>()
        for (card in cards) {
            if (card.kind != Reveal.CardKind.TITLE || card.userIds.isEmpty()) continue
            for (cell in card.cells) {
                out.remove(cell)
                out[cell] = Coat.Worn(card.userIds)
            }
        }
        return out
    }

    /** The titles whose names have landed and whose cards are gone. */
    private fun landed(seq: Reveal.Sequence, pos: Reveal.Position): List<Reveal.Card> {
        val shown = seq.cards.filter { it.kind == Reveal.CardKind.TITLE }
        return when (pos.phase) {
            Reveal.Phase.REST -> shown
            Reveal.Phase.LEAD -> emptyList()
            else -> shown.filter { c ->
                val i = seq.cards.indexOf(c)
                i < pos.index || (i == pos.index && pos.phase == Reveal.Phase.GAP)
            }
        }
    }

    /** The squares the card on screen has lifted out of the board. */
    private fun lifted(pos: Reveal.Position, t: Double): Set<Int> {
        val card = pos.card ?: return emptySet()
        if (card.kind != Reveal.CardKind.TITLE) return emptySet()
        if (pos.phase != Reveal.Phase.CARD && pos.phase != Reveal.Phase.GAP) return emptySet()
        val deed = card.step(Reveal.Step.DEED) ?: return emptySet()
        return if (t < deed.start) emptySet() else card.cells.toSet()
    }

    /** How much of the porcelain that is not a title's still covers the flat board [since] seconds
     *  after it starts to go: 1 until then, gone with the stage over REST_IN. */
    fun porcelain(since: Double, reduced: Boolean): Double = when {
        since <= 0 -> 1.0
        reduced -> if (since >= Reveal.REST_IN / 2) 0.0 else 1.0
        else -> 1 - Reveal.easeInOut(since / Reveal.REST_IN)
    }

    /** The board at rest, as the porcelain gives way to the flat mosaic: the titles' squares stay. */
    private fun rest(board: Board, titles: Map<Int, Coat>, owners: (Int) -> String?, fade: Double): List<Tile> =
        (0 until board.count).map { cell ->
            val earned = titles[cell]
            when {
                earned != null -> done(cell, earned)
                cell in board.blocks -> done(cell, Coat.Ink, fade)
                else -> done(cell, Coat.Own(owners(cell)), fade)
            }
        }

    /** The board on a staging phone at [t] on the reveal's clock. [owners] is whose each square is
     *  (its first right letter's writer). */
    fun stage(board: Board, seq: Reveal.Sequence, t: Double, owners: (Int) -> String?, reduced: Boolean): Frame {
        val pos = Reveal.position(seq, t)
        val closing = seq.cards.lastOrNull { it.kind == Reveal.CardKind.CLOSING }
        val glazed = worn(landed(seq, pos))
        fun clay(cell: Int): Coat? = glazed[cell] ?: if (cell in board.blocks) Coat.Ink else null
        val deed = Reveal.tiles(seq, pos, t, reduced).map {
            Tile(it.cell, it.opacity, it.lift, it.glaze, if (it.who.isEmpty()) Coat.Clay else Coat.Worn(it.who), it.turn)
        }
        if (closing == null || t < closing.start) {
            if (pos.phase == Reveal.Phase.REST) {
                // A title's moment played again has no closing line: its clay goes with the stage.
                val fade = porcelain(t - seq.restAt, reduced)
                return Frame((0 until board.count).map { c -> glazed[c]?.let { done(c, it) } ?: done(c, clay(c), fade) }, emptyList())
            }
            val up = lifted(pos, t)
            val under = (0 until board.count).filter { it !in up }.map { done(it, clay(it)) }
            return Frame(under, if (pos.phase == Reveal.Phase.CARD || pos.phase == Reveal.Phase.GAP) deed else emptyList())
        }
        // Under the closing line, everything still clay glazes in one wave, quicker than the finish's.
        val start = closing.start + CLOSING_AT
        val spread = SPREAD * CLOSING_SPREAD
        val settled = start + waveLength(spread)
        if (pos.phase == Reveal.Phase.REST && t > settled) {
            return Frame(rest(board, glazed, owners, porcelain(t - seq.restAt, reduced)), emptyList())
        }
        val fired = wave(board, t, start, reduced, spread) { cell ->
            val had = clay(cell)
            if (had != null) Dip(0.0, had, had, true) else Dip(DIP, Coat.Own(owners(cell)), null, true)
        }.map { tile -> clay(tile.cell)?.let { done(tile.cell, it) } ?: tile }
        return Frame(fired.filter { it.lift <= 1e-3 }, fired.filter { it.lift > 1e-3 })
    }

    /** When the quiet phone's reveal is over: the TV's titles, then its own glaze wave, then rest. */
    fun quietEnd(seq: Reveal.Sequence): Double = quietSettled(seq) + Reveal.REST_IN

    /** When the quiet phone's glaze wave is flush and its porcelain starts to give way. */
    fun quietSettled(seq: Reveal.Sequence): Double = seq.restAt + waveLength(SPREAD)

    /** The board on a quiet phone, with a TV in the room, at [t] on the reveal's clock. */
    fun quiet(board: Board, seq: Reveal.Sequence, t: Double, owners: (Int) -> String?, reduced: Boolean): Frame {
        val start = seq.restAt
        val glazed = worn(seq.cards)
        if (t < start) return Frame((0 until board.count).map { done(it, if (it in board.blocks) Coat.Ink else null) }, emptyList())
        val settled = quietSettled(seq)
        if (t > settled) return Frame(rest(board, glazed, owners, porcelain(t - settled, reduced)), emptyList())
        val tiles = wave(board, t, start, reduced) { cell ->
            val block = cell in board.blocks
            Dip(DIP, glazed[cell] ?: if (block) Coat.Ink else Coat.Own(owners(cell)), if (block) Coat.Ink else null, true)
        }
        return Frame(tiles.filter { it.lift <= 1e-3 }, tiles.filter { it.lift > 1e-3 })
    }

    private fun easeIn(x: Double): Double {
        val c = Reveal.clamp01(x)
        return c * c * c
    }
}
