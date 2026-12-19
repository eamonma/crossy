// Every finished room opens the endgame, as on iOS and the web. A device can still opt out on the
// app's own links: opening any crossy:// link that carries `endgame=0` stores the choice, `endgame=1`
// turns it back on, and with no parameter what was stored stands. The server knows nothing of it.

package crossy.app

import crossy.protocol.RouteResult
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EndgameOptInTests {
    private class Memory : EndgameFlagBackend {
        var stored: Boolean? = null
        override fun read(): Boolean? = stored
        override fun write(on: Boolean) {
            stored = on
        }
    }

    @Test
    fun aFreshDeviceOpensTheEndgame() {
        assertTrue(EndgameOptIn(Memory()).enabled, "on by default, as on iOS and the web")
    }

    @Test
    fun aLinkCarryingEndgame1OptsInAndEndgame0OptsOut() {
        val memory = Memory()
        val optIn = EndgameOptIn(memory)
        optIn.applyLink("crossy://endgame?endgame=1")
        assertTrue(optIn.enabled)
        assertEquals(true, memory.stored)
        optIn.applyLink("crossy://endgame?endgame=0")
        assertFalse(optIn.enabled)
        assertEquals(false, memory.stored)
    }

    @Test
    fun anyValueButZeroOptsInAsOnTheWeb() {
        val optIn = EndgameOptIn(Memory())
        optIn.applyLink("crossy://endgame?endgame")
        assertTrue(optIn.enabled)
        optIn.applyLink("crossy://endgame?endgame=0")
        optIn.applyLink("crossy://endgame?endgame=yes")
        assertTrue(optIn.enabled)
    }

    @Test
    fun theParameterRidesAnyAppLinkAndALinkWithoutItChangesNothing() {
        val memory = Memory()
        val optIn = EndgameOptIn(memory)
        optIn.applyLink("crossy://game/g-1?code=AB23CD45&endgame=1")
        assertTrue(optIn.enabled)
        optIn.applyLink("crossy://game/g-1?code=AB23CD45")
        optIn.applyLink("crossy://auth/callback#access_token=x")
        assertTrue(optIn.enabled)
        assertNull(EndgameOptIn.asked("crossy://play/p-1"))
        assertNull(EndgameOptIn.asked("not a url"))
        assertNull(EndgameOptIn.asked("crossy://game/g-1?code=AB23CD45&notendgame=1"))
    }

    @Test
    fun theToggleLinkOpensNoOtherRoute() {
        // crossy://endgame is the flag's own host: it is no invite, no magic link, no play.
        assertNull(DeepLinkRouter.route("crossy://endgame?endgame=1"))
        assertNull(DeepLinkRouter.route("crossy://endgame?endgame=0"))
    }

    @Test
    fun withTheFlagOffARoomGetsNoEndgameAndTodaysPostGameStands() {
        val routes = EndgameReads(
            keystrokes = { RouteResult.Absent },
            picks = { RouteResult.Absent },
        )
        assertNull(endgameHostFor(optedIn = false, gameId = "g-1", reads = routes))
        // The demo room has no game behind it, so it never gets one either.
        assertNull(endgameHostFor(optedIn = true, gameId = null, reads = routes))
        val host = endgameHostFor(optedIn = true, gameId = "g-1", reads = routes)
        assertNotNull(host)
        assertEquals(RouteResult.Absent, runBlocking { host!!.keystrokes() })
    }

    /** The titles play once on a device (ENDGAME.md section 5.9): live, or the next time someone opens
     *  the room; after that the board only keeps its glaze. */
    @Test
    fun aRoomsTitlesArePlayedOncePerDevice() {
        val routes = EndgameReads(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })
        val ledger = MemoryTitlesLedger()
        val one = endgameHostFor(optedIn = true, gameId = "g-1", reads = routes, titles = ledger)!!
        val two = endgameHostFor(optedIn = true, gameId = "g-2", reads = routes, titles = ledger)!!
        assertFalse(one.titlesPlayed())
        one.markTitlesPlayed()
        assertTrue(one.titlesPlayed())
        assertFalse(two.titlesPlayed())
        // A second visit to the same room on this device reads it played.
        assertTrue(endgameHostFor(optedIn = true, gameId = "g-1", reads = routes, titles = ledger)!!.titlesPlayed())
    }

    /** The play's chosen speed rides the host to the room, so a step chosen in one room is where the
     *  next room's play starts (ENDGAME-SURFACE.md section 2.6). */
    @Test
    fun theChosenSpeedIsRememberedAcrossRooms() {
        val routes = EndgameReads(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })
        val memory = object : crossy.ui.EndgameSpeedMemory {
            var value: Double? = null
            override fun read(): Double? = value
            override fun write(speed: Double) { value = speed }
        }
        val one = endgameHostFor(optedIn = true, gameId = "g-1", reads = routes, speed = memory)!!
        crossy.ui.EndgameSpeed.store(1.5, one.speedMemory)
        val two = endgameHostFor(optedIn = true, gameId = "g-2", reads = routes, speed = memory)!!
        assertEquals(1.5, crossy.ui.EndgameSpeed.stored(two.speedMemory))
        assertEquals(1.0, crossy.ui.EndgameSpeed.stored(endgameHostFor(optedIn = true, gameId = "g-3", reads = routes)!!.speedMemory))
    }

    @Test
    fun theLedgerKeepsTheMostRecentRooms() {
        val ledger = MemoryTitlesLedger(most = 3)
        for (id in listOf("a", "b", "c", "d")) ledger.markPlayed(id)
        assertFalse(ledger.played("a"))
        assertTrue(listOf("b", "c", "d").all(ledger::played))
        ledger.markPlayed("b")
        ledger.markPlayed("e")
        assertTrue(ledger.played("b"))
        assertFalse(ledger.played("c"))
    }
}
