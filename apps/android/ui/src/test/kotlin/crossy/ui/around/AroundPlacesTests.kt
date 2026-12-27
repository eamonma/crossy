// Where everyone stands when the board steps back: apps/web/src/around/places.test.ts, over the phones the app
// runs on.

package crossy.ui.around

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AroundPlacesTests {
    private val places = AroundPlaces

    private fun ids(n: Int) = List(n) { "p$it" }

    /** The board's band and a 15 by 15 board in it, in the room under its bar: a 360 by 740 phone, a 360 by 800, a
     *  Pixel at 412 by 915, and a wide one. */
    private val phones = listOf(360f to 636f, 360f to 696f, 412f to 811f, 448f to 890f).map { (width, height) ->
        val layout = SolveLayout.make(width, height, SolveSafeArea(0f, 0f))
        Triple("$width by $height", layout.boardFrame(15, 15), layout.boardBand)
    }

    @Test
    fun `everybody stands somewhere, the reader in the middle of the near edge up to seven`() {
        for (n in 1..places.MOST) {
            assertEquals(n, places.edges(n).sum())
            val at = places.places(ids(n))
            assertEquals(n, at.values.toSet().size)
            val mine = at.getValue("p0")
            if (n <= 7) assertEquals(0f, places.spot(mine, Size(100f, 100f), out = 10f).x, 0.001f)
            assertEquals(0, places.edge(mine))
        }
    }

    @Test
    fun `two stand across from each other, and each faces the board`() {
        val at = places.places(listOf("you", "them"))
        val you = places.spot(at.getValue("you"), Size(200f, 200f), out = 30f)
        val them = places.spot(at.getValue("them"), Size(200f, 200f), out = 30f)
        assertEquals(0f, you.x, 0.001f)
        assertEquals(130f, you.y, 0.001f)
        assertEquals(180.0, you.turn % 360, 0.001)
        assertEquals(0f, them.x, 0.001f)
        assertEquals(-130f, them.y, 0.001f)
        assertEquals(0.0, them.turn % 360, 0.001)
    }

    @Test
    fun `on every phone nobody leaves the board's band, and nobody touches`() {
        for ((name, board, room) in phones) for (people in listOf(2, 4, 7, 12)) {
            val back = places.stepBack(board, room, people)
            assertNotNull(back, "$name, $people people")
            assertTrue(back!!.size.width < board.width)
            val all = places.places(ids(people)).values.map { walk ->
                val spot = places.spot(walk, back.size, out = back.place * AroundOne.Stands.Here.out)
                back.middle + Offset(spot.x, spot.y)
            }
            val r = back.place / 2 - 1
            for ((i, one) in all.withIndex()) {
                assertTrue(one.x in room.left + r..room.right - r && one.y in room.top + r..room.bottom - r, "$name $people: $one")
                for (other in all.drop(i + 1)) assertTrue((one - other).getDistance() > back.place * 0.98f, "$name $people")
            }
        }
    }

    @Test
    fun `it does not step back with too little room, or over twenty-four people`() {
        val band = phones.last().third
        assertNull(places.stepBack(Rect(0f, 0f, 300f, 300f), Rect(0f, 0f, 600f, 170f), 4))
        assertNotNull(places.stepBack(band, band, 24))
        assertNull(places.stepBack(band, band, 25))
        assertNull(places.stepBack(Rect.Zero, band, 2))
    }

    @Test
    fun `the short way round`() {
        assertEquals(-0.2, places.nearest(3.8, to = 0.2), 0.0001)
        assertEquals(4.2, places.nearest(0.2, to = 3.8), 0.0001)
        assertEquals(1.0, places.nearest(1.0, to = 0.5))
    }

    @Test
    fun `the reader is first and the rest keep their order`() {
        assertEquals(listOf("c", "d", "a", "b"), places.starting(listOf("a", "b", "c", "d")) { it == "c" })
        assertEquals(listOf("a", "b"), places.starting(listOf("a", "b")) { false })
    }

    // MARK: The free colours

    @Test
    fun `the free colours stand clear of everybody, and there is a place for each`() {
        for ((name, board, room) in phones) for (people in listOf(1, 2, 4, 7, 11)) {
            val taken = places.places(ids(people)).values.toList()
            val at = places.gaps(12 - people, between = taken)
            assertEquals(12 - people, at.size)
            val back = places.stepBack(board, room, people)!!
            val spots = (taken + at).map { places.spot(it, back.size, out = back.place * 0.6f) }.map { Offset(it.x, it.y) }
            for ((i, one) in spots.withIndex()) for (other in spots.drop(i + 1)) {
                assertTrue((one - other).getDistance() > back.place * 0.7f, "$name $people")
            }
        }
        assertEquals(emptyList<Double>(), places.gaps(0, between = listOf(0.4)))
    }

    @Test
    fun `a taken colour changes over with the one given up, and nothing else moves`() {
        val before = places.standing(emptyList(), free = listOf(0, 1, 2, 3))
        assertEquals(listOf(0, 1, 2, 3), before.sorted())
        val after = places.standing(before, free = listOf(0, 1, 3, 9))
        assertEquals(before.map { if (it == 2) 9 else it }, after)
        // Somebody came in and took one: they stand afresh.
        assertEquals(AroundPlaces.WHEEL.filter { it in listOf(0, 1, 3) }, places.standing(after, free = listOf(0, 1, 3)))
    }
}
