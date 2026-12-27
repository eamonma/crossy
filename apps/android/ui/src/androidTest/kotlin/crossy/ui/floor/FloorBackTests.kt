package crossy.ui.floor

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.hand
import crossy.floor.takeUp
import crossy.floor.turnOver
import crossy.longplayer.BackFacts
import crossy.longplayer.Somebody
import crossy.longplayer.There
import crossy.longplayer.sidesOf
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test

/** The back of a puzzle as the chip lights it, laid beside the reference pictures (design/crews/long-player), before the
 *  crystal's glass and then through it. */
class FloorBackTests {
    private val context = FloorBench.context
    private val assets = InstrumentationRegistry.getInstrumentation().context.assets
    private val half = PI.toFloat()

    private fun <T> JSONArray.all(read: JSONArray.(Int) -> T): List<T> = (0 until length()).map { read(it) }
    private fun JSONArray.maybe(i: Int): Int? = if (isNull(i)) null else getInt(i)
    private fun somebody(all: JSONArray) = all.all { i ->
        getJSONObject(i).let { Somebody(if (it.isNull("name")) null else it.getString("name"), if (it.isNull("slot")) null else it.getInt("slot")) }
    }
    private fun back(given: JSONObject): FloorBack {
        val there = given.getJSONObject("there")
        val facts = BackFacts(
            given.getString("number"), given.getString("title"), given.getJSONArray("facts").all { getString(it) },
            There(somebody(there.getJSONArray("people")), somebody(there.getJSONArray("there")), there.getInt("others"), there.getString("othersSaid")),
            given.getInt("rows"), given.getInt("cols"), given.getJSONArray("mask").all { getString(it) }, given.getJSONArray("slots").all { maybe(it) },
            given.getJSONArray("squares").all { maybe(it) }, given.getJSONArray("order").all { getInt(it) },
        )
        return FloorBack(facts, given.getBoolean("dark"))
    }

    /** Level, and turned 0.35 past its back and tipped -0.15. The pictures are kept in few bytes, so a point may be some way
     *  off; the whole of it may not. */
    @Test
    fun aBackIsLitAsTheReferencePicturesAre() {
        val cases = JSONObject(assets.open("baked.json").reader().readText()).getJSONArray("baked").all { getJSONObject(it) }
        for ((name, case) in listOf("day", "mini-night", "other-day").zip(cases)) {
            val back = back(case.getJSONObject("given"))
            val bench = FloorBench(1, back.isDark, animals = false)
            bench.back(back)
            for ((how, turn, tip) in listOf(Triple("level", half, 0f), Triple("tipped", half + 0.35f, -0.15f))) {
                val sides = sidesOf(back.facts.rows, back.facts.cols)
                val got = bench.seen(turn, tip, V2(sides.wide.toFloat(), sides.tall.toFloat()))
                val wanted = assets.open("$name-$how.webp").use(BitmapFactory::decodeStream)
                FloorStills.write(got, "ref-$name-$how")
                val (mean, far) = apart(got, wanted)
                println("$name $how: mean $mean, further off than 24: $far")
                assertTrue("$name $how: $mean", mean < 2.5)
                assertTrue("$name $how: $far", far < 0.01)
            }
            bench.close()
        }
    }

