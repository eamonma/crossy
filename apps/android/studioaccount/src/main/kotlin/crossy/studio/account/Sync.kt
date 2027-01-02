// One puzzle and its account copy (design/studio/ARCHITECTURE.md, section 4.3): what to send, when, and what to do with the
// answer. Pure, and the twin of apps/web/src/studio/account/sync.ts. The clock, the merge and every answer are passed in, and
// what to do comes back as a list; `RunningSync` does it. Three documents decide everything: the last one the account
// confirmed (`base`), the one on this phone (`working`), and the one sent and not answered yet (`sent`).
package crossy.studio.account

import crossy.studio.StudioDocument

/** Send after this much quiet, or this long after the first change while they keep coming. */
internal const val QUIET_TIME = 2_000L
internal const val LONGEST_WAIT = 10_000L
private const val FIRST_RETRY = 2_000L
private const val LAST_RETRY = 60_000L

/** How long to wait after this many failures in a row, or as long as the account asked for. */
internal fun waitAfter(failures: Int, asked: Long?): Long =
    maxOf(minOf(FIRST_RETRY shl minOf(failures, 10), LAST_RETRY), asked ?: 0)

/** A document sent and not answered yet. */
internal data class Sent(
    val document: StudioDocument,
    /** The revision it replaces. Null: it is the puzzle's first save. */
    val from: Int?,
    val keepPrevious: Boolean,
)

/** What the phone remembers about a puzzle's account copy, so the app can end at any moment. */
internal data class SyncRecord(
    /** The last document the account confirmed. Null: none yet. */
    val base: Held? = null,
    val sent: Sent? = null,
)

/** One call to the account. At most one is out at a time. */
internal sealed interface Call {
    data class Save(val sent: Sent) : Call
    data class Open(val known: Int?) : Call
    data object Restore : Call
}

internal sealed interface SyncEvent {
    /** The maker changed the document. */
    data class Edited(val document: StudioDocument) : SyncEvent

    /** The time `dueAt` named has come. */
    data object Tick : SyncEvent

    /** See whether another device changed it. */
    data object Look : SyncEvent

    /** Do not wait any longer: back online, signed in again, or asked to. */
    data object Now : SyncEvent

    /** The maker wants a puzzle that another device deleted back. */
    data object Restore : SyncEvent
    data class Answered(val answer: AccountAnswer) : SyncEvent
}

/** In order. */
internal sealed interface Effect {
    /** This document has changes from another device in it: it is the working copy now. */
    data class Show(val document: StudioDocument) : Effect

    /** Write `record` down before doing what follows. */
    data object Keep : Effect
    data class Ask(val call: Call) : Effect

    /** Two devices clashed, and the other copy is now kept as a version. */
    data object Clashed : Effect

    /** The puzzle is on this phone only from now on. */
    data object Forget : Effect
}

internal class SyncState(record: SyncRecord, working: StudioDocument, now: Long, private val merge: Merge) {
    private var base = record.base
    private var sent = record.sent
    var working = working
        private set

    /** A call is out. */
    var isAsking = false
        private set

    /** When to send what is not sent. Null: nothing is waiting to be. */
    private var due: Long? = null

    /** The first change since the last send. */
    private var changedAt: Long? = null

    /** After a failure, nothing is asked before this. */
    private var notBefore = 0L
    private var failures = 0

    /** Why nothing is sent any more. Signing in, or another document, can end two of them. */
    private var stopped: SyncStatus? = null

    /** Restore was pressed while something else was being asked. */
    private var isRestoring = false

    init {
        settle(now)
    }

    val record: SyncRecord get() = SyncRecord(base, sent)

    /** The account has everything there is here. */
    val isAllSaved: Boolean get() = base != null && sent == null && due == null && stopped == null

    val status: SyncStatus
        get() = stopped ?: when {
            isAllSaved -> SyncStatus.Saved
            failures > 0 -> SyncStatus.Offline
            else -> SyncStatus.Saving
        }

    /** When to send a `Tick`. Null: an event or an answer comes first. */
    val dueAt: Long?
        get() = when {
            isAsking || stopped != null -> null
            sent != null -> notBefore
            else -> due?.let { maxOf(it, notBefore) }
        }

    fun step(event: SyncEvent, now: Long): List<Effect> = when (event) {
        is SyncEvent.Edited -> edited(event.document, now)
        SyncEvent.Tick -> advance(now)
        SyncEvent.Look -> look(now)
        SyncEvent.Now -> goOn(now)
        SyncEvent.Restore -> restore()
        is SyncEvent.Answered -> answered(event.answer, now)
    }

    // MARK: Events

    private fun edited(document: StudioDocument, now: Long): List<Effect> {
        if (document == working) return emptyList()
        working = document
        val first = changedAt ?: now
        changedAt = first
        // A puzzle the account has never had goes at once: until then only this phone has it.
        val isNew = base == null && sent == null && stopped == null
        due = if (isNew) due ?: now else minOf(now + QUIET_TIME, first + LONGEST_WAIT)
        // The next document may be one the account takes.
        if (stopped is SyncStatus.Refused) stopped = null
        return emptyList()
    }

