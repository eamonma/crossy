package crossy.longplayer

import kotlin.math.abs
import kotlin.math.min
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What a baked back holds, by looking at it. The Kotlin of packages/long-player/src/bake.test.ts. */
class BakeTests {
    private val own = OwnWidth { words -> words.length.toDouble() }
    private val nobody = There(emptyList(), emptyList(), 0, "")

    private fun back(
        rows: Int = 9, cols: Int = 9, order: List<Int> = List(rows * cols) { it }, title: String = "Second Breakfast",
        there: There = There(listOf(Somebody("Maya Chen", 0), Somebody("Ivo", 1)), emptyList(), 0, ""),
    ) = BackFacts(
        "No. 47", title, listOf("22 Dec 2026", "41 min"), there, rows, cols, List(rows) { ".".repeat(cols) }, listOf(0, 1),
        List(rows * cols) { it / 5 % 2 }, order,
    )
    private fun Baked.at(x: Double, y: Double): Pair<String, List<Int>> {
        val i = ((y * tall).toInt() * wide + (x * wide).toInt()) * 4
        return hex(i) to (0..3).map { shape[i + it].toInt() and 255 }
    }
    private fun Baked.hex(i: Int) = "#" + (0..2).joinToString("") { "%02X".format(coat[i + it].toInt() and 255) }
    private val Baked.colours get() = (coat.indices step 4).mapTo(HashSet()) { hex(it) }
    private fun hex(rgb: IntArray) = "#" + rgb.joinToString("") { "%02X".format(it) }

    private val day = Numbers.colours(isDark = false)
    private val baked = bake(planOf(back(), own), isDark = false)

    @Test
    fun `it is as many points as the numbers say, and level where nothing is`() {
        assertEquals(Numbers.points to Numbers.points, baked.wide to baked.tall)
        assertEquals(hex(day.clay) to listOf(128, 128, 128, 200), baked.at(0.06, 0.94))
    }

    @Test
    fun `it starts its line at the top in the colour of whoever placed the first square`() {
        assertEquals(hex(day.people[0]), baked.at(0.52, 0.12).first)
        assertEquals(hex(day.disc), baked.at(0.49, 0.12).first)
    }

    @Test
    fun `by night it is in the night's colours`() {
        assertEquals(hex(Numbers.colours(isDark = true).clay), bake(planOf(back(), own), isDark = true).at(0.06, 0.94).first)
    }

    @Test
    fun `the squares nobody is known to have placed are cut after the pin, and none of them is filled`() {
        val none = bake(planOf(back(order = emptyList(), there = nobody), own), isDark = false, points = 400)
        assertNull(none.pin)
        assertFalse(hex(day.people[0]) in none.colours)
        val some = bake(planOf(back(order = List(40) { it }), own), isDark = false, points = 400)
        assertNotNull(some.pin)
        assertTrue(hex(day.people[0]) in some.colours)
    }

    @Test
    fun `everything it says is inside its edge, whatever the puzzle's sides`() {
        for ((rows, cols) in listOf(15 to 15, 15 to 16, 21 to 15, 5 to 21, 5 to 5)) {
            val plan = planOf(back(rows, cols), own)
            for ((words, high, on) in plan.words) {
                val far = when (on) {
                    is Round -> on.r + (if (on.foot) 0.0 else high) - min(plan.wide, plan.tall) / 2 / plan.scale
                    is Straight -> abs(on.x) - plan.wide / 2 / plan.scale
                }
                assertTrue(far < -20, "$words on $rows by $cols: $far")
            }
        }
    }

    @Test
    fun `a name is whole where there is room, and nobody's is shortened (INV-6 - names, and no letter of a puzzle)`() {
        val words = planOf(back(), own).words.map { it.words }
        assertEquals(listOf("Maya Chen", "Ivo", "Second", "Breakfast", "22 Dec 2026", "41 min", "No. 47"), words)
    }

    /** Words the letters cannot say are drawn by the phone, and cut as deep as the rest. */
    @Test
    fun `words in the phone's own face are cut where they stand`() {
        val plan = planOf(back(title = "さくら"), own)
        val placed = plan.words.single { it.own }
        assertEquals("さくら", placed.words)
        val wide = (placed.high * 3).toInt() + 8
        val face = OwnFace("さくら", placed.high, 1.0, wide, 80, 4, 60, placed.high * 3, ByteArray(wide * 80) { -1 })
        val ink = Numbers.colours(isDark = false).ink
        val without = bake(plan, isDark = false)
        val with = bake(plan, isDark = false, faces = listOf(face))
        val on = placed.on as Straight
        val x = 0.5 + (on.x + placed.high) / 1000
        val y = 0.5 + (on.y - 10) / 1000
        assertEquals(hex(ink), with.at(x, y).first)
        assertEquals(hex(day.label), without.at(x, y).first)
        assertTrue(with.at(x, y).second[2] < without.at(x, y).second[2], "and lower")
    }
}
