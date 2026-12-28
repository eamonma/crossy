package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Every face looks out, so that culling the far side of a thing leaves its near side. */
class FloorShapesTests {
    private fun check(shape: FloorShape, name: String) {
        assertTrue(shape.count > 100, name)
        assertEquals(0, shape.count % 3, name)
        var turned = 0
        for (i in 0 until shape.count step 3) {
            val (a, b, c) = List(3) { shape.place(i + it) }
            val face = (b - a).cross(c - a)
            if (face.long <= 1e-7f) continue
            if (face.dot(shape.way(i) + shape.way(i + 1) + shape.way(i + 2)) < 0) turned++
        }
        assertEquals(0, turned, "$name: faces wound the wrong way")
    }

    @Test fun slab() = check(FloorShapes.slab(), "slab")
    @Test fun crystal() = check(FloorShapes.crystal(), "crystal")
    @Test fun table() = check(FloorShapes.table(), "table")
    @Test fun foot() = check(FloorShapes.foot(), "foot")
    @Test fun dome() = check(FloorShapes.dome(), "dome")
    @Test fun button() = check(FloorShapes.button(), "button")
    @Test
    fun `what lies on the crystal's foot faces whoever has it turned over`() {
        val plate = FloorShapes.plate()
        assertEquals(6, plate.count)
        for (i in 0 until 6 step 3) {
            val (a, b, c) = List(3) { plate.place(i + it) }
            assertTrue((b - a).cross(c - a).z < 0)
        }
    }
    @Test fun chairsHaveFaces() = assertTrue(FloorShapes.chair().count > 300)

    @Test
    fun `the crystal is as high as its shape says, and one across`() {
        val shape = FloorShapes.crystal()
        val places = List(shape.count) { shape.place(it) }
        assertNear(FloorShapes.CRYSTAL_HIGH, places.maxOf { it.z }, 1e-3f)
        assertNear(1f, places.maxOf { it.x }, 0.01f)
    }

    /** It is drawn finer than the rest, so it is one run of corners. */
    @Test
    fun `its shoulder is all together`() {
        val shape = FloorShapes.crystal()
        val run = shape.run(2f)
        assertTrue(run.count() > 100)
        assertTrue(run.all { shape.part(it) == 2f })
        assertEquals(run.count(), (0 until shape.count).count { shape.part(it) == 2f })
    }
}
