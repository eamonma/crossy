// Whose notifications this phone shows, when it asks to be sent them, and which it takes away (PROTOCOL.md
// section 12d, "Notifications"), over a system and a server that are made up.

package crossy.app.notifications

import crossy.api.DeviceOutcome
import crossy.api.PushLedger
import crossy.api.PushLedgerStore
import crossy.api.PushRegistrar
import crossy.protocol.AskNotification
import crossy.protocol.ClueName
import crossy.protocol.CrewNotification
import crossy.protocol.CrewNotification.Answer
import crossy.protocol.Direction
import crossy.protocol.PushToken
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PhoneNotificationsTests {
    private val token = PushToken("fid")
    private val user = MutableStateFlow<String?>("maya")
    private var front = false

    private class Phone : PhonePort {
        var allows = NotificationPermission.ALLOWED
        var firebaseAnswers = true
        var invitations = true
        var registrations = 0
        var endings = 0
        val up = linkedMapOf<String, CrewNotification>()
        override fun permission() = allows
        override fun takesInvitations() = invitations
        override suspend fun register(): Boolean {
            registrations += 1
            return firebaseAnswers
        }
        override suspend fun unregister() {
            endings += 1
        }
        override fun show(invitation: CrewNotification) {
            up[invitation.id] = invitation
        }
        override fun shown() = up.keys.toList()
        override fun takeAway(ids: Collection<String>) = ids.forEach { up.remove(it) }

        var asks = true
        val asked = linkedMapOf<String, AskNotification>()
        var drawn = 0
        override fun takesAsks() = asks
        override fun show(ask: AskNotification) {
            asked[ask.gameId] = ask
            drawn += 1
        }
        override fun shownAsks() = asked.mapValues { it.value.at }
        override fun takeAwayAsks(gameIds: Collection<String>) = gameIds.forEach { asked.remove(it) }
    }

    private class Asks : AsksPort {
        var waits: Set<String>? = emptySet()
        var writes = true
        val muted = mutableListOf<String>()
        override suspend fun rooms() = waits
        override suspend fun mute(gameId: String): Boolean {
            muted += gameId
            return writes
        }
    }

    private class Server : InvitationsPort {
        var waits: Set<String>? = emptySet()
        val passed = mutableListOf<String>()
        var account: String? = null
        override suspend fun waiting() = waits
        override suspend fun notNow(id: String) {
            passed += id
        }
    }

    private class Kept : PushLedgerStore {
        private var ledger = PushLedger()
        override fun read() = ledger
        override fun write(ledger: PushLedger) {
            this.ledger = ledger
        }
    }

    private val phone = Phone()
    private val server = Server()
    private val asks = Asks()

    private fun started(): PhoneNotifications {
        val scope = CoroutineScope(Dispatchers.Unconfined)
        val registrar = PushRegistrar(
            scope, Kept(),
            register = { server.account = user.value; DeviceOutcome.DONE },
            forget = { server.account = null; DeviceOutcome.DONE },
        )
        return PhoneNotifications(scope, user, phone, registrar, server, asks) { front }.also { it.start() }
    }

    private fun PhoneNotifications.toFront() {
        front = true
        cameToFront()
    }

    private fun message(id: String, kind: String = "crew") =
        mapOf("about" to "invitation", "id" to id, "kind" to kind, "crewId" to "c", "title" to "Maya invited you to a crew")

    // MARK: Being sent any

    @Test
    fun aLaunchAsksFirebaseOnce_andTheAccountHasThePhone_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        assertEquals(0, phone.registrations, "a message can start the app with nobody there")
        it.toFront()
        it.toFront()
        assertEquals(1, phone.registrations)
        it.gave(token)
        assertEquals("maya", server.account)
    }

    @Test
    fun withNoAnswerFromFirebase_theNextTimeInFrontAsksAgain(): Unit = runBlocking {
        phone.firebaseAnswers = false
        val it = started()
        it.toFront()
        it.toFront()
        assertEquals(2, phone.registrations)
    }

    @Test
    fun nothingIsAskedForUntilThePersonAllowsNotifications_PROTOCOL12d(): Unit = runBlocking {
        phone.allows = NotificationPermission.NOT_ASKED
        val it = started()
        it.toFront()
        assertTrue(it.canAsk)
        it.gave(token)
        assertEquals(0, phone.registrations)
        assertNull(server.account)

        phone.allows = NotificationPermission.ALLOWED
        it.asked()
        it.gave(token)
        assertFalse(it.canAsk)
        assertEquals("maya", server.account)
    }

    @Test
    fun turnedOffInAndroidsSettings_thePhoneIsForgotten_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.toFront()
        it.gave(token)
        phone.allows = NotificationPermission.REFUSED
        it.toFront()
        assertTrue(it.isRefused)
        assertNull(server.account)
    }

    /** Android has a switch for each kind of notification. */
    @Test
    fun withInvitationsAndQuestionsTurnedOff_theAccountLetsThePhoneGo_andItCanStillFollowARoom_PROTOCOL12d() = run {
        val it = started()
        it.toFront()
        it.gave(token)
        phone.invitations = false
        it.toFront()
        assertTrue(it.isRefused)
        assertEquals("maya", server.account, "somebody may still ask about a clue")
        phone.asks = false
        it.toFront()
        assertNull(server.account)
        assertEquals(token, it.token)
        phone.invitations = true
        it.toFront()
        assertFalse(it.isRefused)
        assertEquals("maya", server.account)
        user.value = null
        assertNull(it.token)
    }

    @Test
    fun signedOut_orASessionThatEndsByItself_quietsThePhone_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.toFront()
        it.gave(token)
        front = false
        it.arrived(message("i-1"))
        it.pressed(Answer.Join("i-2"))
        // Nobody pressed anything: the server would not refresh the session, with no screen up.
        user.value = null
        assertNull(server.account)
        assertEquals(emptyList<String>(), phone.shown())
        assertNull(it.pending, "a press is not for whoever signs in next")
        assertEquals(1, phone.endings)
        it.arrived(message("i-3"))
        assertEquals(emptyList<String>(), phone.shown())
        it.gave(token)
        assertNull(server.account, "a token that comes late is nobody's")
    }

    @Test
    fun theNextAccountHasThePhone_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.toFront()
        it.gave(token)
        user.value = null
        user.value = "theo"
        assertEquals(2, phone.registrations)
        it.gave(token)
        assertEquals("theo", server.account)
    }

    // MARK: One that arrives

    @Test
    fun oneInvitationIsOneNotification_andNothingElseIsShown_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.arrived(message("i-1"))
        it.arrived(message("i-1"))
        it.arrived(message("i-2", kind = "tournament"))
        it.arrived(mapOf("about" to "weather"))
        it.arrived(emptyMap())
        assertEquals(listOf("i-1"), phone.shown())
    }

    @Test
    fun anAppInFrontShowsItsOwnInvitation_andNoNotification_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.toFront()
        it.arrived(message("i-1"))
        assertEquals(emptyList<String>(), phone.shown())
    }

    // MARK: Answers

    @Test
    fun aPressWaitsForAScreen_andIsTakenOnce_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.arrived(message("i-1"))
        it.pressed(Answer.Open("i-1"))
        assertEquals(emptyList<String>(), phone.shown())
        assertEquals(Answer.Open("i-1"), it.pending)
        it.took(Answer.Join("another"))
        assertEquals(Answer.Open("i-1"), it.pending)
        it.took(Answer.Open("i-1"))
        assertNull(it.pending)
    }

    @Test
    fun notNowIsAnsweredWithTheAppClosed_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.arrived(message("i-1"))
        it.notNow("i-1")
        assertEquals(listOf("i-1"), server.passed)
        assertEquals(emptyList<String>(), phone.shown())
        assertNull(it.pending)
    }

    // MARK: Taking away

    @Test
    fun inFrontAgain_theOnesThatNoLongerWaitGo_PROTOCOL12d(): Unit = runBlocking {
        val it = started()
        it.arrived(message("i-1"))
        it.arrived(message("i-2"))
        server.waits = null
        it.toFront()
        assertEquals(listOf("i-1", "i-2"), phone.shown(), "nobody could say")
        server.waits = setOf("i-2", "i-9")
        it.toFront()
        assertEquals(listOf("i-2"), phone.shown())
    }

    // MARK: Somebody asked about a clue

    private fun ask(gameId: String = "g-1", number: Int = 36, at: String = "2026-12-27T20:00:00.000Z", sound: String = "on") = mapOf(
        "about" to "ask", "gameId" to gameId, "number" to "$number", "direction" to "down", "at" to at, "sound" to sound,
        "title" to "Greg Olsen asked you about $number Down", "body" to "Sharp turn",
    )

    @Test
    fun oneForEachRoom_theLastAsked_A17_PROTOCOL12h(): Unit = runBlocking {
        val it = started()
        it.arrived(ask())
        it.arrived(ask("g-2"))
        it.arrived(ask(number = 6, at = "2026-12-27T20:00:09.000Z", sound = "off"))
        assertEquals(setOf("g-1", "g-2"), phone.asked.keys)
        assertEquals(6, phone.asked.getValue("g-1").clue.number)
        it.arrived(ask(number = 7, at = "2026-12-27T20:00:05.000Z"))
        assertEquals(6, phone.asked.getValue("g-1").clue.number, "Firebase does not keep them in order")
        assertEquals(3, phone.drawn)
        user.value = null
        assertTrue(phone.asked.isEmpty())
        it.arrived(ask())
        assertTrue(phone.asked.isEmpty())
    }

    @Test
    fun theRoomThatIsOpenShowsNone_andAnotherDoes_A17_PROTOCOL12h(): Unit = runBlocking {
        val it = started()
        it.arrived(ask())
        it.toFront()
        it.roomOpened("g-1")
        assertTrue(phone.asked.isEmpty(), "its person has opened the room")
        it.arrived(ask(at = "2026-12-27T20:01:00.000Z"))
        assertTrue(phone.asked.isEmpty())
        it.arrived(ask("g-2"))
        assertEquals(setOf("g-2"), phone.asked.keys)
        // Behind another app, the room is not being looked at.
        front = false
        it.arrived(ask(at = "2026-12-27T20:02:00.000Z"))
        assertEquals(setOf("g-1", "g-2"), phone.asked.keys)
        asks.waits = setOf("g-1", "g-2")
        it.toFront()
        assertEquals(setOf("g-2"), phone.asked.keys)
        it.roomLeft("g-1")
        it.arrived(ask(at = "2026-12-27T20:03:00.000Z"))
        assertEquals(setOf("g-1", "g-2"), phone.asked.keys)
    }

    @Test
    fun aPressWaitsForAScreen_andIsTakenOnce_A18(): Unit = runBlocking {
        val it = started()
        it.arrived(ask())
        val pressed = AskPressed("g-1", ClueName(36, Direction.DOWN))
        it.pressed(pressed)
        assertTrue(phone.asked.isEmpty())
        assertEquals(pressed, it.pendingAsk)
        it.took(pressed)
        assertNull(it.pendingAsk)
        it.pressed(pressed)
        user.value = null
        assertNull(it.pendingAsk, "a press is not for whoever signs in next")
    }

    @Test
    fun mutingIsDoneWithTheAppClosed_andWhateverIsOpenHearsOfIt_A21(): Unit = runBlocking {
        val heard = mutableListOf<String>()
        val it = started()
        it.onMuted = heard::add
        it.arrived(ask())
        it.muteRoom("g-1")
        assertEquals(listOf("g-1"), asks.muted)
        assertTrue(phone.asked.isEmpty())
        assertEquals(listOf("g-1"), heard)
        asks.writes = false
        it.muteRoom("g-2")
        assertEquals(listOf("g-1"), heard, "nothing was written")
    }

    @Test
    fun aRoomWhereNothingWaitsLeavesTheLockScreen_A17_PROTOCOL12h(): Unit = runBlocking {
        val it = started()
        it.arrived(ask())
        it.arrived(ask("g-2"))
        asks.waits = null
        it.toFront()
        assertEquals(2, phone.asked.size, "nobody could say")
        // One that is shown for a room not in home's read may have come since, so the question is put again.
        asks.waits = setOf("g-1", "g-2")
        it.asksWait(setOf("g-1"))
        assertEquals(2, phone.asked.size)
        asks.waits = setOf("g-1")
        it.asksWait(setOf("g-1"))
        assertEquals(setOf("g-1"), phone.asked.keys)
    }

    // MARK: What the source may not do

    private val sources = File("src/main").walkTopDown().filter { it.extension == "kt" || it.name == "AndroidManifest.xml" }.toList()

    private fun files(having: String) = sources.filter { having in it.readText() }.map { it.name }

    /** The system's question comes only from a press on Turn on notifications: never at launch. */
    @Test
    fun theSystemIsAskedInOnePlace_andOnlyByAPress_PROTOCOL12d() {
        assertTrue(sources.size > 20, "no app sources")
        assertEquals(listOf("NotificationsInApp.kt"), files("ask.launch(").filter { it.startsWith("Notif") })
        val shell = sources.first { it.name == "CrossyApp.kt" }.readText()
        assertEquals(listOf("turnOnNotifications()"), Regex("turnOnNotifications\\(\\)").findAll(shell).map { it.value }.toList())
        assertEquals(1, Regex("onCrewPage\\(turnOnNotifications\\)").findAll(shell).count())
    }

    /** The session's refresh token is spent once. Two sessions in one process would sign a person out. */
    @Test
    fun thereIsOneSessionInTheProcess() {
        assertEquals(listOf("CrossyApplication.kt"), files("AppSession(AppConfig"))
    }

    /** Firebase's older token, and what it would log or count, are not this app's. */
    @Test
    fun thePhoneIsKnownByItsInstallationId_andNothingCountsIt() {
        for (word in listOf("getToken", "onNewToken", "deleteToken", "FirebaseAnalytics")) assertEquals(emptyList<String>(), files(word), word)
    }
}
