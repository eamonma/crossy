// The duck (design/solve/FLARE.md F9): a state of the board any feature can ask for. A request names
// the squares that stay forward and how long; one duck runs at a time and a newer request replaces the
// one running. The flare is its first caller. Pinned here on its own, away from any flare.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class BoardDuckTests {
    private val request = BoardDuck.Request(forward = setOf(5, 6, 7))

    @Test
    fun theDuckGoesDownInAbout150Milliseconds_holdsAbout600_andRecoversInAbout250_F9() {
        val duck = BoardDuck().requested(request, now = 10.0)
        assertEquals(0f, duck.depth(10.0), 1e-4f)
        val down = duck.depth(10.075)
        assertTrue(down > 0f && down < 1f, "on the way down: $down")
        assertEquals(1f, duck.depth(10.15), 1e-4f)
        assertEquals(1f, duck.depth(10.15 + 0.6), 1e-4f)
        val back = duck.depth(10.15 + 0.6 + 0.125)
        assertTrue(back > 0f && back < 1f, "on the way back: $back")
        assertEquals(0f, duck.depth(10.15 + 0.6 + 0.25), 1e-4f)
        assertEquals(10.0 + 1.0, duck.endsAt()!!, 1e-9)
        assertFalse(duck.isRunning(11.01))
    }

    @Test
    fun aRequestNamesHowLongItHolds_F9() {
        val duck = BoardDuck().requested(BoardDuck.Request(setOf(1), holdSeconds = 2.0), now = 0.0)
        assertEquals(1f, duck.depth(2.1), 1e-4f)
        assertEquals(0f, duck.depth(0.15 + 2.0 + 0.25), 1e-4f)
    }

    @Test
    fun aNewerRequestReplacesTheOneRunning_F9() {
        val first = BoardDuck().requested(request, now = 10.0)
        val second = first.requested(BoardDuck.Request(forward = setOf(20)), now = 10.5)
        assertEquals(setOf(20), second.forward)
        assertEquals(10.5 + 1.0, second.endsAt()!!, 1e-9)
    }

    @Test
    fun theForwardSquaresAndTheViewersOwnWordAndSquareStayForward_F9() {
        val duck = BoardDuck().requested(request, now = 10.0)
        val viewer = setOf(0, 1, 2)
        assertTrue(duck.isForward(6, viewerWord = viewer, viewerSquare = 0))
        assertTrue(duck.isForward(1, viewerWord = viewer, viewerSquare = 0))
        assertTrue(duck.isForward(24, viewerWord = emptySet(), viewerSquare = 24))
        assertFalse(duck.isForward(12, viewerWord = viewer, viewerSquare = 0))
    }

    @Test
    fun anIdleBoardIsNotDucked_F9() {
        assertNull(BoardDuck().endsAt())
        assertEquals(0f, BoardDuck().depth(5.0), 1e-4f)
        assertEquals(1f, BoardDuck.treatment(0f), 1e-4f)
    }

    @Test
    fun theTreatmentsStepBackButNeverVanish_F9() {
        val dipped = BoardDuck.treatment(1f)
        assertTrue(dipped < 0.5f && dipped > 0f, "a ducked coat keeps a trace: $dipped")
    }

    @Test
    fun underReducedMotionThereIsNoDuck_F17() {
        val duck = BoardDuck().requested(request, now = 10.0, reduceMotion = true)
        assertNull(duck.endsAt())
        assertEquals(0f, duck.depth(10.4), 1e-4f)
    }
}
