package crossy.studio.account

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.openDocument
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** The screen's own copy of the open puzzle, which knows how to undo. */
interface PuzzleEditor {
    /** A document with another device's changes in it is the puzzle now. The undo steps end here. */
    fun took(document: StudioDocument)

    /**
     * Returns when nothing pressed is still on its way to `OpenPuzzle.changed`. What is on its way was pressed on the document as
     * it is, and is the whole puzzle: another document put in its place first would be lost under it. Whoever asks goes on in the
     * same turn of the thread, before anything else can be pressed.
     */
    suspend fun isQuiet()

    /** The undo steps for the document last given to `OpenPuzzle.changed`. Null: not known yet, and the saved ones stay. */
    val steps: String?
}

sealed interface SaveState {
    data object Saved : SaveState
    data object Saving : SaveState

    /** The puzzle is not on the phone as it is on screen. */
    data class Failed(val why: SaveFailure) : SaveState
}

/** What a screen shows of where an open puzzle is kept. */
data class PageState(
    val document: StudioDocument,
    val saving: SaveState = SaveState.Saved,
    /** Where it stands with the maker's account. Null: whoever is here keeps puzzles on this phone. */
    val account: SyncNotice? = null,
    /**
     * The puzzle was saved before what was here could be, or before what it was last closed with. That is a puzzle of its own,
     * by this id.
     */
    val copyId: String? = null,
    /** Someone else has signed in since it was opened. It is not theirs to see (INV-S10): the screen closes. */
    val isSomeoneElses: Boolean = false,
)

/**
 * One puzzle, open on this phone: what is on screen, saved here at every change and kept in step with the account. The twin
 * of apps/web/src/studio/store/openPuzzle.ts and saveLoop.ts. A browser has tabs that take turns to edit; an app is one, so
 * here there is no turn to wait for.
 */
