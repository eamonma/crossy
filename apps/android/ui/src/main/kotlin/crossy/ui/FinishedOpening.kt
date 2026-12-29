// A finished game opens finished. What its board waits for, and what a room nobody has spoken for shows. The twin
// of iOS FinishedOpening.
//
// The answers come in any order: whether the game is over (the first answer), everyone's names and colours (the
// first answer too, or from an older server the welcome), who typed what (the play log) and who was right first
// (the analysis). The board stands from the first and holds its letters back until it can draw them in the colours
// of whoever placed them, so they are never seen in plain ink first and never change colour. A room this phone saw
// being solved holds nothing back: its letters are on the board already.

package crossy.ui

import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.store.SyncState
import crossy.store.endgame.EndgameData

internal data class FinishedOpening(
    val status: RoomStatus,
    val sync: SyncState,
    /** This phone has seen the room being solved (CelebrationGate). */
    val sawSolve: Boolean,
    /** The first answer did not say whether the game is over. */
    val endingUnsaid: Boolean,
    val data: EndgameData,
    /** The analysis can still answer: it is wired, and has not come or given up. */
    val analysisIsComing: Boolean,
    /** Everybody's name and colour came before the welcome ([saysWho]). */
    val firstAnswerSaidWho: Boolean,
) {
    /** The welcome has come: who is who, who is here, the letters and the time. */
    private val isWelcomed: Boolean get() = sync != SyncState.CONNECTING

    /** What the endgame may draw with. The play brings its own letters, so who is who is all it waits for. */
    val drawn: EndgameData
        get() = if (isWelcomed || (firstAnswerSaidWho && data is EndgameData.Play)) data else EndgameData.Loading

    /** The finished board is up and its letters are not. */
    val boardWaits: Boolean
        get() = when {
            status != RoomStatus.COMPLETED || sawSolve -> false
            drawn is EndgameData.Loading -> true
            drawn is EndgameData.Play -> false
            // Without the keystrokes the colours are the analysis's.
            else -> analysisIsComing
        }

    /** The board and nothing of a solve: no clue, no keys, no cursor. */
    val isBare: Boolean get() = !isWelcomed && endingUnsaid || boardWaits

    companion object {
        /** Everyone in the room has a name and a colour, and this phone knows which of them is its own. */
        fun saysWho(people: List<Participant>, me: String?): Boolean =
            people.any { it.userId == me } && people.all { it.displayName.isNotEmpty() && it.color.isNotEmpty() }
    }
}

/** The finished board's letters as the play log leaves them, for before the welcome brings its own. */
internal fun KeystrokesResponse.letters(): Map<Int, String> {
    val board = HashMap<Int, String>()
    for (e in events) e.value?.let { board[e.cell] = it } ?: board.remove(e.cell)
    return board
}
