// What was read, as JSON again: for how much of it there is, which is counted in bytes, and for whoever makes one.
package crossy.boards

import java.math.BigDecimal
import kotlin.math.abs
import kotlin.math.round
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** From here on a browser writes a whole number with an exponent. */
private const val WRITTEN_OUT = 1e21

/** As long as every other reader writes it, since a strip is measured by its JSON: no point where it is whole, and no
 *  exponent where a browser has none. */
internal fun written(value: Double): Number {
    val exact = BigDecimal(value.toString())
    return if (value == round(value) && abs(value) < WRITTEN_OUT) exact.toBigInteger() else exact.stripTrailingZeros()
}

/** How many bytes of UTF-8 it takes with no spaces. */
internal fun bytes(json: JsonElement): Int = json.toString().encodeToByteArray().size

private fun number(value: Double): JsonElement = JsonPrimitive(written(value))
private fun numbers(values: List<Double>): JsonElement = JsonArray(values.map(::number))
private fun whole(values: List<Int>): JsonElement = JsonArray(values.map(::JsonPrimitive))

/** An object of whatever was said. */
private fun said(vararg fields: Pair<String, JsonElement?>): JsonObject =
    JsonObject(fields.mapNotNull { (name, value) -> value?.let { name to it } }.toMap())

/** As the wire has a name. */
internal val Enum<*>.wire: String get() = name.lowercase()
private val Enum<*>.json: JsonElement get() = JsonPrimitive(wire)

private val Part.json get() = numbers(listOf(from, to))
private val Track.json
    get() = when (this) {
        is Track.One -> number(value)
        is Track.Through -> numbers(values)
    }
private val Mark.json: JsonElement
    get() = said(
        when (ink) {
            is Ink.Path -> "path" to JsonPrimitive(ink.path)
            is Ink.Glow -> "glow" to number(ink.far)
            is Ink.Group -> "marks" to JsonArray(ink.marks.map { it.json })
        },
        "color" to color?.json, "line" to line?.json, "cut" to JsonPrimitive(true).takeIf { isCut }, "see" to see?.json,
        "at" to at?.let { places -> JsonArray(places.map { numbers(it.said) }) }, "in" to inside?.let(::JsonPrimitive),
        "x" to x?.json, "y" to y?.json, "turn" to turn?.json, "size" to size?.json, "when" to moves?.json, "ease" to ease?.json,
    )
private val ArtFrame.json get() = said("x" to number(x), "y" to number(y), "w" to number(w), "h" to number(h))
private val BoardColors.json: JsonElement
    get() {
        fun light(colors: List<Int>) = JsonArray(colors.map { JsonPrimitive("#" + it.toString(16).padStart(6, '0')) })
        return said("day" to light(day), "night" to light(night))
    }

internal fun Drawing.toJson(): JsonElement = said(
    "box" to numbers(listOf(box.x, box.y, box.w, box.h)), "paths" to JsonArray(paths.map { JsonPrimitive(it.toString()) }),
    "marks" to JsonArray(marks.map { it.json }),
)

internal fun ArtLayer.toJson(): JsonElement {
    val body = when (this) {
        is ArtLayer.Picture -> mapOf("picture" to JsonPrimitive(hash))
        is ArtLayer.Drawn -> mapOf("drawing" to drawing.toJson(), "colors" to colors.json)
    }
    val rest = said(
        "alt" to (alt?.let(::JsonPrimitive) ?: JsonNull), "frame" to frame.json, "on" to on?.json, "strength" to strength?.let(::number),
    )
    return JsonObject(body + rest)
}

private val ThingChange.json
    get() = said(
        "shown" to shown?.let(::number), "way" to way?.json, "state" to state?.let(::number), "strength" to strength?.let(::number),
        "colors" to colors?.json, "frame" to frame?.json, "alt" to alt?.let(::JsonPrimitive), "when" to changes?.json,
        "moves" to moves?.json,
    )
private val SquaresChange.json
    get() = said("cells" to whole(cells), "way" to way?.json, "when" to changes?.json, "line" to line?.let(::JsonPrimitive))
private val StripBoard.json
    get() = said(
        "ms" to ms?.let(::number), "hold" to hold?.let(::number),
        "things" to things.takeIf { it.isNotEmpty() }?.let { all -> JsonObject(all.mapValues { it.value.json }) },
        "dark" to dark?.let { said("to" to number(it.to), "when" to it.changes?.json) }, "gone" to gone?.json, "lit" to lit?.json,
    )
private val Thing.json
    get() = said(
        "id" to JsonPrimitive(id), "on" to on?.json, "over" to over?.json, "ms" to ms?.let(::number),
        when (body) {
            is Thing.Body.Drawn -> "drawing" to body.drawing.toJson()
            is Thing.Body.Picture -> "picture" to JsonPrimitive(body.hash)
        },
    )

internal fun Strip.toJson(): JsonElement =
    said("things" to JsonArray(things.map { it.json }), "boards" to JsonArray(boards.map { it.json }))
