package crossy.studio.account

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The time, and the one thread everything in this module but the storage runs on. Work that is launched starts after what is
 * running has ended, so `scope` has the main dispatcher and never the immediate one.
 */
class StudioTime(internal val scope: CoroutineScope, internal val now: () -> Long) {
    internal fun launch(work: suspend () -> Unit): Job = scope.launch { work() }

    /** Cancelling the answer takes it back. */
    internal fun after(wait: Long, work: () -> Unit): Job = scope.launch {
        delay(wait)
        work()
    }
}

/** Who wants to know, at once and in turn, that something changed. */
class Listeners {
    private val listeners = LinkedHashMap<Int, () -> Unit>()
    private var next = 0

    /** Calling the answer stops it. */
    fun add(listener: () -> Unit): () -> Unit {
        val mine = next++
        listeners[mine] = listener
        return { listeners.remove(mine) }
    }

    internal fun tell() {
        for (key in listeners.keys.toList()) listeners[key]?.invoke()
    }
}

/** Work that waits its turn: each piece starts when the one before it has ended. */
internal class InOrder(private val time: StudioTime) {
    private var last: Job? = null

    fun add(work: suspend () -> Unit) {
        val before = last
        last = time.launch {
            before?.join()
            work()
        }
    }

    /** Everything asked for so far has ended. */
    suspend fun done() {
        last?.join()
    }
}
