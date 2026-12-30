package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The way into air hockey: the floor makes the first move, and what to do next stands in plain sight. The twin of iOS
 *  HockeyDoorTests by name. */
class HockeyDoorTests {
    private val small = FloorFrame(V2(360f, 640f), top = 96f, left = 12f, bottom = 138f, right = 12f)
    private val tall = FloorFrame(V2(440f, 956f), top = 116f, left = 12f, bottom = 146f, right = 12f)

    private fun world(
        isOn: Boolean = true, count: Int = 40, frame: FloorFrame = tall, isOut: Boolean = false, isCalm: Boolean = false, chairs: Int = 4, hasAnimals: Boolean = true,
    ): FloorWorld {
        val plan = Floors.round(count)
        return FloorWorld(plan, emptyList(), Floors.inHand).apply {
            this.frame = frame
            hockeyRoom = V2(62f, 34f)
            this.isCalm = isCalm
            this.chairs = List(chairs) { (PI / 2 + it * 2 * PI / chairs).toFloat() }
            if (hasAnimals) stand(listOf(FloorWorld.Standing("closer", 0, plan.slabs[0].middle), FloorWorld.Standing("sprinter", 2, plan.slabs[2].middle)))
            openHockey(isOn, isOut)
            runOut()
        }
    }

    /** A finger takes the glass a little way at one speed and leaves it going, in points a second. */
    private fun FloorWorld.flick(way: V2, speed: Float) {
        press()
        val from = crystal.at
        for (i in 1..14) {
            drag(from + way * (speed * i / 120 / camera.scale))
            step(1f / 120)
        }
        letGo(way * speed)
    }

    /** A finger brings the glass to a puzzle, slows down there, and leaves it with a little speed still in the hand. */
    private fun FloorWorld.read(slab: Int, over: Float, left: Float) {
        press()
        val from = crystal.at
        val to = plan.slabs[slab].middle
        val n = (over * 120).toInt()
        for (i in 1..n) {
            val t = i.toFloat() / n
            drag(from + (to - from) * (t * t * (3 - 2 * t)))
            step(1f / 120)
        }
        letGo(V2(left, 0f))
        run(1.5f)
    }
    private fun FloorWorld.seen(pose: MalletPose) = camera.see(pose.at, frame)
    private val FloorWorld.near get() = malletPose(HockeySide.NEAR)
    private val FloorWorld.far get() = malletPose(HockeySide.FAR)
    private val MalletPose.on get() = V2(at.x, -at.y)
    private val slant = V2(0.6f, 0.8f)

    // The mallets come

    @Test
    fun theFirstFlick_howeverSoft_bringsTwoMallets_andThenAllIsStill() {
        for ((speed, count) in listOf(260f to 40, 900f to 3, 2200f to 300)) {
            val world = world(count = count)
            assertNull(world.near)
            world.flick(V2(1f, 0.8f).let { it / it.long }, speed)
            // One too soft to leave the table is back in its seat, and the floor plays first.
            world.run(if (speed < 420) 20f else 7f)
            assertTrue(world.doors.isOut, "$speed $count")
            assertNotNull(world.near)
            assertNotNull(world.far)
            assertTrue(world.runOut(30f), "nothing is drawn after that")
            val bearer = world.herd.first { it.kind == world.mallets?.bearer }
            val far = world.far!!
            assertTrue(bearer.at.far(far.on) < far.size + world.width * 0.4f, "it stands behind it")
            assertTrue(bearer.at.y < far.on.y)
        }
    }

    @Test
    fun draggingToRead_isNoFlick() {
        val world = world()
        for ((i, how) in listOf(0.4f to 0f, 0.3f to 160f, 0.25f to 390f, 0.9f to 90f, 0.2f to 420f).withIndex()) world.read(5 + i * 4, how.first, how.second)
        world.run(8f)
        assertNull(world.mallets)
        assertFalse(world.doors.isOut)
        assertNull(world.fence)
    }

    @Test
    fun whileTheyCome_neitherTheGlassNorTheViewIsTakenFromTheHand() {
        val with = world()
        val without = world(isOn = false)
        // Too soft to get as far as the edge, where the wall is.
        for (way in listOf(slant, -slant)) {
            with.flick(way, 440f)
            without.flick(way, 440f)
            repeat(400) {
                with.step(1f / 120)
                without.step(1f / 120)
                assertEquals(without.camera, with.camera)
                assertEquals(without.crystal.at, with.crystal.at)
            }
        }
        assertNotNull(with.mallets)
    }

    @Test
    fun nothingJumpsAsTheyCome() {
        val world = world()
        world.flick(slant, 500f)
        val was = arrayOfNulls<V2>(2)
        repeat(120 * 7) {
            world.step(1f / 120)
            for (side in HockeySide.entries) {
                val now = world.seen(world.malletPose(side) ?: continue).at
                was[side.ordinal]?.let { assertTrue(it.far(now) < 13) }
                was[side.ordinal] = now
            }
        }
    }

