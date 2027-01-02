// What a finished room asks the server for, and what came (design/post-game/ENDGAME.md section 3): how it was solved,
// with its titles and what everyone was like, and who was right first in each square. All of it is asked once, as the room
// says that it is over, whether at a finish seen live or on opening a solved room, and put back where a welcome says
// that it is not (INV-3: its finish is still to come). Nothing here is drawn, and nothing of a finish waits here: what
// waits for an answer reads it.

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import crossy.protocol.ClientPuzzle
import crossy.protocol.RouteResult
import crossy.protocol.WirePersonality
import crossy.protocol.WireTitles
import crossy.store.endgame.EndgameData
import crossy.store.endgame.endgameData
import crossy.store.endgame.picksOnly
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

@Stable
internal class FinishAnswers(
    private val endgame: () -> EndgameHost,
    /** Null where nothing can say who was right first. */
    private val fetchAnalysis: () -> (suspend () -> RoomAnalysis?)?,
) {
    private val analysis = AnalysisModel()

    /** How it was solved. It waits for both of its answers, so that the page never shows one form and then another. */
    var data by mutableStateOf<EndgameData>(EndgameData.Loading)
        private set

    /** The titles came with the picks (section 5.9). None for a room stored before them. */
    var titles by mutableStateOf<WireTitles?>(null)
        private set

    /** And what everyone was like (PERSONALITIES.md), none from a server that predates them. */
    var people by mutableStateOf<List<WirePersonality>>(emptyList())
        private set

    /** Who was right first in each square, once that is known. */
    val owners: Map<Int, String>? get() = analysis.bundle?.owners

    /** That is not known, and may still come. */
    val areOwnersComing: Boolean get() = fetchAnalysis() != null && analysis.isComing

    /** How long the solve took, where the play log says. */
    val solveSeconds: Double? get() = (data as? EndgameData.Play)?.keystrokes?.durationSeconds

    private val logged by derivedStateOf { (data as? EndgameData.Play)?.keystrokes?.letters().orEmpty() }

    /** The finished board's letters: the [room]'s own, or the play log's for as long as the room has none, before its
     *  welcome. None at all while the board [waits]. */
    fun letters(room: Map<Int, String>?, waits: Boolean): Map<Int, String> = if (waits) emptyMap() else room ?: logged

    /** Who solved it, for the sealed time: whoever was right first once that is known, and before it as many as [wrote]. */
    fun company(wrote: Int?): String = solvedCompany(analysis.bundle, wrote)

    /** For as long as the room [isOver], or is not. */
    suspend fun ask(isOver: Boolean) {
        if (!isOver) {
            analysis.forget()
            data = EndgameData.Loading
            titles = null
            people = emptyList()
            return
        }
        coroutineScope {
            fetchAnalysis()?.let { fetch -> launch { analysis.load(fetch = fetch) } }
            val from = endgame()
            val keystrokes = async { from.keystrokes() }
            val picks = async { from.picks() }
            val answer = picks.await()
            data = endgameData(keystrokes.await(), answer.picksOnly())
            titles = (answer as? RouteResult.Ok)?.data?.titles
            people = (answer as? RouteResult.Ok)?.data?.personalities.orEmpty()
        }
    }
}

/** What is asked of the finish of [puzzle]'s room, for as long as the room is on the screen. */
@Composable
internal fun rememberFinishAnswers(puzzle: ClientPuzzle, endgame: EndgameHost, fetchAnalysis: (suspend () -> RoomAnalysis?)?, isOver: Boolean): FinishAnswers {
    val from by rememberUpdatedState(endgame)
    val fetch by rememberUpdatedState(fetchAnalysis)
    val answers = remember(puzzle) { FinishAnswers(endgame = { from }, fetchAnalysis = { fetch }) }
    LaunchedEffect(answers, isOver) { answers.ask(isOver) }
    return answers
}
