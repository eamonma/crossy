package crossy.studio.desk

import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import crossy.studio.casesIn
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.time.measureTime

/**
 * The desk in Android's own sandbox, on an emulator, where the sandbox's process can be killed. CI runs none of this:
 *   ./gradlew :studiodesk:connectedDebugAndroidTest
 * Times and sizes go to the log, as "StudioSizes".
 */
@RunWith(AndroidJUnit4::class)
class SandboxTests {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val files = StudioFiles.inAssets(context)

    /** tight15 of packages/fill's recorded grids, and a 21 that has an answer. */
    private val fifteen = arrayOf(
        "....#.....#....", "....#.....#....", "....#.....#....", ".........#.....", "####...##......", "......#....#...",
        "....##......###", "...............", "###......##....", "...#....#......", "......##...####", ".....#.........",
        "....#.....#....", "....#.....#....", "....#.....#....",
    )
    private val twentyOne = arrayOf(
        "....##........####...", ".....#.........#.....", ".....#.........#.....", "##.......###.........",
        "......####....#......", "......#......##......", "...###......##...#...", "##...#.....#......###",
        "##.....###.....##...#", ".......###....#......", "......##.....##......", "......#....###.......",
        "#...##.....###.....##", "###......#.....#...##", "...#...##......###...", "......##......#......",
        "......#....####......", ".........###.......##", ".....#.........#.....", ".....#.........#.....",
        "...####........##....",
    )

    private fun shell(command: String): String {
        val output = instrumentation.uiAutomation.executeShellCommand(command)
        return ParcelFileDescriptor.AutoCloseInputStream(output).use { it.reader().readText() }
    }
    private fun log(text: String) = Log.i("StudioSizes", text)

    private val isSandbox = Regex("js_sandbox")
    private val pid: String?
        get() = shell("ps -A -o PID,NAME").lines().firstOrNull(isSandbox::containsMatchIn)?.let { Regex("\\d+").find(it)?.value }
    private fun kill() {
        shell("su 0 kill -9 ${checkNotNull(pid) { "there is no sandbox to kill" }}")
    }

    /** How often the sandbox's process has crashed by itself. */
    private val crashes: Int get() = shell("logcat -d -b crash").lines().count { "Cmdline" in it && isSandbox.containsMatchIn(it) }

    @Before
    fun clear() {
        shell("logcat -b crash -c")
    }

    @Test
    fun everyScenarioOfTheDesk() {
        val assets = instrumentation.context.assets
        val scenarios = assets.list("")!!.filter { it.endsWith(".json") }
            .flatMap { file -> casesIn(assets.open(file).reader().readText()) }
        assertEquals(30, scenarios.size)
        for (scenario in scenarios) ScenarioPlayer(scenario).play(SandboxHost(context), files.program)
        assertEquals(0, crashes)
    }

    @Test
    fun aGridIsFilledFromTheWordListInTheApp() {
        for ((name, grid) in listOf("15" to fifteen, "21" to twentyOne)) onDesk(SandboxHost(context), files) {
            log("$name: opened in ${measureTime { open(*grid) }}, its words read in ${measureTime { untilWordsAreRead() }}")
            val time = measureTime {
                press(DeskPress.command("autofill.grid"))
                until("filled") { it.puzzle?.numbers?.run { openSquares == filledSquares } == true }
            }
            log("$name: filled in $time")
            val letters = List(60) { i -> measureTime { press(DeskPress.key("${'A' + i % 26}")) } }.sorted()
            log("$name: a letter takes ${letters[30]}, and ${letters[57]} at most of 19 in 20")
        }
        assertEquals(0, crashes)
    }

    /** Ending the sandbox is the one way out, and the system calls it no crash. Closing an engine in it was. */
    @Test
    fun visitsComeAndGo_aSearchGoingOn_andNothingCrashes() {
        repeat(40) { visit ->
            onDesk(SandboxHost(context), files) {
                open(*twentyOne)
                untilWordsAreRead()
                press(DeskPress.command("autofill.grid"))
                if (visit % 2 == 0) desk.rest() else delay(visit.toLong())
            }
        }
        assertEquals(0, crashes)
    }

    // MARK: the system kills it

    @Test
    fun killedInTheMiddleOfPresses_everyLetterIsThere() {
        for (wait in listOf(0L, 3, 9, 20, 40)) onDesk(SandboxHost(context), files) {
            open(".".repeat(40))
            press(DeskPress.key("A"))
            val letters = (1..39).map { 'A' + it % 26 }
            letters.forEach { desk.press(DeskPress.key("$it")) }
            delay(wait)
            kill()
            desk.settle()
            assertEquals("A" + letters.joinToString(""), document.grid.single())
            assertEquals(document.grid.single(), state.puzzle?.letters?.joinToString(""))
            log("killed $wait ms into 39 letters: ${host.processes.size} processes, every letter there")
        }
    }

    @Test
    fun killedInTheMiddleOfASearch_theGridIsAsItWas_andItFillsTheNextTime() = onDesk(SandboxHost(context), files) {
        open(*twentyOne)
        untilWordsAreRead()
        press(DeskPress.key("S"))
        press(DeskPress.command("autofill.grid"))
        until("it is at work") { it.autofill?.run?.run { status == DeskAutofill.Run.Status.WORKING && progress.filled > 0 } == true }
        kill()
        until("it is said") { it.hasLostSearch }
        assertEquals(1, document.grid.joinToString("").count { it.isLetter() })
        untilWordsAreRead()
        press(DeskPress.command("autofill.grid"))
        until("filled") { it.puzzle?.numbers?.run { openSquares == filledSquares } == true }
        assertEquals('S', document.grid.first().first())
    }

    /** As the undo steps are read, which is when the puzzle is saved with them. */
    @Test
    fun killedAsItsStepsAreRead_thePuzzleAndItsStepsAreThere() = onDesk(SandboxHost(context), files) {
        open(".....")
        type("CAT")
        var isKilled = false
        host.before = { script ->
            if ("\"history\"" in script && !isKilled) {
                isKilled = true
                kill()
            }
        }
        desk.settle()
        assertTrue(isKilled)
        assertEquals("CAT..", document.grid.single())
        assertTrue(desk.steps != null)
    }

    // MARK: memory

    /** The process has both engines, and what it takes comes back only when it ends. */
    @Test
    fun whatItTakesOfTheMemory_andThatItComesBack() = onDesk(SandboxHost(context), files, restAfter = 1_500) {
        fun size(): Int {
            val sizes = shell("dumpsys meminfo ${pid ?: return 0}")
            return Regex("TOTAL PSS:\\s+(\\d+)").find(sizes)!!.groupValues[1].toInt() / 1024
        }
        desk.fills = false
        open(*twentyOne)
        type("ABCDEFGH")
        log("the desk alone, with a 21: ${size()} MB")
        desk.fills = true
        untilWordsAreRead()
        log("and the word list: ${size()} MB")
        press(DeskPress.command("autofill.grid"))
        until("filled") { it.autofill?.run?.status == DeskAutofill.Run.Status.ENDED }
        val most = size()
        log("and after a search: $most MB")
        press(DeskPress.square(0))
        desk.fills = false
        while (!host.processes.last().hasEnded) delay(50)
        assertEquals(null, pid)
        log("nobody fills: 0 MB")
        val back = measureTime { press(DeskPress.key("Z")) }
        val least = size()
        log("a letter after that, in $back: $least MB")
        assertTrue("$least MB, and $most before", least < most)
        assertFalse(state.hasLostSearch)
    }
}
