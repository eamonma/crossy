package crossy.ui.asks

import crossy.ui.GridSelection
import crossy.ui.asks.AskSample.member
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// The line that says somebody asked (design/solve/ASKING.md A12, A14).

class AskLineTests {
    private val clue = AskSample.clues.of(AskSample.fourAcross)!!
    private val greg = member("greg", "Greg Olsen")
    private val away = GridSelection(8, isAcross = false)

    @Test
    fun `A14 stands five seconds`() {
        val line = AskLine().arrived(clue, greg, isFree = true, now = 100.0)
        assertNotNull(line.expired(104.9).showing)
        assertNull(line.expired(105.0).showing)
    }

    @Test
    fun `A14 a press goes to the first empty square and offers the way back`() {
        val line = AskLine().arrived(clue, greg, isFree = true, now = 0.0)
        val there = GridSelection(4, isAcross = true)
        val filled = setOf(3)
        assertEquals(AskLine.Action.Go(there), line.action(away, filled, 1.0))
        val (went, to) = line.pressed(away, filled, 4.0)!!
        assertEquals(there, to)
        assertEquals(AskLine.Action.Back(away), went.action(there, filled, 5.0))
        assertNotNull(went.expired(7.9).showing, "the way back stands four seconds")
        val (gone, back) = went.pressed(there, filled, 7.9)!!
        assertEquals(away, back)
        assertNull(gone.showing)
    }

    @Test
    fun `A14 offers no way to the clue the reader is on`() {
        val line = AskLine().arrived(clue, greg, isFree = true, now = 0.0)
        assertEquals(AskLine.Action.None, line.action(GridSelection(5, isAcross = true), emptySet(), 1.0))
        assertNull(line.pressed(GridSelection(5, isAcross = true), emptySet(), 1.0))
    }

    @Test
    fun `A14 takes turns with a call, which is first`() {
        val waits = AskLine().arrived(clue, greg, isFree = false, now = 0.0)
        assertNull(waits.showing)
        val on = waits.turned(isFree = true, now = 5.3)
        assertEquals(5.3, on.showing?.since, "its five seconds begin with its turn")
        val cut = on.turned(isFree = false, now = 6.0)
        assertNull(cut.showing)
        assertNotNull(cut.turned(isFree = true, now = 11.0).showing)
    }

    @Test
    fun `A14 one that waited too long is not said`() {
        assertNull(AskLine().arrived(clue, greg, isFree = false, now = 0.0).turned(isFree = true, now = 60.0).showing)
    }

    @Test
    fun `A12 two people asking the same are one line`() {
        val line = AskLine().arrived(clue, greg, isFree = true, now = 0.0).arrived(clue, member("ana", "Ana"), isFree = true, now = 2.0)
        assertEquals(listOf("ana", "greg"), line.showing?.people?.map { it.userId })
        assertEquals(2.0, line.showing?.since)
    }
}
