// What was worked out, written as a case of vectors/boards has it.
package crossy.boards

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private fun numbers(vararg all: Double): JsonElement = JsonArray(all.map(::JsonPrimitive))
private fun whole(all: List<Int>): JsonElement = JsonArray(all.map(::JsonPrimitive))
private fun hex(color: Int): String = "#" + color.toString(16).padStart(6, '0')
private fun hex(colors: List<Int>): JsonElement = JsonArray(colors.map { JsonPrimitive(hex(it)) })

private fun fields(thing: ThingAt): JsonObject = buildJsonObject {
    put("id", thing.id)
    put("shown", thing.shown)
    put("way", thing.way.wire)
    put("state", thing.state)
    put("strength", thing.strength)
    thing.colors?.let { colors ->
        put("colors", buildJsonObject {
            put("day", hex(colors.day))
            put("night", hex(colors.night))
        })
    }
    put("frame", buildJsonObject {
        put("x", thing.frame.x)
        put("y", thing.frame.y)
        put("w", thing.frame.w)
        put("h", thing.frame.h)
    })
}

fun BoardMoment.asCase(): JsonElement = buildJsonObject {
    fun squares(all: List<SquareAt>) = JsonArray(all.map { numbers(it.cell.toDouble(), it.p) })
    put("k", k)
    put("things", JsonArray(things.map(::fields)))
    put("dark", dark)
    put("gone", squares(gone))
    put("lit", squares(lit))
}

fun BoardOn.asCase(): JsonElement = buildJsonObject {
    val said = things.zip(alts) { thing, alt -> JsonObject(fields(thing) + ("alt" to (alt?.let(::JsonPrimitive) ?: JsonNull))) }
    put("things", JsonArray(said))
    put("dark", dark)
    put("gone", whole(gone))
    put("lit", whole(lit))
    line?.let { put("line", it) }
}

fun Shape.asCase(): JsonElement = buildJsonObject {
    fun list(m: Matrix) = numbers(m.a, m.b, m.c, m.d, m.e, m.f)
    when (val body = body) {
        is Shape.Body.Fill -> put("path", body.path)
        is Shape.Body.Line -> {
            put("path", body.path)
            put("line", body.width)
            if (body.isCut) put("cut", true)
        }
        is Shape.Body.Glow -> put("glow", body.far)
    }
    put("m", list(m))
    put("color", hex(color))
    put("see", see)
    put("inside", JsonArray(inside.map { cut ->
        buildJsonObject {
            put("path", cut.path)
            put("m", list(cut.m))
        }
    }))
}
