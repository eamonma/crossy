package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The desk bell: a thing to press, in a place of its own near a thumb, that never goes round with the table and never
 *  stands over a puzzle. The website's (apps/web/src/crews/floor/bell.ts, mesh.ts), so that there is one bell. */
class FloorBellTests {
    private val screens = listOf(
        FloorFrame(V2(411f, 914f), top = 96f, left = 12f, bottom = 162f, right = 12f, strip = 138f),
        // The smallest phone, one with words half as large again, one on its side with its buttons at the right, and a tablet.
        FloorFrame(V2(320f, 568f), top = 96f, left = 12f, bottom = 138f, right = 12f, strip = 138f),
        FloorFrame(V2(411f, 914f), top = 96f, left = 12f, bottom = 211f, right = 12f, strip = 187f),
        FloorFrame(V2(610f, 411f), top = 80f, left = 40f, bottom = 138f, right = 60f, strip = 138f),
        FloorFrame(V2(1032f, 1376f), top = 116f, left = 12f, bottom = 132f, right = 12f),
    )
    private fun world(count: Int, frame: FloorFrame) = Floors.world(Floors.crew(count)).also {
        it.frame = frame
        it.runOut()
    }

    @Test
    fun `it has a place of its own, clear of every puzzle, at every count and size`() {
        for (screen in screens) for (count in listOf(1, 3, 10, 25, 200)) {
            val world = world(count, screen)
            val (at, r) = world.bellSeen
            val what = "$count on ${screen.size}"
            assertTrue(r * 2 >= 44, what)
            assertTrue(at.x - r >= screen.left && at.x + r <= screen.size.x - screen.right + 4, what)
            // Its foot is seen as a low oval, over whatever of the phone's own is at the foot of the screen.
            assertTrue(at.y + r * 0.7f <= screen.size.y - (screen.bottom - screen.strip), what)
            for (slab in world.plan.slabs) assertTrue(world.onScreen(slab.middle + slab.size / 2f).y < at.y - r * FloorBell.TALL, what)
            assertTrue(world.takesBell(at) && world.takesBell(at + V2(22f, 0f)), what)
            assertTrue(world.takesBell(at - V2(0f, r * 1.2f)), "its button")
            assertFalse(world.isRim(at), what)
            assertFalse(world.takesBell(world.tableSeen.middle), what)
        }
    }

    @Test
    fun `it is the size, the lean and the shape of the website's`() {
        val world = world(3, screens[0])
        assertEquals(36f, world.bellSeen.radius)
        assertEquals(411f - 36 - 8, world.bellSeen.middle.x)
        world.frame = screens.last()
        assertEquals(42f, world.bellSeen.radius)
        assertEquals(516f + 214, world.bellSeen.middle.x)
        assertEquals(0.76f, FloorBell.LEANS)
        assertEquals(0.5f, FloorShapes.BELL_FOOT)
        assertEquals(1.5f, FloorShapes.BELL_HIGH)
        assertEquals(0.085f, FloorShapes.BUTTON_GOES)
        val button = FloorShapes.button()
        assertEquals(1.5f, (0 until button.count).maxOf { button.place(it).z }, 1e-4f)
    }

    /** The card keeps clear of it, whatever the width. */
    @Test
    fun `the card beside it does not reach it`() {
        for (wide in listOf(320f, 360f, 411f, 600f, 620f, 700f, 914f, 1376f)) {
            val r = FloorBell.radius(wide)
            val left = FloorBell.across(wide) - r
            val keeps = FloorBell.keeps(wide, card = 420f)
            val room = wide - 16 - keeps
            val card = minOf(420f, room)
            val right = 16 + room / 2 + card / 2
            assertTrue(right <= left - 7.9f, "$wide: the card ends at $right, the bell begins at $left")
            assertTrue(card >= 200, "$wide: and the card is $card wide")
        }
    }

    @Test
    fun `the table turns and it does not, and close up it is not there`() {
        val world = world(8, screens[0])
        val was = world.bellPose
        world.turnBack(4)
        world.run(2f)
        assertEquals(was, world.bellPose)
        world.turnForward()
        world.runOut()
        world.look(220f, V2.ZERO, world.frame.size / 2f)
        world.runOut()
        assertFalse(world.takesBell(world.bellSeen.middle))
        assertEquals(0f, world.bell.here)
        world.showAll()
        world.runOut()
        assertEquals(1f, world.bell.here)
    }

    @Test
    fun `its button goes down under the finger with a knock, and comes up`() {
        val world = world(4, screens[0])
        world.pressBell(true)
        assertEquals(listOf<FloorTold>(FloorTold.Button), world.run(0.2f))
        assertTrue(world.bell.down > 0.95f)
        world.pressBell(false)
        assertTrue(world.runOut())
        assertEquals(0f, world.bell.down)
        assertEquals(emptyList<FloorTold>(), world.takeTold())
        assertTrue(FloorFeel.taps(FloorTold.Button).single().intensity > 0.3f)
    }

    /** Its foot stands still while its dome shivers. */
    @Test
    fun `it says whether there is sound, and shivers when it rings`() {
        val world = world(4, screens[0])
        assertFalse(world.bell.isOn)
        val foot = world.bellPose
        val was = world.domePose
        world.setSound(true)
        assertTrue(world.bell.isOn)
        world.run(0.025f)
        assertTrue(world.domePose.turn != was.turn)
        assertEquals(foot, world.bellPose)
        assertTrue(world.runOut())
        assertEquals(was, world.domePose)
        val calm = world(4, screens[0])
        calm.isCalm = true
        calm.setSound(true)
        assertFalse(calm.step(1f / 120))
    }
}