    @Test
    fun onceTheyAreOut_theyAreThereWheneverTheFloorIsOpened_andForgottenTheyAreNot() {
        val world = world(isOut = true)
        assertNotNull(world.near, "at once")
        assertEquals("closer", world.mallets?.bearer)
        world.openHockey(isOn = true, isOut = false)
        assertNull(world.near)
        world.run(2f)
        assertNull(world.mallets)
    }

    @Test
    fun withLessMotion_theyAreSimplyThere() {
        val world = world(isCalm = true)
        world.flick(slant, 700f)
        val places = HashSet<V3>()
        repeat(600) {
            world.step(1f / 120)
            world.near?.let { places += it.at }
        }
        assertEquals(1, places.size)
    }

    @Test
    fun withTheTableOutOfView_theyWaitUntilItIsSeen() {
        val world = world(count = 300)
        val far = world.plan.slabs[290].middle
        world.send(290)
        world.runOut()
        world.look(200f, far, world.frame.size / 2f)
        assertTrue(world.isNear)
        world.flick(slant, 500f)
        world.run(5f)
        assertNull(world.mallets, "nobody would see them come")
        world.showAll()
        world.run(6f)
        assertNotNull(world.near)
    }

    @Test
    fun aCrewWithNoAnimal_getsThemAllTheSame() {
        val world = world(hasAnimals = false)
        world.flick(slant, 700f)
        world.run(6f)
        assertNotNull(world.far)
    }

    // Where they stand

    @Test
    fun theyStandClearOfTheTableAndItsChairsAndTheBell_andAreLargeEnoughToPress() {
        for (frame in listOf(tall, small)) for (count in listOf(3, 40, 300)) for (chairs in 1..12) {
            val world = world(count = count, frame = frame, isOut = true, chairs = chairs)
            val furniture = FloorFurniture(world.tableLarge(world.camera.scale), world.chairs)
            val bell = world.bellSeen
            for (side in HockeySide.entries) {
                val pose = world.malletPose(side)!!
                val seen = world.seen(pose)
                assertTrue(pose.size * seen.scale > 17, "$count")
                assertTrue(pose.on.long > furniture.radius + pose.size)
                for (chair in furniture.chairs) assertTrue(pose.on.far(chair.at) > chair.size * 0.5f + pose.size, "$chairs chairs")
                assertTrue(seen.at.far(bell.middle) > bell.radius + 24, "$frame $count $chairs $side: ${seen.at} ${bell.middle}")
                assertTrue(seen.at.x > 24 && seen.at.x < frame.size.x - 24 && seen.at.y > 60 && seen.at.y < frame.size.y - 60)
                assertEquals(side == HockeySide.NEAR, world.takesMallet(seen.at + V2(0f, 21f)), "a finger's width to press, and only the reader's")
                assertFalse(world.takesCrystal(seen.at))
            }
            assertTrue(world.near!!.at.y < 0, "on the reader's side")
            assertTrue(world.far!!.at.y > 0)
        }
    }

    // It is taken

    @Test
    fun pressedOrDragged_theWallComesUp_withWhoeverBroughtThem_andUnderTheFinger() {
        for (isDown in listOf(false, true)) {
            val world = world(isOut = true)
            val seen = world.seen(world.near!!).at
            val finger = V2(250f, 700f)
            world.takeMallet(seen.takeIf { isDown })
            assertEquals("closer", world.hockey?.kind)
            var was = seen
            for (k in 0 until 140) {
                if (isDown) world.pointHockey(seen + (finger - seen) * min(1f, k / 60f))
                world.step(1f / 120)
                val now = world.seen(world.near!!).at
                assertTrue(now.far(was) < 12)
                was = now
            }
            assertEquals(true, world.hockey?.isUp)
            if (isDown) assertTrue(was.far(finger - V2(0f, FloorHockey.AHEAD)) < 2, "it is playing already")
        }
    }

    @Test
    fun afterAGame_theyAreBackWhereTheyWere() {
        for (isCalm in listOf(false, true)) {
            val world = world(isOut = true, isCalm = isCalm)
            val near = world.near!!
            val far = world.far!!
            world.takeMallet(null)
            world.run(2f)
            world.leaveHockey()
            world.run(4f)
            assertNull(world.hockey)
            assertTrue((world.near!!.at - near.at).long < 1e-3f)
            assertTrue((world.far!!.at - far.at).long < 1e-3f)
            assertNear(near.size, world.near!!.size, 1e-3f)
            assertTrue(world.runOut())
        }
    }

    // The wall shows itself

    @Test
    fun whereAFlickedGlassMeetsTheEdge_aPieceOfWallIsThere_andSinksAfter() {
        val world = world()
        assertNull(world.fence)
        world.flick(V2(1f, 0f), 1500f)
        var up = -1f
        for (k in 0 until 240) {
            world.step(1f / 120)
            if (world.takeTold().none { it is FloorTold.Rink }) continue
            up = world.fence!!.heights.max()
            break
        }
        assertTrue(up >= 0, "with the wall's own sound")
        assertTrue(up > 0.6f, "it is there to meet it")
        assertTrue(world.fence!!.share in 0.03f..0.15f, "a short piece")
        world.run(6f)
        assertNull(world.fence, "and sinks again")
        assertTrue(world.runOut())
    }

