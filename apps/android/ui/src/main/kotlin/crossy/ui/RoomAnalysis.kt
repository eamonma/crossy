// Who solved each square first, as the render layer reads it (the RosterMember pattern, AAD-2: :ui names
// its own plain types and the protocol twins stay in their ring). The composition root fetches
// GET /games/{id}/analysis through :api and maps its AnalysisView into this before the room sees it.
//
// The read is first-correct truth (design/post-game/ANALYSIS.md, engine solveTrace): who solved each cell
// FIRST, distinct from the live event log's last-writer `by`. It colours the finished board, and the board
// of somebody who joined later, and it counts who solved the puzzle. It carries userIds and cells only,
// never a letter (INV-6): this type has nowhere to hold a solution value by construction.

package crossy.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay

/** Who first got each square of one completed game right: a cell index to a userId. */
data class RoomAnalysis(val owners: Map<Int, String>) {
    /** Distinct solvers who own at least one square, the count solvedCompany reads once it has come. */
    val solverCount: Int get() = owners.values.toSet().size
}

/** The one read of a completed room, off an injected suspend closure (the composition root closes over the
 *  REST client and game id, keeping :ui out of the REST ring). A completion can be observed over the socket
 *  a beat before the session has flushed completed_at to Postgres, so the endpoint 404s for a short window
 *  right after a live finish; the load tries a few times before it gives up (the web client's
 *  completion-race guard). */
class AnalysisModel {
    /** What the server answered, or null until it has. */
    var bundle: RoomAnalysis? by mutableStateOf(null)
        private set

    private var asked by mutableStateOf(false)

    /** It has given up. */
    private var gone by mutableStateOf(false)

    /** Nothing has been answered and something still may be. */
    val isComing: Boolean get() = bundle == null && !gone

    /** Ask once for this room: a second call while the first runs, or after it has ended, does nothing.
     *  `fetch` returns null on any failure (a 404, transport weather, a decode fault). Suspends on the
     *  caller's scope (the room's), so leaving the room cancels it. */
    suspend fun load(
        tries: Int = 3,
        delayMillis: Long = 700,
        fetch: suspend () -> RoomAnalysis?,
    ) {
        if (asked) return
        asked = true
        repeat(maxOf(1, tries)) { attempt ->
            fetch()?.let {
                bundle = it
                return
            }
            if (attempt < tries - 1) delay(delayMillis)
        }
        gone = true
    }

    /** The room is not over after all, so what was asked of its finish was asked too soon. */
    fun forget() {
        bundle = null
        asked = false
        gone = false
    }
}
