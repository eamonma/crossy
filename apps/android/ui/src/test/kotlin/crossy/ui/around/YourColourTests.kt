// Your colour, once your own place is pressed (PROTOCOL.md section 12g): apps/web/src/around/useYourColour.test.tsx.

package crossy.ui.around

import crossy.design.IdentityRoster
import crossy.protocol.CrewBrief
import crossy.protocol.CrewPerson
import crossy.protocol.RoomColour
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class YourColourTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private var slot = 3
    private val asks = ArrayDeque<RoomColour?>()
    private val answers = ArrayDeque<RoomColourChange>()
    private val sent = ArrayList<Int>()
    private var asked = 0
    private var gate: CompletableDeferred<Unit>? = null

    private fun crew(people: Int) = CrewBrief("c", "Tuesday crew", List(people) { CrewPerson("u$it", "P$it", null, it, null, asked = true) })

    private fun model(crew: CrewBrief? = null) = YourColour(
        RoomColours(
            crew,
            ask = { asked += 1; asks.removeFirstOrNull() },
            change = { sent += it; gate?.await(); answers.removeFirstOrNull() ?: RoomColourChange.Failed },
        ),
    )

    private fun YourColour.said() = says(slot, you = "me")
    private suspend fun YourColour.take(next: Int) = take(next, from = slot) { slot = it }

    @Test
    fun `asks what is free, and says your colour`() = runTest {
        asks += RoomColour(3, listOf(2, 9))
        val m = model()
        assertEquals(0, asked)
        m.open()
        assertEquals(listOf(2, 9), m.free.sorted())
        assertEquals("Pink", m.said())
        m.close()
        assertEquals(emptyList<Int>(), m.free)
    }

    /** What is free is asked as the board steps back, and a press asks again only where nobody could say. */
    @Test
    fun `a press finds the answer there, and asks again where there was none`() = runTest {
        val m = model()
        m.open()
        assertEquals(emptyList<Int>(), m.free)
        asks += RoomColour(3, listOf(2, 9))
        m.press()
        assertEquals(listOf(2, 9), m.free.sorted())
        val before = asked
        m.press()
        assertEquals(before, asked)
        // Nor does an answer that fails take away what was free a moment ago.
        m.open()
        assertEquals(listOf(2, 9), m.free.sorted())
    }

    @Test
    fun `a press asks nothing while an answer is on its way, and does once that ask is given up`() = runTest {
        val answers = CompletableDeferred<RoomColour?>()
        var asked = 0
        val m = YourColour(RoomColours(null, ask = { asked += 1; if (asked == 1) answers.await() else RoomColour(3, listOf(2)) }, change = { RoomColourChange.Failed }))
        val asking = launch { m.open() }
        runCurrent()
        m.press()
        assertEquals(1, asked)
        asking.cancelAndJoin()
        m.press()
        assertEquals(listOf(2), m.free)
    }

    @Test
    fun `a refusal is said until your place is let go of, and not at the next press`() = runTest {
        asks += RoomColour(3, listOf(2, 9))
        asks += RoomColour(3, listOf(2, 9))
        val m = model()
        m.open()
        m.take(9)
        assertEquals("Couldn't change your colour. Try again.", m.said())
        m.letGo()
        m.press()
        assertEquals("Pink", m.said())
        assertNull(m.heard)
        assertEquals(listOf(2, 9), m.free.sorted(), "and they are there for the next press")
    }

    @Test
    fun `it changes at once, and the old colour stands where the new one stood`() = runTest {
        asks += RoomColour(3, listOf(2, 9))
        val m = model()
        m.open()
        val stood = m.free
        answers += RoomColourChange.Changed(RoomColour(9, listOf(2, 3)))
        gate = CompletableDeferred()
        val taking = launch { m.take(9) }
        runCurrent()
        assertEquals(9, slot, "before the server has said anything")
        gate!!.complete(Unit)
        taking.join()
        assertEquals(listOf(9), sent)
        assertEquals(stood.map { if (it == 9) 3 else it }, m.free)
        assertEquals("Sky blue", m.said())
        assertEquals("Your colour is sky blue", m.heard)
    }

    @Test
    fun `it goes back when somebody has it, says so, and shows what is free from that answer`() = runTest {
        asks += RoomColour(3, listOf(2, 9))
        val m = model()
        m.open()
        answers += RoomColourChange.Taken(RoomColour(3, listOf(2)))
        m.take(9)
        assertEquals(3, slot)
        assertEquals("Someone else has sky blue now", m.said())
        assertEquals(listOf(2), m.free)
        assertEquals(1, asked, "its own answer is enough")
    }

    @Test
    fun `it goes back when nobody heard, and says to try again`() = runTest {
        asks += RoomColour(3, listOf(2, 9))
        asks += RoomColour(3, listOf(2, 9))
        val m = model()
        m.open()
        m.take(9)
        assertEquals(3, slot)
        assertEquals("Couldn't change your colour. Try again.", m.said())
        assertEquals(listOf(2, 9), m.free.sorted())
    }

    @Test
    fun `a change is the crew's too, and a full room says why nothing is offered`() = runTest {
        asks += RoomColour(3, listOf(2))
        assertEquals("Pink, in Tuesday crew too", model(crew(4)).also { it.open() }.said())
        asks += RoomColour(3, emptyList())
        assertEquals("Every colour is taken until someone leaves Tuesday crew", model(crew(12)).also { it.open() }.said())
        asks += RoomColour(3, emptyList())
        assertEquals("Every colour is taken", model().also { it.open() }.said())
    }

    @Test
    fun `a server from before offers nothing, and the colour is said alone`() = runTest {
        asks += null
        val m = model()
        m.open()
        assertEquals(emptyList<Int>(), m.free)
        assertEquals("Pink", m.said())
        val none = YourColour(null)
        none.open()
        assertEquals("Pink", none.said())
        assertNull(none.heard)
    }

    @Test
    fun `every colour has its names, and is sent as the room's wire has it`() {
        assertEquals(
            listOf("violet", "orange", "teal", "pink", "gold", "blue", "green", "brown", "plum", "sky blue", "red", "slate"),
            (0 until 12).map(ColourWords::name),
        )
        assertEquals("Sky blue", ColourWords.title(9))
        for (slot in 0 until 12) assertEquals(slot, IdentityRoster.slotForWireColor(RoomColour.wire(slot)))
    }
}
