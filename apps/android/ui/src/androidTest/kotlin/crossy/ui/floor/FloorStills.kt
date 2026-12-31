package crossy.ui.floor

import android.graphics.Bitmap
import android.icu.util.Calendar
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.hand
import crossy.floor.letGoHand
import crossy.floor.pressBell
import crossy.floor.pressHand
import crossy.floor.putBack
import crossy.floor.raiseTable
import crossy.floor.setMonths
import crossy.floor.setSound
import crossy.floor.tableSeen
import crossy.floor.takeTable
import crossy.floor.takeUp
import crossy.floor.turnBack
import crossy.floor.turnHand
import crossy.floor.turnOver
import crossy.floor.turnTable
import java.io.File
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Pictures of the floor to look at, drawn on the emulator. Only when asked, with what they are called by:
 *  adb shell am instrument -w -e class crossy.ui.floor.FloorStills -e stills count crossy.ui.test/androidx.test.runner.AndroidJUnitRunner
 *  They go to the test app's own folder on the phone. */
class FloorStills {
    private class Still(
        val name: String, val count: Int, val isDark: Boolean, val chairs: List<FloorChair> = FloorFixture.chairs, val pose: FloorWorld.() -> Unit,
    )

    private val only: String? = InstrumentationRegistry.getArguments().getString("stills")

    private fun both(name: String, count: Int, pose: FloorWorld.() -> Unit) =
        listOf(false, true).map { Still("$name-${if (it) "night" else "day"}", count, it, pose = pose) }

    /** Every count, day and night, with the crystal out among them. */
    private val counts = FloorFixture.COUNTS.flatMap { count -> both("count-$count", count) { send(count * 3 / 5); run(6f) } }
    private val held = both("held", 25) { takeUp(6); run(3f) } + both("held-rising", 25) { takeUp(6); run(0.75f) } +
        both("held-turning", 25) {
            takeUp(6)
            run(3f)
            pressHand(hand.middle)
            turnHand(V2(hand.radius * 0.8f, 20f))
            step(1f / 120)
        } + both("held-back", 25) { takeUp(6); run(3f); turnOver(); run(3f) } + both("held-playing", 25) {
            takeUp(6)
            run(3f)
            pressHand(hand.middle)
            turnHand(V2(-hand.radius * 0.55f, 0f))
            run(0.5f)
        } + Still("held-mini-day", 25, false) { takeUp(7); run(3f) } + Still("held-200-night", 200, true) { takeUp(150); run(3f) }
    private val table = FloorFixture.COUNTS.flatMap { count -> both("table-$count", count) { raiseTable(true); setSound(count % 2 == 0); run(2f) } } +
        both("table-back", 25) { turnBack(17); run(3f); setSound(true); pressBell(true); run(0.2f) } + Still("table-200-rest-day", 200, false) {}

    /** A finger going round the rim at a steady speed, every fifth of a second. */
    private val turning = (0..7).map { i ->
        Still("turning-$i", 25, false) {
            raiseTable(true)
            run(2f)
            val seen = tableSeen
            fun rim(angle: Float) = seen.middle + V2(cos(angle), sin(angle)) * (seen.radius * 0.8f)
            takeTable(rim(1.2f))
            for (frame in 1..i * 24) {
                turnTable(rim(1.2f - frame * 2.2f / 120))
                step(1f / 120)
            }
        }
    }
    /** A crew of so many, every other one not come yet. */
    private fun crew(count: Int) = List(count) { FloorChair(it, (kotlin.math.PI / 2 + it * 2 * kotlin.math.PI / count).toFloat(), isAsked = it % 2 == 1) }
    private val kept = listOf(6, 12).flatMap { crew ->
        listOf(false, true).flatMap { isDark ->
            val when_ = if (isDark) "night" else "day"
            listOf(
                Still("kept-$crew-up-$when_", 25, isDark, crew(crew)) { raiseTable(true); runOut() },
                Still("kept-$crew-rest-$when_", 25, isDark, crew(crew)) {},
            )
        }
    }

