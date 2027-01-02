package crossy.studio.ui

import crossy.studio.StudioDocument
import crossy.studio.account.OpenPuzzle
import crossy.studio.account.PageState
import crossy.studio.account.PuzzleEditor
import crossy.studio.desk.DeskPart
import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.studio.desk.DeskWritten
import crossy.studio.desk.NoEngine
import crossy.studio.desk.PuzzleToOpen
import crossy.studio.desk.StudioDesk
import kotlinx.coroutines.CoroutineScope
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
    private val places: StudioPlaces,
    scope: CoroutineScope,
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

    private val puzzle: DeskPuzzle? get() = desk.state.value.puzzle
    private val entry: DeskPuzzle.Entry? get() = desk.state.value.run { place?.entry?.let { puzzle?.entries?.getOrNull(it) } }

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
        val old = desk.state.value.says.filter { it.kind == DeskSaying.Kind.NEWS }
        desk.press(press)
        old.forEach { desk.press(DeskPress.dismiss(it.key)) }
    }

    fun run(command: String) = press(DeskPress.command(command))

    /** As `press`. What was refused, in words; null when it was done, or there is no desk to ask, which the state says. */
    suspend fun pressed(press: DeskPress): String? = try {
        desk.pressed(press).refused
    } catch (_: NoEngine) {
        null
    }

    /** What would become of these words as a theme entry. */
    suspend fun written(words: String): DeskWritten? = try {
        desk.written(words)
    } catch (_: NoEngine) {
        null
    }

    // MARK: The steps

    fun go(next: DeskStep) {
        if (next == step.value) return
        letGo()
        shownStep.value = next
        writing.value = false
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
        if (place.asking != null) press(DeskPress.key("Escape"))
        if (place.tool == DeskPlace.Tool.BLACK_SQUARES) run("tool.select")
        if (place.area != null) run("select.none")
    }

    fun write(isOn: Boolean) {
        writing.value = isOn
    }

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
        desk.press(DeskPress.listWords(limit = WORDS.takeIf { now == DeskStep.FILL }))
    }

    /** A command wants this on screen. */
    internal fun show(panel: String, isField: Boolean) {
        go(if (panel == "fill") DeskStep.FILL else DeskStep.CLUES)
        if (isField && panel != "fill") writing.value = true
    }

    // MARK: Keeping it

    /** On the phone when this returns, or `kept` says why not. The next letter waits for it. */
    internal suspend fun changed(document: StudioDocument) {
        page.changed(document)
        page.written()
    }

    override fun took(document: StudioDocument) = desk.take(document)
    override val steps: String? get() = desk.steps

    suspend fun saveAgain() = page.save()

    /** The app is on screen, or is not. Off it nobody fills, and the word list goes after a while. */
    internal fun isInFront(isOn: Boolean) {
        desk.fills = isOn && (step.value == DeskStep.THEME || step.value == DeskStep.FILL)
    }

    /** What was being written is tidied first, and that is saved too. */
    internal suspend fun close() {
        try {
            desk.finish()
        } catch (_: NoEngine) {
            // Everything typed is on the phone. It is only not tidied.
        }
        keepingPlace.cancel()
        page.close()
    }

    private companion object {
        /** As many words as anybody reads through. */
        const val WORDS = 40

        /** The commands with a button on screen in every step, and in one. */
        val ALWAYS = setOf("history.undo", "history.redo", "autofill.stop", "fill.acceptAll", "fill.clearAll", "autofill.longer")
        val OWN = mapOf(DeskStep.THEME to setOf("autofill.build"), DeskStep.FILL to setOf("autofill.grid", "fill.accept"))
    }
}
