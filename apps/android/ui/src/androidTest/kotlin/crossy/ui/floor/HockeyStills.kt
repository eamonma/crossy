package crossy.ui.floor

import android.os.Debug
import android.util.Log
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.HockeyFence
import crossy.floor.HockeySide
import crossy.floor.V2
import crossy.floor.holdHockey
import crossy.floor.leaveHockey
import crossy.floor.malletPose
import crossy.floor.openHockey
import crossy.floor.playHockey
import crossy.floor.pointHockey
import crossy.floor.takeMallet
import crossy.floor.wallHeights
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Pictures of air hockey on the floor to look at, drawn on the emulator, as FloorStills are: only when asked, by their name.
 *  adb shell am instrument -w -e class crossy.ui.floor.HockeyStills -e stills rink crossy.ui.test/androidx.test.runner.AndroidJUnitRunner
 *  The twin of iOS HockeyStills. */
class HockeyStills {
    private class Phone(val name: String, val frame: FloorFrame, val room: V2)

    private val tall = Phone("tall", FloorBench.FRAME, V2(70f, 24f))
    private val small = Phone("small", FloorFrame(V2(360f, 640f), top = 96f, left = 12f, bottom = 162f, right = 12f), V2(70f, 24f))
    private val asked: String? = InstrumentationRegistry.getArguments().getString("stills")
    private fun wants(what: String) = assumeTrue("not asked for", asked == what || asked == "all")
    private fun light(isDark: Boolean) = if (isDark) "night" else "day"

    private fun ready(bench: FloorBench, phone: Phone) = bench.world {
        frame = phone.frame
        hockeyRoom = phone.room
        chairs = FloorFixture.chairs.map { it.turn }
        runOut()
    }
    private fun FloorBench.shoot(world: FloorWorld, name: String, scale: Float = 3f) = FloorStills.write(draw(world, scale), name)

    /** A plain hand: it stays behind the glass, and goes at it when that is near. */
    private fun FloorWorld.plays() {
        val glass = onScreen(crystal.at)
        val mine = malletPose(HockeySide.NEAR)!!.let { camera.see(it.at, frame).at }
        val isNear = glass.y > frame.size.y * 0.52f && glass.y < mine.y + 10
        pointHockey(if (isNear) glass + V2(0f, 46f) else V2(glass.x, frame.size.y - 70))
        step(1f / 120)
    }

    /** Some way into a rally: the glass on its way, both mallets out. */
    private fun FloorWorld.rally(against: String? = null, frames: Int = 110) {
        playHockey(against)
        run(1.3f)
        holdHockey(true)
        repeat(frames) { plays() }
    }

    @Test
    fun rinks() {
        wants("rink")
        for (phone in listOf(tall, small)) for (count in listOf(3, 40, 300)) for (isDark in listOf(false, true)) {
            val bench = FloorBench(count, isDark)
            bench.shoot(ready(bench, phone).apply { rally() }, "rink-${phone.name}-$count-${light(isDark)}")
            bench.close()
        }
    }

    @Test
    fun animals() {
        wants("animal")
        for (kind in listOf("closer", "sprinter", "can-opener", "ice-breaker")) {
            val bench = FloorBench(40, isDark = kind == "sprinter" || kind == "ice-breaker")
            bench.shoot(ready(bench, tall).apply { rally(kind, frames = 160) }, "animal-$kind")
            bench.close()
        }
    }

    /** The first goal of a match, from just before it until the glass is up again. */
    @Test
    fun goal() {
        wants("goal")
        for (isDark in listOf(false, true)) {
            val bench = FloorBench(40, isDark)
            var frames = 0
            ready(bench, tall).apply {
                rally(frames = 0)
                while (hockey!!.lit == null && frames++ < 120 * 120) plays()
            }
            val world = ready(bench, tall).apply { rally(frames = frames - 8) }
            for (shot in 0 until 10) {
                bench.shoot(world, "goal-${light(isDark)}-$shot", scale = 2f)
                repeat(if (shot < 6) 6 else 18) { world.plays() }
            }
            bench.close()
        }
    }

    /** The wall as it comes and goes, every eighth of a second. */
    @Test
    fun rising() {
        wants("rising")
        for ((count, isDark) in listOf(3 to false, 40 to true, 300 to false)) {
            val bench = FloorBench(count, isDark)
            val world = ready(bench, tall)
            world.playHockey()
            for (shot in 0 until 9) {
                bench.shoot(world, "rising-$count-${light(isDark)}-$shot", scale = 2f)
                world.run(0.125f)
            }
            world.leaveHockey()
            for (shot in 0 until 9) {
                bench.shoot(world, "leaving-$count-${light(isDark)}-$shot", scale = 2f)
                world.run(0.125f)
            }
            bench.close()
        }
    }

    /** The mallets by the table as somebody finds them, and with the glass away from it. */
    @Test
    fun mallets() {
        wants("mallets")
        for (phone in listOf(tall, small)) for (count in listOf(3, 40, 300)) for (isDark in listOf(false, true)) {
            val bench = FloorBench(count, isDark)
            val world = ready(bench, phone)
            world.openHockey(isOn = true, isOut = true)
            world.run(3f)
            bench.shoot(world, "mallets-${phone.name}-$count-${light(isDark)}")
            world.send(minOf(count - 1, 4))
            world.run(4f)
            bench.shoot(world, "mallets-away-${phone.name}-$count-${light(isDark)}")
            bench.close()
        }
    }

