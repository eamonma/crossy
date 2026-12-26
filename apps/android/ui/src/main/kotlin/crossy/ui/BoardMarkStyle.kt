// How the board marks you and your friends (owner ruling 2026-12-05, after iOS #366 on device:
// "revert to the original, just with the accessibility mode as an optional setting. These board marks
// all look busy."). Two grammars, one draw pass. Twin of the iOS BoardMarkStyle:
//
// - Tint, the default: your cursor is your color at 0.32, your word at 0.14, a friend's square their
//   color at 0.12 under their arrow and corner puck. No strokes anywhere.
// - Outlined, on via the Solving page's Board switch: your cursor a 0.40 coat plus a 2.5 dp rim, your
//   word a 0.10 coat plus one 1.25 dp outline, a friend's cursor a 1.5 dp ring with no coat, their
//   word a 0.5 dp hairline. Rims clear 3:1 (GridGround.rim).
//
// The composition root resolves the style from the stored switch and hands it to the grid as plain
// data; the draw pass asks it for coats and rims and decides nothing itself. iOS also turns the
// outlined style on under the system's Increase Contrast; Android has no equivalent signal across
// minSdk 29 (PARITY.md), so the switch alone decides here.

package crossy.ui

import crossy.design.MarkCoats
import crossy.design.RGBColor

enum class BoardMarkStyle {
    TINT,
    OUTLINED,
    ;

    // Coats (a person's color over the open square)

    /** Your cursor's coat. */
    val cursorAlpha: Float
        get() = when (this) {
            TINT -> 0.32f
            OUTLINED -> 0.40f
        }

    /** Your word's coat. */
    val wordAlpha: Float
        get() = when (this) {
            TINT -> 0.14f
            OUTLINED -> 0.10f
        }

    /** A friend's square: a faint coat of their color under the tint, none when outlined (their ring
     *  marks the square instead). */
    val teammateAlpha: Float
        get() = when (this) {
            TINT -> MarkCoats.TINT_TEAMMATE
            OUTLINED -> 0f
        }

    /** The cross-reference mark, the same in both: it exists only relative to your selection, so it
     *  speaks the selection's color, quieter than the word you are on. */
    val crossReferenceAlpha: Float get() = 0.07f

    /** The same mark while the board makes room for it (design/solve/SALIENCE.md Y7), the same in both:
     *  stronger than your word and weaker than your square, so the entry your clue names leads the
     *  friends who stepped back and your cursor still leads everything (SaliencePaintTests). */
    val linkedAlpha: Float get() = 0.20f

    // Rims

    /**
     * The strokes this style lays over the lattice, in paint order. None for tint. Outlined: friends'
     * words first, so your own marks land on top where words cross; your word; a friend's cursor ring
     * after your word, so a friend inside your word still closes their ring; your cursor last. One
     * rect per run (GridOutline), so the pass costs the same on a 25x25 as on a mini. Widths are dp
     * converted at the camera's [scale] (dp per module unit).
     */
    fun rims(frame: BoardRimFrame, scale: Float): List<BoardRim> {
        if (this != OUTLINED) return emptyList()
        val rims = mutableListOf<BoardRim>()
        fun add(layer: BoardLayer, cells: Set<Int>, color: RGBColor, dp: Float, inset: Float = 0f) {
            val width = BoardPaint.units(dp, scale)
            val rect = GridOutline.rect(cells, frame.rows, frame.cols, width, inset) ?: return
            rims += BoardRim(rect, color, width, layer, cells)
        }
        for (word in frame.teammateWords) {
            if (word.cells.size > 1) add(BoardLayer.FRIEND_WORD_OUTLINE, word.cells, word.rim, BoardPaint.TEAMMATE_WORD_RIM_DP)
        }
        if (frame.activeWord.size > 1) add(BoardLayer.OWN_OUTLINE, frame.activeWord, frame.cursorRim, BoardPaint.WORD_RIM_DP)
        // One ring per square, the first friend by userId (the presence order); one sharing your square
        // nests inside your rim so both read.
        val ringed = HashSet<Int>()
        val cursorWidth = BoardPaint.units(BoardPaint.CURSOR_RIM_DP, scale)
        for (word in frame.teammateWords) {
            if (!ringed.add(word.cursor)) continue
            add(
                BoardLayer.FRIEND_RING,
                setOf(word.cursor),
                word.rim,
                BoardPaint.TEAMMATE_RIM_DP,
                inset = if (word.cursor == frame.selection) cursorWidth else 0f,
            )
        }
        frame.selection?.let { add(BoardLayer.OWN_OUTLINE, setOf(it), frame.cursorRim, BoardPaint.CURSOR_RIM_DP) }
        return rims
    }

