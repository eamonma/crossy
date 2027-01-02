// The clue browser's pure row rules (twin of apps/ios ClueBook.ClueBrowserList): given the two clue
// lists, the local selection, the rendered fill set, and the keys the current clue cross-references,
// derive each row's render facts (current / crossing / dimmed / referenced), the row the list opens at and
// where a pressed one lands. The washes are achromatic emphasis (DESIGN.md §3): the current word leans on a quiet ink
// wash, the crossing word on half of one, a referenced clue on a fainter rung, and a fully filled
// word de-emphasizes. Pure: nothing here draws, so tests pin the wash and jump rules without a view.
//
// The referenced set speaks the "18A"/"18D" key scheme ClueRefs.referencedKeys emits, so a row checks
// its own key against it (self already excluded there). A press lands where the next and previous keys do,
// on the word's first empty cell (design/solve/UX.md, "The clue list"), and not on its first as on the web.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.protocol.Clue
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.ui.asks.AskMark

/** One clue-browser row's render facts. `cells`/`isAcross` carry the word so the view needs no puzzle
 *  lookup on tap; a row is never both current and referenced (current wins). */
data class ClueBrowserRow(
    val number: Int,
    val prose: AnnotatedString,
    val isAcross: Boolean,
    val cells: List<Int>,
    val isCurrent: Boolean,
    val isCrossing: Boolean,
    val isDimmed: Boolean,
    val isReferenced: Boolean,
    /** Whoever asked the reader about this clue (design/solve/ASKING.md A11). */
    val mark: AskMark? = null,
) {
    val firstCell: Int get() = cells.firstOrNull() ?: 0

    /** Its first square, the way it goes. */
    val start: GridSelection get() = GridSelection(firstCell, isAcross)

    /** The clue's words alone, for TalkBack. */
    val text: String get() = prose.text
}

object ClueBrowser {
    /** A finished room keeps all clues at full strength and marks the word open in the replay. */
    internal fun completedRows(clues: List<Clue>, isAcross: Boolean, openNumber: Int?): List<ClueBrowserRow> =
        rows(clues, isAcross, selection = null, filled = emptySet(), referenced = emptySet())
            .map { it.copy(isCurrent = it.number == openNumber) }

    /** A word is filled when every cell of it renders non-null (the INV-10 composite). */
    fun isFilled(clue: Clue, filled: Set<Int>): Boolean =
        clue.cellIndices.isNotEmpty() && clue.cellIndices.all { it in filled }

    /** One direction's rows against the selection, the rendered fill set, and the referenced keys
     *  (ClueRefs.referencedKeys). `isAcross` is the axis of this whole list (Android's clue model
     *  implies axis by list). A row is current when the cursor sits on its word AND shares its axis,
     *  crossing when on the word off-axis, dimmed when filled and neither, referenced when the current
     *  clue names it (and it is not itself current). */
    fun rows(
        clues: List<Clue>,
        isAcross: Boolean,
        selection: GridSelection?,
        filled: Set<Int>,
        referenced: Set<String>,
    ): List<ClueBrowserRow> =
        clues.map { clue ->
            val onWord = selection?.let { it.cell in clue.cellIndices } ?: false
            val isCurrent = onWord && selection?.isAcross == isAcross
            val isCrossing = onWord && !isCurrent
            val dimmed = !isCurrent && !isCrossing && isFilled(clue, filled)
            val key = "${clue.number}${if (isAcross) 'A' else 'D'}"
            val isReferenced = !isCurrent && key in referenced
            ClueBrowserRow(
                number = clue.number,
                prose = clue.prose,
                isAcross = isAcross,
                cells = clue.cellIndices,
                isCurrent = isCurrent,
                isCrossing = isCrossing,
                isDimmed = dimmed,
                isReferenced = isReferenced,
            )
        }

    /** The same rows, each with whoever asked about its clue. */
    internal fun marked(rows: List<ClueBrowserRow>, marks: Map<ClueName, AskMark>): List<ClueBrowserRow> =
        if (marks.isEmpty()) rows
        else rows.map { it.copy(mark = marks[ClueName(it.number, if (it.isAcross) Direction.ACROSS else Direction.DOWN)]) }

    /** Where a pressed row takes the cursor: the word's first empty cell, or its first where it is full. */
    fun landing(row: ClueBrowserRow, filled: Set<Int>): GridSelection =
        GridSelection(row.cells.firstOrNull { it !in filled } ?: row.firstCell, row.isAcross)

    /** The row the list opens at: the current clue's, or the crossing word's where no word runs this way. Null
     *  leaves the list at its top. */
    fun openingRow(rows: List<ClueBrowserRow>): ClueBrowserRow? = rows.firstOrNull { it.isCurrent } ?: rows.firstOrNull { it.isCrossing }
}
