package crossy.studio

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.io.IOException
import java.util.Base64
import java.util.concurrent.CompletableFuture
import java.util.concurrent.LinkedBlockingQueue
import kotlin.concurrent.thread

/** A script threw, and this is what. */
class NodeScriptFailed(val text: String) : Exception(text)

/** Node, with JavaScript engines in it by number, each with nothing in it at first. Closing it ends them all. */
class NodeProcess : AutoCloseable {
    private val process: Process
    private val asked = LinkedBlockingQueue<CompletableFuture<String>>()
    private var hasEnded = false

    init {
        val driver = File.createTempFile("engines", ".mjs")
        driver.deleteOnExit()
        driver.outputStream().use { out -> javaClass.getResourceAsStream("/engines.mjs")!!.use { it.copyTo(out) } }
        process = ProcessBuilder("node", driver.path).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        thread(isDaemon = true) {
            process.inputStream.bufferedReader().forEachLine { answer(Json.parseToJsonElement(it).jsonObject) }
            synchronized(this) {
                hasEnded = true
                asked.forEach { it.completeExceptionally(IOException("node has ended")) }
            }
        }
    }
    private val lines = process.outputStream.bufferedWriter()

    private fun answer(line: JsonObject) {
        val error = line["error"]?.jsonPrimitive?.content
        val asked = asked.remove()
        if (error == null) asked.complete(line.getValue("text").jsonPrimitive.content)
        else asked.completeExceptionally(NodeScriptFailed(error))
    }

    /** What a script comes to, as text. It fails with an `IOException` when node has ended. */
    @Synchronized
    fun run(engine: Int, script: String): CompletableFuture<String> {
        val answer = CompletableFuture<String>()
        asked += answer
        if (!send("engine" to JsonPrimitive(engine), "script" to JsonPrimitive(script))) {
            asked -= answer
            answer.completeExceptionally(IOException("node has ended"))
        }
        return answer
    }

    /** Bytes for `android.consumeNamedDataAsArrayBuffer(name)`. */
    @Synchronized
    fun give(engine: Int, name: String, bytes: ByteArray) {
        val text = Base64.getEncoder().encodeToString(bytes)
        send("engine" to JsonPrimitive(engine), "name" to JsonPrimitive(name), "bytes" to JsonPrimitive(text))
    }

    private fun send(vararg fields: Pair<String, JsonPrimitive>): Boolean = try {
        // Node's reader of lines ends one at these two as well, and JSON leaves them as they are.
        lines.write(JsonObject(mapOf(*fields)).toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
        lines.newLine()
        lines.flush()
        !hasEnded
    } catch (_: IOException) {
        false
    }

    /** At once, whatever it is doing. */
    override fun close() {
        process.destroyForcibly().waitFor()
    }

    companion object {
        /** The Studio's program, the file that ships. */
        val PROGRAM: String by lazy { File(System.getProperty("crossy.studio.program")).readText() }
    }
}
