package crossy.studio

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Every rule of a document, asked of the program an app ships with (packages/studio-desk/src/host/rulesProgram.ts). */
object StudioRules {
    private val engine by lazy { NodeEngine().apply { evaluate("var rules = Studio.rules()") } }

    /** A rule's answer. One that throws fails with what it said. */
    @Synchronized
    fun ask(rule: String, vararg about: Pair<String, JsonElement?>): JsonElement {
        val question = JsonObject(mapOf("ask" to JsonPrimitive(rule)) + about.mapNotNull { (key, value) -> value?.let { key to it } })
        return Json.parseToJsonElement(engine.evaluate("rules.ask(${JsonPrimitive(question.toString())})"))
    }

    /** The document after a maker's commands, one after another. */
    fun after(document: JsonElement, commands: JsonElement): JsonElement =
        ask("apply", "document" to document, "commands" to commands)
}
