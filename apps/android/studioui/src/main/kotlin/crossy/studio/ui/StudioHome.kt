package crossy.studio.ui

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.account.AccountFull
import crossy.studio.account.AccountUnreachable
import crossy.studio.account.KeptWords
import crossy.studio.account.MakerPuzzles
import crossy.studio.account.Moment
import crossy.studio.account.OpenResult
import crossy.studio.account.Shelf
import crossy.studio.account.ShownPuzzle
import crossy.studio.account.StorageFailed
import crossy.studio.account.StudioSession
import crossy.studio.desk.DeskListener
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskOutside
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.EngineTrouble
import crossy.studio.desk.NoEngine
import crossy.studio.desk.OpenedPuzzle
import crossy.studio.desk.PuzzleToOpen
import crossy.studio.desk.ScriptHost
import crossy.studio.desk.StudioDesk
import crossy.studio.desk.StudioFiles
import crossy.studio.openDocument
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** What the app gives the Studio. `scope` has the main dispatcher, and lives as long as the app. */
class StudioPorts(
    val scope: CoroutineScope,
    val puzzles: MakerPuzzles,
    val session: StudioSession,
    val host: ScriptHost,
    val files: StudioFiles,
    /** What a maker chose, and where each puzzle was left. */
    val words: KeptWords,
    /** How the cursor moves, by the choices in Settings. */
    val typing: () -> DeskTyping,
    /** The Studio's program failed. The text can hold what is in the puzzle, so it is never logged or sent. */
    val onFault: (String) -> Unit = {},
)

data class StudioListing(
    val kept: List<ShownPuzzle> = emptyList(),
    val deleted: List<ShownPuzzle> = emptyList(),
    /** Read once at least, so an empty list is known to be empty. */
    val isRead: Boolean = false,
    /** New puzzles go to an account by themselves. */
    val isKeeping: Boolean = false,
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
class StudioHome(private val ports: StudioPorts) : DeskListener {
    private val puzzles = ports.puzzles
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
    private val stop = puzzles.changed.add(::read)

    init {
        read()
    }

    // MARK: The list

    private fun read() {
        ports.scope.launch {
            val account = ports.session.now.account
            val (kept, deleted) = try {
                puzzles.list(Shelf.KEPT) to puzzles.list(Shelf.DELETED)
            } catch (_: StorageFailed) {
                return@launch
            }
            // One person's list is never another's to see (INV-S10).
            if (ports.session.now.account == account) shown.value = StudioListing(kept, deleted, isRead = true, puzzles.isKeeping)
        }
    }

    /** Pulled down. */
    suspend fun refresh(): ListTrouble? {
        if (ports.session.now.account == null) return null
        return if (puzzles.refresh()) null else ListTrouble.UNREACHABLE
    }

    suspend fun remove(id: String): ListTrouble? = attempt { puzzles.remove(id) }
    suspend fun restore(id: String): ListTrouble? = attempt { puzzles.restore(id) }
    suspend fun saveToAccount(id: String): ListTrouble? = attempt { puzzles.saveToAccount(id) }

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
        val opened = desk.open(
            PuzzleToOpen(id, page.document.json, page.history, places.read(id)?.at, ports.typing(), draws = true),
        )
        if (opened != OpenedPuzzle.OPEN) {
            page.close()
            return when (opened) {
                OpenedPuzzle.MADE_BY_NEWER -> OpenedStudio.MadeByNewer
                OpenedPuzzle.NO_DESK -> OpenedStudio.NoDesk(desk.state.value.trouble ?: EngineTrouble.BROKEN)
                else -> OpenedStudio.Damaged
            }
        }
        return OpenedStudio.Open(StudioPuzzle(page, desk, places, ports.scope).also { open = it })
    }

    private suspend fun notFound(id: String): OpenedStudio = try {
        if (puzzles.isDeleted(id)) OpenedStudio.Deleted else OpenedStudio.NotFound
    } catch (_: AccountUnreachable) {
        OpenedStudio.Unreachable
    }

    /** The puzzle's screen was left. It closes even when whoever asked is gone. */
    fun close() {
        wanted = null
        open?.isLeft = true
        ports.scope.launch { turn.withLock { open?.let { if (it.isLeft || it.id != wanted) letGo(it) } } }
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
        ports.session.moment(moment)
        puzzles.moment(moment)
    }

    /** Nobody is in the Studio. What is open is closed and sent, or is not for now, and then everything ends. */
    suspend fun leave() {
        looking?.cancel()
        turn.withLock { open?.let { letGo(it) } }
        desk.close()
        puzzles.rest()
        puzzles.close()
        stop()
    }

    private companion object {
        /** The desk's own words, among the others this phone keeps. */
        const val DESK = "desk/"
        val LOOKS = listOf(1_000L, 2_000L, 3_000L, 10_000L)
    }
}
