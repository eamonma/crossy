// The one quiet line somebody asked reads while the room is open (design/solve/ASKING.md A14): who asked and
// about what, for five seconds, with the way to the clue and the way back. It moves no cursor by itself. A call
// to the room is gone sooner, so an ask waits its turn behind one. Time arrives as data, as it does for the flare.

package crossy.ui.asks

import crossy.ui.FlareClock
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember

data class AskLine(val showing: Showing? = null, val waiting: Waiting? = null) {
    data class Showing(
        val clue: FlareClue,
        /** The latest first. */
        val people: List<RosterMember>,
        /** When its turn came, or when somebody else asked the same. */
        val since: Double,
        val went: Went? = null,
    ) {
        data class Went(val from: GridSelection, val at: Double)
    }

    data class Waiting(val clue: FlareClue, val people: List<RosterMember>, val since: Double)

    sealed interface Action {
        /** To the clue's first empty square. */
        data class Go(val to: GridSelection) : Action
        data class Back(val to: GridSelection) : Action

        /** The reader is on the clue already. */
        data object None : Action
    }

    /** Somebody asked. [isFree] says that the line is nobody else's and the board is on the screen. */
    fun arrived(clue: FlareClue, by: RosterMember, isFree: Boolean, now: Double): AskLine {
        val before = showing?.takeIf { it.clue == clue }?.people.orEmpty() + waiting?.takeIf { it.clue == clue }?.people.orEmpty()
        val people = (listOf(by) + before).distinctBy { it.userId }
        return copy(waiting = Waiting(clue, people, now)).turned(isFree, now)
    }

    /** The one that waits comes on once the line is free, and gives way to a call that comes under it. */
    fun turned(isFree: Boolean, now: Double): AskLine {
        if (!isFree) {
            val cut = showing ?: return this
            val again = waiting ?: if (cut.went == null) Waiting(cut.clue, cut.people, now) else null
            return AskLine(showing = null, waiting = again)
        }
        val next = waiting ?: return this
        if (now - next.since >= PATIENCE_SECONDS) return copy(waiting = null)
        return AskLine(Showing(next.clue, next.people, since = now))
    }

    fun dismissed(): AskLine = copy(showing = null)

    fun action(selection: GridSelection, filled: Set<Int>, now: Double): Action {
        val showing = showing ?: return Action.None
        showing.went?.let { return if (now < it.at + FlareClock.BACK_SECONDS) Action.Back(it.from) else Action.None }
        val isThere = selection.isAcross == showing.clue.isAcross && selection.cell in showing.clue.cells
        return if (isThere) Action.None else Action.Go(showing.clue.entrance(filled))
    }

    /** Where the cursor goes, as if the reader had put it there. */
    fun pressed(selection: GridSelection, filled: Set<Int>, now: Double): Pair<AskLine, GridSelection>? =
        when (val action = action(selection, filled, now)) {
            is Action.Go -> copy(showing = showing?.copy(went = Showing.Went(selection, now))) to action.to
            is Action.Back -> dismissed() to action.to
            Action.None -> null
        }

    /** When the line goes by itself. */
    val ends: Double?
        get() = showing?.let { maxOf(it.since + HOLD_SECONDS, it.went?.let { went -> went.at + FlareClock.BACK_SECONDS } ?: 0.0) }

    fun expired(now: Double): AskLine = if (ends?.let { now >= it } == true) dismissed() else this

    companion object {
        const val HOLD_SECONDS = 5.0

        /** How long one waits for its turn. After that the mark is there to be found and nothing more is said. */
        const val PATIENCE_SECONDS = 20.0
    }
}
