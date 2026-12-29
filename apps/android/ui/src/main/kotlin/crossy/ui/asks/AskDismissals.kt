// Being done with a clue somebody asked about (design/solve/ASKING.md A26), for the whole app: what the reader has
// dismissed in each room, and the one message that says so with Undo beside it. A room and home both dismiss through
// this and hold what they show to it, so a clue is gone from everywhere at once and back everywhere at once.
//
// The message is the app's and not a page's. Where it stands is AskUndoBar's, and when it is over before its time is
// [send]'s callers'. What becomes of a dismissal the server did not hear of is [unheard]'s alone.

package crossy.ui.asks

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.WireTime
import crossy.ui.copy.Copy
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Stable
class AskDismissals(
    /** The message's own clock runs here. */
    private val scope: CoroutineScope,
    /** Where the server is told from. It outlives the page, which may be closing. */
    private val farewells: CoroutineScope = scope,
    /** How long Undo stands for whoever is reading now. */
    private val undoFor: () -> Long = { UNDO_MS },
    /** `POST /games/{id}/asks/dismissed`. Whether it arrived. */
    private val tell: suspend (gameId: String, clue: ClueName, askedAt: String) -> Boolean,
) {
    /** What was dismissed last, while it can be undone. */
    class Standing internal constructor(
        internal val gameId: String, internal val clues: Map<ClueName, String>, internal val before: Map<ClueName, String>, internal val onUndo: () -> Unit,
    ) {
        val line: String
            get() = clues.keys.singleOrNull()?.let { Copy.asking.dismiss.done(label = AskWords.label(it)) } ?: Copy.asking.dismiss.doneMany(count = clues.size)
    }

    var standing by mutableStateOf<Standing?>(null)
        private set

    /** How far down a room its bar ends, and so where the message stands. The room says. */
    var under by mutableStateOf(52.dp)
        internal set

    /** A window over the app draws the message. */
    internal var isInWindow by mutableStateOf(false)

    /** The clues the reader is done with in each room, with the latest ask of each. A read has them until the server
     *  does. */
    private var done by mutableStateOf<Map<String, Map<ClueName, String>>>(emptyMap())
    private var clock: Job? = null

    fun isDone(ask: ClueAsk, gameId: String): Boolean = done[gameId]?.get(ask.clue)?.let(ask::isDismissed) == true

    /** Done with these, which are all that wait about their clues. The one before can be undone no longer. */
    fun dismiss(asks: List<ClueAsk>, gameId: String, onUndo: () -> Unit = {}) {
        send()
        val clues = asks.groupBy { it.clue }.mapValues { (_, of) -> of.maxBy { WireTime.milliseconds(it.askedAt) ?: 0 }.askedAt }
        if (clues.isEmpty()) return
        val before = done[gameId].orEmpty()
        done = done + (gameId to before + clues)
        standing = Standing(gameId, clues, before, onUndo)
        time()
    }

    /** Everything as it was. */
    fun undo() {
        val undone = standing ?: return
        over()
        done = done + (undone.gameId to undone.before)
        undone.onUndo()
    }

    /** A finger or the focus is on the message, or has gone from it. It has its whole time again after. */
    fun hold(isHeld: Boolean) {
        clock?.cancel()
        if (!isHeld && standing != null) time()
    }

    /** Nothing is left to undo: the time is up, the message was put away, its page was left, or the app went out of
     *  sight and may not be back. */
    fun send() {
        val sent = standing ?: return
        over()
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
        over()
        done = emptyMap()
    }

    private fun over() {
        clock?.cancel()
        standing = null
    }

    private fun time() {
        clock?.cancel()
        clock = scope.launch {
            delay(undoFor())
            send()
        }
    }

    companion object {
        const val UNDO_MS = 8_000L
    }
}
