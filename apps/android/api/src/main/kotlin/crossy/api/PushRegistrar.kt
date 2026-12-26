// Which account this phone is sent notifications for (PROTOCOL.md section 12d, "Notifications"). The app says
// who is signed in and what token Firebase gave, and this brings the server round to it: one call at a time,
// each kept until it has been answered, across launches. The twin of iOS PushRegistrar.
//
// Two things it has to get right. A phone signed out with the network away must be forgotten later, though
// there is no session left by then. And a phone signed in again before that must not then be forgotten: what
// the last account owed is settled by the phone moving, and only once it has moved.
//
// Everything here runs on one thread, the scope's.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.ForgetDeviceRequest
import crossy.protocol.PushToken
import crossy.protocol.RegisterDeviceRequest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** What became of telling the server something about this phone. */
public enum class DeviceOutcome {
    DONE,

    /** It will say the same next time. */
    REFUSED,

    /** Nothing is known, or not now. Worth sending again. */
    LATER,
}

/** What the server may believe about this phone. Written down before each call, since one that was cut off
 *  may have landed. */
public data class PushLedger(
    /** It may send this phone an account's notifications by this token. */
    val registered: PushToken? = null,
    /** Tokens it has still to be told to forget. */
    val owed: Set<PushToken> = emptySet(),
)

/** Where the ledger is kept. It is this phone's alone: on another it would forget the wrong one. */
public interface PushLedgerStore {
    public fun read(): PushLedger
    public fun write(ledger: PushLedger)
}

public class PushRegistrar(
    private val scope: CoroutineScope,
    private val store: PushLedgerStore,
    private val register: suspend (PushToken) -> DeviceOutcome,
    private val forget: suspend (PushToken) -> DeviceOutcome,
) {
    private var ledger: PushLedger = store.read()
        set(next) {
            if (next == field) return
            field = next
            store.write(next)
        }

    /** The token to register for whoever is signed in. Null once it is, and when nobody is. */
    private var wanted: PushToken? = null

    /** Changes with who is signed in, so an answer to an earlier call is known for one. */
    private var turn = 0
    private var work: Job? = null

    /** Something changed while a call was out. */
    private var isStale = false

    /** Somebody is signed in and has allowed notifications, and Firebase gave this token. Said again on every
     *  launch. */
    public fun signedIn(token: PushToken) {
        turn += 1
        ledger.registered?.takeIf { it != token }?.let(::owe)
        wanted = token
        go()
    }

    /** Nobody is signed in, or whoever is does not want notifications. Safe to say again. */
    public fun signedOut() {
        turn += 1
        wanted = null
        ledger.registered?.let(::owe)
        go()
    }

    /** Send what is still to be sent: the app is in front again. */
    public fun again(): Unit = go()

    /** Resolves when no call is out. */
    public suspend fun settled() {
        while (true) (work ?: return).join()
    }

    private fun owe(token: PushToken) {
        ledger = PushLedger(registered = null, owed = ledger.owed + token)
    }

    private fun go() {
        isStale = true
        if (work != null) return
        // Kept before it runs: on the scope's own thread it can be over before launch has returned.
        val job = scope.launch(start = CoroutineStart.LAZY) {
            try {
                while (isStale) {
                    isStale = false
                    sendAll()
                }
            } finally {
                work = null
            }
        }
        work = job
        job.start()
    }

    /** Until there is nothing to send, or a call says later. */
    private suspend fun sendAll() {
        while (true) {
            // Registering first: it settles what is owed for the same phone.
            val token = wanted
            if (token != null) {
                if (!sendRegister(token)) return
            } else {
                val owed = ledger.owed.firstOrNull() ?: return
                if (forget(owed) == DeviceOutcome.LATER) return
                ledger = ledger.copy(owed = ledger.owed - owed)
            }
        }
    }

    /** False for later. */
    private suspend fun sendRegister(token: PushToken): Boolean {
        val asked = turn
        ledger = ledger.copy(registered = token)
        val outcome = register(token)
        // Somebody signed out or in while it was out. What it settled is not theirs.
        if (asked != turn) return true
        when (outcome) {
            DeviceOutcome.DONE -> {
                wanted = null
                ledger = ledger.copy(owed = ledger.owed - token)
            }
            DeviceOutcome.REFUSED -> {
                // Whoever had this phone before still has it, for all that is known.
                wanted = null
                owe(token)
            }
            DeviceOutcome.LATER -> return false
        }
        return true
    }
}

/** `POST /devices`. The token is in the body: an address is written down on the way. */
public suspend fun CrossyApiClient.registerDevice(token: PushToken): DeviceOutcome =
    tell(Endpoint("POST", listOf("devices"), body = encode(RegisterDeviceRequest.serializer(), RegisterDeviceRequest.of(token)), secret = true))

/** `POST /devices/forget`. It asks as nobody: a phone is often signed out because it has no session. */
public suspend fun CrossyApiClient.forgetDevice(token: PushToken): DeviceOutcome =
    tell(
        Endpoint(
            "POST", listOf("devices", "forget"), body = encode(ForgetDeviceRequest.serializer(), ForgetDeviceRequest.of(token)),
            signedIn = false, secret = true,
        ),
    )

// MARK: - A room, while its person is away (PROTOCOL.md section 12a, "On an Android phone")

private fun room(gameId: String, vararg more: String) = listOf("games", gameId, "live-activity-tokens", *more)

/** `POST /games/{id}/live-activity-tokens`: this phone follows this room, and no other. */
public suspend fun CrossyApiClient.followRoom(gameId: String, token: PushToken) {
    sendNoContent(Endpoint("POST", room(gameId), body = encode(RegisterDeviceRequest.serializer(), RegisterDeviceRequest.of(token)), secret = true))
}

/** `POST /games/{id}/live-activity-tokens/forget`: it no longer does. */
public suspend fun CrossyApiClient.forgetRoom(gameId: String, token: PushToken) {
    sendNoContent(Endpoint("POST", room(gameId, "forget"), body = encode(ForgetDeviceRequest.serializer(), ForgetDeviceRequest.of(token)), secret = true))
}

private suspend fun CrossyApiClient.tell(endpoint: Endpoint): DeviceOutcome =
    try {
        sendNoContent(endpoint)
        DeviceOutcome.DONE
    } catch (e: CancellationException) {
        throw e
    } catch (e: CrossyApiError.Api) {
        if (e.status == 400 || e.status == 403) DeviceOutcome.REFUSED else DeviceOutcome.LATER
    } catch (_: CrossyApiError) {
        DeviceOutcome.LATER
    }
