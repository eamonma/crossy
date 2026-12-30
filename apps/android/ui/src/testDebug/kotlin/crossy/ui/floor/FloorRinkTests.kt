package crossy.ui.floor

import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.HockeySide
import crossy.floor.HockeyResult
import crossy.floor.V2
import crossy.floor.malletPose
import crossy.floor.stand
import crossy.ui.GridGround
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Air hockey as the page has it: how a mallet is taken, which finger has it, what is kept, and what is said of a match. As
 *  iOS FloorSurface has it. */
class FloorRinkTests {
    private val shelf = HockeyShelf.InMemory()
    private var today = 50_000.0

    /** One visit to the crew's floor. */
    private inner class Visit(isAsked: Boolean = false, hasFound: Boolean = true, isOn: Boolean = true, count: Int = 12) {
        val keeps = CrewHockey(shelf) { today }.apply {
            belongs("ada")
            if (hasFound) find()
            turn(on = isOn)
        }
        val laid = FloorFixture.laid(count)
        val look = FloorLook(GridGround.STUDIO)
        var world = floor(laid)
        val sight = FloorSight()
        var time = 0.0
        var knocks = 0
        private val later = ArrayList<Pair<Double, () -> Unit>>()
        val rink: FloorRink = FloorRink(object : FloorRink.Home {
            override val world get() = this@Visit.world
            override val sight get() = this@Visit.sight
            override fun wake() = Unit
            override fun wakeIn(seconds: Double) = Unit
        })
        val fingers = FloorFingers(object : FloorFingers.Home {
            override val world get() = this@Visit.world
            override val sight get() = this@Visit.sight
            override fun homeOf(kind: String): Int? = null
            override fun takeUp(index: Int) = Unit
            override fun setSound(on: Boolean) = Unit
            override fun onTurned() = Unit
            override fun onThree() = Unit
            override val rink get() = this@Visit.rink
            override fun onMallet() {
                knocks++
            }
            override fun later(seconds: Double, body: () -> Unit) {
                this@Visit.later += time + seconds to body
            }
        })
        init {
            rink.way = FloorHockeyWay(keeps, "crew", isAsked)
            rink.canDraw = true
        }

        fun floor(laid: FloorLaid) = FloorWorld(laid.plan, emptyList(), laid.inHand).apply {
            hockeyRoom = V2(62f, 34f)
            frame = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)
            stand(laid.standing())
            repeat(1200) { step(1f / 120) }
        }

        fun frame(dt: Double = 1.0 / 120) {
            time += dt
            for (one in later.filter { it.first <= time }) {
                later -= one
                one.second()
            }
            world.doors.elapse(time)
            world.step(dt.toFloat())
            rink.step(world, time)
            world.takeTold()
            rink.tell(world)
        }
        fun run(seconds: Double) = repeat((seconds * 120).toInt()) { frame() }
        val mallet: V2 get() = world.malletPose(HockeySide.NEAR)!!.let { world.camera.see(it.at, world.frame).at }
        fun down(id: Int, at: V2) = fingers.down(id, at, time)
        fun move(id: Int, at: V2) = fingers.move(id, at, time)
        fun up(id: Int) = fingers.up(id, time)

