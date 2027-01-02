package crossy.studio.ui

import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskDirection
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep

/** What is drawn on one grid, worked out once for each change and never in a frame. */
internal class GridPicture(
    val puzzle: DeskPuzzle,
    val cursor: Int?,
    val entry: Set<Int>,
    val crossing: Set<Int>,
    /** No word fits. */
    val stuck: Set<Int>,
    /** Few letters still fit. */
    val few: Set<Int>,
) {
    val cols: Int get() = puzzle.cols
    val rows: Int get() = puzzle.rows

    /** Black squares, and squares that are not part of the grid. */
    val blocks: Set<Int> = puzzle.blocks + puzzle.voids
    val numbers: Map<Int, String> = buildMap { for (entry in puzzle.entries) entry.squares.firstOrNull()?.let { put(it, "${entry.number}") } }

    companion object {
        /** Null before there is a puzzle. */
        fun of(state: DeskState, step: DeskStep): GridPicture? {
            val puzzle = state.puzzle ?: return null
            val place = state.place
            fun squares(entry: Int?) = entry?.let(puzzle.entries::getOrNull)?.squares.orEmpty().toSet()
            val fills = step == DeskStep.THEME || step == DeskStep.FILL
            val survey = state.autofill?.survey?.takeIf { fills && puzzle.hasItsPattern }
            return GridPicture(
                puzzle, place?.cursor, entry = squares(place?.entry), crossing = squares(place?.crossing),
                stuck = survey?.let { puzzle.stuck(it) }.orEmpty(), few = survey?.let { puzzle.few(it) }.orEmpty(),
            )
        }

        /** Before the black squares are in, long empty entries have no words, which is no trouble. */
        private val DeskPuzzle.hasItsPattern: Boolean get() = cols < 8 || numbers.blackSquares * 100 >= cols * rows * 8

        private fun DeskPuzzle.stuck(survey: DeskAutofill.Survey): Set<Int> =
            entries.filterIndexed { i, _ -> survey.words.getOrNull(i) == 0 }.flatMap { it.squares }.toSet()

        private fun DeskPuzzle.few(survey: DeskAutofill.Survey): Set<Int> =
            survey.letters.indices.filter { survey.letters[it] in 1..3 && letters[it].isEmpty() && it !in blocks }.toSet()
    }
}

/** The entry the cursor is in. */
internal val DeskState.entry: DeskPuzzle.Entry? get() = place?.entry?.let { puzzle?.entries?.getOrNull(it) }

internal val DeskDirection.isAcross: Boolean get() = this == DeskDirection.ACROSS
