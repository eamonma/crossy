// The one quiet line somebody asked reads while the room is open (design/solve/ASKING.md A14, A25): who asked and
// about what, with the way to the clue and the way back. It stays until its reader does something about it: whole for
// five seconds of being seen and until they touch the room, then small, then gone with the ask or once they have been
// to the clue. It moves no cursor by itself. A call to the room goes first, and the line is back as it was. Time
// arrives as data, as it does for the flare.

package crossy.ui.asks

import crossy.protocol.ClueName
import crossy.ui.FlareClock
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember

data class AskLine(
    /** The clues asked about while the room was open, the latest first. */
    private val clues: List<Showing> = emptyList(),
    private val state: State = State(),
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

    data class State(
        val isWhole: Boolean = false,
        /** Opened from the small one, so that the next key makes it small at once. */
        val isReopened: Boolean = false,
        /** Seen before [since]. */
        val seconds: Double = 0.0,
        val since: Double? = null,
    )

    sealed interface Action {
        /** To the clue's first empty square. */
        data class Go(val to: GridSelection) : Action
        data class Back(val to: GridSelection) : Action

        /** The reader is on the clue already. */
        data object None : Action
    }

    /** What a dismissal took, for its Undo. */
    class Gone internal constructor(internal val showing: Showing, internal val place: Int, internal val state: State, internal val next: FlareClue?)

    val showing: Showing? get() = clues.firstOrNull()
    val isWhole: Boolean get() = state.isWhole

    /** The clues behind the one that shows. */
    val more: Int get() = maxOf(0, clues.size - 1)

    // MARK: Coming, and being seen

    /** Somebody asked: a whole line of its own, with five seconds of its own. */
    fun arrived(clue: FlareClue, by: RosterMember, now: Double): AskLine {
        val people = (listOf(by) + clues.firstOrNull { it.clue == clue }?.people.orEmpty()).distinctBy { it.userId }
        return copy(
            clues = listOf(Showing(clue, people)) + clues.filter { it.clue != clue && it.went == null },
            state = State(isWhole = true, since = now.takeIf { isSeen }),
        )
    }

    /** Whether it can be seen. A call has its place first, and it is back as it was. */
    fun seen(isSeen: Boolean, now: Double): AskLine = when {
        isSeen == this.isSeen -> this
        isSeen -> copy(isSeen = true, state = state.copy(since = now))
        else -> copy(isSeen = false, state = state.copy(seconds = state.seconds + (state.since?.let { now - it } ?: 0.0), since = null))
            .let { if (showing?.went != null) it.withoutFirst() else it }
    }

    // MARK: What the reader does

    /** A key, or a press on the board. [on] is the clue they are on. */
    fun acted(on: ClueName?, now: Double): AskLine {
        val showing = showing?.takeIf { isSeen } ?: return this
        if (showing.went != null) return withoutFirst()
        val seen = state.seconds + (state.since?.let { now - it } ?: 0.0)
        if (!isWhole || !(state.isReopened || seen >= WHOLE_SECONDS)) return this
        // The mark is where the clue is, and a small one would say it twice.
        return copy(clues = clues.filter { it.clue.named != on }, state = State())
    }

    /** The small one was pressed. It moves no cursor. */
    fun opened(): AskLine = if (showing == null) this else copy(state = state.copy(isWhole = true, isReopened = true))

    /** The clue the cursor has come to, by the line or by themselves. */
    fun stoodOn(clue: ClueName?): AskLine = left(clues.filterNot { (it.clue.named == clue) == (it.went == null) })

    /** The marks that stand: a line goes with its ask, and says whoever still asks. */
    fun kept(marks: Map<ClueName, AskMark>): AskLine = left(clues.mapNotNull { one -> marks[one.clue.named]?.let { one.copy(people = it.people) } })

    /** Without a clue, and what there was of it to bring back. */
    fun dismissed(clue: ClueName): Pair<AskLine, Gone?> {
        val place = clues.indexOfFirst { it.clue.named == clue }
        if (place < 0) return this to null
        val rest = clues - clues[place]
        return copy(clues = rest, state = if (place == 0) State() else state) to Gone(clues[place], place, state, rest.firstOrNull()?.clue)
    }

    /** Undo: as it was, unless another ask has come since, which goes first. */
    fun restored(gone: Gone?): AskLine {
        if (gone == null || clues.any { it.clue == gone.showing.clue }) return this
        if (gone.place == 0 && showing?.clue == gone.next) {
            return copy(clues = listOf(gone.showing) + clues, state = if (isSeen) gone.state else gone.state.copy(since = null))
        }
        val at = minOf(maxOf(1, gone.place), clues.size)
        return copy(clues = clues.take(at) + gone.showing + clues.drop(at))
    }

    /** The game is over. */
    fun cleared(): AskLine = AskLine(isSeen = isSeen)

    private fun withoutFirst() = copy(clues = clues.drop(1), state = State())
    private fun left(rest: List<Showing>) = copy(clues = rest, state = if (rest.firstOrNull()?.clue == showing?.clue) state else State())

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

    companion object {
        /** How long it stays whole whatever is typed, counted only while it can be seen. */
        const val WHOLE_SECONDS = 5.0
    }
}