    private fun FloorWorld.flick(way: V2, speed: Float) {
        press()
        val from = crystal.at
        for (i in 1..14) {
            drag(from + way * (speed * i / 120 / camera.scale))
            step(1f / 120)
        }
        letGo(way * speed)
    }

    /** The animal coming with them, from the moment the glass is flicked. */
    @Test
    fun coming() {
        wants("coming")
        for ((count, isDark) in listOf(3 to false, 40 to false, 300 to true)) {
            val bench = FloorBench(count, isDark)
            val world = ready(bench, tall)
            world.openHockey(isOn = true, isOut = false)
            world.flick(V2(0.486f, 0.874f), 900f)
            var most = 1200
            while (world.mallets == null && most-- > 0) world.step(1f / 120)
            for (shot in 0 until 12) {
                bench.shoot(world, "coming-$count-%02d".format(shot), scale = 2f)
                world.run(0.21f)
            }
            bench.close()
        }
    }

    /** The wall showing itself, and then the mallet taken. */
    @Test
    fun wall() {
        wants("wall")
        for ((count, isDark) in listOf(3 to true, 40 to false, 300 to false)) {
            val bench = FloorBench(count, isDark)
            val world = ready(bench, tall)
            world.openHockey(isOn = true, isOut = false)
            var turn = 0.5f
            var shot = 0
            val heights = FloatArray(HockeyFence.CELLS)
            val gaps = FloatArray(HockeyFence.CELLS)
            var before = 0
            while (heights.any { it < 0.6f } && turn < 90) {
                world.flick(V2(cos(turn), sin(turn)), 1500f)
                repeat(12) {
                    world.run(0.08f)
                    val now = if (world.wallHeights(heights, gaps)) heights.count { it > 0.6f } else 0
                    if (now > before && shot < 9) bench.shoot(world, "wall-$count-%02d".format(shot++), scale = 2f)
                    before = now
                }
                turn += 2.2f
            }
            world.run(2.5f)
            bench.shoot(world, "wall-$count-whole")
            world.takeMallet(finger = null)
            for (k in 0 until 8) {
                bench.shoot(world, "wall-$count-taken-$k", scale = 2f)
                world.run(0.14f)
            }
            bench.close()
        }
    }

    /** The mallet by the table taken by a finger that goes on. */
    @Test
    fun taken() {
        wants("taken")
        val bench = FloorBench(40, isDark = false)
        val world = ready(bench, tall)
        world.openHockey(isOn = true, isOut = true)
        world.run(3f)
        val from = world.malletPose(HockeySide.NEAR)!!.let { world.camera.see(it.at, world.frame).at }
        world.takeMallet(finger = from)
        for (shot in 0 until 9) {
            bench.shoot(world, "taken-$shot", scale = 2f)
            for (i in 0 until 15) {
                world.pointHockey(from + (V2(220f, 700f) - from) * minOf(1f, (shot * 15 + i) / 90f))
                world.step(1f / 120)
            }
        }
        world.leaveHockey()
        for (shot in 0 until 9) {
            bench.shoot(world, "put-back-$shot", scale = 2f)
            world.run(0.16f)
        }
        bench.close()
    }

    /** With less motion: the floor whole, nothing, and the rink whole. */
    @Test
    fun calm() {
        wants("calm")
        val bench = FloorBench(40, isDark = false)
        val world = ready(bench, tall)
        world.isCalm = true
        world.playHockey()
        for (shot in 0 until 8) {
            bench.shoot(world, "calm-$shot", scale = 2f)
            world.run(0.08f)
        }
        bench.close()
    }

    /** How long the main thread has a frame for while it is played, beside the floor's own with the glass slid, and what that
     *  makes to be cleared away. In the log, as "hockey". */
    @Test
    fun times() {
        wants("times")
        for (count in listOf(3, 40, 300)) {
            val bench = FloorBench(count, isDark = true)
            val world = ready(bench, tall)
            val numbers = FloorNumbers()
            fun time(name: String, each: (Int) -> Unit) {
                fun frame(k: Int) {
                    each(k)
                    numbers.fill(world, bench.look, bench.laid.puzzles, FloorFixture.chairs, emptyMap())
                }
                repeat(2400) { frame(it) }
                fun made() = Debug.getRuntimeStat("art.gc.bytes-allocated").toLong()
                val before = made()
                val took = LongArray(2400)
                for (k in took.indices) {
                    val began = System.nanoTime()
                    frame(k)
                    took[k] = System.nanoTime() - began
                }
                val bytes = (made() - before) / took.size
                took.sort()
                Log.i("hockey", "%3d %-7s %.2f ms, worst of a hundred %.2f, %d bytes".format(count, name, took[1200] / 1e6, took[2376] / 1e6, bytes))
            }
            world.press()
            time("slid") {
                world.drag(V2(sin(it / 20f), cos(it / 20f)) * 1.2f)
                world.step(1f / 120)
            }
            world.letGo(V2(0f, 0f))
            world.playHockey()
            world.run(1.3f)
            world.holdHockey(true)
            time("played") { world.plays() }
            bench.close()
        }
    }
}