    @Test
    fun aGlassThatIsBroughtToTheEdgeByAHand_raisesNothing() {
        val world = world()
        world.press()
        world.drag(V2(40f, 0f))
        world.run(2f)
        world.letGo(V2.ZERO)
        world.run(1f)
        assertNull(world.fence)
    }

    @Test
    fun eachBounceRaisesALongerPiece_andAtTheLastTheWallIsWhole() {
        // However unlucky: every one of them in the same place.
        val fence = HockeyFence(V2.ZERO, V2(2f, 4f), HockeyRink())
        var was = 0f
        for (bounce in 1..HockeyFence.BOUNCES) {
            assertFalse(fence.isWhole)
            fence.raise(V2(2f, 0.3f))
            assertTrue(fence.share > was, "bounce $bounce")
            was = fence.share
        }
        assertTrue(fence.isWhole)
    }

    @Test
    fun whenItIsWhole_theMalletsAreThere_andTheGlassLiesStillBeforeTheReaders() {
        for (count in listOf(3, 40, 300)) for (frame in listOf(tall, small)) {
            val world = world(count = count, frame = frame)
            closes(world)
            assertEquals(V2.ZERO, world.crystal.speed)
            val near = world.near!!
            assertTrue(abs(near.at.x - world.crystal.at.x) < 0.02f)
            val apart = (near.on.y - world.crystal.at.y) * world.camera.scale
            assertTrue(apart > (near.size + world.crystalSize) * world.camera.scale, "$count")
            assertTrue(world.runOut(3f))
            // Taken, the wall stays on the screen where it is, and the floor comes up under it.
            world.takeMallet(world.seen(near).at + V2(0f, FloorHockey.AHEAD))
            world.run(1.2f)
            assertEquals(true, world.hockey?.isUp)
            assertNull(world.fence)
            world.leaveHockey()
            world.run(3f)
            assertNotNull(world.near, "by the table from now on")
        }
    }

    /** Flicks it about until the wall is whole. */
    private fun closes(world: FloorWorld) {
        var turn = 0.6f
        var flicks = 0
        while (world.fence?.isWhole != true && flicks++ < 60) {
            world.flick(V2(cos(turn), sin(turn)), 1500f)
            world.run(0.9f)
            turn += 2.2f
        }
        assertEquals(true, world.fence?.isWhole)
        world.run(2.5f)
    }

    @Test
    fun leftAlone_theWallGoesDown() {
        val world = world()
        closes(world)
        world.run(HockeyFence.WAITS + 2)
        assertNull(world.fence)
        assertNull(world.hockey)
        assertTrue(world.runOut())
    }

    @Test
    fun theWallDoesNotSinkUnderSomebodyWhoIsStillPlaying() {
        val world = world()
        for (i in 0 until 3) {
            world.flick(V2(cos(i * 2f), sin(i * 2f)), 1600f)
            world.run(0.9f)
        }
        val share = world.fence!!.share
        // The glass is held for as long as they like.
        world.press()
        world.run(12f)
        assertEquals(share, world.fence?.share)
    }

    @Test
    fun itSaysWhenItWantsToBeSeenAgain_soThatNothingIsDrawnMeanwhile() {
        val world = world(isOut = true)
        world.flick(V2(1f, 0f), 1500f)
        assertTrue(world.runOut(6f))
        val wakes = world.wakesAt
        assertNotNull(wakes, "it stands, and says when it is to go")
        assertFalse(world.step(1f / 120))
        world.doors.elapse(to = wakes!! + 0.01)
        assertTrue(world.step(1f / 120), "it sinks now")
        assertTrue(world.runOut())
        assertNull(world.wakesAt)
    }

    @Test
    fun both_theAnimalBringsThem_andTheWallAnswers() {
        val world = world()
        world.flick(V2(1f, 0.2f), 1500f)
        world.run(0.8f)
        assertNotNull(world.fence)
        world.run(8f)
        assertNotNull(world.near)
        assertTrue(world.doors.isOut)
        closes(world)
        assertTrue(abs(world.near!!.at.x - world.crystal.at.x) < 0.02f, "they come from the table to the ends of the rink")
        world.run(HockeyFence.WAITS + 4)
        assertNull(world.fence)
        assertNotNull(world.near, "and go back to it")
    }

    @Test
    fun turnedOff_theFloorIsAsItWas() {
        val world = world(isOn = false)
        for (k in 0 until 8) {
            world.flick(V2(cos(k.toFloat()), sin(k.toFloat())), 1500f)
            world.run(1.5f)
        }
        assertNull(world.mallets)
        assertNull(world.fence)
    }

    /** Nobody who only looks at the puzzles has it cost them a frame. */
    @Test
    fun aFloorWithThem_restsAsOneWithout() {
        val world = world(isOut = true)
        assertTrue(world.runOut())
        assertFalse(world.step(1f / 120))
        assertNull(world.wakesAt)
    }
}