        /** The rink is up, and nobody has touched anything on it. */
        fun up(): Visit {
            down(0, mallet)
            up(0)
            run(1.5)
            assertEquals(true, world.hockey?.isUp)
            return this
        }
        fun serve() {
            down(0, V2(200f, 800f))
            for (y in 800 downTo 560 step 8) {
                move(0, V2(world.onScreen(world.crystal.at).x, y.toFloat()))
                frame()
            }
        }
    }

    // Taken

    @Test
    fun aPressTakesTheMallet_andTheWallComesUpWithNobodyHoldingIt() {
        val now = Visit()
        now.down(0, now.mallet)
        assertEquals(1, now.knocks, "it is felt to give")
        assertNull(now.world.hockey)
        now.up(0)
        assertNotNull(now.world.hockey)
        now.run(0.1)
        assertFalse(now.rink.isHeld)
        assertEquals("closer", now.sight.hockey?.kind)
        assertNull(now.sight.looking)
        // Whatever the bell had just done.
        now.sight.hasRung = true
        assertNull(now.sight.said(FloorWords(FloorFixture.PEOPLE, FloorFixture.YOU), emptyMap(), 12), "no card over the ice")
    }

    @Test
    fun aFingerKeptDownOnIt_hasTakenItAfterAMoment_andPlaysWithItFromThere() {
        val now = Visit()
        now.down(0, now.mallet)
        now.run(0.25)
        assertNull(now.world.hockey)
        now.run(0.15)
        assertNotNull(now.world.hockey)
        assertTrue(now.rink.isHeld)
        now.run(1.5)
        now.move(0, V2(150f, 760f))
        now.frame()
        assertTrue(now.mallet.far(V2(150f, 760f - 46)) < 2, "${now.mallet}: exactly there, and ahead of the finger")
    }

    @Test
    fun aDragTakesItWithTheFinger_andOnePhoneTakesBackDoesNot() {
        val dragged = Visit()
        dragged.down(0, dragged.mallet)
        dragged.move(0, dragged.mallet - V2(0f, 20f))
        assertTrue(dragged.rink.isHeld)
        val called = Visit()
        called.down(0, called.mallet)
        called.fingers.cancel(called.time)
        called.run(1.0)
        assertNull(called.world.hockey)
    }

    // The way in

    @Test
    fun aFlickOfTheGlass_bringsTheMallets_andTheyAreFoundForGood() {
        val now = Visit(hasFound = false)
        now.frame()
        assertNull(now.world.malletPose(HockeySide.NEAR))
        val from = now.world.onScreen(now.world.crystal.at, high = now.world.crystal.high)
        now.down(0, from)
        for (i in 1..12) {
            now.frame()
            now.move(0, from + V2(5f, -14f) * i.toFloat())
        }
        now.up(0)
        now.run(20.0)
        assertNotNull(now.world.malletPose(HockeySide.NEAR))
        assertTrue(now.keeps.hasFound)
        assertNotNull(Visit(hasFound = false).world.malletPose(HockeySide.NEAR), "and on the next floor they are there")
    }

    @Test
    fun aPersonWhoTurnedItOff_orAChipWithNoIce_hasNone() {
        assertNull(Visit(isOn = false).world.malletPose(HockeySide.NEAR))
        val bare = Visit()
        assertNotNull(bare.world.malletPose(HockeySide.NEAR))
        bare.world = bare.floor(bare.laid)
        val rink = FloorRink(object : FloorRink.Home {
            override val world get() = bare.world
            override val sight = FloorSight()
            override fun wake() = Unit
            override fun wakeIn(seconds: Double) = Unit
        })
        rink.way = FloorHockeyWay(bare.keeps, "crew", isAsked = true)
        rink.canDraw = false
        assertNull(bare.world.malletPose(HockeySide.NEAR))
        assertFalse(rink.tell(bare.world))
    }

    @Test
    fun askedFor_theRinkComesUpByItself_once_andAgainOverPuzzlesThatChangedUnderIt() {
        val now = Visit(isAsked = true)
        now.run(2.2)
        assertNotNull(now.sight.hockey)
        // Another puzzle is solved meanwhile.
        now.rink.moves()
        now.world = now.floor(FloorFixture.laid(13))
        now.rink.open()
        now.run(2.2)
        assertNotNull(now.sight.hockey)
        now.rink.leave()
        now.run(2.0)
        now.rink.moves()
        now.world = now.floor(FloorFixture.laid(14))
        now.rink.open()
        now.run(3.0)
        assertNull(now.sight.hockey, "they had it, and left")
    }

    // Under the hand

    @Test
    fun theFirstFingerHasTheMallet_andAPalmOrAnotherFingerHasNothing() {
        val now = Visit().up()
        now.down(4, V2(200f, 780f))
        now.frame()
        now.down(7, V2(320f, 850f))
        now.move(7, V2(100f, 600f))
        now.move(4, V2(210f, 770f))
        now.frame()
        assertTrue(now.mallet.far(V2(210f, 724f)) < 2, "${now.mallet}")
        now.up(4)
        now.move(7, V2(300f, 700f))
        now.frame()
        assertTrue(now.mallet.far(V2(210f, 724f)) < 2, "a palm is not given it")
        now.down(9, V2(150f, 760f))
        now.frame()
        assertTrue(now.mallet.far(V2(150f, 714f)) < 2, "and the next finger is")
    }

    @Test
    fun aFingerThatWasDownAlready_hasTheMalletOnceTheWallIsUp() {
        val now = Visit(isAsked = true)
        now.down(0, V2(30f, 300f))
        now.run(2.2 + 1.0)
        assertEquals(true, now.world.hockey?.isUp)
        assertFalse(now.rink.isHeld)
        now.move(0, V2(180f, 740f))
        assertTrue(now.rink.isHeld)
    }

    @Test
    fun theGlassDrawnToTheMiddle_isTheWayOutToo() {
        val now = Visit().up()
        val glass = now.world.onScreen(now.world.crystal.at)
        now.down(0, glass)
        assertFalse(now.rink.isHeld)
        val seat = now.world.onScreen(V2.ZERO)
        for (i in 1..20) {
            now.move(0, glass + (seat - glass) * (i / 20f))
            now.frame()
        }
        now.up(0)
        now.run(1.5)
        assertNull(now.world.hockey)
        assertNull(now.sight.hockey)
        assertTrue(now.world.crystal.isOnTable)
        // And the floor has its fingers back.
        now.down(1, now.mallet)
        assertEquals(2, now.knocks)
    }

    // Kept

    @Test
    fun aMatchTheAppWentAwayFrom_goesOnAtTheNextMallet_forADay() {
        val now = Visit().up()
        now.serve()
        assertTrue(now.world.hockey!!.match.hasBegun)
        now.rink.stop()
        assertNotNull(now.keeps.stopped("crew"))
        assertFalse(now.rink.isHeld)
        val glass = now.world.hockey!!.match.shown.glassY
        now.run(1.0)
        assertEquals(glass, now.world.hockey!!.match.shown.glassY, "nothing goes on without a hand")

        today += 3_600
        val next = Visit(isAsked = true)
        next.run(3.5)
        assertTrue(next.world.hockey!!.match.hasBegun, "asked for from the menu, an hour later")
        assertEquals(glass, next.world.hockey!!.match.shown.glassY, 1e-9)

        today += 86_400
        assertFalse(Visit().up().world.hockey!!.match.hasBegun)
    }

    @Test
    fun leftByTheButton_thereIsNothingToGoOnWith() {
        val now = Visit().up()
        now.serve()
        now.rink.stop()
        now.rink.leave()
        assertNull(now.keeps.stopped("crew"))
        now.run(1.5)
        assertNull(now.world.hockey)
    }

    @Test
    fun anotherAnimalIsChosenOnTheFarMallet_onlyWithNoFingerDown_andBeginsAnotherMatch() {
        val now = Visit().up()
        val far = now.sight.chooses
        assertNotNull(far)
        now.down(0, V2(200f, 800f))
        now.frame()
        assertNull(now.sight.chooses)
        now.up(0)
        now.frame()
        assertEquals(far, now.sight.chooses)
        now.keeps.keep(crossy.floor.HockeyStopped("closer", now.world.hockey!!.match), "crew")
        now.rink.seat("sprinter")
        now.frame()
        assertEquals("sprinter", now.sight.hockey?.kind)
        assertNull(now.keeps.stopped("crew"))
    }

    @Test
    fun aWholeMatchIsPlayed_andHowItEndedIsKeptOnce() {
        val now = Visit().up()
        now.down(0, V2(200f, 800f))
        play(now, until = { now.sight.hockey?.hasWon != null }, most = 1800.0)
        val hasWon = now.sight.hockey?.hasWon
        assertNotNull(hasWon, "nobody has five after half an hour: ${now.sight.hockey}")
        now.run(1.0)
        val results = HockeyResult.read(shelf["hockey.results.ada"]!!)!!
        assertEquals(1, results.size)
        assertEquals("closer", results.single().kind)
        assertEquals(5, results.single().score.let { if (hasWon == true) it.mine else it.theirs })
        assertNull(now.keeps.stopped("crew"))
    }

    /** A plain hand: it stays behind the glass, and goes at it when that is near. */
    private fun play(now: Visit, until: () -> Boolean, most: Double) {
        val end = now.time + most
        while (!until() && now.time < end) {
            val glass = now.world.onScreen(now.world.crystal.at)
            val isMine = glass.y > 480
            now.move(0, if (isMine && glass.y < now.mallet.y + 10) glass + V2(0f, 46f) else V2(glass.x, 820f))
            now.frame()
        }
    }

    /** What the main thread makes in a frame of play is under two kilobytes, so that a match of minutes has nothing to stop
     *  for. The match itself makes nothing (HockeyMatchTests). */
    @Test
    fun aFrameOfPlay_makesNextToNoGarbage() {
        val now = Visit().up()
        val numbers = FloorNumbers()
        // Android has no such thing, and the machine this runs on does.
        val threads = Class.forName("java.lang.management.ManagementFactory").getMethod("getThreadMXBean").invoke(null)
        val counts = Class.forName("com.sun.management.ThreadMXBean").getMethod("getThreadAllocatedBytes", Long::class.java)
        fun made(): Long = counts.invoke(threads, Thread.currentThread().id) as Long
        val finger = Array(240) { i -> V2(205f + 90 * kotlin.math.sin(i / 38f), 700f + 60 * kotlin.math.cos(i / 24f)) }
        now.down(0, finger[0])
        val dt = 1f / 120
        fun frames(count: Int) {
            for (i in 0 until count) {
                now.time += dt
                now.world.doors.elapse(now.time)
                now.move(0, finger[i % 240])
                now.world.step(dt)
                now.rink.step(now.world, now.time)
                now.world.takeTold()
                now.rink.tell(now.world)
                numbers.fill(now.world, now.look, now.laid.puzzles, FloorFixture.chairs, emptyMap())
            }
        }
        // Until the machine has compiled the frame it makes two or three times as much, and a slow one takes 40,000 frames
        // over that. What a frame makes for good is the least of the rounds.
        val each = (0 until 40).minOf {
            val before = made()
            frames(2_000)
            (made() - before) / 2_000.0
        }
        println("a frame of play makes $each bytes")
        assertTrue(each < 1_500, "$each bytes a frame")
    }
}
