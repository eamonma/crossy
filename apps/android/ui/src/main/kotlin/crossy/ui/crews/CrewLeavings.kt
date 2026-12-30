// Leaving a crew. The crew is gone from every list at once, and the server hears of it only once the time to
// undo it has passed, so that Undo brings back everything: the place, the colour, how long somebody has been
// in the crew, and a crew of one. When the app may not be there to say so later (it goes behind another, or
// the reader signs out) or the reader is about to be in another crew, the server hears of it at once
// (design/crews/ARCHITECTURE.md section 8). The twin of apps/web/src/crews/leaving.ts.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.CrewToken
import crossy.protocol.MakeCrewRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch

/** A crew the reader has just left, while that can be undone. [token]: its link's, which is Undo to whoever
 *  opens it. */
data class CrewLeft(val crewId: String, val called: String, val token: String?)

@Stable
internal class CrewLeavings(
    private val scope: CoroutineScope,
    /** Outlives the screens: a leaving still has to reach the server while they are taken down. */
    private val farewells: CoroutineScope,
    private val undoFor: () -> Long,
    private val tell: suspend (crewId: String) -> CrewsAnswer<Unit>,
    /** The server has answered, for a crew that is still left. */
    private val onTold: (CrewLeft, isGone: Boolean) -> Unit,
    /** Leaving this crew cannot be undone any more, or was undone. */
    private val onOver: (crewId: String) -> Unit = {},
    /** [hidden] is another set of crews. */
    private val onHidden: () -> Unit,
) {
    private class Entry(val left: CrewLeft) {
        var clock: Job? = null
        var isHeld = false

        /** Done once the server has answered. Null until it is told. */
        var told: Job? = null

        /** The server knows. The crew stays hidden until a list read since then says who is in what. */
        var isGone = false
    }

    private val entries = LinkedHashMap<String, Entry>()

    /** The crews no list shows. */
    var hidden by mutableStateOf<Set<String>>(emptySet())
        private set

    /** The ones that can still be undone, in the order they were left. */
    var lines by mutableStateOf<List<CrewLeft>>(emptyList())
        private set

    fun leave(left: CrewLeft) {
        if (entries[left.crewId]?.isGone == false) return
        val entry = Entry(left)
        entries[left.crewId] = entry
        wait(entry)
        changed()
    }

    /** The reader is still in this crew, if the server has not been told otherwise. Says whether so. */
    fun undo(crewId: String): Boolean {
        val entry = entries[crewId] ?: return false
        if (entry.told != null && !entry.isGone) return false
        entry.clock?.cancel()
        entries -= crewId
        changed()
        return entry.told == null
    }

    fun undoBy(token: CrewToken) {
        for (entry in entries.values.toList()) if (entry.left.token == token.value) undo(entry.left.crewId)
    }

    /** A finger or the keyboard came onto what says so, or went. */
    fun hold(crewId: String, isHeld: Boolean) {
        val entry = entries[crewId]?.takeIf { it.told == null && it.isHeld != isHeld } ?: return
        entry.isHeld = isHeld
        entry.clock?.cancel()
        if (!isHeld) wait(entry)
    }

    fun send(crewId: String) {
        entries[crewId]?.let(::send)
    }

    /** Tell the server of every crew that was left. The requests are on their way when this returns. */
    fun sendAll(): List<Job> = entries.values.toList().map(::send)

    /** The same, back once the server has answered for each. */
    suspend fun sendNow() = sendAll().joinAll()

    /** Back once nothing is on its way to the server, whichever start of the app sent it. */
    suspend fun settled() = farewells.coroutineContext.job.children.toList().joinAll()

    /** What the server knows by now, to be asked before a list is read. */
    fun gone(): Set<String> = entries.values.filter { it.isGone }.map { it.left.crewId }.toSet()

    /** A list was read that the server wrote after it knew of these: it is right about them. */
    fun readSince(gone: Set<String>) {
        if (entries.values.removeAll { it.isGone && it.left.crewId in gone }) changed()
    }

    /** Whoever left them is no longer who is reading. */
    fun forget() {
        for (entry in entries.values) entry.clock?.cancel()
        entries.clear()
        changed()
    }

    private fun wait(entry: Entry) {
        entry.clock = scope.launch {
            delay(undoFor())
            send(entry)
        }
    }

    private fun send(entry: Entry): Job {
        entry.told?.let { return it }
        // Undispatched: the request has whoever is signed in, and is out before the app can be stopped.
        val told = farewells.launch(start = CoroutineStart.UNDISPATCHED) {
            val answer = tell(entry.left.crewId)
            if (entries[entry.left.crewId] !== entry) return@launch
            if (answer is CrewsAnswer.Got) entry.isGone = true else entries -= entry.left.crewId
            changed()
            onTold(entry.left, entry.isGone)
        }
        entry.told = told
        changed()
        entry.clock?.cancel()
        return told
    }

    private fun changed() {
        val waiting = entries.values.filter { it.told == null && !it.isGone }.map { it.left }
        val over = lines.filter { it !in waiting }
        lines = waiting
        for (left in over) onOver(left.crewId)
        val next = entries.keys.toSet()
        if (next == hidden) return
        hidden = next
        onHidden()
    }
}

/** Being in too many crews is judged by the server, and it has to know of the ones just left. */
internal class LeavingFirst(private val port: CrewsPort, private val leavings: CrewLeavings) : CrewsPort by port {
    override suspend fun makeCrew(body: MakeCrewRequest): CrewsAnswer<CrewAndPuzzle> {
        leavings.sendNow()
        return port.makeCrew(body)
    }

    override suspend fun joinCrew(token: CrewToken): CrewsAnswer<String> {
        leavings.sendNow()
        return port.joinCrew(token)
    }
}
