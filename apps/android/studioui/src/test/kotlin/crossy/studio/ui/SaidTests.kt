package crossy.studio.ui

import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import crossy.studio.desk.EngineTrouble
import crossy.studio.desk.NoEngine
import crossy.studio.desk.NodeHost
import crossy.studio.desk.ScriptHost
import crossy.studio.desk.ScriptProcess
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File

/** What the system does to the Studio is said, and what was typed is still there. */
class SaidTests {
    @TempDir
    lateinit var folder: File

    @Test
    fun aSandboxThatDoesNotComeBackIsSaid_andTheNextTryGoesOn() {
        val node = NodeHost()
        var process: ScriptProcess? = null
        onHome(folder, ScriptHost { node.start().also { process = it } }) {
            val home = start()
            val puzzle = home.openNow(home.create(TestHome.MINI))
            puzzle.go(DeskStep.FILL)
            puzzle.type("TR")
            process!!.end()
            host = ScriptHost { throw NoEngine(EngineTrouble.BROKEN) }
            puzzle.press(DeskPress.key("A"))
            val stopped = puzzle.until("it is known") { it.trouble != null }
            assertEquals(SystemSays.NO_DESK, stopped.systemSays)
            assertEquals("TR...", stopped.row)

            host = node
            puzzle.startAgain()
            val again = puzzle.until("it is back") { it.trouble == null }
            assertNull(again.systemSays)
            puzzle.type("A")
            assertEquals("TRA..", puzzle.state.value.row)
        }
    }
}
