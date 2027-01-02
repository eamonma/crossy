package crossy.ui.asks

import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.asks.AskSample.member
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The line that says somebody asked: how long it stays whole, what makes it small, and when it goes
// (design/solve/ASKING.md A12, A14, A25).

class AskLineTests {
    private val clue = AskSample.clues.of(AskSample.fourAcross)!!
    private val other = AskSample.clues.of(ClueName(3, Direction.DOWN))!!
    private val greg = member("greg", "Greg Olsen")
    private val ana = member("ana", "Ana")
    private val away = GridSelection(8, isAcross = false)
    private val elsewhere = ClueName(1, Direction.DOWN)

    /** A line that is seen from the start. */
    private fun seen(vararg clues: FlareClue) = clues.fold(AskLine().seen(true)) { line, clue -> line.arrived(clue, greg) }

    // MARK: Whole

    @Test
    fun `A25 stays whole for as long as nobody touches the room`() {
        val line = seen(clue)
        assertEquals(clue, line.showing?.clue)
        assertTrue(line.isWhole)
        assertNull(line.ends, "nothing of it is over because time ran out")
    }

    /** The clue comes first (A27). */
    @Test
    fun `A25 A27 the first key makes it small`() {
        val small = seen(clue).acted(elsewhere)
        assertFalse(small.isWhole)
        assertEquals(clue, small.acted(elsewhere).showing?.clue, "small, and still there")
    }

    @Test
    fun `A27 a key under a call makes the line that waits small too`() {
        val line = AskLine().arrived(clue, greg).acted(elsewhere).seen(true)
        assertFalse(line.isWhole)
        assertNotNull(line.showing)
    }

    @Test
    fun `A14 a call goes first, and the line is back as it was`() {
        val waits = AskLine().arrived(clue, greg)
        assertFalse(waits.isSeen)
        val on = waits.seen(true)
        assertTrue(on.isWhole && on.isSeen, "however long it waited")
        assertFalse(on.acted(elsewhere).seen(false).seen(true).isWhole, "small before the call, and small after")
    }

    @Test
    fun `A25 opened again, the next key makes it small at once`() {
        val open = seen(clue).acted(elsewhere).opened()
        assertTrue(open.isWhole)
        assertFalse(open.acted(elsewhere).isWhole)
    }

    // MARK: Several

    @Test
    fun `A25 several clues are one small thing, the latest and how many more`() {
        val line = seen(clue).acted(elsewhere).arrived(other, ana)
        assertEquals(other, line.showing?.clue)
        assertTrue(line.isWhole, "a new ask is a whole line of its own")
        val small = line.acted(elsewhere)
        assertEquals(1, small.more)
        val next = small.dismissed(other.named).first
        assertEquals(clue, next.showing?.clue)
        assertEquals(0, next.more)
        assertFalse(next.isWhole)
        assertFalse(seen(clue, other).dismissed(other.named).first.isWhole, "the next takes its place small, also when the latest went whole")
    }

    @Test
    fun `A12 two people asking the same are one line, whole again`() {
        val line = seen(clue).acted(elsewhere).arrived(clue, ana)
        assertEquals(listOf("ana", "greg"), line.showing?.people?.map { it.userId })
        assertEquals(0, line.more)
        assertTrue(line.isWhole)
    }

    // MARK: Go, and back

    @Test
    fun `A14 a press goes to the first empty square and offers the way back`() {
        val line = seen(clue)
        val there = GridSelection(4, isAcross = true)
        val filled = setOf(3)
        assertEquals(AskLine.Action.Go(there), line.action(away, filled, 1.0))
        val (went, to) = line.pressed(away, filled, 4.0)!!
        assertEquals(there, to)
        val stood = went.stoodOn(clue.named)
        assertEquals(8.0, stood.ends)
        assertEquals(AskLine.Action.Back(away), stood.action(there, filled, 5.0))
        assertNotNull(stood.expired(7.9).showing, "the way back stands four seconds")
        assertNull(stood.expired(8.0).showing)
        val (gone, back) = stood.pressed(there, filled, 7.9)!!
        assertEquals(away, back)
        assertNull(gone.showing)
        assertNull(stood.acted(clue.named).showing, "a key at the clue gives its place back at once")
    }

    @Test
    fun `A14 offers no way to the clue the reader is on`() {
        val line = seen(clue)
        assertEquals(AskLine.Action.None, line.action(GridSelection(5, isAcross = true), emptySet(), 1.0))
        assertNull(line.pressed(GridSelection(5, isAcross = true), emptySet(), 1.0))
    }

    // MARK: Gone

    @Test
    fun `A25 gone once the reader has gone to the clue by themselves`() {
        val line = seen(other, clue).stoodOn(clue.named)
        assertEquals(other, line.showing?.clue)
        assertNull(line.stoodOn(other.named).showing)
    }

    /** Asked about the clue they are on: the line is read there, and leaves the mark behind. */
    @Test
    fun `A25 on the clue already, it is gone with the key that would make it small`() {
        assertNull(seen(clue).acted(clue.named).showing)
    }

    @Test
    fun `A25 gone with the ask, and the faces are those that still wait`() {
        val line = seen(clue, other).kept(mapOf(clue.named to AskMark(listOf(ana))))
        assertEquals(clue, line.showing?.clue)
        assertEquals(listOf("ana"), line.showing?.people?.map { it.userId })
        assertNull(line.kept(emptyMap()).showing)
    }

    // MARK: Undo

    @Test
    fun `A26 undone is as it was`() {
        val whole = seen(clue, other)
        val (rest, gone) = whole.dismissed(other.named)
        assertEquals(whole, rest.restored(gone))
        val (small, second) = whole.dismissed(clue.named)
        assertEquals(whole, small.restored(second))
        val later = rest.arrived(AskSample.clues.of(ClueName(2, Direction.DOWN))!!, ana).restored(gone)
        assertEquals("2 Down", later.showing?.clue?.label, "one that came since goes first")
        assertEquals(2, later.more)
        assertEquals(whole, whole.dismissed(elsewhere).let { (same, none) -> same.restored(none) })
    }
}