    /** The four things there were to be seen to move, a frame at a time. */
    private val going = (0..11).flatMap { i ->
        both("going-%02d".format(i), 25) {
            raiseTable(true)
            runOut()
            turnBack(13)
            // It takes some 1.17 seconds, and then the last is still on its way.
            run(0.35f + i * 0.08f)
        }
    }
    private val swing = (0..13).flatMap { i ->
        both("swing-%02d".format(i), 25) {
            takeUp(6)
            while (held == null) step(1f / 120)
            run(i * 0.07f)
        }
    }
    private val hint = (0..8).flatMap { i ->
        both("hint-$i", 25) {
            arrive(hints = true)
            while (turning.turn == 0f) step(1f / 120)
            run(i * 0.07f)
        }
    }
    private val bell = (0..3).flatMap { i ->
        both("bell-$i", 25) {
            if (i > 1) setSound(true)
            runOut()
            if (i % 2 == 1) pressBell(true)
            run(0.3f)
        }
    }

    private val sun = listOf(
        Still("sun-1-day", 1, false) { press(); drag(V2(0f, -0.9f)); runOut() },
        Still("sun-close-day", 25, false) { send(6); runOut(); look(170f, crystal.at + V2(0.5f, 0.3f), frame.size / 2f) },
    )
    private val playing = listOf(25, 200).flatMap { count ->
        listOf(1.35f, 3f, 6f, 9.5f, 12.6f).map { seconds ->
            Still("playing-$count-$seconds", count, count == 200) {
                send(0)
                run(5f)
                sitDown()
                while (playing == null) step(1f / 120)
                run(seconds)
            }
        }
    }

    @Test
    fun stills() {
        val only = only ?: return assumeTrue("not asked for", false)
        for (still in counts + held + table + turning + kept + going + swing + hint + bell + sun + playing) {
            if (only !in still.name && only != "all") continue
            val bench = FloorBench(still.count, still.isDark)
            if ("back" in still.name) bench.back(FloorBack(FloorWords(FloorFixture.PEOPLE, FloorFixture.YOU).back(FloorFixture.answer(25).tiles.getValue(7)), still.isDark))
            write(bench.draw(bench.world(still.pose), chairs = still.chairs), still.name)
            bench.close()
        }
    }

    /** At rest and with a month lit, under a hand that has slowed on it. */
    @Test
    fun rings() {
        assumeTrue("not asked for", only == "rings" || only == "all")
        for (count in listOf(40, 200)) for (isDark in listOf(false, true)) {
            val answer = FloorFixture.answer(count)
            val laid = FloorLaid.of(answer.stones, answer.tiles, calendar = Calendar.getInstance())
            val bench = FloorBench(count, isDark, laid = laid)
            val name = "rings-$count-${if (isDark) "night" else "day"}"
            write(bench.draw(bench.world()), "$name-rest")
            for (slab in listOf(count * 3 / 4, count - 6)) {
                val world = bench.world {
                    setMonths(laid.months)
                    press()
                    drag(plan.slabs[slab].middle)
                    run(2f)
                }
                write(bench.draw(world), "$name-$slab")
            }
            bench.close()
        }
    }

    @Test
    fun glimpses() {
        assumeTrue("not asked for", only == "glimpse" || only == "all")
        for ((count, isDark) in listOf(1 to false, 10 to true, 25 to false, 200 to true)) {
            val bench = FloorBench(count, isDark)
            val picture = runBlocking {
                withContext(Dispatchers.Main) { FloorGlimpse.draw(FloorBench.context, bench.laid, FloorFixture.chairs, bench.look, V2(379f, 216f), 2f) }
            }
            write(picture!!, "glimpse-$count-${if (isDark) "night" else "day"}")
        }
    }

