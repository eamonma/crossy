package crossy.floor

import kotlin.math.abs
import kotlin.math.sin
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Air hockey on the floor itself: the wall comes up round the same rink for every crew, and when it goes down again every
 *  puzzle is where it was. The twin of iOS FloorHockeyTests by name. */
class FloorHockeyTests {
    private val animals = listOf(
        FloorWorld.Standing("closer", slab = 0, spot = V2(1.2f, -0.2f)), FloorWorld.Standing("sprinter", slab = 1, spot = V2(-1.2f, 0.3f)),
    )
    private fun world(count: Int = 12, isCalm: Boolean = false) = Floors.world(Floors.round(count), animals).apply {
        hockeyRoom = V2(62f, 34f)
        this.isCalm = isCalm
        runOut()
    }
    private fun FloorWorld.up() {
        playHockey()
        run(1.2f)
        assertEquals(true, hockey?.isUp)
    }
    private fun FloorWorld.glass() = camera.see(crystalPose.at, frame)

    // The rink

    @Test
    fun theRinkIsTheSameWhateverTheCrewHasSolved() {
        val seen = listOf(3, 40, 300).map { count ->
            val world = world(count)
            world.up()
            val glass = world.glass()
            Triple(world.camera.scale, glass.at, world.crystalSize * glass.scale)
        }
        for (one in seen.drop(1)) {
            assertNear(seen[0].first, one.first, 0.01f)
            assertTrue(one.second.far(seen[0].second) < 0.5f)
        }
        assertNear(45f, seen[0].third * 2, 3f, "points across, on a tall phone")
    }

    @Test
    fun allOfTheRinkIsInView_belowWhatIsWritten_onEveryPhone() {
        for ((size, room) in listOf(V2(440f, 956f) to V2(110f, 34f), V2(411f, 914f) to V2(92f, 24f), V2(393f, 852f) to V2(107f, 34f), V2(360f, 640f) to V2(70f, 48f), V2(320f, 568f) to V2(70f, 6f))) {
            val world = world(40)
            world.frame = FloorFrame(size, top = 116f, left = 12f, bottom = 146f, right = 12f)
            world.hockeyRoom = room
            world.runOut()
            world.up()
            val rink = world.rink
            for (y in listOf(rink.top, rink.bottom)) for (x in listOf(0.0, 2 * rink.halfWidth)) {
                val p = world.onScreen(FloorHockey.place(x, y, rink))
                assertTrue(p.x > 2 && p.x < size.x - 2 && p.y > room.x && p.y < size.y - room.y, "$p on $size")
            }
        }
    }

    @Test
    fun theViewGlidesInOnce_andThenKeepsStill() {
        val world = world(40)
        var was = world.camera.scale
        world.playHockey()
        val went = List(120) {
            world.step(1f / 120)
            (world.camera.scale - was).also { was = world.camera.scale }
        }
        assertTrue(went.all { it >= -1e-3f } || went.all { it <= 1e-3f }, "one way and never back")
        val still = world.camera
        world.pointHockey(world.onScreen(V2(0f, 1.6f)))
        for (k in 0 until 600) {
            world.pointHockey(V2(220 + 90 * sin(k / 9f), 640f - k % 60))
            world.step(1f / 120)
            assertEquals(still, world.camera)
        }
    }

    @Test
    fun theScreenIsTurned_andTheRinkIsStillAllInView() {
        val world = world(40)
        world.up()
        world.frame = FloorFrame(V2(956f, 440f))
        world.run(0.1f)
        for (y in listOf(world.rink.top, world.rink.bottom)) {
            val p = world.onScreen(FloorHockey.place(world.rink.middleX, y, world.rink))
            assertTrue(p.y > 0 && p.y < 440)
        }
        world.leaveHockey()
        world.run(1.4f)
        assertEquals(world.whole, world.camera)
    }

    @Test
    fun theTableGoesDownUntilItsTopIsLevelWithTheIce_andNoPuzzleMoves() {
        val world = world(12)
        world.up()
        assertNear(FloorHockey.ICE, world.table.top - world.table.sunk, 0.02f)
        world.pointHockey(V2(220f, 700f))
        for (k in 0 until 240) {
            world.pointHockey(V2(220 + 60 * sin(k / 7f), 660 - k / 3f))
            world.step(1f / 120)
            for (slab in world.rocking) assertFalse(slab.isMoving)
        }
    }

    @Test
    fun whileTheReaderIsToServe_nothingIsDrawn() {
        val world = world(12)
        world.up()
        assertTrue(world.runOut(8f), "it comes to rest by itself")
        assertFalse(world.step(1f / 120))
    }

