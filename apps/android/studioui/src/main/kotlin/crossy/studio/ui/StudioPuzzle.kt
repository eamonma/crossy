package crossy.studio.ui

import crossy.studio.StudioDocument
import crossy.studio.account.OpenPublishing
import crossy.studio.account.OpenPuzzle
import crossy.studio.account.PageState
import crossy.studio.account.PublishingState
import crossy.studio.account.PuzzleEditor
import crossy.studio.account.Room
import crossy.studio.account.RoomState
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskCommand
import crossy.studio.desk.DeskPart
import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskReview
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.studio.desk.DeskStory
import crossy.studio.desk.DeskWritten
import crossy.studio.desk.NoEngine
import crossy.studio.desk.PuzzleToOpen
import crossy.studio.desk.StudioDesk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * The open puzzle as its screen has it: the desk that works on it, the page that keeps it, and the step the maker is in. What a
 * press does, whether it can and what is said of it are the desk's.
 */
class StudioPuzzle internal constructor(
    private val page: OpenPuzzle,
    private val desk: StudioDesk,
    private val online: OpenPublishing,
    private val places: StudioPlaces,
    private val scope: CoroutineScope,
    now: () -> Long,
) : PuzzleEditor {
    val id: String get() = page.id
    val state: StateFlow<DeskState> get() = desk.state
    val kept: StateFlow<PageState> get() = page.state

    private val shownStep = MutableStateFlow(places.read(page.id)?.step ?: puzzle?.firstStep ?: DeskStep.THEME)
    val step: StateFlow<DeskStep> = shownStep.asStateFlow()

    /** Its screen has gone, and it is about to close. */
    internal var isLeft = false

    private val writing = MutableStateFlow(false)

    /** A clue is being written: its field has the keyboard. */
    val isWriting: StateFlow<Boolean> = writing.asStateFlow()

    private val listing = MutableStateFlow(false)

    /** Every word that fits is on screen, and not only the first of them. */
    val showsWords: StateFlow<Boolean> = listing.asStateFlow()

    private val puzzle: DeskPuzzle? get() = desk.state.value.puzzle
    private val entry: DeskPuzzle.Entry? get() = desk.state.value.run { place?.entry?.let { puzzle?.entries?.getOrNull(it) } }

    private val news = AccountNews(now)

    /** What there is to say of this puzzle and its maker's account. */
    internal val notice: StateFlow<AccountNotice?> get() = news.notice
    private val hearing = scope.launch { page.state.collect(news::hear) }

    val publishing: StateFlow<PublishingState> get() = online.state

    /** A press can be answered long after, when the maker is at another step. In Review it is on screen already. */
    private var isPublishing = online.state.value.publishing != null
    private val hearingPublished = scope.launch {
        online.state.collect {
            val isBusy = it.publishing != null
            if (isPublishing && !isBusy && shownStep.value != DeskStep.REVIEW) {
                news.say(it.stop?.let(AccountSays::NotPublished) ?: AccountSays.Published)
            }
            isPublishing = isBusy
        }
    }

    private val keepingPlace = scope.launch {
        desk.state.map { it.place?.run { PuzzleToOpen.At(cursor, direction) } }.distinctUntilChanged().collect { keepPlace() }
    }

    init {
        page.editor = this
        look()
    }

    private fun keepPlace() {
        val place = desk.state.value.place ?: return
        places.keep(id, StudioPlace(step.value, PuzzleToOpen.At(place.cursor, place.direction)))
    }

    // MARK: Pressing

    /** News is about what was just done, so it goes at the press after. */
    fun press(press: DeskPress) {
        news.isPressed()
        if (press.isKey) placeWaiting()
        val old = desk.state.value.says.filter { it.kind == DeskSaying.Kind.NEWS }
        desk.press(press)
        old.forEach { desk.press(DeskPress.dismiss(it.key)) }
    }

    fun run(command: String) = press(DeskPress.command(command))

    /** After the program could not be had: any press asks for it, and this one changes nothing. */
    fun startAgain() = listWords()

    /** As `press`. What was refused, in words; null when it was done, or there is no desk to ask, which the state says. */
    suspend fun pressed(press: DeskPress): String? = try {
        if (press.isKey) placeWaiting()
        desk.pressed(press).refused
    } catch (_: NoEngine) {
        null
    }

    /** Commands as they stand now, for a menu about to open. */
    suspend fun commands(ids: List<String>): List<DeskCommand> = try {
        desk.commands(ids)
    } catch (_: NoEngine) {
        emptyList()
    }

    /** What the last search did, for the grid to play. */
    internal suspend fun story(from: Int): DeskStory? = try {
        desk.story(from)
    } catch (_: NoEngine) {
        null
    }

    /** The letters a search found are in the grid on screen, and are the puzzle's now. */
    internal fun placed() = desk.press(DeskPress.placed())

    /**
     * They wait to be seen. With nobody looking they go in at once, and so they do at a key: a key is for the letters on screen,
     * and Backspace has to find the one it is pressed for.
     */
    private fun placeWaiting() {
        val run = desk.state.value.autofill?.run ?: return
        if (run.status == DeskAutofill.Run.Status.ENDED && !run.placed) placed()
    }

    /** What would become of these words as a theme entry. */
    suspend fun written(words: String): DeskWritten? = try {
        desk.written(words)
    } catch (_: NoEngine) {
        null
    }

    // MARK: What is begun

    /** When the black key was last pressed by itself, and whether that changed the grid. */
    private var blackAt: Long? = null
    private var blackChanged: Deferred<Boolean>? = null

    /**
     * As Shift is: one press for the square in hand, two quick presses for every square pressed from then on, and one press to
     * stop. The second of two takes back what the first did: two presses ask for the key and not for a black square.
     */
    fun blackKey(at: Long) {
        if (desk.state.value.place?.tool == DeskPlace.Tool.BLACK_SQUARES) return run("tool.select")
        val before = blackAt
        if (before == null || at - before > TWICE) {
            blackAt = at
            // In its turn before whatever is pressed next.
            blackChanged = scope.async(start = CoroutineStart.UNDISPATCHED) { pressed(DeskPress.key(".")) == null }
            return
        }
        blackAt = null
        scope.launch {
            if (blackChanged?.await() == true) run("history.undo")
            run("tool.blackSquares")
        }
    }

    /** What the Back button ends before it leaves the page. */
    fun endWhatIsBegun() = letGo()

    /** Everything that was pressed is done. */
    internal suspend fun settle() = desk.settle()

    // MARK: The steps

    fun go(next: DeskStep) {
        if (next == step.value) return
        letGo()
        shownStep.value = next
        writing.value = false
        listing.value = false
        keepPlace()
        look()
        // Clues opens on a clue to write, unless one is in hand.
        val isInHand = entry?.run { letters != null && clue == null } == true
        if (next == DeskStep.CLUES && !isInHand && puzzle?.entries.orEmpty().any { it.letters != null && it.clue == null }) {
            press(DeskPress.nextClue())
        }
    }

    /** What belongs to the step being left stays there. */
    private fun letGo() {
        val now = desk.state.value
        if (now.hand != null) run("hand.cancel")
        val place = now.place ?: return
        if (place.rebus != null) press(DeskPress.key("Escape"))
        if (place.asking != null) press(DeskPress.key("Escape"))
        if (place.tool == DeskPlace.Tool.BLACK_SQUARES) run("tool.select")
        if (place.area != null || place.selecting) run("select.none")
    }

    fun write(isOn: Boolean) {
        writing.value = isOn
    }

    fun showWords(isOn: Boolean) {
        listing.value = isOn
        listWords()
    }

    private fun listWords() = desk.press(
        DeskPress.listWords(limit = if (step.value != DeskStep.FILL) null else if (listing.value) ALL_WORDS else WORDS),
    )

    /** The keyboard's Next: the next entry with no clue, or the keyboard goes when there is none. */
    suspend fun writeNext() {
        if (pressed(DeskPress.nextClue()) != null) writing.value = false
    }

    /** Have the desk tell what this step shows, and no more: each part costs a moment at every letter. */
    private fun look() {
        val now = step.value
        val own = when (now) {
            DeskStep.FILL -> DeskPart.WORDS
            DeskStep.CLUES -> DeskPart.CLUES
            DeskStep.REVIEW -> DeskPart.REVIEW
            DeskStep.THEME -> null
        }
        desk.shows = setOfNotNull(DeskPart.PUZZLE, DeskPart.PLACE, DeskPart.HAND, DeskPart.SAYS, DeskPart.AUTOFILL, own)
        desk.watches = ALWAYS + OWN[now].orEmpty()
        desk.fills = now == DeskStep.THEME || now == DeskStep.FILL
        listWords()
    }

    /** A command wants this on screen. */
    internal fun show(panel: String, isField: Boolean) {
        go(if (panel == "fill") DeskStep.FILL else DeskStep.CLUES)
        if (panel == "fill") showWords(true) else if (isField) writing.value = true
    }

    // MARK: Review, and publishing

    /** How often each thing in the list was pressed, which goes to its next place each time. */
    private val visited = mutableMapOf<String, Int>()
    private fun next(id: String, count: Int): Int = (visited[id] ?: -1).plus(1).also { visited[id] = it } % count

    internal fun goTo(row: DeskReview.Row) {
        if (row.about != DeskStep.REVIEW) go(row.about)
        val place = row.places.ifEmpty { return }.let { it[next(row.id, it.size)] }
        val entry = puzzle?.entries.orEmpty().indexOfFirst { it.dir == place.dir && it.squares.first() == place.square }
        press(if (entry >= 0) DeskPress.entry(entry) else DeskPress.square(place.square))
    }

    internal fun goToClueWarning() {
        go(DeskStep.CLUES)
        scope.launch {
            desk.settle()
            val warned = desk.state.value.clues?.warnings.orEmpty().withIndex().filter { it.value.isNotEmpty() }.map { it.index }
            if (warned.isNotEmpty()) press(DeskPress.entry(warned[next("clues", warned.size)]))
        }
    }

    /** What is on screen, tidied, is what is published. */
    internal fun publish() {
        scope.launch {
            press(DeskPress.leaveClue())
            try {
                desk.settle()
            } catch (_: NoEngine) {
                // Everything typed is on the page already.
            }
            online.publish()
        }
    }
    internal fun withdraw() {
        scope.launch { online.withdraw() }
    }

    /** The room that was started. Null: none was, and `publishing` says why. */
    internal suspend fun startRoom(): Room? {
        online.startRoom()
        return (online.state.value.room as? RoomState.Open)?.room?.takeIf { online.state.value.stop == null }
    }

    // MARK: Keeping it

    /** On the phone when this returns, or `kept` says why not. The next letter waits for it. */
    internal suspend fun changed(document: StudioDocument) {
        page.changed(document)
        page.written()
    }

    override suspend fun isQuiet() = desk.isQuiet()
    override fun took(document: StudioDocument) = desk.take(document)
    override val steps: String? get() = desk.steps

    suspend fun saveAgain() = page.save()

    /** It was deleted on another device: bring it back with what is here. */
    suspend fun restore() = page.restore()
    internal fun putNoticeAway() = news.putAway()
    internal fun say(trouble: ListTrouble?) {
        if (trouble != null) news.say(AccountSays.Failed(trouble))
    }
    internal fun sayInFull(says: AccountSays) = news.say(says, inFull = true)

    /** The app is on screen, or is not. Off it nobody fills, and the word list goes after a while. */
    internal fun isInFront(isOn: Boolean) {
        if (!isOn) placeWaiting()
        desk.fills = isOn && (step.value == DeskStep.THEME || step.value == DeskStep.FILL)
    }

    /** What was being written is tidied first, and that is saved too. */
    internal suspend fun close() {
        placeWaiting()
        try {
            desk.finish()
        } catch (_: NoEngine) {
            // Everything typed is on the phone. It is only not tidied.
        }
        keepingPlace.cancel()
        hearing.cancel()
        hearingPublished.cancel()
        online.close()
        page.close()
    }

    private companion object {
        /** As many words as anybody looks through in a row, and in a list. */
        const val WORDS = 40
        const val ALL_WORDS = 200

        /** Two presses this close, in milliseconds, are one of their own. */
        const val TWICE = 420L

        /** The commands with a button on screen in every step, and in one. */
        val ALWAYS = setOf("history.undo", "history.redo", "autofill.stop", "fill.acceptAll", "fill.clearAll", "autofill.longer")
        val OWN = mapOf(
            DeskStep.THEME to setOf("autofill.build", "hand.cancel", "hand.turn", "hand.place"),
            DeskStep.FILL to setOf("autofill.grid", "fill.accept", "autofill.area", "fill.acceptArea", "fill.clearArea", "select.none", "fill.rebus"),
        )
    }
}
