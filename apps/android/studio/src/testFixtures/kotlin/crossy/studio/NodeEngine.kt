package crossy.studio

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/** The Studio's own program, the file that ships, run by node. Closing it ends the process. */
class NodeEngine : AutoCloseable {
    private val process: Process

    init {
        val driver = File.createTempFile("evaluate", ".mjs")
        driver.deleteOnExit()
        driver.outputStream().use { out -> javaClass.getResourceAsStream("/evaluate.mjs")!!.use { it.copyTo(out) } }
        process = ProcessBuilder("node", driver.path, System.getProperty("crossy.studio.program"))
            .redirectError(ProcessBuilder.Redirect.INHERIT)
            .start()
    }
    private val scripts = process.outputStream.bufferedWriter()
    private val answers = process.inputStream.bufferedReader()

    /** What a script comes to, as text. */
    fun evaluate(script: String): String {
        scripts.write(JsonPrimitive(script).toString())
        scripts.newLine()
        scripts.flush()
        val answer = Json.parseToJsonElement(answers.readLine() ?: error("node has ended")).jsonObject
        answer["error"]?.let { error(it.jsonPrimitive.content) }
        return answer.getValue("text").jsonPrimitive.content
    }

    override fun close() {
        scripts.close()
        process.destroy()
    }
}
