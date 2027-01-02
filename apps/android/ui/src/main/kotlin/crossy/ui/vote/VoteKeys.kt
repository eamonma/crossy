// The reader's side of a check vote (PROTOCOL.md section 10), with nothing drawn: whether the keyboard is to be two
// keys, what they have answered, and what the server says of it. A ballot is sent once. It is sent again only where a
// connection that dropped took it with it, which the vote in the next snapshot shows, and the server takes one of the
// two. The twin of iOS VoteKeys.

package crossy.ui.vote

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.ErrorCode
import crossy.store.CHECK_VOTE_TTL_MS
import crossy.store.VoteView
import crossy.ui.SolveHaptic
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The vote that is open, as one reader has it. */
internal data class OpenVote(
    /** Its `voteSeq`, which a ballot names. */
    val id: Int,
    val isAsker: Boolean = false,
    /** In the electorate, which never changes while the vote is open. */
    val isElector: Boolean = true,
    /** The reader's own ballot, as the server has it. */
    val ballot: Boolean? = null,
    /** When it ends, on the clock of [VoteFace]. Null where the phone's clock and the server's do not agree, and then
     *  nothing is hurried. */
    val end: Double? = null,
) {
    companion object {
        fun of(vote: VoteView, me: String?, end: Double?) = OpenVote(
            vote.voteSeq, isAsker = vote.by == me, isElector = me in vote.electorate,
            ballot = when (me) {
                null -> null
                in vote.approvals -> true
                in vote.rejections -> false
                else -> null
            },
            end = end,
        )

        private const val LONGEST = CHECK_VOTE_TTL_MS / 1000.0

        private fun millis(wire: String): Long? = runCatching { Instant.parse(wire).toEpochMilli() }.getOrNull()

        /** The end of a vote that has just opened. Both times are the server's, so what is between them is right on any
         *  phone's clock. */
        fun endOfNew(opened: String, expires: String, now: Double): Double? {
            val from = millis(opened) ?: return null
            val to = millis(expires)?.takeIf { it > from } ?: return null
            return now + minOf(LONGEST, (to - from) / 1000.0)
        }

        /** The end of a vote a snapshot had. A phone whose clock is wrong would have it over, or longer than any vote is. */
        fun endOfFound(expires: String, wallMillis: Long, now: Double): Double? {
            val left = ((millis(expires) ?: return null) - wallMillis) / 1000.0
            return if (left > 0.5 && left <= LONGEST + 1) now + left else null
        }
    }
}

