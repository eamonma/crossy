// What Slop's screens ask the server for (PROTOCOL.md section 12e), as a port: the composition root answers
// it over the REST client, a test or a debug lab with a stand-in (AAD-2). Every answer is a value or why there
// is none, never a throw, so each screen has a sentence for both.

package crossy.ui.slop

import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopToken
import crossy.protocol.SlopWait

/** Why a call came to nothing: the server's own code with what it carries, or one of a few kinds any call can
 *  meet. */
data class SlopFailure(
    val why: Why,
    /** `SLOP_RUNNING`: where the ask that is running can be watched. */
    val waitingRoomId: String? = null,
    /** `SLOP_OVER` with `solved`: what a room of one's own is started from. */
    val puzzleId: String? = null,
    /** `SLOP_WORDS`. */
    val no: String? = null,
    /** `SLOP_DAY_FULL`. */
    val nextAt: String? = null,
) {
    constructor(code: APIErrorCode, waitingRoomId: String? = null, puzzleId: String? = null, no: String? = null, nextAt: String? = null) :
        this(Why.Code(code), waitingRoomId, puzzleId, no, nextAt)

    sealed interface Why {
        /** The network, or a server that did not answer. */
        data object Offline : Why

        /** Asked too often. */
        data object Often : Why
        data object SignedOut : Why

        /** Asking is not open to this account. */
        data object NotOpen : Why
        data class Code(val code: APIErrorCode) : Why

        /** There was no crew to ask for, and why, in the crews' own words. */
        data class NoCrew(val said: String) : Why

        /** Nothing a screen has words for. */
        data object Unknown : Why
    }

    val code: APIErrorCode? get() = (why as? Why.Code)?.code
    fun has(code: APIErrorCode): Boolean = this.code == code
}

sealed interface SlopAnswer<out T> {
    data class Got<T>(val value: T) : SlopAnswer<T>
    data class Failed(val failure: SlopFailure) : SlopAnswer<Nothing>
}

/** `GET /slop/rooms/{id}`: the waiting room with its tag, or that nothing changed. */
sealed interface SlopWaitAnswer {
    data class Changed(val wait: SlopWait, val tag: String?) : SlopWaitAnswer
    data object Unchanged : SlopWaitAnswer
}

interface SlopPort {
    /** Whether this person can ask now, and how many more they can ask for. */
    suspend fun asking(): SlopAnswer<SlopAsking>

    /** Ask in a waiting room of its own, or for another try in one that is there. */
    suspend fun ask(request: AskSlopRequest, roomId: String?): SlopAnswer<SlopWait>
    suspend fun wait(roomId: String, tag: String?): SlopAnswer<SlopWaitAnswer>

    /** The square to start on. */
    suspend fun start(cell: Int, roomId: String): SlopAnswer<Unit>
    suspend fun stop(roomId: String): SlopAnswer<SlopWait>
    suspend fun keepWords(on: Boolean, askId: String): SlopAnswer<Unit>
    suspend fun linkView(token: SlopToken): SlopAnswer<SlopLinkView>
    suspend fun join(token: SlopToken): SlopAnswer<JoinedSlop>

    /** A room of one's own on a puzzle that others have solved. Answers its id. */
    suspend fun startGame(puzzleId: String): SlopAnswer<String>
}
