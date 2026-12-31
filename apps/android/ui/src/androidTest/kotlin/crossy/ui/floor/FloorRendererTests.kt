package crossy.ui.floor

import android.graphics.Bitmap
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.FloorFurniture
import crossy.floor.footOf
import crossy.floor.playHockey
import crossy.floor.putBack
import crossy.floor.raiseTable
import crossy.floor.setMonths
import crossy.floor.showMonth
import crossy.floor.stand
import crossy.floor.takeUp
import crossy.floor.turnBack
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The floor drawn, and points of it read back: that the shaders compile, and that each thing is where the pure floor
 *  says it is and lit as it says. The twin of iOS FloorRendererTests. It wants a chip, or an emulator:
 *  ./gradlew :ui:connectedDebugAndroidTest */
class FloorRendererTests {
    private fun hue(c: V3): V3 = (c - V3(1f, 1f, 1f) * (c.least - 0.001f)).unit
    private fun inside(world: FloorWorld, p: V2) = p.x > 5 && p.y > 5 && p.x < world.frame.size.x - 5 && p.y < world.frame.size.y - 5

    @Test
    fun everyCountIsDrawn_byDayAndByNight() {
        for (count in FloorFixture.COUNTS) for (isDark in listOf(false, true)) {
            val bench = FloorBench(count, isDark)
            val ground = bench.draw(bench.world()).at(V2(405f, 900f)).light
            assertTrue("$count, $isDark: $ground", if (isDark) ground < 0.3f else ground > 0.7f)
            bench.close()
        }
    }

    /** The puzzle's own colours, the right way up and the right way round. */
    @Test
    fun aSquareIsInItsPersonsColour_andABlackOneIsDark_whereTheCameraSaysTheyAre() {
        val bench = FloorBench(10, isDark = false, animals = false)
        val world = bench.world {
            look(300f, plan.slabs[0].middle, frame.size / 2f)
            runOut()
        }
        val drawn = bench.draw(world)
        val puzzle = bench.laid.puzzles[0]!!
        val slab = world.plan.slabs[0]
        val cols = puzzle.stone.cols
        var black = 0
        var right = 0
        var all = 0
        for ((cell, who) in puzzle.squares.withIndex()) {
            val c = cell % cols
            val r = cell / cols
            if (c == 0 || r == 0 || c == cols - 1 || r == puzzle.stone.rows - 1) continue
            val on = slab.middle - slab.size / 2f + V2(c + 0.5f, r + 0.5f) / 15f
            val at = world.onScreen(on)
            if (!inside(world, at) || on.far(world.crystal.at) < 0.6f) continue
            val got = drawn.at(at)
            if (who == FloorPuzzle.BLACK) {
                assertTrue("square $cell is black: $got", got.most < 0.5f)
                black++
                continue
            }
            // Only one whose neighbours are the same person's, since the colours run together.
            if (listOf(-1, 1, -cols, cols).any { puzzle.squares[cell + it] != who }) continue
            all++
            if (FloorFixture.SLOTS.maxBy { hue(bench.look.people[it]).dot(hue(got)) } == who) right++
        }
        assertTrue("$black", black > 5)
        assertTrue("$right of $all", all > 10 && right > all * 0.9f)
        bench.close()
    }

    @Test
    fun byNight_itIsBrightNearTheCrystalAndDarkFarFromIt() {
        val bench = FloorBench(25, isDark = true, animals = false)
        val world = bench.world {
            send(plan.slabs.indices.maxBy { plan.slabs[it].middle.long })
            runOut()
        }
        val drawn = bench.draw(world)
        val by = world.plan.slabs.map { it.middle }.sortedBy { it.far(world.crystal.at) }.drop(1)
        fun bright(spots: List<V2>) = spots.map { spot ->
            (-3..3).flatMap { i -> (-3..3).map { j -> drawn.at(world.onScreen(spot + V2(i.toFloat(), j.toFloat()) * 0.07f)).light } }.average()
        }.average()
        assertTrue(bright(by.take(3)) > bright(by.takeLast(6)) * 1.35)
        bench.close()
    }

