package crossy.studio.ui

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.NodeProcess
import crossy.studio.account.KeptWords
import crossy.studio.account.MakerPuzzles
import crossy.studio.account.PuzzleDatabase
import crossy.studio.account.ShownPuzzle
import crossy.studio.account.StudioSession
import crossy.studio.account.StudioTime
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.NodeHost
import crossy.studio.desk.ScriptEngine
import crossy.studio.desk.ScriptHost
import crossy.studio.desk.StudioFiles
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.util.UUID
import kotlin.time.Duration.Companion.seconds

private class MemoryWords : KeptWords {
    private val words = mutableMapOf<String, String>()
    override fun read(): Map<String, String> = words.toMap()
    override fun keep(name: String, word: String?) {
        if (word == null) words.remove(name) else words[name] = word
    }
}

/** A phone with the Studio on it and nobody signed in, over the real storage and the real program. */
class TestHome(private val folder: File, private val scope: CoroutineScope, host: ScriptHost, private val list: List<String>) {
    private val words = MemoryWords()
    var host: ScriptHost = host
    val faults = mutableListOf<String>()

    private fun database() = PuzzleDatabase(folder, BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() }

    /** As the app starts, over what the phone has. */
    fun start(): StudioHome {
        val time = StudioTime(scope, System::currentTimeMillis)
        val session = StudioSession(account = { null }, profile = { null }, words, time)
        val puzzles = MakerPuzzles(database(), Dispatchers.IO.limitedParallelism(1), session, { error("nobody is signed in") }, time)
        return StudioHome(StudioPorts(scope, puzzles, session, { host.start() }, StudioFiles({ NodeProcess.PROGRAM }, ::putWords), words, { TYPING }, { faults += it }))
    }

    /** Each with the same score. With none, the words are never read. */
    private fun putWords(engine: ScriptEngine) = if (list.isEmpty()) null else {
        val scores = list.joinToString(",", "{", "}") { "\"$it\":60" }
        engine.run("filler.loadWords(${JsonPrimitive(scores)})")
    }

    companion object {
        val TYPING = DeskTyping(
            skipFilledInWord = true, endOfWord = DeskTyping.EndOfWord.FIRST_BLANK, backspaceIntoPreviousWord = true,
            space = DeskTyping.Space.CLEAR_AND_ADVANCE, skipFinishedClues = false,
        )
        val MINI = DeskNewPuzzle(rows = 5, cols = 5, preset = "mini", symmetry = "none", themeEntries = emptyList())
    }
}

suspend fun StudioHome.openNow(id: String): StudioPuzzle = (open(id) as OpenedStudio.Open).puzzle

suspend fun StudioHome.until(what: String, holds: (StudioListing) -> Boolean): StudioListing = never(what) { listing.first(holds) }

suspend fun StudioPuzzle.until(what: String, holds: (DeskState) -> Boolean): DeskState = never(what) { state.first(holds) }

private suspend fun <T> never(what: String, wait: suspend () -> T): T = try {
    withTimeout(20.seconds) { wait() }
} catch (e: TimeoutCancellationException) {
    throw AssertionError("never: $what", e)
}

val DeskState.row: String get() = puzzle!!.letters.take(puzzle!!.cols).joinToString("") { it.ifEmpty { "." } }

/** Letters, and the last of them is answered. */
suspend fun StudioPuzzle.type(letters: String) {
    letters.dropLast(1).forEach { press(DeskPress.key("$it")) }
    pressed(DeskPress.key("${letters.last()}"))
}

val ShownPuzzle.isEmpty: Boolean get() = summary.filled.isEmpty()

fun onHome(folder: File, host: ScriptHost = NodeHost(), words: List<String> = emptyList(), test: suspend TestHome.() -> Unit): Unit = runBlocking {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
    try {
        withContext(scope.coroutineContext) {
            val home = TestHome(folder, scope, host, words)
            withTimeout(60.seconds) { home.test() }
            check(home.faults.isEmpty()) { "the program failed: ${home.faults}" }
        }
    } finally {
        scope.cancel()
    }
}
