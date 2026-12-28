package crossy.floor

import java.io.File
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** A puzzle in the hand turned either way, all the way round, and tipped (design/crews/PUZZLE-IN-HAND.md). The twin of
 *  what iOS FloorHeldTests has of that. */
class FloorRoundTests {
    private val half = PI.toFloat()

    private fun held(slab: Int = 2) = Floors.world().apply {
        canOpen = List(4) { true }
        runOut()
        takeUp(slab)
        run(2f)
    }
    private fun back() = held().apply {
        turnOver()
        run(3f)
    }
    private val FloorWorld.middle get() = hand.middle

    /** How far a finger goes for a radian of turning. (A floor has a reach of its own, its light's.) */
    private val FloorWorld.skin get() = hand.radius * 0.92f

    /** Turned under a finger by so much, let go at so many points a second, and left until it is still. */
    private fun FloorWorld.go(radians: Float, speed: Float = 0f) {
        val skin = skin
        pressHand(middle)
        for (step in 1..10) {
            turnHand(V2(radians * step / 10 * skin, 0f))
            step(1f / 120)
        }
        letGoHand(V2(speed, 0f), wasTap = false)
        run(4f)
    }

    // Tipped, whichever side shows

    /** Up and down is the reader's own up and down all the way round, so what is under the finger goes with it. */
    @Test
    fun `it tips with the finger, whichever side shows, and all the way round`() {
        val world = held()
        val held = world.held!!
        for (step in 0..31) for (tip in listOf(-0.4f, 0.3f)) {
            val turn = step * 0.2f
            held.turning.at = turn
            held.tipping.at = 0f
            // A point toward the reader, and one up from the middle: tipped, they go as a wheel on the level line does.
            val level = world.crystalPose.turn
            held.tipping.at = tip
            val tipped = world.crystalPose.turn
            for (way in listOf(FloorCamera.UP, FloorCamera.NEAR, FloorCamera.RIGHT)) {
                val own = Quat(-level.x, -level.y, -level.z, level.w).act(way)
                val wanted = Quat.round(tip, FloorCamera.RIGHT).act(way)
                assertTrue(tipped.act(own).let { (it - wanted).long } < 1e-3f, "turned $turn, tipped $tip")
            }
        }
    }

    /** Its back is played with, and comes home to that. */
    @Test
    fun `its back stays with the finger either way, and comes home when it is let go`() {
        val world = back()
        for (past in listOf(0.7f, -0.7f, 0.95f, -0.95f)) {
            world.pressHand(world.middle)
            world.turnHand(V2(world.skin * past, 0f))
            assertNear(half + past, world.held!!.turn, 1e-4f)
            world.letGoHand(V2.ZERO, wasTap = false)
            world.run(3f)
            assertNear(half, world.held!!.turn, 0.02f, "from $past")
        }
        world.pressHand(world.middle)
        world.turnHand(V2(0f, world.hand.radius * 9))
        assertNear(Floors.inHand.tips, world.held!!.tipped, 1e-5f)
        world.turnHand(V2(0f, world.hand.radius * -9))
        assertNear(-Floors.inHand.tips, world.held!!.tipped, 1e-5f)
    }

    // Round, either way

    @Test
    fun `from its back, drawn or thrown on, it goes on round, and the other way it goes back as it came`() {
        for ((radians, speed) in listOf(1.3f to 0f, 0.5f to 900f, 2.2f to 300f, -1.3f to 0f, -0.5f to -900f, -2.2f to -300f)) {
            val world = back()
            world.pressHand(world.middle)
            world.turnHand(V2(radians * world.skin, 0f))
            world.letGoHand(V2(speed, 0f), wasTap = false)
            // One way all along: it never turns back over what it has gone.
            var last = world.crystalPose.turn
            var gone = radians
            repeat(480) {
                world.step(1f / 120)
                val now = world.crystalPose.turn
                gone += asin((now * Quat(-last.x, -last.y, -last.z, last.w)).act(Z).x.coerceIn(-1f, 1f))
                last = now
            }
            assertNear(if (radians > 0) half else -half, gone, 0.12f, "$radians at $speed")
            assertFalse(world.held!!.isOver)
            assertNear(0f, world.held!!.turn, 0.01f, "the front at rest, whichever way it came")
        }
    }

    /** Every case of vectors/puzzle-in-hand, which outranks what is here (CLAUDE.md). */
    @TestFactory
    fun `where it comes to rest is as the rules say`(): List<DynamicTest> {
        val folder = File(System.getProperty("user.dir"), "../../../vectors/puzzle-in-hand")
        assertEquals(listOf("README.md", "rests.json"), folder.list().orEmpty().sorted(), "a file here that is not read")
        val cases = Json.parseToJsonElement(File(folder, "rests.json").readText()).jsonObject.getValue("rests").jsonArray
        assertEquals(10, cases.size)
        return cases.map { it.jsonObject }.map { case ->
            dynamicTest(case.getValue("name").jsonPrimitive.content) {
                fun JsonObject.of(key: String, name: String) = getValue(key).jsonObject.getValue(name)
                val isBack = case.of("given", "from").jsonPrimitive.content == "back"
                val world = if (isBack) back() else held()
                val radius = world.hand.radius
                world.pressHand(world.middle)
                world.turnHand(V2(case.of("given", "turned").jsonPrimitive.float * world.skin, 0f))
                val was = world.held!!.turn
                world.letGoHand(V2(case.of("given", "speed").jsonPrimitive.float * radius, 0f), wasTap = false)
                val by = case.of("then", "by").let { if (it is JsonNull) null else it.jsonPrimitive.content }
                // On round the same turn is said by another number, and nothing is seen of that.
                assertNear(if (by == "on") was - 2 * half else was, world.held!!.turn, 1e-4f)
                var least = world.held!!.turn
                repeat(480) {
                    world.step(1f / 120)
                    least = minOf(least, world.held!!.turn)
                }
                val rests = case.of("then", "rests").jsonPrimitive.content
                assertNear(if (rests == "back") half else 0f, world.held!!.turn, 0.02f)
                if (by == "back") assertTrue(least > -0.5f, "as it came, and not by the far side")
            }
        }
    }

