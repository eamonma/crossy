// Slop for the account that is signed in: whether it may ask, the way in on Puzzles, and the way back into a
// waiting room it is in. Nothing is asked of the server for an account that has no Slop and is in no waiting
// room.

package crossy.ui.slop

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.APIErrorCode
import crossy.protocol.AccountFeature
import crossy.protocol.AskSlopRequest
import crossy.protocol.SlopToken
import crossy.slop.WaitScreen
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay

@Stable
class SlopModel(
    val port: SlopPort,
    private val scope: CoroutineScope,
    private val lately: SlopLately = SlopLately(SlopShelf.InMemory()),
    private val now: () -> Long = System::currentTimeMillis,
    /** A puzzle has been asked for, whatever came of asking: how many are left may have changed. */
    private val onAsked: () -> Unit = {},
) {
    /** It was being made while its row was on the screen, and now it is a game. */
    data class Ready(val gameId: String, val title: String?) {
        override fun toString(): String = "Ready"
    }

    /** The account may ask for puzzles. Waiting, joining by the link and playing need no feature. */
    var isOn by mutableStateOf(false)
        private set
    var you = ""
        private set

    /** The waiting room Puzzles leads back into, watched while Puzzles is looked at. */
    var making by mutableStateOf<SlopRoomModel?>(null)
        private set
    var ready by mutableStateOf<Ready?>(null)
        private set

    /** Something is being made in [making], or was when its row came up. */
    private var hasSeen = false

    /** `GET /me` has answered. */
    fun account(userId: String, features: List<String>) {
        if (userId != you) drop()
        you = userId
        isOn = AccountFeature.SLOP in features
    }

    /** Signed out. */
    fun forget() {
        drop()
        lately.clear()
        you = ""
        isOn = false
    }

    private fun drop() {
        making = null
        ready = null
        hasSeen = false
    }

    fun room(roomId: String): SlopRoomModel = SlopRoomModel(roomId, you, port, lately, scope, now, onAsked)

    // MARK: Asking

    /** Ask, and say where the waiting room is. Somebody whose puzzle is being made already is taken to that. */
    suspend fun ask(request: AskSlopRequest): SlopAnswer<String> {
        val answer = port.ask(request, roomId = null)
        onAsked()
        return when (answer) {
            is SlopAnswer.Got -> {
                val wait = answer.value
                SlopToken.ofLink(wait.link)?.let { lately.remember(SlopLatelyRoom(wait.waitingRoomId, it, mine = wait.host == you), you) }
                SlopAnswer.Got(wait.waitingRoomId)
            }
            is SlopAnswer.Failed ->
                if (!answer.failure.has(APIErrorCode.SLOP_RUNNING)) answer
                else answer.failure.waitingRoomId?.let { SlopAnswer.Got(it) } ?: SlopAnswer.Failed(SlopFailure(SlopFailure.Why.Unknown))
        }
    }

    /** The waiting room this person's own puzzle is being made in, if this phone knows of one. */
    suspend fun running(): String? {
        for (room in lately.rooms(you).filter { it.mine }) {
            when (val answer = port.wait(room.roomId, tag = null)) {
                is SlopAnswer.Failed -> if (answer.failure.has(APIErrorCode.SLOP_NOT_FOUND)) lately.forget(room.roomId, you)
                is SlopAnswer.Got -> {
                    val wait = (answer.value as? SlopWaitAnswer.Changed)?.wait ?: continue
                    if (wait.gameId != null) lately.forget(room.roomId, you)
                    else if (!WaitScreen.of(wait, you).line.isOver) return room.roomId
                }
            }
        }
        return null
    }

    // MARK: The row on Puzzles

    /** There is something to draw on Puzzles: a way in for whoever may ask, and a way back for whoever waits. */
    val hasRow: Boolean get() = isOn || making != null || ready != null

    /** Puzzles is being looked at. Runs until it is not. */
    suspend fun watch() {
        while (true) {
            val room = lately.rooms(you).firstOrNull()
            if (room == null) {
                making = null
                return
            }
            val model = making?.takeIf { it.roomId == room.roomId } ?: room(room.roomId)
            while (true) {
                model.look()
                if (tell(model)) break
                delay(SlopRoomModel.EVERY_MS)
            }
        }
    }

    /** Takes in what a waiting room has become. True when there is nothing more to watch in it. */
    internal fun tell(model: SlopRoomModel): Boolean {
        // Puzzles shows no patterns, so its line does not wait for them to be played.
        model.showLastPattern()
        val gameId = model.gameId
        if (gameId != null) {
            // Finished while nobody was looking, it is among their rooms like any other.
            if (hasSeen) ready = Ready(gameId, model.wait?.ask?.title)
        } else if (model.state != SlopRoomModel.State.Gone && (!model.line.isOver || hasSeen)) {
            if (model.wait != null) {
                making = model
                hasSeen = true
                ready = null
            }
            return false
        }
        lately.forget(model.roomId, you)
        making = null
        hasSeen = false
        return true
    }

    /** The row that says a puzzle is ready has led somewhere. */
    fun opened() {
        ready = null
    }
}
