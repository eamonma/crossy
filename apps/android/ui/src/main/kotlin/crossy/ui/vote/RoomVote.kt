// A room's check vote, all of it but what is drawn (PROTOCOL.md section 10; design/check-vote/UX.md): asking the room,
// the vote that is open and the reader's side of it, what it came to, and the marks of a pass, with what is felt and
// what a screen reader is told at each. RoomScreen makes one and says where VoteLayer stands, and that is all it knows.
//
// What else in the room cares about a vote:
//   The keyboard: its keys are told here ([press]), and give way as [turn] says.
//   The board: how the wrong squares stand now is [marks].
//   The clue bar: it is told what has its words and its end, and who is before whom is decided there (ClueBarState).
//   Everything else the person does in the room is told here ([act]).

package crossy.ui.vote

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import crossy.protocol.CheckVoteCastMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.store.GameStore
import crossy.store.SyncState
import crossy.store.VoteClosed
import crossy.store.VoteView
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import crossy.ui.copy.Copy
import crossy.ui.inplace.ClueBarState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** How the marks on the wrong squares are on the board now. A pass holds them back for a breath, and washes them in. */
internal enum class CheckMarks { STANDING, HELD, WASHING }

@Stable
internal class RoomVote(
    private val store: GameStore,
    /** How many squares take a letter. */
    private val squares: Int,
    private val bar: ClueBarState,
    private val scope: CoroutineScope,
    private val haptics: () -> SolveHapticPlayer,
    /** What a screen reader is told. */
    private val tell: (String) -> Unit,
    /** The clue bar's words are about to be the vote's, so a message that has them goes on. */
    private val takeWords: () -> Unit,
    private val isStill: () -> Boolean,
    val keys: VoteKeys = VoteKeys(scope),
    private val wallMillis: () -> Long = System::currentTimeMillis,
) {
    /** The vote that is open, as the store has it. One of the reader's alone is none (D32). */
    var open by mutableStateOf<VoteView?>(null)
        private set
    val me: String? get() = store.render.value.selfUserId

    /** The keyboard, on its way to two keys and back. */
    val turn = KeyTurn(scope)

    /** What the last vote came to, for the clue bar: there until the person does something in the room, so that whoever
     *  looked away reads it when they look back. */
    var result by mutableStateOf<VoteCameTo?>(null)
        private set
    var marks by mutableStateOf(CheckMarks.STANDING)
        private set

    private var hasActed = false
    private var isRead = false
    private var isAwaitingMarks = false

    private var hurrying: Job? = null
    private var reading: Job? = null
    private var waiting: Job? = null
    private var revealing: Job? = null

    init {
        keys.cast = { vote, approve, id -> store.castCheckVote(approve, commandId = id, voteSeq = vote) }
        keys.onFelt = ::feel
        keys.onWord = { tell(VoteWords.said(it)) }
        keys.face.onFelt = { if (it == null) haptics().keyTick() else feel(it) }
    }

    private fun feel(haptic: SolveHaptic) = haptics().play(haptic)

    // MARK: The store

    /** The store has one listener for each of these, and for all five it is the room's vote. They come before the render
     *  that has what they say, and never for what a snapshot had. */
    fun listen() {
        store.onVoteOpened = ::opened
        store.onVoteCast = ::cast
        store.onVoteClosed = ::closed
        store.onPuzzleChecked = { checked(it.wrongCells.size) }
        store.onRefused = { keys.refused(it.code, it.commandId) }
    }

    fun leave() {
        store.onVoteOpened = null
        store.onVoteCast = null
        store.onVoteClosed = null
        store.onPuzzleChecked = null
        store.onRefused = null
        for (job in listOf(hurrying, reading, waiting, revealing)) job?.cancel()
    }

    /** What the store has, for as long as the room is there. */
    suspend fun follow() = coroutineScope {
        launch { store.render.map { it.checkVote }.distinctUntilChanged().collect(::found) }
        launch {
            store.welcomes.filter { it > 0 }.collect {
                found(store.render.value.checkVote)
                keys.reconnected()
            }
        }
        // Marks that were on their way are lost with the connection: the board of the next snapshot has them, and no
        // event says so.
        launch { store.render.map { it.sync }.distinctUntilChanged().filter { it != SyncState.LIVE }.collect { forgetMarks() } }
    }

    // MARK: Asking

    /** Asks the room to check its puzzle. Of a full board, looked at again as the hold is done: a friend may have emptied
     *  a square under it. */
    fun propose() {
        if (store.render.value.filledCount == squares) store.checkPuzzle()
    }

    // MARK: The vote

    private fun opened(event: CheckVoteOpenedMessage) {
        val vote = VoteView.opened(event)
        if (vote.isSolo) return
        forgetMarks()
        revealing?.cancel()
        marks = CheckMarks.STANDING
        stand(vote, OpenVote.endOfNew(event.at, event.expiresAt, keys.face.time()), isNew = true)
        feel(SolveHaptic.VOTE_OPENED)
        tell(VoteWords.opened(model(vote)))
    }

    /** As the store has it. One that was there before the reader opens with no beat. */
    private fun found(vote: VoteView?) {
        if (vote == null || vote.isSolo) stand(null, end = null)
        else stand(vote, OpenVote.endOfFound(vote.expiresAt, wallMillis(), keys.face.time()))
    }

    private fun stand(vote: VoteView?, end: Double?, isNew: Boolean = false) {
        val was = keys.vote
        open = vote
        keys.stand(vote?.let { OpenVote.of(it, me, end) }, isNew)
        val now = keys.vote
        if (now != null && now.id != was?.id) clearResult()
        if (now?.id != was?.id || now?.end != was?.end) hurry(now?.end)
    }

    /** Whoever does not see a face fall is told. */
    private fun hurry(end: Double?) {
        hurrying?.cancel()
        val wait = (end ?: return) - keys.face.time() - HURRY
        if (wait <= 0) return
        hurrying = after((wait * 1000).toLong()) { if (keys.hasAnswerToGive) tell(Copy.check.vote.announce.tenSeconds) }
    }

    /** The reader's own ballot was felt as it was given here. */
    private fun cast(event: CheckVoteCastMessage) {
        if (event.by != me || keys.mine == null) feel(SolveHaptic.VOTE_BALLOT)
    }

    private fun closed(event: VoteClosed) {
        // The render still has the vote as it was.
        val vote = store.render.value.checkVote
        // Here as well as in [found], which is told nothing of a vote that opened and ended between two looks at the store.
        stand(null, end = null)
        if (vote == null || vote.isSolo) return
        val act = CheckVoteAct.ofClose(event.outcome, event.reason, model(vote).viewerRole, vote.approvals.size, vote.needed)
        act.haptic?.let(::feel)
        say(act)
        if (act == CheckVoteAct.Checking) awaitMarks()
    }

    private fun model(vote: VoteView) =
        CheckVoteModel.of(vote, me) { id -> store.render.value.participants.firstOrNull { it.userId == id }?.displayName }

    // MARK: The keyboard

    /** A letter's key, or one on a hardware keyboard. */
    fun press() = turn.press()

    // MARK: What it came to

    private fun say(act: CheckVoteAct) {
        VoteWords.closed(act)?.let(tell)
        result = VoteWords.said(act) ?: return
        takeWords()
        bar.sayResult(true)
        hasActed = false
        isRead = false
        reading?.cancel()
        reading = after(LEAST_MS) {
            isRead = true
            goOn()
        }
    }

    /** The person did something in the room: a key, a square, a swipe. */
    fun act() {
        hasActed = true
        goOn()
    }

    private fun goOn() {
        if (hasActed && isRead && result?.isPassing == false) clearResult()
    }

    private fun clearResult() {
        reading?.cancel()
        result = null
        bar.sayResult(false)
    }

    // MARK: The marks of a pass

    /** They follow a pass at once. If they never come, nothing goes on saying that they will. */
    private fun awaitMarks() {
        isAwaitingMarks = true
        waiting?.cancel()
        waiting = after(MARKS_WAIT_MS, ::forgetMarks)
    }

    private fun forgetMarks() {
        if (!isAwaitingMarks) return
        isAwaitingMarks = false
        waiting?.cancel()
        clearResult()
    }

    /** The room's check landed. Alone, or from a server with no votes, it is a check and nothing is said of it. */
    private fun checked(wrong: Int) {
        if (!isAwaitingMarks) return feel(SolveHaptic.CHECK_LANDED)
        isAwaitingMarks = false
        waiting?.cancel()
        val still = isStill()
        if (!still) marks = CheckMarks.HELD
        revealing = scope.launch { reveal(wrong, still) }
    }

    /** A breath, then the wash with the beat at its start, and the count last. With less motion all of it is there at
     *  once. */
    private suspend fun reveal(wrong: Int, still: Boolean) {
        if (!still) delay(CheckWash.BREATH_MS)
        feel(SolveHaptic.VOTE_PASSED)
        if (!still) {
            marks = CheckMarks.WASHING
            delay(CheckWash.MAX_MS)
        }
        marks = CheckMarks.STANDING
        say(CheckVoteAct.Revealed(wrong))
    }

    private fun after(millis: Long, then: () -> Unit) = scope.launch {
        delay(millis)
        then()
    }

    private companion object {
        /** How long before its end somebody who owes an answer is told, in seconds. */
        const val HURRY = 10

        /** Long enough to be read by somebody who was looking. */
        const val LEAST_MS = 1_600L

        /** How long "Checking" stands for marks that do not come. */
        const val MARKS_WAIT_MS = 5_000L
    }
}

/** The vote of the room that [store] has, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomVote(
    store: GameStore, squares: Int, bar: ClueBarState, haptics: SolveHapticPlayer, reduceMotion: Boolean, tell: (String) -> Unit, takeWords: () -> Unit,
): RoomVote {
    val scope = rememberCoroutineScope()
    val player by rememberUpdatedState(haptics)
    val tells by rememberUpdatedState(tell)
    val takes by rememberUpdatedState(takeWords)
    val isStill by rememberUpdatedState(reduceMotion)
    val vote = remember(store, bar) {
        RoomVote(store, squares, bar, scope, haptics = { player }, tell = { tells(it) }, takeWords = { takes() }, isStill = { isStill })
    }
    DisposableEffect(vote) {
        vote.listen()
        onDispose { vote.leave() }
    }
    LaunchedEffect(vote) { vote.follow() }
    return vote
}
