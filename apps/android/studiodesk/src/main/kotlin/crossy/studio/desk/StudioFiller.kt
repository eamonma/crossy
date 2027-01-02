package crossy.studio.desk

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlin.coroutines.CoroutineContext

/**
 * The filler, in an engine of its own beside the desk's. It holds the word list and searches in short turns, so a message is
 * heard between two of them. This carries the messages and reads none. The engine is made when the first message may go, and
 * ends with its process.
 */
internal class StudioFiller(
    private val process: ScriptProcess,
    private val files: StudioFiles,
    private val scope: CoroutineScope,
    private val background: CoroutineContext,
    /** What it says to the desk. */
    private val said: (String) -> Unit,
    /** The process has gone. */
    private val ended: () -> Unit,
) {
    private val waiting = mutableListOf<String>()
    private val messages = Channel<String>(Channel.UNLIMITED)
    private var isStarted = false

    /** False: what it is told waits, and there is no engine yet. */
    var mayStart = false
        set(value) {
            field = value
            goOn()
        }

    /** A word list or a search may be in its engine. */
    val holdsMemory: Boolean get() = isStarted

    fun tell(text: String) {
        waiting += text
        goOn()
    }

    private fun goOn() {
        if (!mayStart || waiting.isEmpty()) return
        waiting.forEach(messages::trySend)
        waiting.clear()
        if (isStarted) return
        isStarted = true
        scope.launch {
            try {
                run()
            } catch (_: ProcessEnded) {
                ended()
            }
        }
    }

    private suspend fun run() {
        val engine = process.engine()
        withContext(background) {
            engine.run(files.program())
            engine.run(HostScripts.FILLER)
        }
        // The first message asks for the word list, which then goes with it.
        hear(engine, messages.receive())
        withContext(background) { files.words.putIn(engine) }?.await()
        while (true) {
            if (!takeTurns(engine)) hear(engine, messages.receive())
        }
    }

    /** One turn, and then what has come meanwhile. False: there is nothing more to do. */
    private suspend fun takeTurns(engine: ScriptEngine): Boolean {
        val turn = Json.decodeFromString<Turn>(engine.run("filler.turn()").await())
        turn.said.forEach(said)
        var hasHeard = false
        while (true) {
            hear(engine, messages.tryReceive().getOrNull() ?: break)
            hasHeard = true
        }
        return turn.more || turn.said.isNotEmpty() || hasHeard
    }

    private fun hear(engine: ScriptEngine, text: String) {
        engine.run("filler.hear(${JsonPrimitive(text)})")
    }

    @Serializable
    private class Turn(val said: List<String>, val more: Boolean)
}