    /** Nothing is left of the way it came: a turn to the left takes the squares off as ever. */
    @Test
    fun `the front from the far side is the front at rest in every respect`() {
        val world = back()
        world.go(1.4f)
        assertTrue(world.runOut())
        val fresh = held()
        assertTrue(fresh.runOut())
        fun FloorWorld.all() = held!!.let { listOf(it.turn, it.along, it.settled, it.effort, it.through) }
        for ((one, other) in world.all().zip(fresh.all())) assertNear(other, one, 1e-4f)
        world.pressHand(world.middle)
        world.turnHand(V2(-world.hand.radius * 0.55f, 0f))
        world.run(0.4f)
        assertTrue(world.held!!.along in 0.2f..0.8f)
        world.letGoHand(V2.ZERO, wasTap = false)
        world.run(4f)
        world.go(1.2f)
        assertTrue(world.held!!.isOver, "and to the right it goes over")
    }

    /** Taken again before it is still, a hair to the left of flat, it has every square until it is turned further. */
    @Test
    fun `taken while it comes round, no square is off`() {
        val world = back()
        world.pressHand(world.middle)
        world.turnHand(V2(1.4f * world.skin, 0f))
        world.letGoHand(V2.ZERO, wasTap = false)
        while (world.held!!.turn < -0.5f) world.step(1f / 120)
        world.pressHand(world.middle)
        world.turnHand(V2(1f, 0f))
        world.run(0.3f)
        assertEquals(1f, world.held!!.along)
        assertFalse(world.held!!.isBeingPlayed)
        world.turnHand(V2(-world.hand.radius * 0.5f, 0f))
        world.run(0.3f)
        assertTrue(world.held!!.along < 0.8f)
    }

    /** On its way on round from its back it is still the far side that a finger has: it does not jump, and none of its
     *  squares come off. */
    @Test
    fun `taken hold of while it goes on round, it stays under the finger`() {
        for (frames in listOf(2, 12, 24)) {
            val world = goingRound(frames)
            val was = world.held!!.turn
            assertTrue(world.pressHand(world.middle))
            world.turnHand(V2(1f, 0f))
            assertNear(0f, (world.held!!.turn - was).IEEErem(2 * half), 0.05f, "$frames frames on")
            assertFalse(world.held!!.isBeingPlayed)
            world.letGoHand(V2.ZERO, wasTap = false)
            world.run(3f)
            assertEquals(1f, world.held!!.along)
            assertNear(0f, world.held!!.turn.IEEErem(half), 0.02f, "it rests on a side")
        }
    }

    /** Only touched on its way, it goes on the way it was going, and not all the way back round. */
    @Test
    fun `tapped while it goes on round, it goes on`() {
        for (frames in listOf(2, 12, 24)) {
            val world = goingRound(frames)
            world.pressHand(world.middle)
            world.step(1f / 120)
            world.letGoHand(V2.ZERO, wasTap = true)
            repeat(480) {
                world.step(1f / 120)
                assertTrue(world.held!!.turn < 0.5f, "$frames frames on, at ${world.held!!.turn}")
            }
            assertNear(0f, world.held!!.turn, 0.02f)
        }
    }
    private fun goingRound(frames: Int) = back().apply {
        pressHand(middle)
        turnHand(V2(hand.radius * 1.2f, 0f))
        letGoHand(V2.ZERO, wasTap = false)
        repeat(frames) { step(1f / 120) }
    }

    @Test
    fun `halfway rests nowhere`() {
        for (step in 0..11) for (speed in listOf(-900f, -200f, 0f, 200f, 900f)) for (isBack in listOf(false, true)) {
            val world = if (isBack) back() else held()
            world.go(0.1f + step * 0.2f, speed)
            val turn = world.held!!.turn
            assertTrue(abs(turn) < 0.02f || abs(turn - half) < 0.02f, "${0.1f + step * 0.2f} at $speed: $turn")
        }
    }

    @Test
    fun `let go, it goes on at the speed of the hand`() {
        val world = held()
        world.pressHand(world.middle)
        world.turnHand(V2(world.skin * 0.9f, 0f))
        world.letGoHand(V2(world.skin * 5, 0f), wasTap = false)
        val was = world.held!!.turn
        world.step(1f / 240)
        assertNear(5f, (world.held!!.turn - was) * 240, 0.8f)
    }

    /** A press on its back brings the front round the way it came. */
    @Test
    fun `pressed on its back, it goes back as it came`() {
        val world = back()
        world.pressHand(world.middle)
        world.letGoHand(V2.ZERO, wasTap = true)
        var least = 9f
        repeat(480) {
            world.step(1f / 120)
            least = minOf(least, world.held!!.turn)
        }
        assertNear(0f, world.held!!.turn, 0.02f)
        assertTrue(least > -0.5f)
    }
}
