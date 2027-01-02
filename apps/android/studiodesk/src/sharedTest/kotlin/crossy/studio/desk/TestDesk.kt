package crossy.studio.desk

import crossy.studio.StudioDocument
import crossy.studio.draw
import crossy.studio.drawing
import crossy.studio.opened
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonPrimitive
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration.Companion.seconds

/** A host that a test can watch, and whose process it can end at a script it names. */
class WatchedHost(private val host: ScriptHost) : ScriptHost {
    var trouble: EngineTrouble? = null

    /** Every process there has been. */
    val processes = mutableListOf<Process>()

    /** Runs before each script, with its text. */
    var before: (String) -> Unit = {}

    /** How many scripts have been run, and how many of them are not answered yet. */
    var scripts = 0
        private set
    val running = AtomicInteger()

    override suspend fun start(): ScriptProcess {
        trouble?.let { throw NoEngine(it) }
        check(processes.all { it.hasEnded }) { "there is one process at a time" }
        return Process(host.start()).also { processes += it }
    }

    inner class Process(private val process: ScriptProcess) : ScriptProcess {
        /** How many engines are in it. */
        var size = 0
            private set
        var hasEnded = false
            private set

        override fun engine(): ScriptEngine {
            size += 1
            val engine = process.engine()
            return object : ScriptEngine by engine {
                override fun run(script: String): Deferred<String> {
                    scripts += 1
                    running.incrementAndGet()
                    before(script)
                    return engine.run(script).also { it.invokeOnCompletion { running.decrementAndGet() } }
                }
            }
        }

        override fun end() {
            hasEnded = true
            process.end()
        }
    }
}

/** A desk, its listener, and time that stands still between presses. */
class TestDesk(host: ScriptHost, files: StudioFiles, scope: CoroutineScope, restAfter: Long) : DeskListener {
    val host = WatchedHost(host)
    val kept = mutableMapOf<String, String>()
    private var now = 1_798_632_000_000
    val changes = mutableListOf<StudioDocument>()
    val shown = mutableListOf<String>()
    val faults = mutableListOf<String>()

    /** How many times faster the desk waits, and how many things it waits for. */
    var hurry = 1L
    var waits = 0
        private set
    private suspend fun waitFor(ms: Long) {
        waits += 1
        try {
            delay(ms / hurry)
        } finally {
            waits -= 1
        }
    }
    val desk = StudioDesk(
        this.host, files, DeskOutside({ now }, newSeed = { 1 }, ids = { "id" }, { kept }, kept::set, ::waitFor), scope, this,
        Dispatchers.Default, restAfter,
    )
    val state: DeskState get() = desk.state.value
    val document: StudioDocument get() = changes.last()

    /** How long the phone takes to write a document down. */
    var write: suspend () -> Unit = {}

    override suspend fun changed(document: StudioDocument) {
        changes += document
        write()
    }

    override fun show(panel: String, isField: Boolean) {
        shown += "$panel $isField"
    }

    override fun fault(text: String) {
        faults += text
    }

    suspend fun until(what: String, holds: (DeskState) -> Boolean): DeskState = try {
        withTimeout(20.seconds) { desk.state.first(holds) }
    } catch (e: TimeoutCancellationException) {
        throw AssertionError("never: $what. The search: ${state.autofill?.run}, lost ${state.hasLostSearch}", e)
    }

    suspend fun untilWordsAreRead() =
        until("the words are read") { it.autofill?.words?.status == DeskAutofill.Words.Status.READY }

    /** Two presses are too far apart to be one step. */
    suspend fun press(press: DeskPress): DeskPressed {
        now += 2_000
        return desk.pressed(press)
    }

    suspend fun type(letters: String) = letters.forEach { press(DeskPress.key("$it")) }
    suspend fun open(vararg rows: String, more: String = "", at: PuzzleToOpen.At? = null, draws: Boolean = false): OpenedPuzzle {
        val grid = rows.joinToString(",") { "\"$it\"" }
        return open(opened(draw("""{"grid":[$grid]$more}""")), at, draws)
    }

    suspend fun open(document: StudioDocument, at: PuzzleToOpen.At? = null, draws: Boolean = false): OpenedPuzzle {
        changes += document
        return desk.open(PuzzleToOpen("p", document.json, at = at, draws = draws))
    }
}

val StudioDocument.grid: List<String> get() = drawing(json)

/** A word list of these words, with their scores. */
fun wordsOf(vararg words: Pair<String, Int>): WordList {
    val json = words.joinToString(",", "{", "}") { (word, score) -> "\"$word\":$score" }
    return WordList { it.run("filler.loadWords(${JsonPrimitive(json)})") }
}

/** One thread for everything, as the app has. Nothing of a test outlives it. */
fun onDesk(host: ScriptHost, files: StudioFiles, restAfter: Long = 30_000, test: suspend TestDesk.() -> Unit): Unit = runBlocking {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
    try {
        withContext(scope.coroutineContext) {
            val it = TestDesk(host, files, scope, restAfter)
            try {
                withTimeout(120.seconds) { it.test() }
                check(it.faults.isEmpty()) { "the program failed: ${it.faults}" }
            } finally {
                it.desk.close()
                it.host.processes.forEach { process -> process.end() }
            }
        }
    } finally {
        scope.cancel()
    }
}