@Stable
internal class VoteKeys(
    private val scope: CoroutineScope,
    /** The face outlives the keys: they can come back to it. */
    val face: VoteFace = VoteFace(scope),
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    /** What the question's line says in place of the question. */
    enum class Word { GIVEN, NOT_SENT }

    var vote by mutableStateOf<OpenVote?>(null)
        private set

    /** Given here, and not yet said back by the room. */
    var mine by mutableStateOf<Boolean?>(null)
        private set

    /** The keys stay a moment to be seen: everybody goes to their side, or the asker's face to theirs. */
    private var lingers by mutableStateOf(false)

    /** The small pair was pressed, or the way back to the letters was. */
    private var isOpened by mutableStateOf(false)
    private var isPutAway by mutableStateOf(false)
    var word by mutableStateOf<Word?>(null)
        private set

    /** The server does not take a ballot from this person. */
    private var isShutOut by mutableStateOf(false)

    /** Sends one ballot. The command's id comes back in a refusal. */
    var cast: (vote: Int, approve: Boolean, commandId: String) -> Unit = { _, _, _ -> }
    var onFelt: (SolveHaptic) -> Unit = {}

    /** The question's line has a word it did not have. */
    var onWord: (Word) -> Unit = {}
    private var sent: String? = null
    private var lingering: Job? = null
    private var wording: Job? = null

    init {
        face.onAnswer = ::give
        face.onTried = { say(Word.GIVEN) }
    }

    val isOpen: Boolean get() = vote != null

    /** What the reader answered, the server's word before their own. */
    val answer: Boolean? get() = vote?.ballot ?: mine
    val hasAnswerToGive: Boolean get() = vote?.isElector == true && !isShutOut && answer == null

    /** How anybody answered is seen by whoever has answered, and by whoever cannot. */
    val showsSides: Boolean get() = !hasAnswerToGive

    // MARK: The vote

    /** The vote as it is now. [isNew]: it opened just now, and was not found in a snapshot. */
    fun stand(next: OpenVote?, isNew: Boolean = false) {
        val was = vote
        if (next == null) {
            if (was == null) return
            vote = null
            rest()
            return face.stop()
        }
        if (next.id != was?.id) return begin(next, isNew)
        val had = answer
        // When it ends was known better as it opened.
        vote = next.copy(end = was.end ?: next.end)
        // Answered on another device, or not as it was here.
        if (next.ballot != null && next.ballot != had) settle(next.ballot)
    }

    private fun begin(next: OpenVote, isNew: Boolean) {
        rest()
        vote = next
        face.stop()
        face.begin(next.ballot?.let(VoteFaceHold.Rest::of), next.end)
        if (isNew && next.isAsker) linger(ASKER_SEES)
    }

    private fun rest() {
        lingering?.cancel()
        wording?.cancel()
        mine = null
        sent = null
        word = null
        lingers = false
        isOpened = false
        isPutAway = false
        isShutOut = false
    }

    // MARK: The answer

    /** The one answer. Whatever gives it, nothing gives another. */
    fun give(check: Boolean) {
        val vote = vote ?: return
        if (!hasAnswerToGive) return
        settle(check)
        mine = check
        send(check, vote)
        onFelt(SolveHaptic.VOTE_BALLOT)
    }

    private fun settle(check: Boolean) {
        face.take(check)
        word = null
        isOpened = false
        linger(ANSWER_SEES)
    }

    private fun send(check: Boolean, vote: OpenVote) {
        val id = newId()
        sent = id
        cast(vote.id, check, id)
    }

    /** The connection is back, with the vote as the server has it. A ballot it does not have was lost on the way. */
    fun reconnected() {
        val vote = vote ?: return
        val mine = mine ?: return
        if (vote.ballot == null && !isShutOut) send(mine, vote)
    }

    /** The server said no to a command. */
    fun refused(code: ErrorCode, commandId: String?) {
        if (commandId == null || commandId != sent || vote == null) return
        sent = null
        when (code) {
            // One of the reader's is there already, and the room says which. Or it has just ended, and that is said next.
            ErrorCode.ALREADY_VOTED, ErrorCode.NO_VOTE_OPEN, ErrorCode.GAME_NOT_ONGOING -> Unit
            ErrorCode.NOT_ELECTOR, ErrorCode.ROLE_FORBIDDEN -> {
                mine = null
                isShutOut = true
                face.take(null)
            }
            else -> {
                mine = null
                lingers = false
                face.take(null)
                say(Word.NOT_SENT)
            }
        }
    }

    // MARK: The keyboard

    /** Whether the keyboard is to be two keys now. [isBusy]: half a rebus, the clue list, the fan or the facts are what
     *  the hands are on. */
    fun wantsKeys(isBusy: Boolean, isRested: Boolean, hasReader: Boolean): Boolean {
        val vote = vote ?: return false
        return when {
            // Never from under a finger, or from under an answer that is on its way.
            face.isBusy -> true
            isPutAway -> false
            isOpened -> true
            // A screen reader's hands are not moved: the small pair is there, with both answers on it.
            isBusy || hasReader -> false
            hasAnswerToGive -> isRested
            else -> vote.isElector && lingers
        }
    }

    /** The small pair was pressed. */
    fun open() {
        isPutAway = false
        isOpened = true
    }

    /** Back to the letters, by the system's own back. The question waits at the end of the clue bar, and an answer that
     *  was on its way is not given. */
    fun putAway() {
        if (hasAnswerToGive) face.take(null)
        isPutAway = true
        isOpened = false
        lingers = false
    }

    /** The button back to the letters. Whoever still owes an answer has it only if they came to the keys themselves. */
    val toLetters: (() -> Unit)? get() = if (!hasAnswerToGive || isOpened) ::putAway else null

    private fun say(next: Word) {
        if (next != word) onWord(next)
        word = next
        if (next == Word.GIVEN) linger(WORD_STANDS)
        wording?.cancel()
        wording = after(WORD_STANDS) { word = null }
    }

    private fun linger(seconds: Double) {
        lingers = true
        lingering?.cancel()
        lingering = after(seconds) { lingers = false }
    }

    private fun after(seconds: Double, then: () -> Unit) = scope.launch {
        delay((seconds * 1000).toLong())
        then()
    }

    companion object {
        const val ASKER_SEES = 1.8
        const val ANSWER_SEES = 1.7
        const val WORD_STANDS = 1.7
    }
}
