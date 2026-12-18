// How a room is opened from the Rooms screen (twin of iOS RoomOpeningTests). Watch replay opens a
// solved room with its replay playing from the top, pressed as the person would press it, so a room
// followed by a TV plays there too. A plain open stays at rest, a replay already playing is left
// alone, and the opening is handed over once. Synthetic rooms only.

package crossy.store.endgame

import crossy.store.endgame.ClockRooms.synthetic
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RoomOpeningTests {
    private val pair = synthetic(372, 3.0, picksAt = listOf(150, 154))

    private fun player(): Player = Player(pair.log, pair.rows).also { it.layout(pair.centres) }

    @Test
    fun watchReplayPlaysFromTheTop() {
        val p = player()
        val heard = ArrayList<PlayerEvent>()
        p.subscribe(0.0) { heard += it }
        assertTrue(p.arrive(RoomOpening.REPLAY, 0.0), "the opening presses play")
        assertEquals(PlayState.PLAYING, p.playState)
        p.tick(0.5)
        assertTrue(p.frame(0.5).pos < pair.log.count / 4.0, "from the top, not the finished board")
        assertTrue(heard.any { it is Touch.Press }, "the press is the person's, so a TV hears it")
    }

    @Test
    fun aPlainOpenStaysAtRest() {
        val p = player()
        assertFalse(p.arrive(RoomOpening.ROOM, 0.0))
        assertEquals(PlayState.PAUSED, p.playState)
    }

    @Test
    fun aReplayAlreadyPlayingIsLeftAlone() {
        val p = player()
        p.play(0.0)
        assertFalse(p.arrive(RoomOpening.REPLAY, 1.0), "a press would pause it")
        assertEquals(PlayState.PLAYING, p.playState)
    }

    @Test
    fun theOpeningIsHandedOverOnce() {
        val slot = OpeningSlot(RoomOpening.REPLAY)
        assertEquals(RoomOpening.REPLAY, slot.take())
        assertEquals(RoomOpening.ROOM, slot.take(), "a second look never plays the replay again")
    }

    @Test
    fun whatTheRouteAskedStaysReadableAfterThePlayTakesIt() {
        // Watch replay asks for the replay, so the room's titles wait for a plain visit.
        val slot = OpeningSlot(RoomOpening.REPLAY)
        slot.take()
        assertEquals(RoomOpening.REPLAY, slot.asked)
        assertEquals(RoomOpening.ROOM, OpeningSlot(RoomOpening.ROOM).asked)
    }
}
