package crossy.studio.account

import kotlinx.coroutines.CompletableDeferred

/**
 * Asking the account for something until it answers. A call that got no answer goes again, later and later, and at once when
 * there is a reason to think it would work now. Only for calls that can be repeated. The twin of
 * apps/web/src/studio/account/asking.ts.
 */
internal class Asking(private val time: StudioTime, private val changed: () -> Unit) {
    private class Waiting(val why: NoAnswer, val isOver: CompletableDeferred<Unit> = CompletableDeferred())
    private val waiting = mutableListOf<Waiting>()
    private var isStopped = false

    /** Why there is no answer yet. */
    val trouble: NoAnswer? get() = waiting.firstOrNull()?.why

    /** Null when `stop` came first. */
    suspend fun <T> ask(call: suspend () -> Reply<T>): Reply.Said<T>? {
        var failures = 0
        while (!isStopped) {
            val reply = call()
            if (isStopped) break
            when (reply) {
                is Reply.Said -> return reply
                is Reply.None -> wait(reply.why, failures)
            }
            failures += 1
        }
        return null
    }

    /** Until the time is up, or someone wakes it. A sign-in has no time. */
    private suspend fun wait(why: NoAnswer, failures: Int) {
        val mine = Waiting(why)
        waiting += mine
        changed()
        val timer = (why as? NoAnswer.Offline)?.let { time.after(waitAfter(failures, it.retryAfter)) { end(mine) } }
        mine.isOver.await()
        timer?.cancel()
    }

    private fun end(one: Waiting) {
        if (!waiting.remove(one)) return
        one.isOver.complete(Unit)
        changed()
    }

    /** Ask again now. */
    fun wake() = waiting.toList().forEach(::end)

    fun stop() {
        isStopped = true
        wake()
    }
}
