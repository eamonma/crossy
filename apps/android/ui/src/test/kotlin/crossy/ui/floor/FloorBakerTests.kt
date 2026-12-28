package crossy.ui.floor

import crossy.longplayer.BackFacts
import crossy.longplayer.Baked
import crossy.longplayer.There
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** When a back is baked, and which are kept. What comes out of the oven is :longplayer's. */
class FloorBakerTests {
    private val baked = Baked(1, 1, ByteArray(4), ByteArray(4), pin = null)
    private fun back(n: Int, isDark: Boolean = false) =
        FloorBack(BackFacts("No. $n", "", emptyList(), There(emptyList(), emptyList(), 0, ""), 1, 1, listOf("."), emptyList(), listOf(null), emptyList()), isDark)

    /** An oven that is done when it is told to be. */
    private class Oven : FloorOven {
        val asked = ArrayList<FloorBack>()
        private var done: ((Baked?) -> Unit)? = null
        var isClosed = false
        override fun bake(back: FloorBack, done: (Baked?) -> Unit) {
            asked += back
            this.done = done
        }
        override fun close() {
            isClosed = true
        }
        fun finish(baked: Baked?) = done!!(baked)
    }
    private val oven = Oven()
    private val out = ArrayList<FloorBack>()
    private val baker = FloorBaker(oven) { back, _ -> out += back }

    @Test
    fun `it bakes what it is asked for, and hands it over by what it is`() {
        baker.want(back(1))
        assertEquals(listOf(back(1)), oven.asked)
        oven.finish(baked)
        assertEquals(listOf(back(1)), out)
    }

    @Test
    fun `it bakes one at a time, and after it only the last that was asked for`() {
        for (n in listOf(1, 2, 3, 3)) baker.want(back(n))
        assertEquals(1, oven.asked.size)
        oven.finish(baked)
        assertEquals(listOf(back(1), back(3)), oven.asked)
        oven.finish(baked)
        assertEquals(listOf(back(1), back(3)), out)
    }

    @Test
    fun `asked again for the one in the oven, it bakes nothing after it`() {
        for (n in listOf(1, 2, 1)) baker.want(back(n))
        oven.finish(baked)
        assertEquals(1, oven.asked.size)
    }

    @Test
    fun `one that did not come out is not handed over, and the next is baked`() {
        baker.want(back(1))
        baker.want(back(2))
        oven.finish(null)
        oven.finish(baked)
        assertEquals(listOf(back(2)), out)
    }

    @Test
    fun `it hands nothing over once it is closed`() {
        baker.want(back(1))
        baker.close()
        oven.finish(baked)
        assertTrue(oven.isClosed && out.isEmpty())
    }

    // The last three

    @Test
    fun `the last three used are kept, and a fourth takes the place of the one longest unused`() {
        val shelf = FloorShelf()
        val ids = (1..3).map { shelf.keep(back(it)).id }
        assertEquals(ids[0], shelf[back(1)], "seen again")
        val fourth = shelf.keep(back(4))
        assertEquals(ids[1], fourth.gone)
        assertNull(shelf[back(2)])
        assertEquals(ids[0], shelf[back(1)])
        assertEquals(ids[2], shelf[back(3)])
        assertNull(shelf[back(1, isDark = true)], "by night it is another")
        shelf.clear()
        assertNull(shelf[back(1)])
    }
}
