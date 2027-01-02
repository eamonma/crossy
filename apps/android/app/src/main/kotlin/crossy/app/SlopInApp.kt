// The app's end of Slop (PROTOCOL.md section 12e): the port over the real routes, what this phone remembers of
// the waiting rooms somebody is in, and the waiting room with the game it becomes.

package crossy.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.api.SlopWaitRead
import crossy.api.askSlop
import crossy.api.joinSlop
import crossy.api.keepSlopWords
import crossy.api.slopAsking
import crossy.api.slopLinkView
import crossy.api.slopWait
import crossy.api.startSlop
import crossy.api.stopSlop
import crossy.protocol.APIErrorCode
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.AskSlopRequest
import crossy.protocol.CreateGameRequest
import crossy.protocol.GameView
import crossy.protocol.MeResponse
import crossy.protocol.SlopToken
import crossy.ui.GridSelection
import crossy.ui.crews.CrewsModel
import crossy.ui.plan.PlanModel
import crossy.ui.slop.SlopAnswer
import crossy.ui.slop.SlopFailure
import crossy.ui.slop.SlopLately
import crossy.ui.slop.SlopModel
import crossy.ui.slop.SlopPort
import crossy.ui.slop.SlopShelf
import crossy.ui.slop.SlopWaitAnswer
import crossy.ui.slop.SlopWaitScreen
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** Mapping and error digestion only, as [RealCrews]. */
internal class RealSlop(private val api: CrossyApiClient) : SlopPort {
    private suspend fun <T> ask(call: suspend CrossyApiClient.() -> T): SlopAnswer<T> =
        try {
            SlopAnswer.Got(api.call())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            SlopAnswer.Failed(slopFailure(e))
        }

    override suspend fun asking() = ask { slopAsking() }
    override suspend fun ask(request: AskSlopRequest, roomId: String?) = ask { askSlop(request, roomId) }
    override suspend fun wait(roomId: String, tag: String?): SlopAnswer<SlopWaitAnswer> = ask {
        when (val read = slopWait(roomId, ifNoneMatch = tag)) {
            is SlopWaitRead.Changed -> SlopWaitAnswer.Changed(read.wait, read.tag)
            SlopWaitRead.Unchanged -> SlopWaitAnswer.Unchanged
        }
    }
    override suspend fun start(cell: Int, roomId: String) = ask { startSlop(roomId, cell) }
    override suspend fun stop(roomId: String) = ask { stopSlop(roomId) }
    override suspend fun keepWords(on: Boolean, askId: String) = ask { keepSlopWords(askId, on) }
    override suspend fun linkView(token: SlopToken) = ask { slopLinkView(token) }
    override suspend fun join(token: SlopToken) = ask { joinSlop(token) }
    override suspend fun startGame(puzzleId: String) = ask { createGame(CreateGameRequest(puzzleId, null)).gameId }
}

/** A failed call as the screens read it: a code first, since some a screen knows are the server saying "not
 *  now", then what the status alone says. */
internal fun slopFailure(error: Throwable): SlopFailure {
    fun of(envelope: APIErrorEnvelope, otherwise: SlopFailure.Why): SlopFailure {
        val code = envelope.code
        if (code == null || code == APIErrorCode.INTERNAL || code == APIErrorCode.RATE_LIMITED) return SlopFailure(otherwise)
        return SlopFailure(code, envelope.waitingRoomId, envelope.puzzleId, envelope.no, envelope.nextAt)
    }
    fun of(status: Int?): SlopFailure.Why = when {
        status == 404 -> SlopFailure.Why.NotOpen
        (status ?: 0) >= 500 -> SlopFailure.Why.Offline
        else -> SlopFailure.Why.Unknown
    }
    return when (error) {
        is CrossyApiError.RateLimited -> of(error.envelope, SlopFailure.Why.Often)
        is CrossyApiError.TokenUnavailable -> SlopFailure(SlopFailure.Why.SignedOut)
        is CrossyApiError.Transport -> SlopFailure(SlopFailure.Why.Offline)
        is CrossyApiError.Api -> if (error.status == 401) SlopFailure(SlopFailure.Why.SignedOut) else of(error.envelope, of(error.status))
        // A route that is not there answers without the envelope: the account lacks the feature.
        is CrossyApiError.InvalidResponse -> SlopFailure(of(error.status))
        else -> SlopFailure(SlopFailure.Why.Unknown)
    }
}

/** The preferences with the links of waiting rooms in them, which are secrets (INV-S11): res/xml keeps the file
 *  out of backups by this name. */
internal const val SLOP_PREFS = "crossy.slop"

internal class PrefsSlopShelf(private val prefs: SharedPreferences) : SlopShelf {
    override var kept: String?
        get() = prefs.getString("slop.lately", null)
        set(rooms) = prefs.edit().putString("slop.lately", rooms).apply()
}

/** Slop for the account, for as long as the app is open. */
@Composable
internal fun rememberSlopModel(session: AppSession, plan: PlanModel): SlopModel {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    return remember(session, plan) {
        SlopModel(
            RealSlop(session.api), scope, SlopLately(PrefsSlopShelf(context.getSharedPreferences(SLOP_PREFS, Context.MODE_PRIVATE))),
            onAsked = { scope.launch { plan.refresh() } },
        )
    }
}

/** What the app holds of whoever is signed in. */
internal class AccountModels(private val crews: CrewsModel, private val plan: PlanModel, private val slop: SlopModel, private val studio: (MeResponse?) -> Unit) {
    /** Whose they are now, or nobody's: then all of them forget. */
    fun are(whose: MeResponse?) {
        studio(whose)
        if (whose == null) {
            crews.forget()
            plan.forget()
            slop.forget()
        } else {
            crews.account(whose.userId, whose.features, whose.displayName, whose.avatarUrl)
            plan.account(whose.userId, whose.features, whose.isAnonymous)
            slop.account(whose.userId, whose.features)
        }
    }
}

@Composable
internal fun SlopWaitHost(roomId: String, slop: SlopModel, session: AppSession, onLeave: () -> Unit, onRoom: (GameView, GridSelection?) -> Unit) {
    val context = LocalContext.current
    var game by remember { mutableStateOf<GameView?>(null) }
    SlopWaitScreen(
        model = remember(slop, roomId) { slop.room(roomId) },
        onLeave = onLeave,
        onGone = onLeave,
        onShare = { link ->
            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
            context.startActivity(Intent.createChooser(send, null))
        },
        load = { gameId ->
            runCatching { session.api.game(gameId) }.fold(
                onSuccess = { game = it; null },
                onFailure = { if (it is CancellationException) throw it else it.arrivalFailure().sentence },
            )
        },
        onRoom = { _, start -> game?.let { onRoom(it, start) } },
    )
}
