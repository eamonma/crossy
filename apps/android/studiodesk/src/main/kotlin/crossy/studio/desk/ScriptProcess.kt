// What the Studio's program needs of a JavaScript engine, whichever it is: Android's sandbox in the app (SandboxHost), and
// node in the tests.
package crossy.studio.desk

import kotlinx.coroutines.Deferred

/** Starts a process to run JavaScript in. There is one at a time: the next waits for the one before to end. */
fun interface ScriptHost {
    /** Throws `NoEngine`. */
    suspend fun start(): ScriptProcess
}

/** Everything in it ends together, by `end` or by itself. */
interface ScriptProcess {
    /** A new engine, with nothing in it. It runs beside the others, and ends only with the process. */
    fun engine(): ScriptEngine

    /** At once, whatever is running. It can be asked again. */
    fun end()
}

interface ScriptEngine {
    /**
     * Runs a script after those before it, and what was promised in them, have run. The answer is its text, and fails with
     * `ProcessEnded` or `ScriptFailed`. This itself never throws.
     */
    fun run(script: String): Deferred<String>

    /** Bytes for a script, which awaits `android.consumeNamedDataAsArrayBuffer(name)`. A name is good for one time. */
    fun give(name: String, bytes: ByteArray)
}

/** Why no process could be started. */
class NoEngine(val why: EngineTrouble) : Exception(why.name)

enum class EngineTrouble {
    /** Android System WebView is missing, or older than what the program needs. An update mends it. */
    OLD_WEBVIEW,

    /** It did not start, or it ended again and again. It may work the next time. */
    BROKEN,
}

/** The process has gone, and what was in it. The system may end it when it needs the memory. */
class ProcessEnded : Exception("the process has ended")

/** The script threw, which is a fault of ours. The text can hold what is in the puzzle, so it is never logged. */
class ScriptFailed(val text: String) : Exception("a script failed")
