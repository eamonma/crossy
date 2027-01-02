package crossy.studio.ui

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.NodeProcess
import crossy.studio.account.KeptWords
import crossy.studio.account.MemoryAccount
import crossy.studio.account.MemoryPublishing
import crossy.studio.account.NoAnswer
import crossy.studio.account.PuzzleDatabase
import crossy.studio.account.ShownPuzzle
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.NodeHost
import crossy.studio.desk.ScriptEngine
import crossy.studio.desk.ScriptHost
import crossy.studio.desk.StudioFiles
import kotlinx.coroutines.CompletableDeferred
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

/** A phone with the Studio on it, over the real storage and the real program. Nobody is signed in until a test says so. */
class TestHome(private val folder: File, private val scope: CoroutineScope, host: ScriptHost, private val list: List<String>) {
    private val words = MemoryWords()
    var host: ScriptHost = host
    val faults = mutableListOf<String>()

    /** The accounts it reaches. Two phones can share them. */
    var server = MemoryAccount(System::currentTimeMillis)
    var online = MemoryPublishing(server)
    var signedIn: String? = null

    /** What the account answers to everything, when that is nothing. */
    @Volatile
    var unanswered: NoAnswer? = null

    /** While this stands, calls wait for the end of it. */
    @Volatile
    var held: CompletableDeferred<Unit>? = null
    var door = door()
        private set

    private fun door() = StudioDoor(
        StudioPorts(
            scope, { server.port(it, ::carry) }, { online.port(it, ::carry) },
            { PuzzleDatabase(folder, BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() } },
            { host.start() }, StudioFiles({ NodeProcess.PROGRAM }, ::putWords), words, { TYPING }, { faults += it },
        ),
        { signedIn },
    )

    private suspend fun carry(deliver: () -> Unit): NoAnswer? {
        held?.await()
        unanswered?.let { return it }
        deliver()
        return null
    }

    fun signIn(account: String, vararg features: String = arrayOf("studio"), isGuest: Boolean = false) {
        signedIn = account
        door.account(account, features.toList(), isGuest)
    }

    fun signOut() {
        signedIn = null
        door.forget()
    }

    /** The app starts again, over what the phone has. */
    fun restart() {
        door = door()
        signedIn?.let(door::expect)
    }

    /** And somebody goes to the Studio. */
    fun start(): StudioHome {
        restart()
        return door.enter()
    }

    /** Another phone. */
    suspend fun beside(folder: File, test: suspend TestHome.() -> Unit) = TestHome(folder, scope, NodeHost(), list).test()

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