    @Test
    fun leaving_everythingIsAsItWas_andTheCrystalIsTheReadingGlassAgain() {
        for (isCalm in listOf(false, true)) {
            val world = world(40, isCalm)
            val scale = world.camera.scale
            val size = world.crystalSize
            val lay = world.rocking.map { it.tilt to it.sink }
            world.up()
            world.pointHockey(V2(220f, 640f))
            world.run(2f)
            world.leaveHockey()
            val told = world.run(1.4f)
            assertNull(world.hockey)
            assertFalse(FloorTold.Plays in told, "it comes home quietly")
            assertTrue(world.runOut())
            assertNear(scale, world.camera.scale, 1e-3f)
            assertTrue(world.crystal.isOnTable)
            assertNear(size, world.crystalSize, 1e-3f)
            assertEquals(0f, world.table.sunk)
            assertTrue(world.here.all { it == 1f })
            assertEquals(lay, world.rocking.map { it.tilt to it.sink })
            assertEquals(world.rocking[3].still, world.turnOf(3))
            assertEquals(1f, world.figures)
            for (animal in world.herd) assertNear(0f, animal.at.far(animal.home), 0.01f)
            // And it is taken and slid as ever.
            assertTrue(world.takesCrystal(world.onScreen(V2.ZERO)))
            world.press()
            world.drag(V2(1.2f, 0f))
            world.run(1f)
            assertNear(1.2f, world.crystal.at.x, 0.02f)
        }
    }

    @Test
    fun nothingJumpsOnTheWayInOrOut() {
        for (count in listOf(3, 40, 300)) {
            val world = world(count)
            var was = world.glass().let { it.at to world.crystalSize * it.scale }
            fun watch(frames: Int) = repeat(frames) {
                world.step(1f / 120)
                val now = world.glass().let { it.at to world.crystalSize * it.scale }
                assertTrue(now.first.far(was.first) < 9, "$count")
                assertTrue(abs(now.second - was.second) < 4, "$count")
                was = now
            }
            world.playHockey()
            watch(150)
            world.leaveHockey()
            watch(150)
        }
    }

    @Test
    fun theGlassPutBackInItsSeat_endsIt_andPutDownElsewhereItGoesBackWhereItWas() {
        val world = world(12)
        world.up()
        val lies = world.crystal.at
        assertTrue(world.takesGlass(world.onScreen(lies)))
        world.dragGlass(world.onScreen(V2(0.9f, 1f)))
        world.run(0.1f)
        world.letGoGlass()
        world.run(1f)
        assertTrue(world.crystal.at.far(lies) < 0.01f)
        assertEquals(true, world.hockey?.isUp)
        world.dragGlass(world.onScreen(V2(0.05f, 0.05f)))
        world.run(0.1f)
        world.letGoGlass()
        world.run(1.4f)
        assertNull(world.hockey)
    }

    @Test
    fun theOtherAnimalsStepOff_andWhoeverPlaysStandsOnTheFarMallet() {
        val world = world(12)
        world.playHockey(against = "sprinter")
        world.run(1.2f)
        assertEquals("sprinter", world.hockey?.kind)
        assertTrue(world.presence(1) > 0.99f)
        assertTrue(world.presence(0) < 0.02f)
        assertTrue(world.footOf(1).z > 0.06f)
        assertTrue(world.footOf(1).y < -1)
    }

    @Test
    fun aCrewWithNoAnimal_stillHasSomebodyToPlay() {
        val world = Floors.world(Floors.few)
        world.runOut()
        world.playHockey()
        world.run(1.2f)
        assertNull(world.hockey?.kind)
        assertEquals(true, world.hockey?.isUp)
    }

    // The far end

    @Test
    fun anotherAnimalIsChosen_byItsMallet_andTheOneThatWasThereHopsOff() {
        val world = world(12)
        assertNull(world.farMallet, "there is none")
        world.up()
        assertEquals(setOf("closer", "sprinter"), world.hockeyPlayers.toSet())
        val was = world.hockey!!.kind!!
        val next = world.hockeyPlayers.first { it != was }
        val far = world.farMallet!!
        assertTrue(far.radius > 16)
        assertTrue(far.middle.y < world.frame.size.y / 2)
        assertFalse(world.seatHockey(was), "it has it already")
        assertTrue(world.seatHockey(next))
        world.run(0.7f)
        assertEquals(next, world.hockey?.kind)
        val index = world.herd.indexOfFirst { it.kind == was }
        assertTrue(world.presence(index) < 0.02f, "it has hopped off")
        assertTrue(world.presence(1 - index) > 0.98f)
        world.hockey!!.match.start(216.0, 560.0, 0.0, 200.0)
        assertNull(world.farMallet, "not while the glass is in play")
        assertFalse(world.seatHockey(was))
    }

