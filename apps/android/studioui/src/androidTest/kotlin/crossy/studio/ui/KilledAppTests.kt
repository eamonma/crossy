package crossy.studio.ui

import android.content.Intent
import android.os.Process
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import crossy.studio.ui.MakerService.Companion.SIDE
import crossy.studio.ui.MakerService.Companion.letterAt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import kotlin.random.Random
import kotlin.time.Duration.Companion.seconds

/**
 * The app itself is killed as somebody types, as the system or a crash does it, with no warning. CI runs none of this:
 *   ./gradlew :studioui:connectedDebugAndroidTest
 */
@RunWith(AndroidJUnit4::class)
class KilledAppTests {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    private class Answered(lines: List<String>) {
        val pid: Int
        val id: String

        init {
            val (pid, id) = lines.first().split(' ')
            this.pid = pid.toInt()
            this.id = id
        }

        /** The last line may be half written. */
        val letters = lines.drop(1).filter { it.count(' '::equals) == 3 && it.endsWith(" ms") }.map { it.split(' ') }
    }

    private fun read(folder: File): Answered? =
        File(folder, "answered").takeIf { it.exists() }?.readText()?.split('\n')?.dropLast(1)?.takeIf { it.isNotEmpty() }?.let(::Answered)

    @Test
    fun everyLetterThatWasAnsweredIsThere_andNoneButTheOneBeingWrittenIsLost() = killedAsTheyType(hasAccount = false)

    /** Most of the times it is killed a save is on its way, and nobody knows whether that landed. */
    @Test
    fun withAnAccount_everyLetterThatWasAnsweredIsOnThePhoneAndThenInTheAccount_INVS6() = killedAsTheyType(hasAccount = true)

    private fun killedAsTheyType(hasAccount: Boolean): Unit = runBlocking {
        val chance = Random(7)
        val drawn = mutableListOf<Double>()
        val kept = mutableListOf<Double>()
        repeat(TIMES) { time ->
            val folder = File(context.cacheDir, "killed-$time").apply { deleteRecursively(); mkdirs() }
            context.startService(Intent(context, MakerService::class.java).putExtra("folder", folder.path).putExtra("account", hasAccount))
            val least = chance.nextInt(1, 120)
            withTimeout(60.seconds) { while ((read(folder)?.letters?.size ?: 0) < least) delay(5) }
            // At some moment of a letter, and never at the end of one.
            delay(chance.nextLong(0, 25))
            Process.killProcess(read(folder)!!.pid)
            withTimeout(10.seconds) { while (File("/proc/${read(folder)!!.pid}").exists()) delay(5) }

            val answered = read(folder)!!
            val last = answered.letters.last()[0].toInt()
            val grid = withTimeout(60.seconds) {
                withContext(Dispatchers.Main) {
                    val server = if (hasAccount) ServerInAFile(File(folder, "server")) else null
                    val phone = StudioOnPhone(context, File(folder, "puzzles"), server)
                    val puzzle = (phone.home.open(answered.id) as OpenedStudio.Open).puzzle
                    val letters = puzzle.state.value.puzzle!!.letters
                    while (server != null && server.puzzles[answered.id]?.document?.squares?.map { it.fill.orEmpty() } != letters) {
                        phone.home.isOnline()
                        delay(20)
                    }
                    assertEquals("nothing came back from the account in place of it", letters, puzzle.state.value.puzzle!!.letters)
                    // Android has one sandbox for the app, and the next round needs it.
                    phone.door.leave()
                    while (phone.door.home != null) delay(5)
                    letters
                }
            }
            // The one after the last that was answered may have got to the disk or not. No other may be missing.
            val next = last + 1
            for (square in 0 until SIDE * SIDE) {
                if (square == next % (SIDE * SIDE)) continue
                val i = last - Math.floorMod(last - square, SIDE * SIDE)
                val expected = if (i < 0) "" else letterAt(i)
                assertTrue("time $time: square $square is '${grid[square]}' and not '$expected', after $last letters", grid[square] == expected)
            }
            drawn += answered.letters.map { it[1].toDouble() }
            kept += answered.letters.map { it[2].toDouble() }
            folder.deleteRecursively()
        }
        fun say(what: String, times: List<Double>) = times.sorted().let { Log.i("StudioSizes", "$what: ${it[it.size / 2]} ms, ${it[it.size * 95 / 100]} at most of 19 in 20, ${it.last()} at most, of ${it.size}") }
        say("from a press to the screen${if (hasAccount) ", with an account" else ""}", drawn)
        say("from the screen to the disk", kept)
    }

    private companion object {
        const val TIMES = 12
    }
}
