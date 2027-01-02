package crossy.studio.account

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.merge
import crossy.studio.openDocument
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/** A puzzle is in the account and not on this phone, and the account cannot be asked. */
class AccountUnreachable : Exception()

/** The account holds as many puzzles as it can, so one in its trash cannot come out. */
class AccountFull : Exception()

sealed interface OpenResult {
    data class Open(val puzzle: OpenPuzzle) : OpenResult
    data object NotFound : OpenResult
    data object MadeByNewer : OpenResult

    /** It is there and cannot be read. It is left as it is, never deleted or written over. */
    data object Damaged : OpenResult

    /** It is not on this phone, and the account cannot be asked. */
    data object Unreachable : OpenResult

    /** The phone's storage said no. */
    data object Failed : OpenResult
}

/**
 * A maker's puzzles, wherever they are: this phone's storage and their account as one list. Everything is read from and
 * written to the phone first. What the account lacks is sent by itself: an open puzzle by its own page, the others from here,
 * one after another. The twin of apps/web/src/studio/account/makerPuzzles.ts.
 *
 * `portOf` gives one maker's account. A call made once someone else has signed in answers `NotSignedIn`, so one maker's puzzle
 * never lands in another's account (INV-S10). What asks this for a puzzle can throw `StorageFailed`.
 */
