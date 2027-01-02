package crossy.studio.ui

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.account.AccountFull
import crossy.studio.account.AccountUnreachable
import crossy.studio.account.MakerPuzzles
import crossy.studio.account.Moment
import crossy.studio.account.NoAnswer
import crossy.studio.account.OpenPublishing
import crossy.studio.account.OpenResult
import crossy.studio.account.Shelf
import crossy.studio.account.ShownPuzzle
import crossy.studio.account.StorageFailed
import crossy.studio.account.StudioSession
import crossy.studio.account.hearing
import crossy.studio.account.withdrawLatest
import crossy.studio.desk.DeskListener
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskOutside
import crossy.studio.desk.EngineTrouble
import crossy.studio.desk.NoEngine
import crossy.studio.desk.OpenedPuzzle
import crossy.studio.desk.PuzzleToOpen
import crossy.studio.desk.StudioDesk
import crossy.studio.openDocument
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class StudioListing(
    val kept: List<ShownPuzzle> = emptyList(),
    val deleted: List<ShownPuzzle> = emptyList(),
    /** Read once at least, so an empty list is known to be empty. */
    val isRead: Boolean = false,
    /** New puzzles go to an account by themselves. */
    val isKeeping: Boolean = false,
    /** Why the account gave no answer. Null: it gave one, or has not been asked. */
    val unanswered: NoAnswer? = null,
)

/** What came of opening a puzzle. */
sealed interface OpenedStudio {
    class Open(val puzzle: StudioPuzzle) : OpenedStudio
    data class NoDesk(val why: EngineTrouble) : OpenedStudio
    data object NotFound : OpenedStudio

    /** Its maker can still restore it. */
    data object Deleted : OpenedStudio
    data object Unreachable : OpenedStudio
    data object MadeByNewer : OpenedStudio
    data object Damaged : OpenedStudio
    data object Failed : OpenedStudio
}

/** Why something asked of the list was not done. */
enum class ListTrouble { UNREACHABLE, FULL, FAILED }

/**
 * The Studio while somebody is in it: the maker's puzzles on this phone and in their account, and the desk they are worked on,
 * one after another. It outlives the screens over it, so turning the phone closes nothing. Made on the thread `scope` has.
 */
class StudioHome internal constructor(private val ports: StudioPorts, private val session: StudioSession) : DeskListener {
    private val puzzles = MakerPuzzles(ports.database(), Dispatchers.IO.limitedParallelism(1), session, ports.account, ports.time)
    private val places = StudioPlaces(ports.words)
    private val desk = StudioDesk(
        ports.host, ports.files,
        DeskOutside(
            kept = { ports.words.read().filterKeys { it.startsWith(DESK) }.mapKeys { it.key.removePrefix(DESK) } },
            keep = { name, word -> ports.words.keep(DESK + name, word) },
        ),
        ports.scope, this,
    )

    private val shown = MutableStateFlow(StudioListing())
    val listing: StateFlow<StudioListing> = shown.asStateFlow()

    private var open: StudioPuzzle? = null

    /** The puzzle there is a screen for. One can still be on its way when its screen has gone. */
    private var wanted: String? = null

    /** One puzzle closes before the next one opens. */
    private val turn = Mutex()
    private var looking: Job? = null

    /** Somebody has left, and what the account lacks is being sent. */
    private var ending: Job? = null
    private val stop = puzzles.changed.add(::read)

    init {
        read()
    }

    // MARK: The list

    private fun read() {
        ports.scope.launch {
            val account = session.now.account
            val (kept, deleted) = try {
                puzzles.list(Shelf.KEPT) to puzzles.list(Shelf.DELETED)
            } catch (_: StorageFailed) {
                return@launch
            }
            // One person's list is never another's to see (INV-S10).
            if (session.now.account != account) return@launch
            shown.value = StudioListing(kept, deleted, isRead = true, puzzles.isKeeping, puzzles.unanswered)
        }
    }

    /** Whoever comes next does not see it for a moment first. */
    internal fun forget() {
        shown.value = StudioListing()
    }

    /** Pulled down. */
    suspend fun refresh(): ListTrouble? {
        if (session.now.account == null) return null
        return if (puzzles.refresh()) null else ListTrouble.UNREACHABLE
    }

    suspend fun remove(id: String): ListTrouble? = attempt { puzzles.remove(id) }
    suspend fun restore(id: String): ListTrouble? = attempt { puzzles.restore(id) }
    suspend fun saveToAccount(id: String): ListTrouble? = attempt { puzzles.saveToAccount(id) }

    /** Take what was published back, before the puzzle is deleted. */
    suspend fun withdraw(id: String): ListTrouble? {
        val account = session.now.account ?: return ListTrouble.UNREACHABLE
        return if (puzzles.hearing(ports.publishing(account)).withdrawLatest(id)) null else ListTrouble.UNREACHABLE
    }