    /** While one month has the light every puzzle keeps its own colours: only how much light it has is another. */
    @Test
    fun aMonthIsLit_andNoHueIsChanged_byDayAndByNight() {
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(200, isDark, animals = false)
            val world = bench.world()
            val still = bench.draw(world)
            world.setMonths(List(200) { it / 17 })
            val rest = bench.draw(world)
            assertTrue("at rest the floor is as it was", still.sameAs(rest))
            world.showMonth(6)
            world.run(2f)
            val lit = bench.draw(world)

            /** The light that adds, and which colour that is of. */
            fun own(drawn: Bitmap, index: Int): V3 {
                val slab = world.plan.slabs[index]
                var sum = V3.ZERO
                for (i in -4..4) for (j in -4..4) {
                    val c = drawn.at(world.onScreen(slab.middle + V2(i * slab.size.x, j * slab.size.y) * 0.1f))
                    sum += V3(c.x * c.x, c.y * c.y, c.z * c.z) / 81f
                }
                return sum
            }
            fun V3.sum() = x + y + z
            val whole = (40 until 200).filter { world.plan.slabs[it].size.x >= 0.9f }
            for (index in whole) {
                val turned = (own(rest, index).unit - own(lit, index).unit).long
                assertTrue("$index: $turned", turned < if (index / 17 == 6) 0.12f else 0.03f)
            }
            val (month, others) = whole.partition { it / 17 == 6 }
            val most = others.maxOf { own(lit, it).sum() / own(rest, it).sum() }
            assertTrue("each of the others is let down: $most", most < 0.45f)
            assertTrue("the least of the month over the most of the rest", month.minOf { own(lit, it).sum() } > others.maxOf { own(lit, it).sum() } * 1.5f)
            bench.close()
        }
    }

    /** The crystal bends what is really under it: what is seen in it changes with what is under it. */
    @Test
    fun theCrystalShowsWhatIsUnderIt_bent() {
        val bench = FloorBench(25, isDark = false, animals = false)
        val one = bench.world { send(3); runOut() }
        val mid = one.camera.see(V3(one.crystal.at.x, -one.crystal.at.y, one.crystalSize), one.frame)
        val points = (-4..4).flatMap { i -> (-4..4).map { j -> mid.at + V2(i.toFloat(), j.toFloat()) * (one.crystalSize * mid.scale * 0.13f) } }
        val with = bench.draw(one).let { drawn -> points.map { drawn.at(it) } }
        val without = bench.draw(bench.world { send(6); runOut() }).let { drawn -> points.map { drawn.at(it) } }
        assertTrue(with.zip(without).count { (a, b) -> (a - b).long > 0.08f } > 30)
        // It is glass, and neither black nor blown out.
        val mean = with.fold(V3.ZERO, V3::plus) / with.size.toFloat()
        assertTrue("$mean", mean.least > 0.12f && mean.most < 0.97f)
        assertTrue("something is seen in it", with.map { (it - mean).long }.average() > 0.05)
        bench.close()
    }

    /** The sun through the glass: brighter somewhere beside it than the floor is, with its colours apart. */
    @Test
    fun byDay_theSunIsGatheredBesideTheCrystal_withItsColours() {
        val bench = FloorBench(1, isDark = false, animals = false)
        val world = bench.world {
            press()
            drag(V2(0f, -0.9f))
            runOut()
        }
        val drawn = bench.draw(world)
        val plain = drawn.at(world.onScreen(world.crystal.at + V2(-1.2f, -1.2f)))
        var brightest = 0f
        var apart = 0f
        for (i in -30..30) for (j in -30..30) {
            val on = world.crystal.at + V2(i.toFloat(), j.toFloat()) * 0.07f
            val far = on.far(world.crystal.at)
            if (far <= world.crystalSize * 1.5f || far >= world.crystalSize * 3.2f || on.long <= 1 || world.plan.slab(on) != null) continue
            val p = world.onScreen(on)
            if (!inside(world, p)) continue
            val got = drawn.at(p)
            brightest = maxOf(brightest, got.least)
            apart = maxOf(apart, abs((got.x - got.z) - (plain.x - plain.z)))
        }
        assertTrue("$brightest beside ${plain.least}", brightest > plain.least + 0.05f)
        assertTrue("$apart", apart > 0.06f)
        bench.close()
    }

    /** With two hundred in view the table's rim and chairs are still seen round the crystal. */
    @Test
    fun atTwoHundred_theChairsAreSeenRoundTheCrystalOnTheTable() {
        val bench = FloorBench(200, isDark = false, animals = false)
        val world = bench.world()
        val drawn = bench.draw(world, scale = 3f)
        for (chair in FloorFixture.chairs) {
            val at = V2(cos(chair.turn), sin(chair.turn)) * (world.table.radius * 1.12f * 1.16f)
            val got = drawn.at(world.onScreen(at, high = world.table.radius * 0.2f), scale = 3f)
            assertTrue("the chair of slot ${chair.slot}: $got", hue(got).dot(hue(bench.look.people[chair.slot])) > 0.85f)
        }
        bench.close()
    }

    /** Twelve chairs, every other one kept for somebody who has not come. */
    private val twelve = List(12) { FloorChair(it, HALF + it * HALF / 3, isAsked = it % 2 == 1) }

    /** The middle of each chair's seat on the screen, where the table does not hide it. */
    private fun seats(world: FloorWorld, chairs: List<FloorChair>) = FloorFurniture(world.table.radius, chairs.map { it.turn }).chairs.map {
        world.onScreen(it.at + it.at / it.at.long * (it.size * 0.12f), high = it.size * 0.26f)
    }

    /** Puzzles go and come under the chairs, and never up through them. */
    @Test
    fun nothingThatGoesComesUpThroughAChair() {
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(25, isDark, animals = false)
            val world = bench.world { raiseTable(true); runOut() }
            fun seen() = bench.draw(world, chairs = twelve).let { drawn -> seats(world, twelve).map { drawn.at(it) } }
            val rest = seen()
            fun same(what: String) {
                for ((i, pair) in seen().zip(rest).withIndex()) assertTrue("$what: chair $i, ${pair.first} for ${pair.second}", (pair.first - pair.second).let { maxOf(abs(it.x), abs(it.y), abs(it.z)) } < 0.03f)
            }
            world.turnBack(0)
            for (frame in 0 until 300) {
                world.step(1f / 120)
                if (frame % 20 == 0) same("going, frame $frame")
            }
            // Over the ground as over the puzzles.
            world.run(2f)
            same("gone")
            bench.close()
        }
    }

    @Test
    fun aPuzzleThatTurnsOverAsItPlays_isUnderTheChairs() {
        val bench = FloorBench(200, isDark = false, animals = false)
        val world = bench.world {
            send(0)
            runOut()
            sitDown()
            while (playing == null) step(1f / 120)
        }
        repeat(12) {
            world.run(0.1f)
            val drawn = bench.draw(world, chairs = twelve)
            for ((i, p) in seats(world, twelve).withIndex()) {
                if (twelve[i].isAsked) continue
                // Whatever the light, it is that person's colour, and no puzzle's paper or black.
                assertTrue("chair $i: ${drawn.at(p)}", bench.look.people[i].unit.dot(drawn.at(p).unit) > 0.94f)
            }
        }
        bench.close()
    }

    @Test
    fun aKeptChairIsWhole_andToldFromATakenOne_byDayAndByNight() {
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(10, isDark, animals = false)
            val world = bench.world { raiseTable(true); runOut() }
            fun seats(isAsked: Boolean): List<V3> {
                val chairs = List(6) { FloorChair(it, HALF + it * HALF * 2 / 3, isAsked) }
                return bench.draw(world, chairs = chairs).let { drawn -> seats(world, chairs).map { drawn.at(it) } }
            }
            val ground = bench.draw(world).at(V2(405f, 720f))
            for ((i, pair) in seats(isAsked = true).zip(seats(isAsked = false)).withIndex()) {
                val (kept, taken) = pair
                assertTrue("chair $i, $isDark: $kept and $taken", (kept - taken).long > 0.15f)
                assertTrue("chair $i, $isDark: $kept on $ground", (kept - ground).long > 0.12f)
            }
            bench.close()
        }
    }

    @Test
    fun withLessMotion_theFloorFadesOutWhole_beforeTheRinkIsThere() {
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(40, isDark)
            val world = bench.world { isCalm = true }

            /** How unlike each other its places are. */
            fun spread(): Float {
                val drawn = bench.draw(world, scale = 1f)
                val all = (20 until 900 step 23).flatMap { y -> (20 until 400 step 23).map { drawn.at(V2(it.toFloat(), y.toFloat()), 1f).light } }
                return all.max() - all.min()
            }
            assertTrue(spread() > 0.3f)
            world.playHockey()
            repeat(30) { world.step(1f / 120) }
            assertTrue(world.hockey!!.veil > 0.98f)
            assertTrue("nothing is seen of what changes", spread() < 0.03f)
            repeat(60) { world.step(1f / 120) }
            assertTrue(spread() > 0.3f)
            bench.close()
        }
    }

    @Test
    fun anAnimalIsWhitePorcelainWhereItStands() {
        val bench = FloorBench(25, isDark = false)
        val world = bench.world()
        val with = bench.draw(world)
        val without = bench.draw(bench.world { stand(emptyList()); run(2f) })
        assertTrue(world.herd.size > 5)
        val seen = world.herd.indices.count { i ->
            val foot = world.footOf(i)
            val at = world.onScreen(V2(foot.x, foot.y)) - V2(0f, FloorWorld.width(world.camera.scale) * world.camera.scale * 0.14f)
            with.at(at).light > 0.7f && (with.at(at) - without.at(at)).long > 0.05f
        }
        assertTrue("$seen", seen > world.herd.size / 2)
        bench.close()
    }

    /** Drawn as often as a quick screen is, no frame of its way up or home is a step from the one before: not where the
     *  crystal takes it from the floor, and not where it hands it back. */
    @Test
    fun theCrystalTakesAPuzzleUpAndHandsItBack_withNoStepBetweenTwoFrames() {
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(25, isDark)
            val world = bench.world { send(6); runOut() }
            val middle = world.onScreen(world.plan.slabs[6].middle)
            val spots = (-12..12).flatMap { x -> (-12..12).map { y -> middle + V2(x * 5f, y * 5f) } }.filter { inside(world, it) }
            fun seen() = bench.draw(world, scale = 1f).let { drawn -> spots.map { drawn.at(it, 1f) } }
            fun walk(what: String, isWhole: Boolean = true, until: () -> Boolean) {
                var was = seen()
                val far = mutableListOf<Float>()
                var more = 4
                while (more > 0) {
                    world.step(1f / 120)
                    if (until()) more -= 1
                    val now = seen()
                    far += now.zip(was) { a, b -> (a - b).long }.average().toFloat()
                    was = now
                }
                println("$what ${far.joinToString { "%.4f".format(it) }}")
                for (i in 1 until far.size - 1) assertTrue("$what at $i: $far", far[i] < 0.012f + 1.6f * maxOf(far[i - 1], far[i + 1]))
                if (isWhole) assertTrue("$what ends: $far", far.takeLast(4).max() < 0.012f)
            }
            world.takeUp(6)
            var frames = 0
            walk("up", isWhole = false) { ++frames > 30 }
            world.run(2f)
            world.putBack()
            walk("home ${if (isDark) "by night" else "by day"}") { world.held == null }
            bench.close()
        }
    }

    private companion object {
        const val HALF = (kotlin.math.PI / 2).toFloat()
    }

    // What it is drawn with

    @Test
    fun itIsCompiledOnce_howeverManyAsk_andSaysHowLongEachStepTook() {
        val one = FloorBench.shop()
        assertTrue(one === FloorBench.shop())
        // The rink's shapes are made just before what they are drawn with.
        val names = FloorKit.Name.entries.flatMap { if (it == FloorKit.Name.WALL) listOf("rink", it.key) else listOf(it.key) }
        assertEquals(listOf("context", "shapes") + names, one.steps.steps.map { it.name })
        assertTrue(one.steps.steps.all { it.error == null })
    }

    /** A phone that cannot make the finish still has a floor, and one that cannot make what is needed says so. */
    @Test
    fun withoutTheFinishItDraws_andWithoutTheRestItSaysWhy() {
        fun broken(vararg names: String) = FloorKit.SOURCES.mapValues { (name, source) ->
            if (name in names) FloorShaders.Source(source.vertex, "not a shader") else source
        }
        val (plain, state) = FloorBench.state(broken("back", "edge", "caustic", "kept", "soft"))
        assertEquals(FloorShop.State.WHOLE, state)
        assertEquals(listOf("back", "edge", "caustic", "kept", "soft"), plain.steps.steps.filter { it.error != null }.map { it.name })
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(3, isDark, shop = plain)
            assertTrue(bench.draw(bench.world()).at(V2(205f, 400f)).most > 0.05f)
            bench.close()
        }
        val (bare, failed) = FloorBench.state(broken("gem"))
        assertEquals(FloorShop.State.FAILED, failed)
        assertTrue(bare.steps.steps.last().error!!.startsWith("fragment"))
    }
}
