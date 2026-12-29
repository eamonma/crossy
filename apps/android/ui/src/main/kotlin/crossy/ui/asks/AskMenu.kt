// The menu of one clue (design/solve/ASKING.md A1, A3), as data: its heading, and the parts that have somebody in
// them. AskMenuView draws it.

package crossy.ui.asks

import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember

data class AskMenu(
    val clue: FlareClue,
    val people: AskPeople,
    /** The call button's own rest (A7): Show everyone here is seen at rest while it lasts. */
    val isResting: Boolean,
    /** The held square, or null where the menu was asked for by name (A5). */
    val cell: Int? = null,
) {
    /** Where the cursor goes as the menu opens: the held square, in the clue's own direction. By name it stays. */
    val selection: GridSelection? get() = cell?.let { GridSelection(it, clue.isAcross) }

    sealed interface Choice {
        /** `asking.menu.everyone`. */
        data object Everyone : Choice
        data class Person(val person: RosterMember) : Choice
    }

    companion object {
        /** Null with nobody to ask. */
        fun of(clue: FlareClue, people: AskPeople, isResting: Boolean, cell: Int? = null): AskMenu? =
            if (people.isEmpty) null else AskMenu(clue, people, isResting, cell)
    }
}
