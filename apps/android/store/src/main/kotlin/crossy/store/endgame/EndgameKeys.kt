// A hardware keyboard on the play (design/post-game/ENDGAME-SURFACE.md section 2.4). Pure: a key and
// whether a word is open in, a command out. Twin of the shortcuts in apps/ios
// Sources/CrossyUI/EndgamePaper.swift. Android's word detail has its own controls, so while a word is
// open only Escape acts, closing it.

package crossy.store.endgame

enum class EndgameKey { SPACE, RIGHT, LEFT, DOWN, UP, J, K, ENTER, ESCAPE }

sealed interface KeyCommand {
    /** Play, or pause. */
    data object Toggle : KeyCommand

    /** Step between picks, landing at once. */
    data class Step(val direction: Int) : KeyCommand

    /** Move one row, landing at once. */
    data class Move(val direction: Int) : KeyCommand

    /** Open the word under the line ([wordUnderLine]). */
    data object OpenUnderLine : KeyCommand

    /** Close the open word. */
    data object Close : KeyCommand
}

fun keyCommand(key: EndgameKey, wordOpen: Boolean): KeyCommand? {
    if (wordOpen) return if (key == EndgameKey.ESCAPE) KeyCommand.Close else null
    return when (key) {
        EndgameKey.SPACE -> KeyCommand.Toggle
        EndgameKey.RIGHT -> KeyCommand.Step(1)
        EndgameKey.LEFT -> KeyCommand.Step(-1)
        EndgameKey.DOWN, EndgameKey.J -> KeyCommand.Move(1)
        EndgameKey.UP, EndgameKey.K -> KeyCommand.Move(-1)
        EndgameKey.ENTER -> KeyCommand.OpenUnderLine
        EndgameKey.ESCAPE -> null
    }
}

/** What Enter opens: the first word of the word row under the line, or the first clue the pick under
 *  the line names that is an openable word. Nothing on the end row. */
fun wordUnderLine(rows: List<LogRow>, row: Int, openable: List<RowWord>): RowWord? = when (val r = rows.getOrNull(row)) {
    is LogRow.Word -> r.words.firstOrNull()?.let { first -> openable.firstOrNull { wordKey(it.clue) == wordKey(first.clue) } }
    is LogRow.Pick -> r.pick.clues.firstOrNull()?.let { clue -> openable.firstOrNull { wordKey(it.clue) == wordKey(clue) } }
    else -> null
}