    /** The hard backs in the hand, on two sizes of phone, and one of them turned. */
    @Test
    fun backs() {
        assumeTrue("not asked for", only == "backs" || only == "all")
        val answer = FloorHard.answer
        val laid = FloorLaid.of(answer.stones, answer.tiles)
        val large = FloorBench.FRAME.copy(size = V2(440f, 956f))
        val small = FloorBench.FRAME.copy(size = V2(320f, 640f), top = 96f)
        for (isDark in listOf(false, true)) for (isLong in listOf(false, true)) {
            val words = FloorWords(FloorHard.people(isLong), FloorFixture.YOU)
            val bench = FloorBench(answer.stones.size, isDark, animals = false, laid = laid)
            for ((i, id) in FloorHard.IDS.withIndex()) {
                if (isLong && id !in listOf("nine", "twelve", "eight", "four")) continue
                bench.back(FloorBack(words.back(answer.tiles.getValue(i + 1)), isDark))
                val name = "back-$id${if (isLong) "-long" else ""}-${if (isDark) "night" else "day"}"
                fun over(frame: FloorFrame) = bench.world {
                    this.frame = frame
                    runOut()
                    takeUp(i)
                    run(3f)
                    turnOver()
                    run(4f)
                }
                val chairs = FloorChair.of(words.people, words.you)
                val world = over(large)
                write(bench.draw(world, scale = 3f, chairs = chairs), name)
                if (id in listOf("four", "nine", "mini")) write(bench.draw(over(small), chairs = chairs), "$name-small")
                if (id != "four" || isLong) continue
                // From its front to its back under a finger, growing as it turns.
                world.turnOver()
                world.run(4f)
                world.pressHand(world.hand.middle)
                for ((step, degrees) in listOf(0, 45, 75, 85, 95, 105, 120, 139, 180, 220).withIndex()) {
                    world.turnHand(V2(world.hand.radius * 0.92f * (degrees * Math.PI / 180).toFloat(), 0f))
                    world.step(1f / 120)
                    write(bench.draw(world, chairs = chairs), "back-over-$step-${if (isDark) "night" else "day"}")
                }
                world.letGoHand(V2.ZERO, wasTap = false)
                world.run(4f)
                // As far past its back as a finger takes it, and back.
                for (step in 0..7) {
                    world.pressHand(world.hand.middle)
                    world.turnHand(V2(world.hand.radius * (0.1f * (step - 1)), world.hand.radius * 0.06f * (step - 4)))
                    world.step(1f / 120)
                    write(bench.draw(world, chairs = chairs), "back-turning-$step-${if (isDark) "night" else "day"}")
                    world.letGoHand(V2.ZERO, wasTap = false)
                    world.run(4f)
                }
            }
            bench.close()
        }
    }

    /** What a hand does with a puzzle, by frames: tipped on its back and on its front, on round, and home from each. */
    @Test
    fun hand() {
        assumeTrue("not asked for", only == "hand" || only == "all")
        val answer = FloorHard.answer
        val laid = FloorLaid.of(answer.stones, answer.tiles)
        val words = FloorWords(FloorHard.people(false), FloorFixture.YOU)
        val chairs = FloorChair.of(words.people, words.you)
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(answer.stones.size, isDark, animals = false, laid = laid)
            val slab = FloorHard.IDS.indexOf("four")
            bench.back(FloorBack(words.back(answer.tiles.getValue(slab + 1)), isDark))
            val when_ = if (isDark) "night" else "day"
            fun up(isOver: Boolean) = bench.world {
                takeUp(slab)
                run(3f)
                if (isOver) turnOver()
                run(4f)
            }
            fun strip(name: String, world: FloorWorld, frames: Int, each: Float) {
                for (i in 0 until frames) {
                    write(bench.draw(world, chairs = chairs), "hand-$name-%02d-$when_".format(i))
                    world.run(each)
                }
            }
            // Up and down, where a finger has it. Up tips the top toward the reader or away the same way on both sides.
            for (isOver in listOf(false, true)) {
                val world = up(isOver)
                world.pressHand(world.hand.middle)
                for ((i, y) in listOf(-0.7f, -0.35f, 0f, 0.35f, 0.7f).withIndex()) {
                    world.turnHand(V2(0f, world.hand.radius * y))
                    world.run(0.05f)
                    write(bench.draw(world, chairs = chairs), "hand-${if (isOver) "tip-back" else "tip-front"}-%02d-$when_".format(i))
                }
            }
            // From the back on round to the front, let go two thirds of the way.
            val round = up(true)
            round.pressHand(round.hand.middle)
            for (i in 0..5) {
                round.turnHand(V2(round.hand.radius * 0.92f * 0.4f * i, 0f))
                round.run(0.05f)
                write(bench.draw(round, chairs = chairs), "hand-round-%02d-$when_".format(i))
            }
            round.letGoHand(V2(300f, 0f), wasTap = false)
            strip("round-on", round, 8, 0.09f)
            for ((name, isOver) in listOf("home-front" to false, "home-back" to true)) {
                val world = up(isOver)
                world.putBack()
                strip(name, world, 14, 0.05f)
            }
            // With less motion it sinks, and does not swing.
            val calm = up(true)
            calm.isCalm = true
            calm.putBack()
            strip("home-calm", calm, 14, 0.05f)
            bench.close()
        }
    }

    companion object {
        val folder = File(FloorBench.context.getExternalFilesDir(null), "stills").apply { mkdirs() }
        fun write(picture: Bitmap, name: String) = File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
