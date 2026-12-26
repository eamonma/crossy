// Which account this phone is sent notifications for (PROTOCOL.md section 12d, "Notifications"). A phone
// that is signed out must go quiet though the network was away when it signed out, and a phone that has
// been signed in again must not be made quiet by what the last account still owed. The twin of iOS
// PushRegistrarTests.

package crossy.api

import crossy.protocol.PushToken
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.CoroutineScope
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PushRegistrarTests {
    private val one = PushToken("one")
    private val two = PushToken("two")

    /** The server, by whose session each call is made. It remembers what a phone was last told. */
    private class Server {
        var account = "maya"
        var isAway = false
        var refuses = false
        val calls = mutableListOf<String>()

        /** Whose notifications each phone is sent. */
        val phones = mutableMapOf<PushToken, String>()

        /** Holds the next call until it is let go. */
        var hold: CompletableDeferred<Unit>? = null

        private suspend fun wait() {
            hold?.also { hold = null }?.await()
        }

        suspend fun register(token: PushToken): DeviceOutcome {
            val who = account
            calls += "register ${token.value} $who"
            wait()
            if (isAway) return DeviceOutcome.LATER
            if (refuses) return DeviceOutcome.REFUSED
            phones[token] = who
            return DeviceOutcome.DONE
        }

        suspend fun forget(token: PushToken): DeviceOutcome {
            calls += "forget ${token.value}"
            wait()
            if (isAway) return DeviceOutcome.LATER
            phones -= token
            return DeviceOutcome.DONE
        }
    }

    private class Kept : PushLedgerStore {
        private var ledger = PushLedger()
        override fun read() = ledger
        override fun write(ledger: PushLedger) {
            this.ledger = ledger
        }
    }

    private val server = Server()
    private val store = Kept()

    /** The app, or the app again after it was closed: only the store is the same. */
    private fun TestScope.launchApp() = PushRegistrar(
        CoroutineScope(UnconfinedTestDispatcher(testScheduler)), store, register = server::register, forget = server::forget,
    )

    @Test
    fun signedInWithAToken_theAccountHasThisPhone_onEveryLaunch_PROTOCOL12d() = runTest {
        repeat(2) {
            launchApp().run {
                signedIn(one)
                settled()
            }
        }
        assertEquals(listOf("register one maya", "register one maya"), server.calls)
        assertEquals(mapOf(one to "maya"), server.phones)
    }

    @Test
    fun signedOut_thePhoneIsForgotten_once_PROTOCOL12d() = runTest {
        val push = launchApp()
        push.signedIn(one)
        push.settled()
        push.signedOut()
        push.settled()
        assertEquals(emptyMap<PushToken, String>(), server.phones)
        push.signedOut()
        push.settled()
        assertEquals(listOf("register one maya", "forget one"), server.calls)
    }

    @Test
    fun aForgetThatCouldNotBeSent_isSentLater_andByTheNextLaunch_PROTOCOL12d() = runTest {
        var push = launchApp()
        push.signedIn(one)
        push.settled()
        server.isAway = true
        push.signedOut()
        push.again()
        push.settled()
        assertEquals(mapOf(one to "maya"), server.phones)

        server.isAway = false
        push = launchApp()
        push.signedOut()
        push.settled()
        assertEquals(emptyMap<PushToken, String>(), server.phones)
    }

    @Test
    fun signedInAgainBeforeTheForgetWentOut_thePhoneIsTheNewAccounts_andNothingTakesItAway() = runTest {
        var push = launchApp()
        push.signedIn(one)
        push.settled()
        server.isAway = true
        push.signedOut()
        push.settled()

        server.isAway = false
        server.account = "theo"
        server.calls.clear()
        push.signedIn(one)
        push.settled()
        assertEquals(mapOf(one to "theo"), server.phones)
        assertEquals(listOf("register one theo"), server.calls, "what Maya owed is settled by moving it")

        push = launchApp()
        push.signedIn(one)
        push.again()
        push.settled()
        assertEquals(mapOf(one to "theo"), server.phones)
        assertFalse("forget one" in server.calls)
    }

    @Test
    fun signedInAgainWhileStillAway_theForgetIsKeptUntilThePhoneHasMoved() = runTest {
        val push = launchApp()
        push.signedIn(one)
        push.settled()
        server.isAway = true
        push.signedOut()
        server.account = "theo"
        push.signedIn(one)
        push.settled()
        assertEquals(mapOf(one to "maya"), server.phones)
        // Theo turns notifications off before the phone ever moved, so it is still owed.
        push.signedOut()
        server.isAway = false
        push.again()
        push.settled()
        assertEquals(emptyMap<PushToken, String>(), server.phones)
    }

    @Test
    fun signingOutWhileRegistering_endsForgotten() = runTest {
        val push = launchApp()
        val held = CompletableDeferred<Unit>().also { server.hold = it }
        push.signedIn(one)
        push.signedOut()
        held.complete(Unit)
        push.settled()
        assertEquals(emptyMap<PushToken, String>(), server.phones)
        assertEquals(listOf("register one maya", "forget one"), server.calls)
    }

    @Test
    fun signingInWhileForgetting_endsRegistered() = runTest {
        val push = launchApp()
        push.signedIn(one)
        push.settled()
        val held = CompletableDeferred<Unit>().also { server.hold = it }
        push.signedOut()
        server.account = "theo"
        push.signedIn(one)
        held.complete(Unit)
        push.settled()
        assertEquals(mapOf(one to "theo"), server.phones)
    }

    /** Nothing says whether a registration that was cut off landed, so it is forgotten all the same. */
    @Test
    fun anAppClosedInTheMiddleOfRegistering_stillKnowsWhatToForget() = runTest {
        val held = CompletableDeferred<Unit>().also { server.hold = it }
        launchApp().signedIn(one)
        launchApp().run {
            signedOut()
            settled()
        }
        assertEquals("forget one", server.calls.last())
        held.complete(Unit)
    }

    @Test
    fun anotherToken_isRegistered_andTheOldOneForgotten() = runTest {
        val push = launchApp()
        push.signedIn(one)
        push.settled()
        push.signedIn(two)
        push.settled()
        assertEquals(mapOf(two to "maya"), server.phones)
    }

    @Test
    fun anAccountThatMayNotHaveNotifications_isNotAskedForAgain() = runTest {
        server.refuses = true
        val push = launchApp()
        push.signedIn(one)
        push.settled()
        push.again()
        push.settled()
        assertEquals(1, server.calls.count { it.startsWith("register") })
    }
}
