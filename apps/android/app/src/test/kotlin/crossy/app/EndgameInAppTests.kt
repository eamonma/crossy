// The endgame as the composition root hands it to a room: the two reads for the room's own game, and the
// speed its play was left at.

package crossy.app

import crossy.protocol.RouteResult
import crossy.ui.EndgameHost
import crossy.ui.EndgameSpeed
import crossy.ui.EndgameSpeedMemory
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test

class EndgameInAppTests {
    private val asked = ArrayList<String>()
    private val reads = EndgameReads(
        keystrokes = { asked += "keystrokes $it"; RouteResult.Absent },
        picks = { asked += "picks $it"; RouteResult.Absent },
    )

    @Test
    fun aRoomReadsItsOwnGame_andARoomWithNoGameReadsNothing() {
        val host = endgameHostFor(gameId = "g-1", reads = reads)
        runBlocking { host.keystrokes(); host.picks() }
        assertEquals(listOf("keystrokes g-1", "picks g-1"), asked)

        assertSame(EndgameHost.NONE, endgameHostFor(gameId = null, reads = reads))
        assertEquals(RouteResult.Absent, runBlocking { EndgameHost.NONE.keystrokes() })
        assertEquals(2, asked.size)
    }

    /** The link that brought the older finish back is an ordinary unknown link now. */
    @Test
    fun theOldOptOutLinkOpensNothing() {
        assertNull(DeepLinkRouter.route("crossy://endgame?endgame=0"))
    }

    /** The play's chosen speed rides the host to the room, so a step chosen in one room is where the
     *  next room's play starts (ENDGAME-SURFACE.md section 2.6). */
    @Test
    fun theChosenSpeedIsRememberedAcrossRooms() {
        val memory = object : EndgameSpeedMemory {
            var value: Double? = null
            override fun read(): Double? = value
            override fun write(speed: Double) { value = speed }
        }
        val one = endgameHostFor(gameId = "g-1", reads = reads, speed = memory)
        EndgameSpeed.store(1.5, one.speedMemory)
        val two = endgameHostFor(gameId = "g-2", reads = reads, speed = memory)
        assertEquals(1.5, EndgameSpeed.stored(two.speedMemory))
        assertEquals(1.0, EndgameSpeed.stored(endgameHostFor(gameId = "g-3", reads = reads).speedMemory))
    }
}