class MakerPuzzles internal constructor(
    internal val device: DevicePuzzles,
    internal val session: SessionSource,
    private val portOf: (account: String) -> AccountPort,
    internal val time: StudioTime,
    private val merge: Merge,
    /** How long after a change on the phone what is not open is sent. */
    private val settle: Long,
) {
    /** `turns` runs one piece of work at a time, away from the main thread. */
    constructor(
        database: PuzzleDatabase, turns: CoroutineDispatcher, session: SessionSource, portOf: (account: String) -> AccountPort,
        time: StudioTime,
    ) : this(DevicePuzzles(database, turns), session, portOf, time, ::merge, settle = 2_000)

    /** Told when the list has something new to say. */
    val changed = Listeners()

    /** What the account last listed, and for whom. */
    private class Seen(val account: String, val kept: List<ListedPuzzle>, val deleted: List<ListedPuzzle>)
    private var seen: Seen? = null
    private var askedAt: Long? = null

    /** What publishing has said since the account last listed anything. */
    private val heard = mutableMapOf<String, Boolean>()

    /**
     * What the account would not take. The same again would be refused again, unless a full account has room since.
     * `revision` is the phone's, that was sent. Null: the puzzle was to come out of the account's trash.
     */
    private class Refused(val revision: Int?, val why: Waits) {
        val isFull: Boolean get() = why == Waits.TOO_MANY
    }
    private val refused = mutableMapOf<String, Refused>()

    /** Puzzles deleted in the account, with work here that it never had. */
    private val deletedThere = mutableSetOf<String>()

    /** Why the account gave no answer the last time it was asked. Null: it gave one, or has not been asked. */
    var unanswered: NoAnswer? = null
        private set
    private var isClosed = false

    /** Counts sign-ins and sign-outs. */
    private var turn = 0

    /** The puzzles that are open. Their pages send them. */
    private val pages = mutableMapOf<String, OpenPuzzle>()

    /** Puzzles about to be open, or open. */
    private val taken = mutableSetOf<String>()

    /** The puzzle being sent from here. */
    private class Sending(val id: String, val work: Deferred<Boolean>)
    private var sending: Sending? = null
    private var sendingSync: RunningSync? = null

    private var timer: Job? = null
    private var round: Job? = null

    /** Asked for while a round was going: another follows, and this says whether to list first. */
    private var next: Boolean? = null

    private val stops = listOf(device.changed.add(::deviceChanged), session.changed.add(::sessionChanged))

    private fun deviceChanged() {
        openPages().forEach { it.deviceChanged() }
        changed.tell()
        goSoon()
    }

    private fun sessionChanged() {
        turn += 1
        heard.clear()
        refused.clear()
        deletedThere.clear()
        unanswered = null
        sendingSync?.stop()
        openPages().forEach { it.refollow() }
        changed.tell()
        goRound(look = true)
    }

    private fun openPages() = pages.values.toList()

    fun close() {
        isClosed = true
        timer?.cancel()
        sendingSync?.stop()
        openPages().forEach { it.close() }
        stops.forEach { it() }
    }

    // MARK: One maker's account

    /**
     * One maker's account until someone signs in or out. After that nothing is sent for them, from wherever the asking had got
     * to.
     */
    private fun signedIn(account: String): AccountPort {
        val mine = turn
        return WhileSignedIn(portOf(account)) { mine == turn && !isClosed && !session.now.isPaused }
    }

    private class WhileSignedIn(private val port: AccountPort, private val isStill: () -> Boolean) : AccountPort {
        private inline fun ask(what: () -> AccountAnswer): AccountAnswer =
            if (isStill()) what() else AccountAnswer.None(NoAnswer.NotSignedIn)

        override suspend fun list(shelf: Shelf) = if (isStill()) port.list(shelf) else Reply.None(NoAnswer.NotSignedIn)
        override suspend fun open(id: String, known: Int?) = ask { port.open(id, known) }
        override suspend fun create(id: String, document: StudioDocument) = ask { port.create(id, document) }
        override suspend fun save(id: String, document: StudioDocument, from: Int, keepPrevious: Boolean) =
            ask { port.save(id, document, from, keepPrevious) }
        override suspend fun remove(id: String) = ask { port.remove(id) }
        override suspend fun restore(id: String) = ask { port.restore(id) }
    }

    /** `asked`: the turn the question was asked in. What comes of it later is about someone else. */
    private fun heard(why: NoAnswer?, asked: Int) {
        if (asked != turn || session.now.isPaused || why == unanswered) return
        unanswered = why
        changed.tell()
    }

    /** False: the account did not say. */
    private suspend fun readList(account: String, port: AccountPort): Boolean {
        val asked = turn
        askedAt = time.now()
        val known = heard.toMap()
        val (kept, deleted) = coroutineScope {
            val kept = async { port.list(Shelf.KEPT) }
            val deleted = async { port.list(Shelf.DELETED) }
            kept.await() to deleted.await()
        }
        heard((kept as? Reply.None)?.why ?: (deleted as? Reply.None)?.why, asked)
        if (isClosed || session.now.account != account || kept !is Reply.Said || deleted !is Reply.Said) return false
        val before = seen?.kept?.size ?: Int.MAX_VALUE
        seen = Seen(account, kept.answer, deleted.answer)
        if (kept.answer.size < before) hasRoom()
        // What was heard while it was asked is later than what it says.
        for ((id, isPublished) in known) if (heard[id] == isPublished) heard.remove(id)
        val listed = (kept.answer + deleted.answer).associate { it.id to it.isPublished }
        for (row in ifStored { device.ask { it.rows() } }.orEmpty().filter { it.isOf(account) }) {
            row.trashNews(kept.answer, deleted.answer)?.let { news ->
                ifStored { device.ask { it.accountDeleted(row.id, news is Follow.Deleted, news) } }
            }
            val isPublished = listed[row.id]
            if (isPublished == null || row.id in heard) continue
            if (isPublished != row.account?.isPublished) remember(row.id, isPublished)
        }
        changed.tell()
        return true
    }

    private fun remember(id: String, isPublished: Boolean) {
        time.launch { ifStored { device.ask { it.accountPublished(id, isPublished) } } }
    }

    /** Whether people can start a room on a puzzle, heard from publishing it or withdrawing it here. */
    internal fun publishedNow(id: String, isPublished: Boolean) {
        heard[id] = isPublished
        // For an app that starts where the account cannot be asked.
        remember(id, isPublished)
        changed.tell()
    }

    /** The account has room for one puzzle more. */
    private fun hasRoom() {
        if (refused.values.removeAll { it.isFull }) goRound()
    }

    // MARK: Sending what is not open

    /** False: the account cannot be asked, so there is no point in going on. */
    private suspend fun send(row: DevicePuzzle, who: MakerSession, port: AccountPort): Boolean {
        val id = row.id
        val isDeleted = when (row.workFor(who)) {
            null -> return true
            AccountWork.SAVE -> return refused[id]?.revision == row.revision || save(id)
            AccountWork.REMOVE -> true
            AccountWork.RESTORE -> false
        }
        val asked = turn
        val answer = if (isDeleted) port.remove(id) else port.restore(id)
        heard((answer as? AccountAnswer.None)?.why, asked)
        when (answer) {
            AccountAnswer.Removed, AccountAnswer.Restored -> {
                ifStored { device.ask { it.accountDeleted(id, isDeleted) } }
                refused.remove(id)
                if (isDeleted) hasRoom()
            }
            AccountAnswer.Gone -> ifStored { device.forgetAccount(id) }
            // A full account may still take what is typed in the puzzles it has.
            is AccountAnswer.Refused -> refused[id] = Refused(revision = null, answer.why.waits)
            else -> return false
        }
        return true
    }

    private suspend fun save(id: String): Boolean {
        // Its page sends it.
        if (id in taken) return true
        val work = time.scope.async { saveUnopened(id) }
        sending = Sending(id, work)
        return work.await().also {
            sending = null
            sendingSync = null
        }
    }

    private suspend fun saveUnopened(id: String): Boolean {
        // One that cannot be read stays where it is, and opening it says so.
        val found = ifStored { device.ask { it.open(id) } } ?: return true
        val document = (openDocument(found.document) as? Opened.Document)?.document ?: return true
        val copy = UnopenedPuzzle(found, document, device)
        val asked = turn
        val sync = start(id, copy, unlessTaken = true).sync ?: return true
        sendingSync = sync
        sync.rest()
        sync.stop()
        sync.finished()
        val status = sync.notice.status
        val why = when (status) {
            SyncStatus.Offline -> NoAnswer.Offline()
            SyncStatus.NotSignedIn -> NoAnswer.NotSignedIn
            else -> null
        }
        heard(why, asked)
        if (why != null) return false
        when (status) {
            is SyncStatus.Refused -> refused[id] = Refused(copy.revision, status.why.waits)
            SyncStatus.TooNew -> refused[id] = Refused(copy.revision, Waits.TOO_NEW)
            else -> refused.remove(id)
        }
        if (status == SyncStatus.Deleted) deletedThere += id else deletedThere -= id
        changed.tell()
        return true
    }

    /** Send everything the account lacks, one puzzle at a time. */
    private suspend fun goAround(look: Boolean) {
        val who = session.now
        val account = who.account
        if (account == null || isClosed) return
        // One port for the round, so a round that someone signs out of ends there.
        val port = signedIn(account)
        if (look) readList(account, port)
        // When the phone's storage says no, the next round asks again.
        for (row in ifStored { device.ask { it.rows() } }.orEmpty()) if (isClosed || !send(row, who, port)) return
    }

    private fun goRound(look: Boolean = false) {
        if (isClosed) return
        timer?.cancel()
        if (round != null) {
            next = look || next == true
            return
        }
        round = time.launch {
            goAround(look)
            round = null
            val again = next ?: return@launch
            next = null
            goRound(again)
        }
    }

    private fun goSoon() {
        timer?.cancel()
        if (!isClosed) timer = time.after(settle) { goRound() }
    }

    /** A good moment to ask again. */
    fun moment(moment: Moment) {
        for (sync in openPages().mapNotNull { it.sync }) {
            // A sign-in may work now that did not before.
            val mayWork = moment == Moment.LOOK && sync.notice.status == SyncStatus.NotSignedIn
            if (moment == Moment.ONLINE || mayWork) sync.now() else sync.look()
        }
        if (moment != Moment.TICK) openPages().forEach { it.woken.tell() }
        goRound(look = moment != Moment.TICK)
    }

    /**
     * The app may be about to go: what is on screen is on the phone when this returns, and what the account lacks is on its
     * way.
     */
    fun leaving() {
        openPages().forEach { it.leaving() }
        goRound()
    }

    /** Nothing is on its way to the account, or can be for now. For the time an app is given in the background. */
    suspend fun rest() {
        for (sync in openPages().mapNotNull { it.sync }) if (sync.notice.status == SyncStatus.Saving) sync.rest()
        while (true) (round ?: return).join()
    }

    // MARK: One puzzle

    internal data class Follows(
        val owner: String?,
        /** Null: nothing is sent, and `stands` is what to say of it. */
        val sync: RunningSync?,
        /** Null: whoever is here keeps puzzles on this phone. */
        val stands: SyncStatus?,
    )

    private suspend fun start(id: String, copy: WorkingCopy, unlessTaken: Boolean = false): Follows {
        fun stands(owner: String?, status: SyncStatus?) = Follows(owner, sync = null, stands = status)
        val known = try {
            device.ask { it.ownership(id) }
        } catch (_: StorageFailed) {
            return stands(null, null)
        }
        val who = session.now
        val owned = when (known) {
            null -> return stands(null, SyncStatus.Here.takeIf { who.keepsIn != null })
            is Ownership.MadeByNewer -> return stands(known.owner, SyncStatus.TooNew)
            is Ownership.Of -> known
        }
        val isNew = owned.record.base == null && owned.record.sent == null
        return when {
            unlessTaken && id in taken || who.account != owned.owner -> stands(owned.owner, null)
            owned.isGone -> stands(owned.owner, SyncStatus.Gone)
            isNew && !who.mayStart -> stands(owned.owner, null)
            else -> {
                val port = signedIn(owned.owner)
                Follows(owned.owner, RunningSync(id, port, merge, copy, device, owned.record, time), stands = null)
            }
        }
    }

    /**
     * Keep the open puzzle in step with the account. One that is not in the account of a maker who keeps puzzles there says
     * so, and nothing is sent.
     */
    internal suspend fun follow(puzzle: OpenPuzzle): Follows = start(puzzle.id, puzzle)

    internal fun closed(puzzle: OpenPuzzle) {
        if (pages[puzzle.id] !== puzzle) return
        pages.remove(puzzle.id)
        taken.remove(puzzle.id)
        goRound()
    }

    /** Open a puzzle to edit. Opened again while it is open, the first page closes. */
    suspend fun open(id: String): OpenResult {
        pages[id]?.close()
        taken += id
        sending?.takeIf { it.id == id }?.let {
            sendingSync?.stop()
            it.work.await()
        }
        val result = read(id)
        if (result !is OpenResult.Open) {
            taken.remove(id)
            return result
        }
        pages[id]?.close()
        taken += id
        pages[id] = result.puzzle
        result.puzzle.takeUp()
        result.puzzle.refollow()
        return result
    }

    private suspend fun read(id: String): OpenResult {
        val stored = try {
            stored(id) ?: return OpenResult.NotFound
        } catch (_: StorageFailed) {
            return OpenResult.Failed
        } catch (_: AccountUnreachable) {
            return OpenResult.Unreachable
        } catch (_: MadeByNewer) {
            return OpenResult.MadeByNewer
        }
        return when (val opened = openDocument(stored.document)) {
            is Opened.Document -> OpenResult.Open(OpenPuzzle(stored, opened.document, this))
            Opened.MadeByNewer -> OpenResult.MadeByNewer
            is Opened.Damaged -> OpenResult.Damaged
        }
    }
    private class MadeByNewer : Exception()

    private suspend fun row(id: String): DevicePuzzle? = device.ask { it.rows() }.firstOrNull { it.id == id }

    /**
     * The puzzle as this phone has it, brought here from the account when only the account does. Null when whoever is here has
     * no such puzzle.
     */
    internal suspend fun stored(id: String): StoredPuzzle? {
        row(id)?.let { row -> return if (row.isShownTo(session.now)) device.ask { it.open(id) } else null }
        val account = session.now.account ?: return null
        return when (val answer = signedIn(account).open(id, known = null)) {
            is AccountAnswer.None -> throw AccountUnreachable()
            AccountAnswer.TooNew -> throw MadeByNewer()
            is AccountAnswer.Opened -> device.ask {
                it.put(id, account, answer.held, answer.createdAt, answer.savedAt)
                it.open(id)
            }
            else -> null
        }
    }

    /**
     * It is deleted, and its maker can still restore it. For a puzzle that `open` does not find. Throws `AccountUnreachable`.
     */
    suspend fun isDeleted(id: String): Boolean {
        row(id)?.let { return it.isShownTo(session.now) && it.deletedAt != null }
        val account = session.now.account ?: return false
        val answer = signedIn(account).open(id, known = null)
        if (answer is AccountAnswer.None) throw AccountUnreachable()
        return answer == AccountAnswer.Deleted
    }

    // MARK: What the list asks

    /** Newest first. The account's part is as it last said, and is asked for again when that is a while ago. */
    suspend fun list(shelf: Shelf): List<ShownPuzzle> {
        val rows = device.ask { it.rows() }
        val who = session.now
        val isOld = askedAt.let { it == null || time.now() - it > LIST_AGAIN }
        if (who.account != null && isOld) goRound(look = true)
        val there = seen?.takeIf { it.account == who.account }
        val listed = if (shelf == Shelf.KEPT) there?.kept else there?.deleted
        val rowOf = rows.associateBy { it.id }
        return shelfOf(shelf, rows, listed.orEmpty(), who).map { puzzle ->
            puzzle.copy(isPublished = heard[puzzle.id] ?: puzzle.isPublished, waits = rowOf[puzzle.id]?.let { waits(it, who) })
        }
    }

    private fun waits(row: DevicePuzzle, who: MakerSession): Waits? {
        if (row.deletedAt != null || row.workFor(who) == null) return null
        refused[row.id]?.let { if (it.revision == null || it.revision == row.revision) return it.why }
        return when (unanswered) {
            null -> if (row.id in deletedThere) Waits.DELETED else Waits.SENDING
            is NoAnswer.Offline -> Waits.OFFLINE
            NoAnswer.NotSignedIn -> Waits.SIGN_IN
        }
    }
    private val Refusal.waits: Waits
        get() = when (this) {
            Refusal.TOO_LARGE -> Waits.TOO_LARGE
            Refusal.TOO_MANY -> Waits.TOO_MANY
            Refusal.OTHER -> Waits.REFUSED
        }

    /** Ask the account for its list now. False: it did not say. */
    suspend fun refresh(): Boolean {
        val account = session.now.account ?: return false
        return readList(account, signedIn(account)).also { goRound() }
    }

    /** Puzzles go to an account by themselves, for whoever is here now. */
    val isKeeping: Boolean get() = session.now.keepsIn != null

    /**
     * The new puzzle's id. `copyOf`: the puzzle it was made from, whose owner it keeps: a copy holds someone's work as much as
     * the puzzle did.
     */
    suspend fun create(document: StudioDocument, copyOf: String? = null): String {
        val owner = when (val known = copyOf?.let { id -> device.ask { it.ownership(id) } }) {
            is Ownership.Of -> known.owner
            is Ownership.MadeByNewer -> known.owner
            null -> null
        }
        // Asked after the wait: someone else may have signed in during it (INV-S10).
        val to = owner ?: session.now.keepsIn
        return device.ask { it.create(document, to) }
    }

    /** To recently deleted, for 30 days. Throws `AccountUnreachable` for one that is not on this phone. */
    suspend fun remove(id: String) {
        if (row(id) == null) return inAccount { it.remove(id) }
        pages[id]?.close()
        device.ask { it.remove(id) }
        goRound()
    }

    /** As `remove`, and throws `AccountFull` too. */
    suspend fun restore(id: String) {
        if (row(id) == null) return inAccount { it.restore(id) }
        device.ask { it.restore(id) }
        goRound()
    }

    /** Do it to a puzzle that is in the account and not on this phone. */
    private suspend fun inAccount(work: suspend (AccountPort) -> AccountAnswer) {
        val account = session.now.account ?: return
        val port = signedIn(account)
        when (work(port)) {
            is AccountAnswer.None -> throw AccountUnreachable()
            is AccountAnswer.Refused -> throw AccountFull()
            else -> readList(account, port)
        }
    }

    /** Put a puzzle that is on this phone only in the account too. */
    suspend fun saveToAccount(id: String) {
        val account = session.now.keepsIn ?: return
        device.ask { it.give(id, account) }
        refused.remove(id)
        goRound()
    }

    private companion object {
        /** The account's list is asked for again after this long, when someone looks. */
        const val LIST_AGAIN = 30_000L
    }
}

/** A puzzle being sent that nobody has open. */
private class UnopenedPuzzle(stored: StoredPuzzle, document: StudioDocument, private val device: DevicePuzzles) : WorkingCopy {
    private val id = stored.id
    private var kept = document
    override var document = document
        private set
    var revision = stored.revision
        private set

    override suspend fun quiet() = Unit

    override fun show(document: StudioDocument) {
        this.document = document
    }

    override suspend fun store(): Int? {
        val saving = document
        if (saving == kept) return revision
        // What came from another device ends the undo steps, as it does in an open puzzle.
        val result = device.ask { it.save(id, saving, from = revision, history = "") }
        if (result !is SaveResult.Saved) return null
        kept = saving
        revision = result.revision
        return revision
    }
}
