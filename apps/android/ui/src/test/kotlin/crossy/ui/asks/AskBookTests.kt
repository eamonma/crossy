package crossy.ui.asks

import crossy.protocol.AskedNotice
import crossy.protocol.ClueAsk
import crossy.protocol.Direction.ACROSS
import crossy.protocol.Direction.DOWN
import crossy.protocol.RoomColour
import crossy.ui.RosterMember
import crossy.ui.asks.AskSample.ask
import crossy.ui.asks.AskSample.fourAcross
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// The marks (design/solve/ASKING.md A11 to A15).

class AskBookTests {
    private fun book(vararg asks: ClueAsk) = AskBook().replaced(asks.toList())

    private fun AskBook.on(filled: Set<Int> = emptySet(), roster: List<RosterMember> = emptyList()) = marks(AskSample.clues, filled, roster)

    @Test
    fun `A12 one mark for a clue, the latest first, three faces and then a number`() {
        val all = book(
            ask(4, ACROSS, "a", "Ana", at = 1), ask(4, ACROSS, "b", "Ben", at = 4), ask(4, ACROSS, "c", "Cleo", at = 3), ask(4, ACROSS, "d", "Dev", at = 2),
        )
        val mark = all.on().getValue(fourAcross)
        assertEquals(listOf("Ben", "Cleo", "Dev", "Ana"), mark.people.map { it.displayName })
        assertEquals(3, mark.shown.size)
        assertEquals(1, mark.more)
        assertEquals(1, all.on().size)
    }

    @Test
    fun `A12 asking the same again moves to the front and adds nothing`() {
        val again = AskedNotice("a", fourAcross, AskSample.time(5)).ask(listOf(AskSample.member("a", "Ana")))
        val all = book(ask(4, ACROSS, "a", "Ana", at = 1), ask(4, ACROSS, "b", "Ben", at = 2)).added(again)
        assertEquals("Ana and Ben", all.on().getValue(fourAcross).names)
        val late = AskedNotice("a", fourAcross, AskSample.time(3)).ask(emptyList())
        assertEquals(all, all.added(late), "one that came out of order")
    }

    @Test
    fun `A13 goes as the last square is filled, and is back when one is cleared`() {
        val one = book(ask(4, ACROSS, "a"))
        assertNotNull(one.on(filled = setOf(3, 4))[fourAcross])
        assertNull(one.on(filled = setOf(3, 4, 5))[fourAcross])
        assertNotNull(one.on(filled = setOf(3, 5))[fourAcross])
    }

    @Test
    fun `A13 one that found the clue filled in stays, filled in or not, until the reader has been on it`() {
        val all = book(
            ask(4, ACROSS, "a", "Ana", at = 1, wasFilled = true), ask(4, ACROSS, "b", "Ben", at = 2, wasFilled = true),
            ask(4, ACROSS, "c", "Cleo", at = 3), ask(1, ACROSS, "a", wasFilled = true),
        )
        val full = setOf(3, 4, 5)
        assertEquals("Ben and Ana", all.on(full)[fourAcross]?.names, "Cleo asked about an open clue")
        assertEquals(3, all.on(setOf(3))[fourAcross]?.people?.size)
        val (left, time) = all.visited(fourAcross)!!
        assertEquals(AskSample.time(2), time, "the latest of them")
        assertNull(left.on(full)[fourAcross])
        assertEquals("Cleo", left.on(setOf(3))[fourAcross]?.names)
        assertEquals(2, left.on().size, "another clue's waits")
        assertNull(left.visited(fourAcross))
    }

    @Test
    fun `A15 the read takes the place of everything, but of what came while it was out`() {
        val all = book(ask(1, ACROSS, "a")).replaced(listOf(ask(4, ACROSS, "a")), since = listOf(ask(3, DOWN, "b", at = 9)))
        assertEquals(setOf("4 ACROSS", "3 DOWN"), all.on().keys.map { "${it.number} ${it.direction}" }.toSet())
    }

    @Test
    fun `A15 a clue the puzzle does not have shows nothing, and somebody with no name is Someone`() {
        assertEquals(mapOf(fourAcross to "Someone"), book(ask(99, DOWN, "a"), ask(4, ACROSS, "b", name = null)).on().mapValues { it.value.names })
    }

    @Test
    fun `A11 whoever is in the room is drawn as the room draws them, and never faint`() {
        val drawn = book(ask(4, ACROSS, "a", "Old name")).on(roster = listOf(AskSample.member("a", "Ana", slot = 7)))[fourAcross]!!.people.single()
        assertEquals("Ana", drawn.displayName)
        assertEquals(RoomColour.wire(7), drawn.wireColor)
        assertEquals(true, drawn.connected)
    }
}
