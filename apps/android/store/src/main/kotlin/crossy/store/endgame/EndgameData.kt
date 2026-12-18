// What the endgame's surface has to work with (design/post-game/ENDGAME.md section 3), from the two
// routes' answers, and which form that draws. Twin of apps/web src/endgame/wire.ts `endgameData` and
// Endgame.tsx's choice of form.

package crossy.store.endgame

import crossy.protocol.KeystrokesResponse
import crossy.protocol.PicksResponse
import crossy.protocol.RouteResult
import crossy.protocol.WirePick

sealed interface EndgameData {
    /** Either answer is still on its way. */
    data object Loading : EndgameData

    /** The play: the board, the log and the word detail. */
    data class Play(val keystrokes: KeystrokesResponse, val picks: kotlin.collections.List<WirePick>) : EndgameData

    /** The picks as a list on the finished board. No play and no word detail, because the
     *  keystrokes are not this person's to see, or did not arrive. */
    data class List(val picks: kotlin.collections.List<WirePick>) : EndgameData

    /** Neither route answered: the finished board at rest, no play control, no notice. */
    data object Rest : EndgameData
}

/**
 * The state the two answers add up to. It waits for both, so the bay never shows one form and then
 * another. The keystrokes decide whether there is a play; the picks only add rows to it, so a play
 * without picks still runs every word row, and nothing stands in for the missing sentences.
 */
fun endgameData(
    keystrokes: RouteResult<KeystrokesResponse>?,
    picks: RouteResult<kotlin.collections.List<WirePick>>?,
): EndgameData {
    if (keystrokes == null || picks == null) return EndgameData.Loading
    if (keystrokes is RouteResult.Ok) {
        return EndgameData.Play(keystrokes.data, (picks as? RouteResult.Ok)?.data ?: emptyList())
    }
    if (picks is RouteResult.Ok) return EndgameData.List(picks.data)
    return EndgameData.Rest
}

/** The picks route's answer with its titles set aside: the endgame's forms read the picks alone, and
 *  a room's titles never change which form it draws. */
fun RouteResult<PicksResponse>.picksOnly(): RouteResult<kotlin.collections.List<WirePick>> = when (this) {
    is RouteResult.Ok -> RouteResult.Ok(data.picks)
    RouteResult.Forbidden -> RouteResult.Forbidden
    RouteResult.Absent -> RouteResult.Absent
}

/** What the bay draws (ENDGAME-SURFACE.md sections 2 and 3). */
enum class EndgameForm {
    /** The board and the log, played on demand. */
    PLAY,

    /** Reduced motion with the keystrokes: the picks as a list with next and previous, each
     *  setting the board to its moment. A word opens from the board and does not sweep. */
    STEPPED_LIST,

    /** No keystrokes: the picks as a list on the finished board, which does not change. */
    LIST,

    /** Nothing to tell yet, or ever: the finished board at rest, no control, no notice. */
    REST,
    ;

    companion object {
        fun of(data: EndgameData, reducedMotion: Boolean): EndgameForm = when (data) {
            is EndgameData.Play -> if (reducedMotion) STEPPED_LIST else PLAY
            is EndgameData.List -> LIST
            EndgameData.Loading, EndgameData.Rest -> REST
        }
    }
}
