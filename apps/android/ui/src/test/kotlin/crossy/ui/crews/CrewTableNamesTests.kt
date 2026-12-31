package crossy.ui.crews

import kotlin.math.hypot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The names round a crew's table, which is smaller on a page with solved puzzles than on one with none. The twin of iOS
 *  CrewTableNamesTests. */
class CrewTableNamesTests {
    @Test
    fun `a name beside the table never stands on it, however small the table is`() {
        for (people in 2..7) {
            val shape = CrewTableShape(people, isMark = false)
            for (size in listOf(200f, 240f, 252f, 300f, 318f)) for (name in listOf(24f, 60f, 92f)) {
                val x = shape.reach(CrewChair.Stands.BACK) * size
                val edge = shape.chair * 0.62f * size
                val inner = x + shape.clear(name, x, edge, size) - name / 2
                assertTrue(hypot(inner, edge) >= shape.top * size, "$name wide at $size")
            }
        }
    }

    @Test
    fun `a short name and one at the head or the foot stay with their chair`() {
        val shape = CrewTableShape(4, isMark = false)
        assertEquals(0f, shape.clear(24f, x = -92f, edge = 20f, size = 240f))
        assertEquals(0f, shape.clear(92f, x = 0f, edge = 112f, size = 240f))
        assertEquals(0f, shape.clear(92f, x = 0f, edge = -112f, size = 240f))
    }

    /** Four stand at the most sides there are, and the page is no wider than the narrowest phone. */
    @Test
    fun `a name beside the table is on the page, on a narrow phone too`() {
        val shape = CrewTableShape(4, isMark = false)
        for (stands in listOf(CrewChair.Stands.UP, CrewChair.Stands.BACK, CrewChair.Stands.ASKED)) {
            val x = shape.reach(stands) * 240f
            val outer = x + shape.clear(BESIDE, x, shape.chair * 0.62f * 240f, 240f) + BESIDE / 2
            assertTrue(outer <= 360f / 2 - 4, "$stands: $outer")
        }
    }
}
