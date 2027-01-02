package crossy.studio.account

import crossy.studio.StudioDocument
import crossy.studio.StudioRules
import crossy.studio.draw
import crossy.studio.drawing
import crossy.studio.merge
import crossy.studio.opened
import crossy.studio.readJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

/** A document from drawn rows: "." empty, "#" black, a letter filled. */
fun drawn(vararg rows: String, title: String = ""): StudioDocument = opened(
    draw(
        buildJsonObject {
            put("grid", JsonArray(rows.map(::JsonPrimitive)))
            put("meta", JsonObject(mapOf("title" to JsonPrimitive(title))))
        },
    ),
)

/** The grid as drawn rows. A rebus shows its first letter. */
val StudioDocument.drawing: List<String> get() = drawing(json)
val StudioDocument.row: String get() = drawing[0]

/** The document after a maker's commands (packages/studio/src/commands.ts). */
fun StudioDocument.after(vararg commands: String): StudioDocument =
    opened(StudioRules.after(json, readJson(commands.joinToString(",", "[", "]"))!!))

fun fill(vararg letters: Pair<Int, String>): String {
    val values = letters.joinToString(",") { "\"${it.second}\"" }
    return """{"type":"fill","squares":[${letters.joinToString(",") { "${it.first}" }}],"values":[$values]}"""
}
fun letter(square: Int, value: String): String = fill(square to value)
fun title(title: String): String = """{"type":"setMeta","meta":{"title":"$title"}}"""
fun notes(text: String): String = """{"type":"setNotes","notes":"$text"}"""

/** A merge that merges nothing, and the Studio's own. */
val ALWAYS_CLASH: Merge = { _, _, _ -> null }
val REAL_MERGE: Merge = ::merge
