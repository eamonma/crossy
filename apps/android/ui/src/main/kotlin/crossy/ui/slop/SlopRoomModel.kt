// A waiting room as this screen knows it (PROTOCOL.md section 12e, "When to ask"): asked for every two seconds
// while its person is looking, never from behind something else, and no more once there is a game. What this
// person does shows at once, and an answer that was on its way before they did it is dropped. The twin of
// apps/web/src/slop/waitStore.ts, with the patterns and the scenes the screen plays.

package crossy.ui.slop

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.design.RoomSlots
import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.CrewPerson
import crossy.protocol.SlopToken
import crossy.protocol.SlopWait
import crossy.slop.PlayedPatterns
import crossy.slop.SlopPattern
import crossy.slop.SlopScenes
import crossy.slop.SlopSuit
import crossy.slop.WaitScreen
import crossy.ui.crews.CrewChair
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Stable
class SlopRoomModel internal constructor(
    val roomId: String,
    internal val you: String,
    internal val port: SlopPort,
    private val lately: SlopLately,
    private val scope: CoroutineScope,
    private val now: () -> Long = System::currentTimeMillis,
    private val onAsked: () -> Unit = {},
) {
    sealed interface State {
        data object Loading : State

        /** What shows is the last there was, also while the network is away. */
        data object Open : State

        /** No such waiting room, or not one this person is in. */
        data object Gone : State
        data class Failed(val failure: SlopFailure) : State
    }

    var state by mutableStateOf<State>(State.Loading)
        private set
    var wait by mutableStateOf<SlopWait?>(null)
        private set

    /** The last call came to nothing. The puzzle is made by the server either way. */
    var isOffline by mutableStateOf(false)
        private set

    /** A press is out. */
    var isBusy by mutableStateOf(false)
        private set

    /** Why the last press came to nothing. */
    var problem by mutableStateOf<SlopFailure?>(null)
        private set

    /** The patterns, as the board shows them. */
    var played by mutableStateOf<PlayedPatterns?>(null)
        private set
    var scenes by mutableStateOf<SlopScenes?>(null)
        private set

    /** This screen has watched the ask for longer than puzzles usually take. It counts what it saw and
     *  compares no clocks, so it never says so wrongly. */
    var isLong by mutableStateOf(false)
        private set

    private class Picked(val askId: String, val start: Int)

    private var tag: String? = null

    /** Counts what this person has done here. */
    private var turn = 0

    /** The square picked and not yet kept by the server. */
    private var picked: Picked? = null
    private var isSending = false
    private var watchedAsk = ""
    private var watched = 0.0

    // MARK: What is true

    val isYours: Boolean get() = wait?.host == you
    val gameId: String? get() = wait?.gameId

    /** What `WaitScreen` says, but that the last patterns tried are still being shown for a moment after one is
     *  final. */
    val screen: WaitScreen? get() = wait?.let { WaitScreen.of(it, you) }
    val isSettled: Boolean get() = screen?.stage == WaitScreen.Stage.PATTERN && played?.isSettled == true
    val line: WaitScreen.Line
        get() {
            val screen = screen ?: return WaitScreen.Line.FINDING
            val isShowingTries = screen.stage == WaitScreen.Stage.PATTERN && !isSettled && screen.line != WaitScreen.Line.READY
            return if (isShowingTries) WaitScreen.Line.PLACING else screen.line
        }

    /** There is a pattern to show, tried or final. */
    val hasBoard: Boolean get() = played?.mask != null && screen?.line?.isOver == false

    /** The pattern the puzzle has, once it stands on this screen. */
    val pattern: SlopPattern? get() = if (isSettled) wait?.ask?.mask?.let(::SlopPattern) else null

    /** The words, as far as a joke or a picture may know them: never private ones, not even for whoever typed
     *  them, since theirs may not be the only eyes on the screen, and none once there is no puzzle. */
    val wordsForArt: String? get() = wait?.ask?.takeIf { !it.wordsPrivate && screen?.line?.isOver == false }?.words

    /** The colour each person will have in the room. */
    val slots: Map<String, Int>
        get() {
            val crew = wait?.crew?.people.orEmpty().associate { it.userId to it.slot }
            return RoomSlots.assign(inOrder = wait?.people.orEmpty().map { it.userId }, given = crew) + crew
        }

    /** The crew's table: a chair for each of its people, filled while they have the waiting room open. An empty
     *  one says only that its person is not here, never why (PROTOCOL.md section 12e). */
    val chairs: List<CrewChair>
        get() {
            val crew = wait?.crew ?: return emptyList()
            val here = wait?.people.orEmpty().filter { it.here }.map { it.userId }.toSet()
            return CrewChair.of(crew.people, you, here = null).map {
                it.copy(stands = if (it.id in here) CrewChair.Stands.UP else CrewChair.Stands.BACK, note = null)
            }
        }

    /** The crew's people who have not been here yet. */
    val toCome: List<CrewPerson>
        get() {
            val came = wait?.people.orEmpty().map { it.userId }.toSet()
            return wait?.crew?.people.orEmpty().filter { it.userId !in came }
        }
    val yourStart: Int? get() = wait?.people?.firstOrNull { it.userId == you }?.start

    // MARK: Asking the server

    /** Asks now and every two seconds, until whoever called stops looking or there is a game. */
    suspend fun keepLooking() {
        while (state != State.Gone && gameId == null) {
            look()
            delay(EVERY_MS)
        }
    }

    suspend fun look() {
        if (state == State.Gone || gameId != null) return
        val mine = turn
        val answer = port.wait(roomId, tag)
        if (mine != turn) return
        when (answer) {
            is SlopAnswer.Failed -> failed(answer.failure)
            is SlopAnswer.Got -> when (val said = answer.value) {
                SlopWaitAnswer.Unchanged -> isOffline = false
                is SlopWaitAnswer.Changed -> {
                    tag = said.tag
                    show(said.wait)
                }
            }
        }
    }

    private fun failed(failure: SlopFailure) {
        when {
            failure.has(APIErrorCode.SLOP_NOT_FOUND) -> {
                state = State.Gone
                lately.forget(roomId, you)
            }
            wait == null -> state = State.Failed(failure)
            else -> isOffline = true
        }
    }

    private fun show(answer: SlopWait) {
        val mine = picked?.takeIf { it.askId == answer.ask.askId }
        val next = if (mine == null) answer
        else answer.copy(people = answer.people.map { if (it.userId == you) it.copy(start = mine.start) else it })
        if (wait?.ask?.askId != next.ask.askId) {
            played = null
            scenes = null
            isLong = false
        }
        wait = next
        state = State.Open
        isOffline = false
        played = played?.hear(next.ask) ?: PlayedPatterns.of(next.ask)
        keepSceneInStep()
        if (next.gameId != null) lately.forget(roomId, you)
        else SlopToken.ofLink(next.link)?.let { lately.remember(SlopLatelyRoom(roomId, it, mine = next.host == you), you) }
    }

    // MARK: What a person does

    internal fun pick(cell: Int) {
        val wait = wait ?: return
        if (screen?.may?.contains(WaitScreen.Press.START) != true || pattern?.isOpen(cell) != true) return
        picked = Picked(wait.ask.askId, cell)
        show(wait)
        scope.launch { sendPicked() }
    }

    /** One at a time, and the last picked is the last sent. */
    private suspend fun sendPicked() {
        if (isSending) return
        isSending = true
        while (true) {
            val sent = picked ?: break
            port.start(sent.start, roomId)
            if (picked === sent) break
        }
        isSending = false
        picked = null
        did()
    }

    internal suspend fun keepWords(on: Boolean) {
        val asked = wait ?: return
        did()
        show(asked.keeping(on))
        val answer = port.keepWords(on, asked.ask.askId)
        did()
        problem = (answer as? SlopAnswer.Failed)?.failure
        if (problem != null) wait?.takeIf { it.ask.askId == asked.ask.askId }?.let { show(it.keeping(!on)) }
    }

    private fun SlopWait.keeping(on: Boolean) = copy(ask = ask.copy(wordsPrivate = on))

    /** Stop the puzzle being made. When it was finished first, the answer has its game. */
    internal suspend fun stop() {
        if (isBusy) return
        isBusy = true
        problem = null
        problem = stopped()
        isBusy = false
    }

    private suspend fun stopped(): SlopFailure? = settle(port.stop(roomId))

    /** Another try in this waiting room, with the same words or others. The one that is running is left alone
     *  when the person has had their puzzles: stopping it would lose it and get them nothing. */
    internal suspend fun askAgain(request: AskSlopRequest): SlopFailure? {
        try {
            if (!line.isOver) {
                (port.asking() as? SlopAnswer.Got)?.let { SlopWords.full(it.value, now()) }?.let { return it }
                stopped()?.let { return it }
                if (gameId != null) return null
            }
            return settle(port.ask(request, roomId))
        } finally {
            onAsked()
        }
    }

    internal suspend fun trySameWords() {
        val ask = wait?.ask ?: return
        val words = ask.words ?: return
        isBusy = true
        problem = askAgain(AskSlopRequest(words, ask.size, ask.level, keepsWords = ask.wordsPrivate))
        isBusy = false
    }

    private fun settle(answer: SlopAnswer<SlopWait>): SlopFailure? {
        did()
        if (answer is SlopAnswer.Got) show(answer.value)
        return (answer as? SlopAnswer.Failed)?.failure
    }

    /** The server has heard. What it says next is asked for whole. */
    private fun did() {
        turn += 1
        tag = null
    }

    // MARK: What the screen plays

    /** The next pattern, at the screen's own pace. */
    internal fun showNextPattern() {
        if (played?.hasNext != true) return
        played = played?.step()
        keepSceneInStep()
    }

    /** Straight to the pattern that is final. */
    internal fun showLastPattern() {
        played = played?.finish()
        keepSceneInStep()
    }

    /** One more joke. */
    internal fun nextScene() {
        if (line == WaitScreen.Line.READY || line.isOver) return
        scenes = scenes?.next(SlopSuit.of(line))
    }

    /** This much more of the wait has been watched. */
    internal fun watched(seconds: Double) {
        val ask = wait?.ask ?: return
        val usual = ask.usuallySeconds ?: return
        if (watchedAsk != ask.askId) watched = 0.0
        watchedAsk = ask.askId
        watched += seconds
        if (watched > usual * 1.25 && !line.isOver && line != WaitScreen.Line.READY) isLong = true
    }

    private fun keepSceneInStep() {
        val suit = SlopSuit.of(line)
        val on = scenes
        if (on == null) scenes = SlopScenes.of(suit) else if (on.now.step != suit) scenes = on.next(suit)
        if (line.isOver || line == WaitScreen.Line.READY) isLong = false
    }

    internal companion object {
        const val EVERY_MS = 2_000L
    }
}
