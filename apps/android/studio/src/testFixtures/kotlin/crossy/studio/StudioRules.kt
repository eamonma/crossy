package crossy.studio

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Every rule of a document, asked of the program an app ships with (packages/studio-desk/src/host/rulesProgram.ts). */
object StudioRules {
    private val node by lazy {
        NodeProcess().apply {
            run(0, NodeProcess.PROGRAM)
            run(0, "var rules = Studio.rules()")
        }
    }

    /** A rule's answer. One that throws fails with what it said. */
    fun ask(rule: String, vararg about: Pair<String, JsonElement?>): JsonElement {
        val question = JsonObject(mapOf("ask" to JsonPrimitive(rule)) + about.mapNotNull { (key, value) -> value?.let { key to it } })
        return Json.parseToJsonElement(node.run(0, "rules.ask(${JsonPrimitive(question.toString())})").join())
    }

    /** The document after a maker's commands, one after another. */
    fun after(document: JsonElement, commands: JsonElement): JsonElement =
        ask("apply", "document" to document, "commands" to commands)
}
