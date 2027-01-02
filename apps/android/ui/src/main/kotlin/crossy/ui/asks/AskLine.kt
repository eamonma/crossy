// The one quiet line somebody asked reads while the room is open (design/solve/ASKING.md A14, A25): who asked and
// about what, with the way to the clue and the way back. It stays until its reader does something about it: whole until
// they touch the room (A27), then small, then gone with the ask or once they have been to the clue. It moves no cursor
// by itself. A call to the room goes first, and the line is back as it was. Time arrives as data, as it does for the
// flare.

package crossy.ui.asks

import crossy.protocol.ClueName
import crossy.ui.FlareClock
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember

data class AskLine(
    /** The clues asked about while the room was open, the latest first. */
    private val clues: List<Showing> = emptyList(),
    /** Until the reader goes on with the puzzle. */
    val isWhole: Boolean = false,
    /** The board is on the screen and the place is nobody else's. */
    val isSeen: Boolean = false,
) {
    data class Showing(
        val clue: FlareClue,
        /** The latest first. */
        val people: List<RosterMember>,
        val went: Went? = null,
    ) {
        data class Went(val from: GridSelection, val at: Double)
    }

    sealed interface Action {
        /** To the clue's first empty square. */
        data class Go(val to: GridSelection) : Action
        data class Back(val to: GridSelection) : Action

        /** The reader is on the clue already. */
        data object None : Action
    }

    /** What a dismissal took, for its Undo. */
    class Gone internal constructor(internal val showing: Showing, internal val place: Int, internal val isWhole: Boolean, internal val next: FlareClue?)

    val showing: Showing? get() = clues.firstOrNull()

    /** The clues behind the one that shows. */
    val more: Int get() = maxOf(0, clues.size - 1)

    // MARK: Coming, and being seen

    /** Somebody asked: a whole line of its own. */
    fun arrived(clue: FlareClue, by: RosterMember): AskLine {
        val people = (listOf(by) + clues.firstOrNull { it.clue == clue }?.people.orEmpty()).distinctBy { it.userId }
        return copy(clues = listOf(Showing(clue, people)) + clues.filter { it.clue != clue && it.went == null }, isWhole = true)
    }

    /** Whether it can be seen. A call has its place first, and it is back as it was. */
    fun seen(isSeen: Boolean): AskLine = if (!isSeen && showing?.went != null) withoutFirst().copy(isSeen = false) else copy(isSeen = isSeen)

    // MARK: What the reader does

    /** A key, or a press on the board: the clue comes first (A27). [on] is the clue they are on. */
    fun acted(on: ClueName?): AskLine = when {
        showing?.went != null -> withoutFirst()
        !isWhole -> this
        // The mark is where the clue is, and a small one would say it twice.
        else -> copy(clues = clues.filter { it.clue.named != on }, isWhole = false)
    }

    /** The small one was pressed. It moves no cursor. */
    fun opened(): AskLine = copy(isWhole = showing != null)

    /** The clue the cursor has come to, by the line or by themselves. */
    fun stoodOn(clue: ClueName?): AskLine = left(clues.filterNot { (it.clue.named == clue) == (it.went == null) })

    /** The marks that stand: a line goes with its ask, and says whoever still asks. */
    fun kept(marks: Map<ClueName, AskMark>): AskLine = left(clues.mapNotNull { one -> marks[one.clue.named]?.let { one.copy(people = it.people) } })

    /** Without a clue, and what there was of it to bring back. */
    fun dismissed(clue: ClueName): Pair<AskLine, Gone?> {
        val place = clues.indexOfFirst { it.clue.named == clue }
        if (place < 0) return this to null
        val rest = clues - clues[place]
        return copy(clues = rest, isWhole = isWhole && place > 0) to Gone(clues[place], place, isWhole, rest.firstOrNull()?.clue)
    }

    /** Undo: as it was, unless another ask has come since, which goes first. */
    fun restored(gone: Gone?): AskLine {
        if (gone == null || clues.any { it.clue == gone.showing.clue }) return this
        if (gone.place == 0 && showing?.clue == gone.next) return copy(clues = listOf(gone.showing) + clues, isWhole = gone.isWhole)
        val at = minOf(maxOf(1, gone.place), clues.size)
        return copy(clues = clues.take(at) + gone.showing + clues.drop(at))
    }

    /** The game is over. */
    fun cleared(): AskLine = AskLine(isSeen = isSeen)

    private fun withoutFirst() = copy(clues = clues.drop(1), isWhole = false)
    private fun left(rest: List<Showing>) = copy(clues = rest, isWhole = isWhole && rest.firstOrNull()?.clue == showing?.clue)

    // MARK: Go, and back

    fun action(selection: GridSelection, filled: Set<Int>, now: Double): Action {
        val showing = showing ?: return Action.None
        showing.went?.let { return if (now < it.at + FlareClock.BACK_SECONDS) Action.Back(it.from) else Action.None }
        val isThere = selection.isAcross == showing.clue.isAcross && selection.cell in showing.clue.cells
        return if (isThere) Action.None else Action.Go(showing.clue.entrance(filled))
    }

    /** Where the cursor goes, as if the reader had put it there. */
    fun pressed(selection: GridSelection, filled: Set<Int>, now: Double): Pair<AskLine, GridSelection>? =
        when (val action = action(selection, filled, now)) {
            is Action.Go -> copy(clues = listOf(clues.first().copy(went = Showing.Went(selection, now))) + clues.drop(1)) to action.to
            is Action.Back -> withoutFirst() to action.to
            Action.None -> null
        }

    // MARK: The clock

    /** When the way back goes. Nothing else of the line is over because time ran out. */
    val ends: Double? get() = showing?.went?.let { it.at + FlareClock.BACK_SECONDS }

    fun expired(now: Double): AskLine = if (ends?.let { now >= it } == true) withoutFirst() else this
}
