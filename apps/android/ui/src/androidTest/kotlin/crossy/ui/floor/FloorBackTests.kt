package crossy.ui.floor

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.hand
import crossy.floor.takeUp
import crossy.floor.turnOver
import crossy.longplayer.BackFacts
import crossy.longplayer.Somebody
import crossy.longplayer.There
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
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
                val longer = max(back.facts.rows, back.facts.cols).toFloat()
                val got = bench.seen(turn, tip, V2(back.facts.cols / longer, back.facts.rows / longer))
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
                val by = world.hand.radius * 0.655f * FloorBackLight.SHARE
                return drawn.at(world.hand.middle + V2(x, y) * by)
            }
            assertTrue("the clay: ${at(0.9f, 0.9f)}", at(0.9f, 0.9f).light > if (isDark) 0.5f else 0.85f)
            assertTrue("the disc: ${at(0.55f, -0.5f)}", at(0.6f, -0.48f).least < 0.3f)
            /** The darkest there is in a strip along the top, between names and edge. */
            fun ink(from: Float, to: Float) = (0..40).minOf { i -> (0..12).minOf { j -> at(from + (to - from) * i / 40, -0.92f + j * 0.014f).light } }
            assertTrue("its number at the left: ${ink(-0.9f, -0.75f)}", ink(-0.9f, -0.75f) < 0.6f)
            assertTrue("and nothing at the right: ${ink(0.75f, 0.9f)}", ink(0.75f, 0.9f) > ink(-0.9f, -0.75f) + 0.2f)
            bench.close()
        }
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
