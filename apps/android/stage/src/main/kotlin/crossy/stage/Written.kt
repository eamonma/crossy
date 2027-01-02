// A show as JSON again: for how large it is, which is counted, and for what is read again to be the same.

package crossy.stage

import crossy.boards.written
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

internal fun StageShow.toJson(): JsonObject = said(
    "props" to JsonArray(props.map { it.toJson() }), "events" to JsonArray(events.map { it.toJson() }), "home" to home.toJson(),
    "still" to still.toJson(),
)

private fun StageProp.toJson(): JsonObject = said(
    "id" to JsonPrimitive(id), "at" to at.toJson(),
    "shapes" to JsonArray(shapes.map { said("path" to JsonPrimitive(it.path.toString()), "color" to JsonPrimitive(it.color), "line" to it.line?.toJson()) }),
)

private fun StageEvent.toJson(): JsonObject = said(
    "at" to at.toJson(), "for" to takes.toJson(), "who" to who.takeIf { it.isNotEmpty() }?.let { JsonArray(it.map(::JsonPrimitive)) },
    "to" to to?.toJson(), "row" to row?.toJson(), "by" to by?.toJson(), "hop" to hop?.toJson(), "turn" to turn?.toJson(),
    "swing" to swing?.toJson(), "pivot" to pivot?.toJson(), "size" to size?.toJson(), "see" to see?.toJson(), "shake" to shake?.toJson(),
    "glow" to glow?.toJson(), "color" to color?.let(::JsonPrimitive), "eyes" to eyes?.toJson(), "look" to look?.toJson(),
    "paper" to paper?.toJson(), "each" to each?.toJson(), "ease" to ease?.let { JsonPrimitive(it.word) }, "dark" to dark?.toJson(),
    "torch" to torch?.let { JsonArray(listOf(it.at.x.toJson(), it.at.y.toJson(), it.wide.toJson())) },
    "sound" to sound?.let { JsonPrimitive(it.word) }, "note" to note?.let(::JsonPrimitive),
)

private fun StageTarget.toJson(): JsonElement = when (this) {
    is StageTarget.Place -> at.toJson()
    is StageTarget.Actor -> JsonPrimitive(name)
}

private fun StagePlace.toJson(): JsonArray = JsonArray(listOf(x.toJson(), y.toJson()))

private fun Double.toJson(): JsonPrimitive = JsonPrimitive(written(this))

/** An object of whatever was said. */
private fun said(vararg fields: Pair<String, JsonElement?>): JsonObject =
    JsonObject(buildMap { for ((key, value) in fields) if (value != null) put(key, value) })