class OpenPuzzle internal constructor(stored: StoredPuzzle, document: StudioDocument, internal val puzzles: MakerPuzzles) :
    WorkingCopy {
    val id: String = stored.id

    /** The undo steps it was last saved with. */
    val history: String? = stored.history
    var editor: PuzzleEditor? = null

    private val shown = MutableStateFlow(PageState(document))
    val state: StateFlow<PageState> = shown.asStateFlow()
    override val document: StudioDocument get() = shown.value.document
    internal val account: SyncNotice? get() = shown.value.account

    /** Told when `account` changes, who is signed in, or the page closes. */
    internal val changed = Listeners()

    /** A good moment to ask again for what got no answer. */
    internal val woken = Listeners()

    private val device = puzzles.device
    private val time = puzzles.time
    private val writer = PuzzleWriter(stored.id, stored.revision)
    internal var isClosed = false
        private set

    /** Whose it is, as far as this page has heard. */
    internal var owner: String? = null
        private set

    /** Goes up with every change to the document. */
    private var turn = 0

    /** The last change saved, and the last one saved with its undo steps. */
    private var saved = 0
    private var savedSteps = 0

    /** It has had another device's changes since, and the undo steps ended there. */
    private var hasNoSteps = false
    private var isKeepingBoth = false

    /** What is here is also in `UnsavedPuzzles`, until it is saved. */
    private var isPutBy = false
    private var running: Job? = null
    private var pause: Job? = null

    internal var sync: RunningSync? = null
        private set

    /** Counts the times syncing started or stopped, so that a late start knows it is late. */
    private var following = 0
    private var isStarting = false

    /** Something changed while `follow` was asking, so what it hears may be old. */
    private var asksAgain = false

    // MARK: Saving on the phone

    /**
     * The maker changed the puzzle. It is on its way to the phone's storage before this returns, and to the account after.
     */
    fun changed(to: StudioDocument) {
        if (isClosed || to == document) return
        turnTo(to)
        write()
        saveStepsSoon()
        sync?.edited()
    }

    /** What has been changed so far is on the phone, or cannot be for now, which `state` says. */
    suspend fun written() {
        val mine = turn
        while (saved < mine) (running ?: return).join()
    }

    private fun turnTo(document: StudioDocument) {
        shown.update { it.copy(document = document) }
        turn += 1
    }

    private fun say(saving: SaveState) = shown.update { it.copy(saving = saving) }

    private fun write() {
        if (running == null && turn > saved) start(withSteps = false)
    }

    private fun saveStepsSoon() {
        pause?.cancel()
        pause = time.after(PAUSE_FOR_STEPS) { time.launch { flush() } }
    }

    private fun offer(withSteps: Boolean) {
        if (turn > saved) say(SaveState.Saving)
        val steps = if (withSteps) editor?.steps ?: "".takeIf { hasNoSteps } else null
        writer.offer(PuzzleWriter.Copy(turn, document, withSteps && areStepsKnown, steps))
    }

    private fun start(withSteps: Boolean): Job {
        offer(withSteps)
        return time.launch {
            val written = device.ask(writer::write)
            running = null
            // What was typed while it was being written follows at once.
            if (take(written)) write()
        }.also { running = it }
    }

    /** False: it was not saved. The next change tries again, or `save`. */
    private fun take(written: PuzzleWriter.Written?): Boolean {
        when (val result = written?.result) {
            null -> return true
            is SaveResult.Saved -> {
                saved = maxOf(saved, written.turn)
                if (written.withSteps) savedSteps = maxOf(savedSteps, written.turn)
                if (saved == turn) isSaved()
                return true
            }
            is SaveResult.Failed -> say(SaveState.Failed(result.why))
            is SaveResult.ChangedElsewhere -> keepBoth(result.current)
        }
        return false
    }

    private fun isSaved() {
        say(SaveState.Saved)
        if (isPutBy) device.database.unsaved.forget(id)
        isPutBy = false
    }

    private val areStepsKnown: Boolean get() = editor.let { it == null || it.steps != null }
    private val isAllWritten: Boolean get() = turn <= saved && (turn <= savedSteps || !areStepsKnown)

    /** Everything on the phone, with the undo steps. False: it could not be. */
    private suspend fun flush(): Boolean {
        while (!isClosed && !isAllWritten) {
            running?.join()
            if (running != null || isAllWritten) continue
            val before = writer.revision
            start(withSteps = true).join()
            if (writer.revision == before) return false
        }
        running?.join()
        return saved == turn
    }

    /** INV-S6: the saved copy stands, and the one that lost is kept as a puzzle of its own. */
    private fun keepBoth(current: StoredPuzzle) {
        if (isKeepingBoth) return
        isKeepingBoth = true
        time.launch {
            quiet()
            val ours = document
            val theirs = (openDocument(current.document) as? Opened.Document)?.document
            val copy = theirs?.let { ifStored { puzzles.create(ours, copyOf = id) } }
            isKeepingBoth = false
            if (theirs == null || copy == null) {
                // No room for the copy either. It stays on screen, and says why it is not saved.
                say(SaveState.Failed(SaveFailure.UNAVAILABLE))
                if (isClosed) putBy()
                return@launch
            }
            shown.update { it.copy(copyId = copy) }
            writer.adopt(current.revision)
            replace(theirs)
            saved = turn
            isSaved()
            refollow()
        }
    }

    // MARK: What could not be saved

    /** Write down what is not saved, for the next time the puzzle opens. */
    private fun putBy() {
        device.database.unsaved.keep(id, Unsaved(writer.revision, document.json))
        isPutBy = true
    }

    /**
     * Take up what was typed as this puzzle's page last closed. If the puzzle was saved since, that stands, and what was typed
     * is kept as a puzzle of its own (INV-S6).
     */
    internal fun takeUp() {
        val unsaved = device.database.unsaved
        val left = unsaved.read(id) ?: return
        val ours = when (val opened = openDocument(left.document)) {
            is Opened.Document -> opened.document
            // A newer app left it, and can read it (INV-S9).
            Opened.MadeByNewer -> return
            is Opened.Damaged -> return unsaved.forget(id)
        }
        // Its save landed after all.
        if (ours == document) return unsaved.forget(id)
        if (left.after == writer.revision) {
            isPutBy = true
            turnTo(ours)
            write()
            return saveStepsSoon()
        }
        time.launch {
            // Without room for a copy, it is still there for the next time.
            val copy = ifStored { puzzles.create(ours, copyOf = id) } ?: return@launch
            // What could not be saved since may be there by now.
            if (unsaved.read(id) == left) unsaved.forget(id)
            if (!isClosed) shown.update { it.copy(copyId = copy) }
        }
    }

    private fun replace(document: StudioDocument) {
        turnTo(document)
        hasNoSteps = true
        editor?.took(document)
    }

    // MARK: What the screen can ask

    /** Save now: after a failure, or before leaving. */
    suspend fun save() {
        sync?.now()
        flush()
    }

    /** See what the account has now. */
    fun look() {
        sync?.look()
    }

    /**
     * The app may be about to go. Everything is on the phone, with its undo steps, when this returns, and what the account
     * lacks is on its way.
     */
    internal fun leaving() {
        if (isClosed) return
        saveNow()
        sync?.now()
    }

    private fun saveNow() {
        if (isAllWritten) return
        offer(withSteps = true)
        take(device.askNow(writer::write))
        // One that lost to another save is on its way to a puzzle of its own.
        if (turn > saved && !isKeepingBoth) putBy()
    }

    /** The puzzle was deleted on another device: bring it back, with what is here. */
    suspend fun restore() {
        ifStored { puzzles.restore(id) }
        write()
        sync?.restore()
    }

    fun close() {
        if (isClosed) return
        saveNow()
        isClosed = true
        pause?.cancel()
        unfollow()
        // What is not sent yet goes from the list of puzzles.
        puzzles.closed(this)
        changed.tell()
    }

    // MARK: The account's copy

    private fun say(notice: SyncNotice?) {
        if (notice == account) return
        shown.update { it.copy(account = notice) }
        changed.tell()
    }

    private fun unfollow() {
        following += 1
        sync?.stop()
        sync = null
        say(notice = null)
    }

    /** Start from what the phone remembers now, whatever was known before. */
    internal fun refollow() {
        unfollow()
        isStarting = false
        time.launch {
            follow()
            changed.tell()
            woken.tell()
        }
        changed.tell()
    }

    /** Something on the phone changed: the puzzle may have been given to the account just now, for the first time or again. */
    internal fun deviceChanged() {
        val status = sync?.notice?.status
        when {
            isStarting -> asksAgain = true
            status == null || status == SyncStatus.Gone -> time.launch { follow() }
        }
    }

    private suspend fun follow() {
        do {
            if (isClosed) return
            val mine = following
            isStarting = true
            val (owner, sync, stands) = puzzles.follow(this)
            if (mine != following) {
                sync?.stop()
                return
            }
            this.owner = owner
            val account = puzzles.session.now.account
            shown.update { it.copy(isSomeoneElses = owner != null && account != null && owner != account) }
            isStarting = false
            // What was heard may be older than what changed meanwhile, unless it follows the account from now on anyway.
            val isOld = asksAgain && sync == null
            asksAgain = false
            if (!isOld) goOnWith(sync, stands)
        } while (isOld)
    }

    /** `stands`: what to say when nothing is sent. */
    private fun goOnWith(started: RunningSync?, stands: SyncStatus?) {
        sync?.stop()
        sync = started
        if (started == null) return say(stands?.let { SyncNotice(it, clashes = 0, isThere = false, held = null) })
        started.changed.add { if (started === sync) say(started.notice) }
        say(started.notice)
        started.look()
    }

    // MARK: As syncing has it

    override suspend fun quiet() {
        if (!isClosed) editor?.isQuiet()
    }

    override fun show(document: StudioDocument) = replace(document)

    override suspend fun store(): Int? = if (!isClosed && flush()) writer.revision else null

    internal companion object {
        /** A pause this long is time to save the undo steps, which can be two hundred times the size of the puzzle. */
        const val PAUSE_FOR_STEPS = 1_500L
    }
}
