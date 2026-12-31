package crossy.ui.floor

import android.icu.util.Calendar
import android.os.Debug
import android.util.Log
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.setMonths
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/** How long the floor's frames take where this runs, with two hundred puzzles under a slow hand that goes round and round:
 *  with no months at all, and with a month lit. For a change to be measured against what was there. The twin of iOS
 *  FloorFrames. Only when asked, and what it says is in the log, as FRAMES:
 *  adb shell am instrument -w -e class crossy.ui.floor.FloorFrames -e frames true crossy.ui.test/androidx.test.runner.AndroidJUnitRunner */
class FloorFrames {
    private class Took(val moves: Double, val fills: Double, val draws: Double, val things: Double)

    @Test
    fun twoHundredPuzzles() {
        assumeTrue("not asked for", InstrumentationRegistry.getArguments().getString("frames") != null)
        val answer = FloorFixture.answer(200)
        val laid = FloorLaid.of(answer.stones, answer.tiles, calendar = Calendar.getInstance())
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(200, isDark, laid = laid)
            val plain = measure(bench, bench.world())
            val lit = bench.world { setMonths(laid.months) }
            val month = measure(bench, lit)
            assertEquals("a month is lit while it is measured", true, lit.rings.month != null)
            for ((name, took) in listOf("no months" to plain, "a month lit" to month)) {
                Log.i("FRAMES", "${if (isDark) "night" else "day"}, $name: moves %.2f ms, numbers %.2f ms, draws %.1f ms, %.0f things made".format(took.moves, took.fills, took.draws, took.things))
            }
            bench.close()
        }
    }

    @Suppress("DEPRECATION")
    private fun measure(bench: FloorBench, world: FloorWorld): Took {
        val numbers = FloorNumbers()
        val moves = ArrayList<Long>()
        val fills = ArrayList<Long>()
        val draws = ArrayList<Long>()
        val things = ArrayList<Long>()
        world.press()
        for (i in 0 until 420) {
            val a = i / 900f * 2 * PI.toFloat()
            world.drag(V2(cos(a) * 3.5f, sin(a) * 6f))
            Debug.startAllocCounting()
            val before = Debug.getThreadAllocCount()
            val began = System.nanoTime()
            world.step(1f / 120)
            val stepped = System.nanoTime()
            bench.fill(numbers, world)
            val filled = System.nanoTime()
            val made = Debug.getThreadAllocCount() - before
            Debug.stopAllocCounting()
            world.takeTold()
            val drawn = if (i % 4 == 0) bench.time(numbers, world, scale = 2.625f) else null
            if (i < 60) continue
            moves += stepped - began
            fills += filled - stepped
            things += made.toLong()
            drawn?.let(draws::add)
        }
        fun ms(all: List<Long>) = all.sorted()[all.size / 2] / 1e6
        return Took(ms(moves), ms(fills), ms(draws), things.sorted()[things.size / 2].toDouble())
    }
}