    companion object {
        /** The style the board draws for the stored Board switch (per device, default off). */
        fun of(outlined: Boolean): BoardMarkStyle = if (outlined) OUTLINED else TINT
    }
}

/** The rims of the outlined style (iOS BoardPaint): widths, the contrast floor, and the dp to module
 *  unit conversion. One set for both grounds: the tokens carry the ground difference. */
object BoardPaint {
    /** Rim widths in dp (iOS points), held constant across zoom ([units]). */
    const val CURSOR_RIM_DP: Float = 2.5f
    const val WORD_RIM_DP: Float = 1.25f
    const val TEAMMATE_RIM_DP: Float = 1.5f
    const val TEAMMATE_WORD_RIM_DP: Float = 0.5f

    /** The non-text contrast floor every rim clears against the paper it meets (WCAG 1.4.11;
     *  GridGround.rim). */
    const val RIM_FLOOR: Double = 3.0

    /** The least contrast of an initial on its person's colour ([GridGround.initialInk]): bold, drawn
     *  large in its circle, and never the only thing that says who it is. */
    const val INITIAL_FLOOR: Double = 3.0

    /** dp to module units at the camera's scale (dp per unit), so a 2 dp rim draws 2 dp at any zoom.
     *  Capped at an eighth of the cell so a far zoom-out never lets a rim swallow its square. */
    fun units(dp: Float, scale: Float): Float =
        minOf(dp / maxOf(scale, Float.MIN_VALUE), GridModule.UNIT / 8f)
}

/** One stroke on the board: a rect in module units, its color, its width in module units, the layer it
 *  is and the squares it goes round (design/solve/SALIENCE.md Y1, Y6). */
data class BoardRim(
    val rect: ModuleRect,
    val color: RGBColor,
    val width: Float,
    val layer: BoardLayer,
    val cells: Set<Int>,
)

/** A rect in module units (left/top/right/bottom), JVM-pure so the rim geometry pins headlessly. */
data class ModuleRect(val left: Float, val top: Float, val right: Float, val bottom: Float)

/** What the rims read from one draw pass, projected to plain data (the slice of iOS GridFrame the
 *  rims need). [selection] is your cursor's square, null for a spectator or the settled loupe board;
 *  [activeWord] the run through it; [cursorRim] your stroke color (GridGround.rim of your tint). */
data class BoardRimFrame(
    val rows: Int,
    val cols: Int,
    val selection: Int?,
    val activeWord: Set<Int>,
    val cursorRim: RGBColor,
    val teammateWords: List<TeammateWord>,
)

/** One friend's word and the square their cursor is on (iOS GridFrame.TeammateWord). The wire cursor
 *  carries a direction (PROTOCOL.md §8), so the word is the run through their square on their axis. */
data class TeammateWord(
    val userId: String,
    val cursor: Int,
    val cells: Set<Int>,
    /** Their roster color on this ground. */
    val color: RGBColor,
    /** The stroke their rims draw in (GridGround.rim of [color]). */
    val rim: RGBColor,
) {
    companion object {
        /** Every friend's word from the presence marks: the same people as presence (never you,
         *  never a spectator), cells in ascending order, marks in their in-cell (userId) order. */
        fun from(
            presence: Map<Int, List<PresenceMark>>,
            wordCells: (Int, Boolean) -> Set<Int>,
            ground: GridGround,
        ): List<TeammateWord> = presence.keys.sorted().flatMap { cell ->
            presence.getValue(cell).map { mark ->
                TeammateWord(
                    userId = mark.userId,
                    cursor = cell,
                    cells = wordCells(cell, mark.isAcross),
                    color = mark.color,
                    rim = ground.rim(mark.color),
                )
            }
        }
    }
}
