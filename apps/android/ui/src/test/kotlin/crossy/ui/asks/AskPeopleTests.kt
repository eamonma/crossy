package crossy.ui.asks

import crossy.protocol.GameStatus
import crossy.ui.GridSelection
import crossy.ui.asks.AskSample.member
import crossy.ui.asks.AskSample.person
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Whom a held clue can be asked of, and which clue a held square is about (design/solve/ASKING.md A1, A3, A4, A7,
// A8, A22).

class AskPeopleTests {
    private val me = member("me", connected = true)
    private val clue = AskSample.clues.of(AskSample.fourAcross)!!

    @Test
    fun `A1 the held square's word in the direction the reader is going, or the only one it has`() {
        assertEquals("4 Across", AskSample.clues.held(4, isAcross = true)?.label)
        assertEquals("2 Down", AskSample.clues.held(4, isAcross = false)?.label)
        val downs = AskClues(emptyList(), listOf(AskSample.clues.of(AskSample.oneDown)!!))
        assertEquals("1 Down", downs.held(3, isAcross = true)?.label)
        assertNull(downs.held(4, isAcross = true))
    }

    @Test
    fun `A3 everybody else of the room, away first, each in the order they joined`() {
        val roster = listOf(member("host", connected = true), me, member("leon"), member("guest", isSpectator = true), member("ana", connected = true))
        val people = AskPeople.of(roster, emptyList(), "me")
        assertEquals(listOf("leon", "guest", "host", "ana"), people.room.map { it.userId })
        assertTrue(people.everyone)
    }

    @Test
    fun `A3 the people of the crews, each once, with no seat in the room, and nobody who has not come in`() {
        val crews = listOf(
            AskSample.crew("c1", person("me"), person("leon"), person("ivo")),
            AskSample.crew("c2", person("ivo"), person("sena"), person("mara", joined = false, asked = true)),
        )
        val people = AskPeople.of(listOf(me, member("leon")), crews, "me")
        assertEquals(listOf("ivo", "sena"), people.crews.map { it.userId })
        assertEquals(listOf("leon"), people.room.map { it.userId })
        assertTrue(people.crews.all { it.connected }, "A22: nobody is drawn fainter than anybody else")
    }

    @Test
    fun `A3 a part with nobody in it is left out, and nobody at all is no menu`() {
        val alone = AskPeople.of(listOf(me), emptyList(), "me")
        assertTrue(alone.isEmpty)
        assertNull(AskMenu.of(clue, alone, isResting = false))
        val away = AskPeople.of(listOf(me, member("leon")), emptyList(), "me")
        assertFalse(away.everyone, "nobody else is here to be shown the clue")
        assertTrue(away.crews.isEmpty())
    }

    @Test
    fun `A1 a held square moves the cursor there, and a menu by name moves none (A5)`() {
        val people = AskPeople.of(listOf(me, member("leon")), emptyList(), "me")
        assertEquals(GridSelection(5, isAcross = true), AskMenu.of(clue, people, isResting = false, cell = 5)?.selection)
        assertNull(AskMenu.of(clue, people, isResting = false)?.selection)
    }

    @Test
    fun `A4 a host or a solver, while the puzzle is on`() {
        assertTrue(AskPeople.isOffered(isSeated = true, GameStatus.ONGOING))
        assertFalse(AskPeople.isOffered(isSeated = false, GameStatus.ONGOING))
        assertFalse(AskPeople.isOffered(isSeated = true, GameStatus.COMPLETED))
        assertFalse(AskPeople.isOffered(isSeated = true, GameStatus.ABANDONED))
    }

    @Test
    fun `A7 the sender's own square when the held clue holds it, else the first empty one, or the first of a full word`() {
        fun called(from: Int, vararg filled: Int) = AskPeople.called(clue, GridSelection(from, isAcross = false), filled.toSet())
        assertEquals(GridSelection(4, isAcross = true), called(4, 3))
        assertEquals(GridSelection(4, isAcross = true), called(8, 3))
        assertEquals(GridSelection(3, isAcross = true), called(8, 3, 4, 5))
    }

    @Test
    fun `A8 whoever is away, the most recently here first`() {
        val roster = listOf(me, member("a"), member("b"), member("c"), member("d", connected = true))
        assertEquals(listOf("c", "a", "b"), AskPeople.away(roster, departed = listOf("c", "gone", "d"), "me").map { it.userId })
    }
}
