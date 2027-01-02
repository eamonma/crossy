// The room on this phone while its person is away (PROTOCOL.md section 12a, "On an Android phone"), over a
// system and a server that are made up: when it starts, what each message makes of it, and when it goes.

package crossy.app.liveroom

import crossy.protocol.PushToken
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LiveRoomsTests {
    private class Shown(val room: LiveRoom, val alerts: Boolean, val until: Long)

    private class Phone : LiveRoomPort {
        var allows = true
        var up: Shown? = null
        var draws = 0
        var sounds = 0
        override fun isAllowed() = allows
        override fun show(room: LiveRoom, alerts: Boolean, until: Long) {
            up = Shown(room, alerts, until)
            draws += 1
            if (alerts) sounds += 1
        }
        override fun takeAway() {
            up = null
        }
    }

    private class Server : LiveRoomServer {
        var answers = true
        val calls = mutableListOf<String>()
        var hold: CompletableDeferred<Unit>? = null
        override suspend fun follow(gameId: String, token: PushToken): Boolean {
            calls += "follow $gameId"
            hold?.await()
            return answers
        }
        override suspend fun forget(gameId: String, token: PushToken) {
            calls += "forget $gameId"
        }
    }

    private object Kept {
        class Shelf : LiveRoomShelf {
            override var room: LiveRoom? = null
        }
    }

    private val user = MutableStateFlow<String?>("you")
    private var token: PushToken? = PushToken("fid")
    private var front = true
    private var clock = Instant.parse("2026-12-25T20:00:00Z").toEpochMilli()
    private val phone = Phone()
    private val server = Server()
    private val shelf = Kept.Shelf()
    private var facts: LiveRoomFacts? = LiveRoomFacts(
        gameId = "g", title = "Tuesday Mini", firstFillAt = clock - 600_000, isOngoing = true,
        names = mapOf("maya" to "Maya Lindqvist", "you" to "Priya"), here = listOf("maya", "you"), filled = 34, total = 78,
    )

    /** The app, or the app again after its process was stopped: only the shelf is the same. */
    private fun app() = LiveRooms(CoroutineScope(Dispatchers.Unconfined), user, { token }, phone, shelf, server, { front }, { clock })
        .also { it.start() }

    private fun LiveRooms.leave() {
        shows { facts }
        front = false
        left()
    }

    private fun LiveRooms.back() {
        front = true
        cameToFront()
    }

    private fun message(
        event: String, seconds: Long, filled: Int = 35, status: String = "ongoing", gameId: String = "g",
        here: List<String> = listOf("maya"), until: Long? = null,
    ) = buildMap {
        put("about", "room")
        put("gameId", gameId)
        put("event", event)
        put("at", Instant.ofEpochMilli(clock + seconds * 1000).toString())
        val pucks = here.joinToString(",") { """{"initial":"M","red":1,"green":2,"blue":3,"connected":true,"userId":"$it"}""" }
        put("state", """{"pucks":[$pucks],"filled":$filled,"total":78,"status":"$status","completedAt":null}""")
        if (until != null) put("until", Instant.ofEpochMilli(clock + until * 1000).toString())
    }

    // MARK: Starting

    @Test
    fun leavingAnOngoingRoom_keepsItOnThePhone_asItWasLeft_PROTOCOL12a() {
        app().leave()
        val up = phone.up!!
        assertEquals(34, up.room.filled)
        assertEquals(listOf<String?>("maya"), up.room.here, "whoever left is not there")
        assertFalse(up.alerts)
        assertEquals(clock + LiveRooms.FOLLOWED_MS, up.until)
        assertEquals(listOf("follow g"), server.calls)
    }

    @Test
    fun nothingStarts_whereNothingShould_PROTOCOL12a() {
        fun leaves() = app().leave().let { phone.up != null || server.calls.isNotEmpty() }
        val room = facts!!
        for ((why, no) in listOf(
            "nobody has filled a square" to room.copy(firstFillAt = null),
            "the room is over, or not the person's any more" to room.copy(isOngoing = false),
            "there is no room on screen" to null,
        )) {
            facts = no
            assertFalse(leaves(), why)
        }
        facts = room
        phone.allows = false
        assertFalse(leaves(), "turned off")
        phone.allows = true
        token = null
        assertFalse(leaves(), "nothing could keep it true")
        token = PushToken("fid")
        user.value = null
        assertFalse(leaves(), "signed out")
    }

    @Test
    fun aRoomNobodyHasBegun_orThatIsOver_isNotRunning() {
        val room = facts!!
        assertTrue(room.isRunning)
        assertFalse(room.copy(firstFillAt = null).isRunning)
        assertFalse(room.copy(isOngoing = false).isRunning)
    }

    @Test
    fun aRoomNoLongerOnScreen_isNotTheOneThatIsLeft() {
        val it = app()
        val down = it.shows { facts }
        it.shows { facts!!.copy(gameId = "other") }
        // A room that opens over another goes up before the first comes down.
        down()
        front = false
        it.left()
        assertEquals("other", phone.up!!.room.gameId)
    }

    @Test
    fun whenTheServerCannotBeTold_nothingStaysUpToGrowOld() {
        server.answers = false
        app().leave()
        assertNull(phone.up)
        assertNull(shelf.room)
    }

    // MARK: While away

    @Test
    fun aMessageMovesTheRoomOn_quietly_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.arrived(message("update", 10, filled = 40, here = emptyList()))
        assertEquals(40, phone.up!!.room.filled)
        assertEquals(emptyList<String?>(), phone.up!!.room.here)
        assertEquals("Tuesday Mini", phone.up!!.room.title)
        assertEquals(0, phone.sounds)
    }

    @Test
    fun theProcessMayHaveBeenStoppedSince_PROTOCOL12a() {
        app().leave()
        app().arrived(message("update", 10, filled = 41))
        assertEquals(41, phone.up!!.room.filled)
    }

    @Test
    fun aMessageThatComesLate_orTwice_orOfAnotherRoom_changesNothing_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.arrived(message("update", 20, filled = 45))
        for (stale in listOf(
            message("update", 10, filled = 40), message("update", 20, filled = 46), message("update", 30, gameId = "other"), mapOf("about" to "room"),
        )) it.arrived(stale)
        assertEquals(45, phone.up!!.room.filled)
        assertEquals(2, phone.draws)
    }

    @Test
    fun aPhoneWhoseClockIsAhead_stillTakesTheFirstMessage() {
        val it = app()
        it.leave()
        it.arrived(message("update", -300, filled = 36))
        assertEquals(36, phone.up!!.room.filled)
    }

    // MARK: The end

    @Test
    fun theFinishAnnouncesItselfOnce_andThenGoes_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.arrived(message("finish", 60, filled = 78, status = "completed"))
        assertTrue(phone.up!!.room.isSolved)
        assertEquals(1, phone.sounds)
        it.arrived(message("finish", 61, filled = 78, status = "completed"))
        // Sent before the finish and brought after.
        it.arrived(message("update", 62, filled = 77))
        assertTrue(phone.up!!.room.isSolved)
        it.arrived(message("end", 80, filled = 78, status = "completed", until = 380))
        assertEquals(1, phone.sounds)
        assertEquals(clock + 380_000, phone.up!!.until)
        assertNull(shelf.room)
        assertEquals(listOf("follow g", "forget g"), server.calls)
    }

    @Test
    fun aFinishThatWasLost_isSaidWithoutASound_orNotAtAllWhenItIsLongPast_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.arrived(message("end", 80, filled = 78, status = "completed", until = 380))
        assertTrue(phone.up!!.room.isSolved)
        assertEquals(0, phone.sounds)

        it.leave()
        clock += 3_600_000
        it.arrived(message("end", -3_000, filled = 78, status = "completed", until = -2_700))
        assertNull(phone.up)
        assertNull(shelf.room)
    }

    @Test
    fun anEndedRoom_orOneThePersonWasRemovedFrom_goesQuietly_PROTOCOL12a() {
        for (status in listOf("abandoned", "ongoing")) {
            val it = app()
            it.leave()
            it.arrived(message("end", 60, status = status, until = 360))
            assertNull(phone.up, status)
            assertNull(shelf.room, status)
        }
        assertEquals(0, phone.sounds)
    }

    // MARK: Coming back, and putting it away

    @Test
    fun inFrontAgain_theRoomItselfIsThere_andTheServerStops_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.back()
        assertNull(phone.up)
        assertEquals(listOf("follow g", "forget g"), server.calls)
        it.arrived(message("update", 10))
        assertNull(phone.up)
        // And the next time the room is left it is kept again.
        it.leave()
        assertEquals("follow g", server.calls.last())
        assertTrue(phone.up != null)
    }

    @Test
    fun backBeforeTheServerHasAnswered_theServerIsStillToldInOrder() {
        val held = CompletableDeferred<Unit>().also { server.hold = it }
        val it = app()
        it.leave()
        it.back()
        assertEquals(listOf("follow g"), server.calls)
        held.complete(Unit)
        assertEquals(listOf("follow g", "forget g"), server.calls)
    }

    @Test
    fun swipedAway_itStaysAwayForThatVisit_theFinishToo_PROTOCOL12a() {
        val it = app()
        it.leave()
        // The system has taken the notification away already.
        phone.up = null
        it.dismissed()
        it.arrived(message("update", 10))
        it.arrived(message("finish", 60, filled = 78, status = "completed"))
        assertNull(phone.up)
        assertEquals(0, phone.sounds)
        assertEquals(listOf("follow g", "forget g"), server.calls)
        it.back()
        it.leave()
        assertTrue(phone.up != null)
    }

    @Test
    fun turnedOffInSettings_orSignedOut_itGoes_PROTOCOL12a() {
        val it = app()
        it.leave()
        it.turnedOff()
        assertNull(phone.up)
        it.leave()
        it.pressed("g")
        user.value = null
        assertNull(phone.up)
        assertNull(it.pressed)
        user.value = "theo"
        it.arrived(message("update", 10))
        assertNull(phone.up)
    }

    @Test
    fun aPressWaitsForAScreen_andIsTakenOnce() {
        val it = app()
        it.pressed("g")
        it.took("other")
        assertEquals("g", it.pressed)
        it.took("g")
        assertNull(it.pressed)
    }
}