    private fun look(now: Long): List<Effect> {
        val base = base
        val mayAsk = !isAsking && sent == null && now >= notBefore && (stopped == null || stopped == SyncStatus.Deleted)
        return if (base != null && mayAsk) ask(Call.Open(base.revision)) else emptyList()
    }

    private fun goOn(now: Long): List<Effect> {
        when (stopped) {
            null, SyncStatus.NotSignedIn, is SyncStatus.Refused -> {}
            else -> return emptyList()
        }
        stopped = null
        notBefore = 0
        if (sent == null) settle(now)
        return advance(now)
    }

    private fun restore(): List<Effect> {
        if (stopped != SyncStatus.Deleted) return emptyList()
        if (!isAsking) return ask(Call.Restore)
        isRestoring = true
        return emptyList()
    }

    // MARK: Asking

    private fun ask(call: Call): List<Effect> {
        isAsking = true
        return listOf(Effect.Ask(call))
    }

    /** Is there anything here the account lacks? If so it is due now. */
    private fun settle(now: Long) {
        if (base?.document != working) {
            due = now
            return
        }
        due = null
        changedAt = null
    }

    /** Remember the document as sent, then send it. */
    private fun send(from: Int?, keepPrevious: Boolean = false): List<Effect> {
        val sent = Sent(working, from, keepPrevious)
        this.sent = sent
        due = null
        changedAt = null
        return listOf(Effect.Keep) + ask(Call.Save(sent))
    }

    /**
     * Send what is due, if anything is. A document already sent goes again as it was: the account may have it, and another in
     * its place would then clash with the maker's own work.
     */
    private fun advance(now: Long): List<Effect> {
        if (now < (dueAt ?: return emptyList())) return emptyList()
        sent?.let { return ask(Call.Save(it)) }
        settle(now)
        return if (due == null) listOf(Effect.Keep) else send(from = base?.revision)
    }

    /** These, then whatever is due. One `Keep` writes down all of it. */
    private fun then(first: List<Effect>, now: Long): List<Effect> =
        first + advance(now).filterNot { it == Effect.Keep && Effect.Keep in first }

    // MARK: Answers

    private fun answered(answer: AccountAnswer, now: Long): List<Effect> {
        val failed = failures
        val wasRestoring = isRestoring
        isAsking = false
        failures = 0
        notBefore = 0
        isRestoring = false
        return when (answer) {
            is AccountAnswer.None -> when (val why = answer.why) {
                is NoAnswer.Offline -> {
                    failures = failed + 1
                    notBefore = now + waitAfter(failed, why.retryAfter)
                    emptyList()
                }
                NoAnswer.NotSignedIn -> stop(SyncStatus.NotSignedIn)
            }
            is AccountAnswer.Saved -> sent?.let { landed(it, answer.revision, now) } ?: advance(now)
            AccountAnswer.ChangedElsewhere -> ask(Call.Open(known = null))
            is AccountAnswer.Opened -> {
                stopped = null
                meet(answer.held, now)
            }
            AccountAnswer.Unchanged -> {
                stopped = null
                advance(now)
            }
            AccountAnswer.Restored -> {
                stopped = null
                ask(Call.Open(base?.revision))
            }
            AccountAnswer.Deleted -> if (wasRestoring) ask(Call.Restore) else stop(SyncStatus.Deleted)
            // Never made again from here. The account itself may have been deleted, and would then have work in it that its
            // maker wanted gone.
            AccountAnswer.Gone -> stop(SyncStatus.Gone) + Effect.Forget
            AccountAnswer.TooNew -> stop(SyncStatus.TooNew)
            is AccountAnswer.Refused -> {
                sent = null
                // What was typed since may be a document it takes.
                if (changedAt != null) return advance(now)
                due = null
                stop(SyncStatus.Refused(answer.why))
            }
            AccountAnswer.Removed -> emptyList()
        }
    }

    private fun stop(why: SyncStatus): List<Effect> {
        stopped = why
        return emptyList()
    }

    /** The account has what was sent. */
    private fun landed(sent: Sent, revision: Int, now: Long): List<Effect> {
        base = Held(revision, sent.document)
        this.sent = null
        // Changes made while a save was out keep their own time to go.
        if (changedAt == null) settle(now)
        return then(if (sent.keepPrevious) listOf(Effect.Keep, Effect.Clashed) else listOf(Effect.Keep), now)
    }

    /** Another device's copy, or this one's own. */
    private fun meet(theirs: Held, now: Long): List<Effect> {
        val there = theirs.document
        sent?.let { if (it.document == there) return landed(it, theirs.revision, now) }
        sent = null
        val base = base
        val agreed = when {
            working == there -> working
            base == null -> null
            working == base.document -> there
            there == base.document -> working
            else -> merge(base.document, working, there)
        }
        // A clash, or no copy that both started from. `base` stays as it is until this lands, so a third save in between is
        // judged from the same start.
        return if (agreed == null) send(from = theirs.revision, keepPrevious = true) else take(agreed, theirs, now)
    }

    /** Go on with this document, from the account's copy. */
    private fun take(document: StudioDocument, theirs: Held, now: Long): List<Effect> {
        val isNews = document != working
        base = theirs
        working = document
        settle(now)
        return then(if (isNews) listOf(Effect.Show(document), Effect.Keep) else listOf(Effect.Keep), now)
    }
}