    private suspend fun attempt(work: suspend () -> Unit): ListTrouble? = try {
        work()
        null
    } catch (_: AccountUnreachable) {
        ListTrouble.UNREACHABLE
    } catch (_: AccountFull) {
        ListTrouble.FULL
    } catch (_: StorageFailed) {
        ListTrouble.FAILED
    }

    // MARK: One puzzle

    /** The new puzzle's id. Throws `NoEngine` and `StorageFailed`. */
    suspend fun create(new: DeskNewPuzzle): String {
        val made = openDocument(desk.create(new)) as Opened.Document
        return puzzles.create(made.document)
    }

    suspend fun open(id: String): OpenedStudio {
        wanted = id
        return turn.withLock { openInTurn(id) }
    }

    private suspend fun openInTurn(id: String): OpenedStudio {
        open?.let { if (it.id == id && !it.isLeft) return OpenedStudio.Open(it) else letGo(it) }
        val page = when (val result = puzzles.open(id)) {
            is OpenResult.Open -> result.puzzle
            OpenResult.NotFound -> return notFound(id)
            OpenResult.MadeByNewer -> return OpenedStudio.MadeByNewer
            OpenResult.Damaged -> return OpenedStudio.Damaged
            OpenResult.Unreachable -> return OpenedStudio.Unreachable
            OpenResult.Failed -> return OpenedStudio.Failed
        }
        val document = page.document
        val opened = desk.open(
            PuzzleToOpen(id, document.json, page.history, places.read(id)?.at, ports.typing(), draws = true),
        )
        if (opened != OpenedPuzzle.OPEN) {
            page.close()
            return when (opened) {
                OpenedPuzzle.MADE_BY_NEWER -> OpenedStudio.MadeByNewer
                OpenedPuzzle.NO_DESK -> OpenedStudio.NoDesk(desk.state.value.trouble ?: EngineTrouble.BROKEN)
                else -> OpenedStudio.Damaged
            }
        }
        val puzzle = StudioPuzzle(page, desk, OpenPublishing(page, ports.publishing), places, ports.scope, ports.now)
        open = puzzle
        // Another device's changes came while the desk was opening, and it has to have them before the next letter: what it saves
        // is the whole puzzle.
        if (page.document != document) puzzle.took(page.document)
        return OpenedStudio.Open(puzzle)
    }

    private suspend fun notFound(id: String): OpenedStudio = try {
        if (puzzles.isDeleted(id)) OpenedStudio.Deleted else OpenedStudio.NotFound
    } catch (_: AccountUnreachable) {
        OpenedStudio.Unreachable
    }

    /** The puzzle's screen was left. It closes even when whoever asked is gone. */
    fun close() {
        closeOpen()
    }

    private fun closeOpen(): Job {
        wanted = null
        open?.isLeft = true
        return ports.scope.launch { turn.withLock { open?.let { if (it.isLeft || it.id != wanted) letGo(it) } } }
    }

    private suspend fun letGo(puzzle: StudioPuzzle) {
        puzzle.close()
        open = null
    }

    override suspend fun changed(document: StudioDocument) {
        open?.changed(document)
    }

    override fun show(panel: String, isField: Boolean) {
        open?.show(panel, isField)
    }

    override fun fault(text: String) = ports.onFault(text)

    // MARK: In front, and not

    /** In front it looks for news. Out of it, what is on screen is on the phone when this returns. */
    fun isInFront(isOn: Boolean) {
        open?.isInFront(isOn)
        looking?.cancel()
        if (!isOn) return puzzles.leaving()
        moment(Moment.LOOK)
        looking = ports.scope.launch {
            // What was just changed on another device may still be on its way, so the first looks come close together.
            for (wait in LOOKS) {
                delay(wait)
                moment(Moment.TICK)
            }
            while (true) {
                delay(LOOKS.last())
                moment(Moment.TICK)
            }
        }
    }

    fun isOnline() = moment(Moment.ONLINE)

    private fun moment(moment: Moment) {
        session.moment(moment)
        puzzles.moment(moment)
    }

    // MARK: In and out

    internal fun comeIn() {
        ending?.cancel()
        ending = null
    }

    /**
     * Nobody is in the Studio. What is open is on the phone when it has closed. The rest goes once what the account lacks has
     * been sent, or cannot be for now, unless somebody comes back first.
     */
    internal fun leave(isOver: () -> Unit) {
        if (ending != null) return
        isInFront(false)
        val closing = closeOpen()
        ending = ports.scope.launch {
            closing.join()
            puzzles.rest()
            desk.close()
            puzzles.close()
            stop()
            isOver()
        }
    }

    private companion object {
        /** The desk's own words, among the others this phone keeps. */
        const val DESK = "desk/"
        val LOOKS = listOf(1_000L, 2_000L, 3_000L, 10_000L)
    }
}
