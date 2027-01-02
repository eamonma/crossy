package crossy.studio.account

import crossy.studio.StudioDocument
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job

/** The puzzle as it is on this phone now. */
internal interface WorkingCopy {
    val document: StudioDocument

    /** Returns when nothing is on its way to `document`, and then `show` loses nothing. */
    suspend fun quiet()

    /** Take a document with changes from another device in it. */
    fun show(document: StudioDocument)

    /** Put `document` on the phone. Its revision there, or null when that failed. */
    suspend fun store(): Int?
}

/** What syncing writes down. */
internal interface SyncStorage {
    /** Remember where the puzzle stands. Refused (false) when the phone's copy is no longer at `at`. */
    suspend fun keep(id: String, at: Int, record: SyncRecord, allSaved: Boolean): Boolean

    /** The account no longer has the puzzle. It keeps its owner. */
    suspend fun forgetAccount(id: String)
}

/**
 * Does what `SyncState` decides, for one puzzle, for as long as it is open here or being sent: a timer, one call to the
 * account at a time, and what is remembered written down before each call. The twin of
 * apps/web/src/studio/account/runSync.ts.
 */
internal class RunningSync(
    private val id: String,
    private val port: AccountPort,
    merge: Merge,
    private val copy: WorkingCopy,
    private val storage: SyncStorage,
    record: SyncRecord,
    private val time: StudioTime,
) {
    val changed = Listeners()
    private val state = SyncState(record, copy.document, time.now(), merge)
    var notice = noticeOf(clashes = 0)
        private set
    private var isStopped = false
    private var timer: Job? = null
    private val resting = mutableListOf<CompletableDeferred<Unit>>()

    /** What is written down, in order. A call waits for what comes before it. */
    private val written = InOrder(time)

    init {
        // Nothing to send may be news to the phone: undo steps saved alone look like a change to it.
        if (state.isAllSaved) written.add(::writeDown)
        plan()
    }

    /** The maker changed the document. */
    fun edited() = put(SyncEvent.Edited(copy.document))

    /** See whether another device changed the puzzle. */
    fun look() = put(SyncEvent.Look)

    /** Send now, and forget any wait after a failure. */
    fun now() = put(SyncEvent.Now)

    /** Bring a puzzle deleted elsewhere back, with what is here. */
    fun restore() = put(SyncEvent.Restore)

    /** Returns when nothing more will happen by itself, and what is remembered is written down. */
    suspend fun rest() {
        if (isStopped) return
        val rested = CompletableDeferred<Unit>()
        resting += rested
        plan()
        rested.await()
    }

    fun stop() {
        if (isStopped) return
        isStopped = true
        timer?.cancel()
        letRest()
    }

    /** After `stop`: nothing of it is still being written. */
    suspend fun finished() = written.done()

    private fun letRest() {
        resting.forEach { it.complete(Unit) }
        resting.clear()
    }

    /**
     * The phone's copy first, then what is remembered of the account's: a base that is ahead of the copy beside it would read
     * as the maker having deleted the difference.
     */
    private suspend fun writeDown() {
        repeat(3) {
            if (isStopped) return
            // The phone is full. What it remembers is then older, which costs a needless merge at worst; the account can still
            // take the document.
            val at = copy.store() ?: return
            if (isStopped || copy.document != state.working) return
            val isKept = ifStored { storage.keep(id, at, state.record, state.isAllSaved) } ?: true
            if (isKept) return
        }
    }

    private suspend fun call(what: Call) {
        val answer = when (what) {
            is Call.Open -> port.open(id, what.known)
            Call.Restore -> port.restore(id)
            is Call.Save -> {
                val (document, from, keepPrevious) = what.sent
                if (from == null) port.create(id, document) else port.save(id, document, from, keepPrevious)
            }
        }
        copy.quiet()
        put(SyncEvent.Answered(answer))
    }

    private fun put(event: SyncEvent) {
        if (isStopped) return
        var clashes = notice.clashes
        for (effect in state.step(event, time.now())) {
            when (effect) {
                is Effect.Show -> copy.show(effect.document)
                Effect.Clashed -> clashes += 1
                Effect.Keep -> written.add(::writeDown)
                // One that fails is asked for, and forgotten, the next time.
                Effect.Forget -> written.add { ifStored { storage.forgetAccount(id) } }
                is Effect.Ask -> written.add { if (!isStopped) time.launch { call(effect.call) } }
            }
        }
        say(noticeOf(clashes))
        plan()
    }

    private fun noticeOf(clashes: Int): SyncNotice {
        val base = state.record.base
        return SyncNotice(state.status, clashes, isThere = base != null, held = base.takeIf { state.isAllSaved })
    }

    private fun say(next: SyncNotice) {
        if (next == notice) return
        notice = next
        changed.tell()
    }

    private fun plan() {
        timer?.cancel()
        timer = null
        val wait = state.dueAt?.let { maxOf(0, it - time.now()) }
        if (wait != null) timer = time.after(wait) { put(SyncEvent.Tick) }
        if (!state.isAsking && wait != 0L && resting.isNotEmpty()) written.add { if (!state.isAsking) letRest() }
    }
}