    /** How far apart they are, 0 to 255: the mean, and the share of points that are further than 24 from one another. */
    private fun apart(a: Bitmap, b: Bitmap): Pair<Double, Double> {
        assertTrue("${b.width}", a.width == b.width && a.height == b.height)
        val one = IntArray(a.width * a.height).also { a.getPixels(it, 0, a.width, 0, 0, a.width, a.height) }
        val two = IntArray(one.size).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) }
        var sum = 0L
        var far = 0
        var count = 0
        for (i in one.indices) {
            // Only the puzzle, and not the nothing round it, which the reference has a ground for.
            if (one[i] ushr 24 < 255) continue
            count++
            val by = intArrayOf(16, 8, 0).map { abs((one[i] shr it and 255) - (two[i] shr it and 255)) }
            sum += by.sum()
            if (by.max() > 24) far++
        }
        return sum / 3.0 / count to far.toDouble() / count
    }

    /** Through the glass it is the right way round and the right way up: its number is at the top left, and the disc is
     *  black in the middle. */
    @Test
    fun inTheHand_itIsSeenTheRightWayRound() {
        for (isDark in listOf(false, true)) {
            val laid = FloorHard.answer.let { FloorLaid.of(it.stones, it.tiles) }
            val bench = FloorBench(12, isDark, animals = false, laid = laid)
            bench.back(FloorBack(FloorWords(FloorHard.people(isLong = false), "you").back(FloorHard.answer.tiles.getValue(1)), isDark))
            val world = bench.world {
                takeUp(0)
                run(3f)
                turnOver()
                run(4f)
            }
            val drawn = bench.draw(world)
            fun at(x: Float, y: Float): V3 {
                // From its middle, in halves of its side.
                val by = world.hand.radius * 0.768f
                return drawn.at(world.hand.middle + V2(x, y) * by)
            }
            assertTrue("the clay: ${at(0.9f, 0.9f)}", at(0.9f, 0.9f).light > if (isDark) 0.5f else 0.85f)
            assertTrue("the disc, outside its line: ${at(0.64f, -0.49f)}", at(0.64f, -0.49f).most < 0.55f)
            /** The darkest there is in a strip along the top, between names and edge. */
            fun ink(from: Float, to: Float) = (0..40).minOf { i -> (0..12).minOf { j -> at(from + (to - from) * i / 40, -0.92f + j * 0.014f).light } }
            assertTrue("its number at the left: ${ink(-0.9f, -0.75f)}", ink(-0.9f, -0.75f) < 0.6f)
            assertTrue("and nothing at the right: ${ink(0.75f, 0.9f)}", ink(0.75f, 0.9f) > ink(-0.9f, -0.75f) + 0.2f)
            bench.close()
        }
    }

    /** Turned over at rest it is as wide and as tall as its front was, corner for corner, on the largest phone and the
     *  smallest, square or not. */
    @Test
    fun theBackIsAsLargeAsTheFront() {
        val laid = FloorHard.answer.let { FloorLaid.of(it.stones, it.tiles) }
        for (frame in listOf(FloorBench.FRAME.copy(size = V2(440f, 956f)), FloorBench.FRAME.copy(size = V2(320f, 568f), top = 96f, bottom = 162f, strip = 138f))) {
            for (id in listOf("four", "untitled", "narrow")) {
                val i = FloorHard.IDS.indexOf(id)
                val bench = FloorBench(12, isDark = false, animals = false, laid = laid)
                bench.back(FloorBack(FloorWords(FloorHard.people(isLong = false), "you").back(FloorHard.answer.tiles.getValue(i + 1)), isDark = false))
                val world = bench.world {
                    this.frame = frame
                    runOut()
                    takeUp(i)
                    run(4f)
                }
                val front = bench.sidesSeen(world)
                world.turnOver()
                world.run(4f)
                val back = bench.sidesSeen(world)
                println("$id on ${frame.size}: front $front, back $back")
                assertTrue("$id: $front, $back", abs(back.x / front.x - 1) < 0.01f && abs(back.y / front.y - 1) < 0.01f)
                bench.close()
            }
        }
    }

    /** How wide and how tall the puzzle in the hand is on the screen, in points: as far each way from the middle as it makes a
     *  difference that it is there. */
    private fun FloorBench.sidesSeen(world: FloorWorld): V2 {
        val with = draw(world, scale = 3f)
        val without = draw(world, scale = 3f, isHeld = false)
        val middle = world.hand.middle
        fun reach(way: V2): Float = listOf(-0.3f, -0.15f, 0f, 0.15f, 0.3f).map { aside ->
            val from = middle + V2(way.y, way.x) * (aside * world.hand.radius)
            var last = 0f
            var at = 0f
            // A point of it may look like what is behind it, and a few in a row do not.
            while (at < last + 4) {
                val p = from + way * at
                if ((with.at(p, scale = 3f) - without.at(p, scale = 3f)).long > 0.04f) last = at
                at += 1 / 3f
            }
            last
        }.sorted()[2]
        return V2(reach(V2(1f, 0f)) + reach(V2(-1f, 0f)), reach(V2(0f, 1f)) + reach(V2(0f, -1f)))
    }

    /** Baked here, on whatever this is, after the small one the floor bakes as it comes up. */
    @Test
    fun howLongABackTakes() {
        val words = FloorWords(FloorHard.people(isLong = true), "you")
        val backs = FloorHard.answer.tiles.values.map { FloorBack(words.back(it), isDark = false) }
        fun timed(body: () -> Unit): Double {
            val began = System.nanoTime()
            body()
            return (System.nanoTime() - began) / 1e6
        }
        println("the small ones first take ${timed(::warmBakery).toInt()} ms")
        val times = backs.map { back -> timed { bakeWhole(back) } }
        println("a back takes ${times.map { it.toInt() }} ms")
        File(FloorStills.folder, "bake.txt").writeText(times.joinToString("\n"))
        assertTrue(times.last() < 5000)
    }
}
