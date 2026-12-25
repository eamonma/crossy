// Where somebody who opened a waiting room's link stands: what the link is, then what pressing the button came
// to (PROTOCOL.md section 12e, "The link"). The twin of apps/web/src/slop/LinkPage.tsx.

package crossy.ui.slop

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.APIErrorCode
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopToken

@Stable
class SlopLinkModel(val token: SlopToken, private val port: SlopPort) {
    sealed interface Link {
        data object Loading : Link
        data class Open(val view: SlopLinkView) : Link
        data object NotFound : Link

        /** Removed from the room. Known only once they press the button. */
        data object Denied : Link
        data class Failed(val failure: SlopFailure) : Link
    }

    var link by mutableStateOf<Link>(Link.Loading)
        private set
    var isJoining by mutableStateOf(false)
        private set

    /** The last press came to nothing, for a reason that may pass. */
    var problem by mutableStateOf<SlopFailure?>(null)
        private set

    suspend fun load() {
        link = when (val answer = port.linkView(token)) {
            is SlopAnswer.Got -> Link.Open(answer.value)
            is SlopAnswer.Failed -> if (answer.failure.has(APIErrorCode.SLOP_LINK_NOT_FOUND)) Link.NotFound else Link.Failed(answer.failure)
        }
    }

    /** One press, whatever the room has become since the link was read. Null when it led nowhere. */
    suspend fun join(): JoinedSlop? {
        if (isJoining) return null
        isJoining = true
        problem = null
        val joined = joined()
        isJoining = false
        return joined
    }

    private suspend fun joined(): JoinedSlop? {
        val failure = when (val answer = port.join(token)) {
            is SlopAnswer.Got -> return answer.value
            is SlopAnswer.Failed -> answer.failure
        }
        when (failure.code) {
            APIErrorCode.SLOP_OVER -> return over(failure.puzzleId)
            APIErrorCode.DENIED -> link = Link.Denied
            APIErrorCode.SLOP_LINK_NOT_FOUND -> link = Link.NotFound
            else -> problem = failure
        }
        return null
    }

    /** They have no seat in the finished room, which would show them the answers. A room of their own does not
     *  (INV-6). It takes a press that said so, or the page says what became of the puzzle. */
    private suspend fun over(puzzleId: String?): JoinedSlop? {
        if (puzzleId == null || (link as? Link.Open)?.view?.state != SlopLinkView.State.SOLVED) {
            load()
            return null
        }
        return when (val answer = port.startGame(puzzleId)) {
            is SlopAnswer.Got -> JoinedSlop.Game(answer.value)
            is SlopAnswer.Failed -> {
                problem = answer.failure
                null
            }
        }
    }
}
