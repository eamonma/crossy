// Being done with a clue somebody asked about (design/solve/ASKING.md A26), for the whole app: what the reader has
// dismissed in each room. A room and home both dismiss through this and hold what they show to it, so a clue is gone
// from everywhere at once and back everywhere at once. What was pressed says so with Undo (inplace/Places.kt), and the
// server hears once that has gone. What becomes of a dismissal the server did not hear of is [unheard]'s alone.

package crossy.ui.asks

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.WireTime
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

@Stable
class AskDismissals(
    scope: CoroutineScope,
    /** Where the server is told from. It outlives the page, which may be closing. */
    private val farewells: CoroutineScope = scope,
    /** Where what was dismissed is said. */
    val places: Places = Places(scope),
    /** `POST /games/{id}/asks/dismissed`. Whether it arrived. */
    private val tell: suspend (gameId: String, clue: ClueName, askedAt: String) -> Boolean,
) {
    /** What was dismissed by one press, while it can be undone. */
    private class Held(val gameId: String, val clues: Map<ClueName, String>, val before: Map<ClueName, String>)

    private val held = HashMap<Place, Held>()

    /** The clues the reader is done with in each room, with the latest ask of each. A read has them until the server
     *  does. */
    private var done by mutableStateOf<Map<String, Map<ClueName, String>>>(emptyMap())

    fun isDone(ask: ClueAsk, gameId: String): Boolean = done[gameId]?.get(ask.clue)?.let(ask::isDismissed) == true

    /** Done with these, which are all that wait about their clues, by a press at [place]. The one before there can be
     *  undone no longer. */
    fun dismiss(asks: List<ClueAsk>, gameId: String, place: Place, leavesRoom: Boolean = false, onUndo: () -> Unit = {}) {
        val clues = asks.groupBy { it.clue }.mapValues { (_, of) -> of.maxBy { WireTime.milliseconds(it.askedAt) ?: 0 }.askedAt }
        if (clues.isEmpty()) return
        places.finish(place)
        val before = done[gameId].orEmpty()
        done = done + (gameId to before + clues)
        val mine = Held(gameId, clues, before.filterKeys { it in clues })
        held[place] = mine
        val one = clues.keys.singleOrNull()
        places.post(
            one?.let { Copy.asking.dismiss.done(label = AskWords.label(it)) } ?: Copy.asking.dismiss.doneMany(count = clues.size),
            place, leavesRoom = leavesRoom, standsAside = true, clue = one, gone = { if (held[place] === mine) commit(place) },
        ) {
            if (held[place] !== mine) return@post
            held -= place
            // Everything as it was. Another press may have dismissed something else of the room since.
            done = done + (gameId to done[gameId].orEmpty() - clues.keys + mine.before)
            onUndo()
        }
    }

    /** Nothing is left to undo: the app went out of sight and may not be back, or the puzzle is over. */
    fun send(gameId: String? = null) {
        for ((place, one) in held.toMap()) if (gameId == null || one.gameId == gameId) places.finish(place)
    }

    private fun commit(place: Place) {
        val sent = held.remove(place) ?: return
        for ((clue, askedAt) in sent.clues) {
            // Undispatched: it is out before the app can be stopped.
            farewells.launch(start = CoroutineStart.UNDISPATCHED) { if (!tell(sent.gameId, clue, askedAt)) unheard(sent.gameId, clue, askedAt) }
        }
    }

    /** The server did not hear. The ask is simply still there, and nothing says that anything failed (A26). */
    private fun unheard(gameId: String, clue: ClueName, askedAt: String) {
        val clues = done[gameId].orEmpty()
        if (clues[clue] == askedAt) done = done + (gameId to clues - clue)
    }

    /** Somebody else is reading. */
    fun forget() {
        val before = held.keys.toList()
        held.clear()
        done = emptyMap()
        for (place in before) places.withdraw(place)
    }
}
