// When somebody solving is told that the board is full and wrong (PROTOCOL.md section 6), as
// vectors/full-board/says.json pins it. Pure: it is given the room as it reads now, each time something happens. The twin
// of iOS FullBoard.

package crossy.ui.fullboard

import crossy.protocol.GameStatus
import crossy.store.RenderModel

internal data class FullBoardReading(
    val status: GameStatus,
    /** Every square has a letter, with what this person has typed on top. */
    val isFull: Boolean,
    /** Whether the last letter left the board full and wrong. Null: none has come since a snapshot. */
    val lastLetter: Boolean?,
    /** Something this person typed has not been taken by the room yet. */
    val isWaiting: Boolean,
    val hasVote: Boolean,
    /** Squares that a check found wrong are marked. */
    val hasMarks: Boolean,
) {
    companion object {
        fun of(room: RenderModel, squares: Int) = FullBoardReading(
            status = room.status,
            // A square this person has just cleared is empty before the room says so.
            isFull = room.filledCount == squares && room.overlay.all { room.renderValue(it.cell) != null },
            lastLetter = room.lastLetterFullButWrong, isWaiting = room.overlay.isNotEmpty(),
            hasVote = room.checkVote != null, hasMarks = room.checkedWrong.isNotEmpty(),
        )
    }
}

internal enum class FullBoard {
    QUIET, SAYS,

    /** It has been said of this full board, or has no need to be. */
    OVER;

    fun reading(now: FullBoardReading): FullBoard = when {
        now.status != GameStatus.ONGOING || !now.isFull -> QUIET
        now.hasVote || now.hasMarks || this == OVER -> OVER
        // A full board that the game goes on with is wrong, unless a letter since has not said so.
        now.lastLetter == false -> if (this == SAYS) OVER else QUIET
        this == QUIET && now.isWaiting -> QUIET
        else -> SAYS
    }
}
