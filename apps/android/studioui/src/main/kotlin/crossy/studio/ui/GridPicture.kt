package crossy.studio.ui

import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskDirection
import crossy.studio.desk.DeskHand
import crossy.studio.desk.DeskPlace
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
    val area: Set<Int> = emptySet(),
    /** Letters that are not in the grid: a theme entry held over it, or a rebus being typed. */
    val held: Map<Int, String> = emptyMap(),
    /** What is in the way of them, or goes when they are put down. */
    val clash: Set<Int> = emptySet(),
    /** Squares that turn black with them. */
    val ends: Set<Int> = emptySet(),
) {
    /** What is kept in sight: an entry, and the one square of it that matters most. */
    val follows: Pair<Set<Int>, Int>? =
        if (cursor != null) entry to cursor else held.keys.minOrNull()?.let { held.keys to it }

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
            val hand = state.hand
            if (hand != null) return holding(puzzle, hand)
            val survey = state.autofill?.survey?.takeIf { fills && puzzle.hasItsPattern }
            return GridPicture(
                puzzle, place?.cursor, entry = squares(place?.entry), crossing = squares(place?.crossing),
                stuck = survey?.let { puzzle.stuck(it) }.orEmpty(), few = survey?.let { puzzle.few(it) }.orEmpty(),
                area = place?.area.orEmpty().toSet(), held = place?.rebus?.let { mapOf(place.cursor to it) }.orEmpty(),
            )
        }

        /** A theme entry over the grid: its letters, what they change, and the one that balances it. */
        private fun holding(puzzle: DeskPuzzle, hand: DeskHand): GridPicture {
            fun lay(squares: List<Int>, letters: String): Map<Int, String> {
                if (letters.length == squares.size) return squares.zip(letters.map { "$it" }).toMap()
                // A rebus takes fewer squares than it has letters, so it is laid as it stood.
                val there = puzzle.entries.firstOrNull { it.letters == letters }?.squares.orEmpty().map { puzzle.letters[it] }
                return squares.zip(there).toMap()
            }
            val (effect, leaving) = hand.effect to hand.effect.leaves.orEmpty().toSet()
            return GridPicture(
                puzzle, cursor = null, entry = emptySet(), crossing = emptySet(),
                stuck = puzzle.entries.filter { it.letters in leaving }.flatMap { it.squares }.toSet(), few = emptySet(),
                held = lay(hand.squares, hand.letters) + hand.pair?.let { lay(it.squares, it.letters) }.orEmpty(),
                clash = (effect.clears.orEmpty() + effect.squares.orEmpty().takeIf { !effect.can }.orEmpty()).toSet(), ends = effect.adds.orEmpty().toSet(),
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

/** Something that a maker would have to end before anything else: Back does. */
internal val DeskState.hasBegun: Boolean
    get() = hand != null || place?.run { area != null || selecting || tool == DeskPlace.Tool.BLACK_SQUARES || rebus != null || asking != null } == true

internal val DeskDirection.isAcross: Boolean get() = this == DeskDirection.ACROSS
