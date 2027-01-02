package crossy.ui.show

import crossy.stage.StagePainted
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What of a show is drawn at a moment (PROTOCOL.md section 12, "A show"): only what is not as the board has it. The twin
 *  of iOS ShowMomentTests. */
class ShowMomentTests {
    private val rows = listOf("CAT", "O#A", "WEB")

    private fun moment(events: String, ms: Double, props: String = "[]"): ShowMoment =
        stagedShow(rows, events, props).momentAt(ms, isDay = true)

    private val ShowMoment.whoIsOver: List<Int> get() = over.map { it.n }

    @Test
    fun `its first moment and its last are the board`() {
        val events = """{"at":1,"for":0.5,"who":["letter 0 0"],"to":[2,2],"turn":30},{"at":1,"for":1,"dark":1}"""
        assertTrue(moment(events, 0.0).isRest)
        assertFalse(moment(events, 2000.0).isRest)
        assertTrue(moment(events, 5900.0).isRest)
    }

    @Test
    fun `only what has left its place is drawn`() {
        val now = moment("""{"at":1,"for":0.5,"who":["letter 0 0"],"to":[0,3]}""", 2000.0)
        assertEquals(listOf(0), now.floor.map { it.cell })
        assertNull(now.floor[0].who)
        assertEquals(0.2, now.floor[0].counts, "its number has stepped back with it")
        assertEquals(1, now.over.size)
    }

    @Test
    fun `a color in place is drawn in its square`() {
        val now = moment("""{"at":1,"who":["cell 0 1"],"color":"#ffcc00"},{"at":1,"who":["square 1 1"],"color":"#2255aa"}""", 2000.0)
        assertEquals(listOf(1, 4), now.floor.map { it.cell })
        assertEquals(listOf("#ffcc00", null), now.floor.map { it.paper })
        assertEquals(emptyList<StagePainted>(), now.over)
    }

    /** Two that shine lie over the square that came: the one it stands on is drawn over it, the other in its own. */
    @Test
    fun `a letter at rest stays over what has left its place`() {
        val passes = """{"at":1,"for":0.5,"who":["square 1 1"],"to":[1,0]}"""
        assertEquals(listOf(4), moment(passes, 2000.0).whoIsOver, "it lies over whoever has not moved")
        val shine = moment("""$passes,{"at":1,"for":0.1,"who":["letter 0 1","letter 2 2"],"glow":1}""", 2000.0)
        assertEquals(listOf(4, 1), shine.whoIsOver)
        assertEquals(listOf(1, 4), shine.floor.map { it.cell }, "gold cannot be read on white paper, so that one is as it was")
    }

    @Test
    fun `what is sent off the board leaves the page as it goes`() {
        fun see(x: Double): Double? = moment("""{"at":1,"for":0.5,"who":["letter 0 0"],"to":[$x,0]}""", 2000.0).over.firstOrNull()?.see
        assertEquals(1.0, see(3.0), "half a square past it")
        assertEquals(0.5 / 1.2, see(4.2)!!, 0.01)
        assertNull(see(6.0))
    }

    @Test
    fun `a prop and the dark lie over the squares`() {
        val now = moment(
            """{"at":1,"for":0.2,"who":["a"],"see":1},{"at":1,"for":0.2,"dark":1},{"at":1,"for":0.2,"who":["letter 0 2"],"glow":1}""", 2000.0,
            props = """[{"id":"a","at":[0,0],"shapes":[{"path":"M0 0 L1 0 L1 1 Z","color":"#ff0000"}]}]""",
        )
        assertEquals(listOf(StagePainted.Prop::class, StagePainted.Dark::class, StagePainted.Letter::class), now.over.map { it.what::class })
    }

    @Test
    fun `how much room it may want`() {
        fun reach(event: String): Double = stagedShow(rows, event).reach
        assertEquals(4.0, reach("""{"at":1,"who":["letter 0 0"],"to":[1,1]}"""))
        assertEquals(1.5, reach("""{"at":1,"who":["letter 0 0"],"hop":0.5}"""))
        assertEquals(4.0, reach("""{"at":1,"who":["board"],"turn":4}"""))
    }
}