    @Test
    fun aMatchThatWasStopped_goesOnWhereItWas_andWaitsForAHand() {
        val world = world(12)
        world.playHockey(against = "sprinter")
        world.run(1.2f)
        world.hockey!!.match.start(216.0, 760.0, 0.0, 1500.0)
        world.run(1.5f)
        val kept = HockeyKept("crew", at = 0.0, world.stoppedHockey!!).written()
        val score = world.hockey!!.match.score
        assertEquals(1, score.theirs)

        val next = world(12)
        next.playHockey(against = "closer", stopped = HockeyKept.read(kept)!!.match)
        next.run(1.2f)
        assertEquals("sprinter", next.hockey?.kind)
        assertEquals(score, next.hockey?.match?.score)
        assertTrue(next.runOut(1f), "nothing moves until there is a hand on it")
        next.holdHockey(true)
        next.pointHockey(V2(220f, 700f), isFirst = true)
        next.pointHockey(V2(230f, 700f))
        assertTrue(next.step(1f / 120))

        next.leaveHockey()
        assertNull(next.stoppedHockey, "whoever leaves has given that match up")
    }

    @Test
    fun aMatchAgainstSomebodyWhoIsNoLongerHere_isNotGoneOnWith() {
        val match = HockeyMatch(HockeyRink(), HockeyStyle.BANKER, seed = 1)
        match.start(216.0, 500.0, 0.0, 0.0)
        val world = world(12)
        world.playHockey(stopped = HockeyStopped("can-opener", match))
        assertEquals(false, world.hockey?.match?.hasBegun)
        assertNull(world.stoppedHockey, "nothing to go on with before the first hit")
    }

    @Test
    fun whatAnotherBuildWrote_isNoMatch() {
        for (text in listOf("", "{}", "{\"crewId\":\"crew\",\"at\":0,\"match\":{\"kind\":\"closer\",\"match\":{}}}", "nonsense")) assertNull(HockeyKept.read(text))
    }

    // Felt and heard

    @Test
    fun eachThingIsFeltByHowHard_andAHitIsTheStrongest() {
        val hit = FloorFeel.taps(FloorTold.Puck(1f, isMine = true))
        val goal = FloorFeel.taps(FloorTold.Goal(isMine = true))
        assertTrue(hit[0].intensity > FloorFeel.taps(FloorTold.Rink(1f, 1))[0].intensity)
        assertTrue(hit[0].intensity > FloorFeel.taps(FloorTold.Puck(0.1f, isMine = true))[0].intensity)
        assertTrue(FloorFeel.taps(FloorTold.Post(1f))[0].sharpness > hit[0].sharpness)
        assertEquals(2, goal.size)
        assertTrue(FloorFeel.taps(FloorTold.Puck(1f, isMine = false))[0].intensity < hit[0].intensity)
    }

    /** Wall after wall is felt as a run and not as a buzz, and no hit is ever left out. */
    @Test
    fun aRunOfWallsIsThinned_andHitsAreNot() {
        val grain = FloorGrain()
        fun felt(told: FloorTold, from: Double) = (0 until 100).count { grain.mayKnock(told, from + it * 0.01) }
        assertTrue(felt(FloorTold.Rink(0.5f, 1), from = 0.0) <= 23)
        assertEquals(100, felt(FloorTold.Puck(0.5f, isMine = true), from = 5.0))
    }

    @Test
    fun eachThingIsHeard_andOnlyWithTheBellOn() {
        for ((told, kind) in listOf(
            FloorTold.Puck(1f, isMine = true) to FloorSounds.Kind.PUCK, FloorTold.Rink(1f, -1) to FloorSounds.Kind.SLAB, FloorTold.Post(1f) to FloorSounds.Kind.BRASS,
            FloorTold.Goal(isMine = true) to FloorSounds.Kind.BELL,
        )) {
            assertEquals(kind, FloorSounds(isOn = true).hear(told, note = 0, at = 1.0)?.kind)
            assertNull(FloorSounds(isOn = false).hear(told, note = 0, at = 1.0))
        }
    }

    /** What is drawn for it is as it should be: every face the way round that it is seen, and round it as the heights go. */
    @Test
    fun theWallIsClosedRound_andEachPointOfItKnowsHowFarRoundItIs() {
        val wall = FloorShapes.rink(HockeyRink())
        val gaps = FloorShapes.rink(HockeyRink(), gaps = true)
        for (shape in listOf(wall, gaps, FloorShapes.mallet(), FloorShapes.mallet(hasKnob = false), FloorShapes.post())) {
            assertTrue(shape.count > 0 && shape.count % 3 == 0)
            for (i in 0 until shape.count) assertNear(1f, shape.way(i).long, 0.01f)
        }
        val half = FloorHockey.halfOf(HockeyRink())
        for (i in 0 until wall.count) assertTrue(wall.part(i) in 0f..1f)
        assertTrue((0 until wall.count).any { wall.part(it) < 0.02f || wall.part(it) > 0.98f })
        assertNotNull((0 until gaps.count).firstOrNull { abs(gaps.place(it).x) < 0.01f && gaps.place(it).y > half.y - 0.01f })
    }
}
