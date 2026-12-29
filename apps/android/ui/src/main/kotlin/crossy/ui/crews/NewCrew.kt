// A new crew before there is anything to keep. Pressing New crew opens its page with the reader alone at the
// table and sends nothing; the first thing worth keeping makes the crew: a name, its link, or a puzzle started
// with it (design/crews/ARCHITECTURE.md section 8). Those are on three pages, so what became of the crew is
// known here: going back to the page New crew opened finds the crew it turned into. The twin of
// apps/web/src/crews/newCrew.ts.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.Crew
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.MakeCrewRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async

private fun CrewsAnswer<CrewAndPuzzle>.onlyCrew(): CrewsAnswer<Crew> = when (this) {
    is CrewsAnswer.Got -> CrewsAnswer.Got(value.crew)
    is CrewsAnswer.Failed -> this
}

/** What the crew that is not made yet goes by, where a crew has its id. */
const val NEW_CREW: String = "new"

@Stable
internal class NewCrew(
    private val port: CrewsPort,
    /** Outlives the page that asked, so that a crew made for somebody who has gone back is still in their lists. */
    private val scope: CoroutineScope,
    private val onMade: () -> Unit,
) {
    private class Asked(val name: String?, val answer: Deferred<CrewsAnswer<Crew>>)

    private var asked: Asked? = null

    /** The crew that the new one became, or null while there is nothing to keep. */
    var crew by mutableStateOf<Crew?>(null)
        private set

    /** The next new crew is another: New crew was pressed, or the last one was left. */
    fun forget() {
        asked = null
        crew = null
    }

    /** Make the crew, once however many things ask for it, and call it [name]. */
    suspend fun keep(name: String?): CrewsAnswer<Crew> = scope.async { kept(name) }.await()

    private suspend fun kept(name: String?): CrewsAnswer<Crew> {
        val mine = asked ?: Asked(name, scope.async { port.makeCrew(MakeCrewRequest(name = name)).onlyCrew() }).also { asked = it }
        val made = mine.answer.await()
        if (made !is CrewsAnswer.Got) {
            if (asked === mine) asked = null
            return made
        }
        if (asked === mine && crew == null) crew = made.value
        // Made a moment before by something that had no name for it.
        val answer = if (name == null || name == mine.name) made else port.nameCrew(made.value.crewId, name)
        if (asked === mine && answer is CrewsAnswer.Got) crew = answer.value
        onMade()
        return answer
    }
}
