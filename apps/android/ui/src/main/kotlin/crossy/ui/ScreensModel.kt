// Show on a TV's model (PROTOCOL.md §12b; twin of iOS ScreensModel): the room's TVs and the one act
// of putting the room on another. Pairing always starts from inside the room. A TV shows a code and
// a QR of `{invite-host}/tv/{code}`; a member chooses Show on a TV in the room's share sheet, scans
// or types the code in the camera sheet, and this sends it. Nothing here takes a code from a link
// the app was opened with.
//
// A TV belongs to the room, not to whoever put the room on it, so every member sees every TV with
// Disconnect. A TV joins the list once it has collected its credential, a poll or two after its code
// is accepted, so the list is read again shortly after.
//
// While the room is being solved and a TV is listed, two switches sit under the list: Show open
// clues and Show the join code (PROTOCOL.md §9b). They are the room's, not this phone's: any member
// may flip them, every TV follows, and every member's sheet shows where the room stands.
//
// AAD-2: the calls are a port (ScreensPort) the composition root answers over the REST client. This
// file holds the decisions: what is sent, which words each refusal gets, how each TV is named.

package crossy.ui

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.design.IdentityColor
import crossy.protocol.BoardScreenOptions
import crossy.protocol.ScreenCode
import crossy.protocol.ScreenCodeRule
import crossy.protocol.ScreenSeatView
import crossy.ui.copy.Copy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How one call went: done, or refused with the API's stable code (null when nothing answered, or
 *  the answer was not the contract's envelope). */
sealed interface ScreensCall {
    data object Done : ScreensCall
    data class Refused(val code: String?) : ScreensCall
}

/** The room's three calls for TVs, with the member's bearer (`/games/{id}/screens`). */
interface ScreensPort {
    /** `POST /games/{id}/screens {code}`, the code already read (ScreenCode). */
    suspend fun redeem(code: String): ScreensCall

    /** `GET /games/{id}/screens`: the room's live seats, oldest first, or null when unreadable. */
    suspend fun list(): List<ScreenSeatView>?

    /** `DELETE /games/{id}/screens/{seatId}`: true once the room is off that TV. */
    suspend fun disconnect(seatId: String): Boolean
}

/** One TV as the share sheet lists it: "TV", who put the room on it, and Disconnect's spoken label. */
data class ScreenRow(val seatId: String, val title: String, val byline: String, val disconnectLabel: String)

/** The room's two TV switches (PROTOCOL.md §9b). */
enum class ScreenOption { OPEN_CLUES, JOIN_CODE }

/** One of the room's TV switches: which, its words, and where the room stands. */
data class ScreenSwitch(val option: ScreenOption, val title: String, val on: Boolean)

@Stable
class ScreensModel(
    private val port: ScreensPort,
    private val scope: CoroutineScope,
    /** This member's user id, once the room's welcome says it. */
    private val me: () -> String?,
    /** A member's display name, null for one the room no longer lists. */
    private val nameOf: (String) -> String?,
    /** The room's TV switches while it is being solved; null otherwise, and the sheet offers none. */
    private val options: () -> BoardScreenOptions? = { null },
    /** Flip the room's switches, sending only the flag given. */
    private val setOptions: (openClues: Boolean?, joinCode: Boolean?) -> Unit = { _, _ -> },
    /** This member's colour in the room, worn by the cursor in the code's squares. */
    private val myColor: () -> IdentityColor? = { null },
    /** When to read the list again after a code is accepted; the TV polls every 2 s (§12b), so two
     *  reads catch it. */
    private val relistAfterMillis: List<Long> = listOf(2_500L, 6_000L),
    /** The room says the TV is on its way, once Show on a TV has closed. */
    private val onConnected: () -> Unit = {},
) {
    /** The room's live TVs, oldest first, as last read. */
    var seats by mutableStateOf<List<ScreenSeatView>>(emptyList())
        private set

    /** The last code was accepted and the room has not said so yet ([sheetClosed]). */
    private var sent = false
    private var relist: Job? = null

    /** This member's colour, for the cursor in the code's squares; null is ink. */
    val cursor: IdentityColor? get() = myColor()

    /** The TVs as rows, each named by who put the room on it. */
    val rows: List<ScreenRow>
        get() {
            val self = me()
            return seats.map { seat ->
                val mine = seat.pairedBy == self
                val name = nameOf(seat.pairedBy) ?: Copy.common.someone
                ScreenRow(
                    seatId = seat.seatId,
                    title = Copy.remote.tv.listName,
                    byline = if (mine) Copy.remote.tv.pairedByYou else Copy.remote.tv.pairedBy(name = name),
                    disconnectLabel = if (mine) Copy.remote.tv.disconnectYoursLabel else Copy.remote.tv.disconnectLabel(name = name),
                )
            }
        }

    /** The room's TV switches, under its TVs: none while no TV is listed or the room is not being
     *  solved. */
    val switches: List<ScreenSwitch>
        get() {
            val now = options() ?: return emptyList()
            if (seats.isEmpty()) return emptyList()
            return listOf(
                ScreenSwitch(ScreenOption.OPEN_CLUES, Copy.remote.tv.openClues, now.openClues),
                ScreenSwitch(ScreenOption.JOIN_CODE, Copy.remote.tv.joinCode, now.joinCode),
            )
        }

    /** Flip one of the room's switches. Only that flag is sent, so a flip never undoes another
     *  member's other switch. */
    fun flip(option: ScreenOption, on: Boolean) {
        when (option) {
            ScreenOption.OPEN_CLUES -> setOptions(on, null)
            ScreenOption.JOIN_CODE -> setOptions(null, on)
        }
    }

    /** Read the room's TVs. An unreadable list keeps the last one. */
    suspend fun refresh() {
        port.list()?.let { seats = it }
    }

    /** Put the room on the TV whose code was typed or scanned; the camera sheet shows the answer. */
    suspend fun pair(typed: String): CodeAnswer {
        sent = false
        val code = ScreenCode.read(typed) ?: return CodeAnswer.Refused(Copy.remote.tv.malformed, final = false)
        return when (val call = port.redeem(code)) {
            ScreensCall.Done -> {
                sent = true
                scheduleRelist()
                CodeAnswer.Accepted
            }
            is ScreensCall.Refused -> CodeAnswer.Refused(refusalSentence(call.code), final = false)
        }
    }

    /** Show on a TV has left the screen, by itself or by hand. If a code was accepted while it was
     *  up, the room says the TV is on its way, once. */
    fun sheetClosed() {
        if (!sent) return
        sent = false
        onConnected()
    }

    /** Take the room off a TV. Any member may, whoever put it there. */
    suspend fun disconnect(seatId: String) {
        if (port.disconnect(seatId)) seats = seats.filterNot { it.seatId == seatId }
    }

    private fun scheduleRelist() {
        relist?.cancel()
        relist = scope.launch {
            for (wait in relistAfterMillis) {
                delay(wait)
                refresh()
            }
        }
    }

    companion object {
        /** The refusal a code was answered with, in the sheet's words. Anything else, no answer and a
         *  code this phone has no words for included, is the plain failure. */
        fun refusalSentence(code: String?): String = when (code) {
            "SCREEN_CODE_INVALID" -> Copy.remote.tv.invalid
            "SCREEN_LIMIT" -> Copy.remote.tv.limit(max = ScreenCodeRule.SEATS_PER_GAME_MAX)
            "RATE_LIMITED" -> Copy.remote.tv.rateLimited
            else -> Copy.remote.tv.failed
        }
    }
}
