package crossy.ui.floor

import android.graphics.Bitmap
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.hand
import crossy.floor.pressHand
import crossy.floor.raiseTable
import crossy.floor.setSound
import crossy.floor.stand
import crossy.floor.takeUp
import crossy.floor.turnBack
import crossy.floor.turnHand
import crossy.floor.turnOver
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Pictures of the floor to look at, drawn on the emulator. Only when asked, with what they are called by:
 *  adb shell am instrument -w -e class crossy.ui.floor.FloorStills -e stills count crossy.ui.test/androidx.test.runner.AndroidJUnitRunner
 *  They go to the test app's own folder on the phone. */
class FloorStills {
    private class Still(val name: String, val count: Int, val isDark: Boolean, val pose: FloorWorld.() -> Unit)

    private val only: String? = InstrumentationRegistry.getArguments().getString("stills")
    private val folder = File(FloorBench.context.getExternalFilesDir(null), "stills").apply { mkdirs() }

    private fun both(name: String, count: Int, pose: FloorWorld.() -> Unit) =
        listOf(false, true).map { Still("$name-${if (it) "night" else "day"}", count, it, pose) }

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
    private val table = listOf(
        Still("table-200-night", 200, true) {}, Still("table-200-day", 200, false) {},
        Still("table-up-night", 50, true) { raiseTable(true); setSound(true); run(2f) }, Still("table-up-day", 200, false) { raiseTable(true); run(2f) },
        Still("table-back-day", 50, false) { stand(FloorFixture.laid(50).standing(shown = 17)); turnBack(17); run(6f) },
    )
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
        for (still in counts + held + table + sun + playing) {
            if (only !in still.name && only != "all") continue
            val bench = FloorBench(still.count, still.isDark)
            bench.press(FloorPressed("November 30, 2026", listOf("You", "Ivo", "Sena Aydın", "Tomas"), "189 squares"))
            write(bench.draw(bench.world(still.pose)), still.name)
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

    private fun write(picture: Bitmap, name: String) = File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
}
