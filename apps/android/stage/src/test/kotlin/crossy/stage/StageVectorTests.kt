package crossy.stage

import java.io.File
import kotlin.math.abs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** Every case of vectors/stage, read as its README says (PROTOCOL.md section 12, "A show"). */
class StageVectorTests {
    private val folder = File(System.getProperty("user.dir"), "../../../vectors/stage")

    private class Case(val name: String, val given: JsonElement, val then: JsonElement)

    private operator fun JsonElement.get(key: String): JsonElement = jsonObject.getValue(key)

    /** [count] is pinned, so that none is passed over without a word. */
    private fun each(file: String, count: Int, check: (Case) -> Unit): List<DynamicTest> {
        val cases = Json.parseToJsonElement(File(folder, file).readText()).jsonArray
            .map { Case(it["name"].jsonPrimitive.content, it["given"], it["then"]) }
        assertEquals(count, cases.map { it.name }.distinct().size)
        assertEquals(count, cases.size)
        return cases.map { dynamicTest(it.name) { check(it) } }
    }

    @Test
    fun `there is no file here that is not read`() {
        assertEquals(listOf("README.md", "reading.json", "scenes.json", "sounds.json"), folder.list().orEmpty().sorted())
    }

    @TestFactory
    fun `what is left of a show`(): List<DynamicTest> = each("reading.json", 21) { case ->
        val show = StageReading.show(case.given)
        // The whole of what is left, so nothing more either way.
        assertEquals(emptyList<String>(), unlike(show?.toJson(), case.then, isWhole = true))
        assertEquals(show, StageReading.show(show?.toJson()), "read again")
    }

    @TestFactory
    fun `where everything is at a millisecond`(): List<DynamicTest> = each("scenes.json", 36) { case ->
        val show = StageReading.show(case.given["show"])!!
        assertEquals(case.then["length"].jsonPrimitive.double, show.lengthMs.toDouble())
        assertEquals(case.then["still"].jsonPrimitive.double, show.stillMs.toDouble())
        val stage = Stage(show, case.given["rows"].jsonArray.map { it.jsonPrimitive.content })
        for (said in case.then["at"].jsonArray) {
            val ms = said["ms"].jsonPrimitive.double
            val wanted = JsonObject(said.jsonObject - "ms")
            assertEquals(emptyList<String>(), unlike(stage.sceneAt(ms).toJson(), wanted), "at $ms ms")
        }
    }

    @TestFactory
    fun `what is heard`(): List<DynamicTest> = each("sounds.json", 2) { case ->
        val heard = StageReading.show(case.given)!!.heard.map {
            jsonOf("at" to JsonPrimitive(it.atMs), "sound" to JsonPrimitive(it.sound?.word ?: "home"), "note" to it.note?.let(::JsonPrimitive))
        }
        assertEquals(emptyList<String>(), unlike(JsonArray(heard), case.then))
    }

    /** What is not as it should be. An object constrains what it lists, unless it [isWhole], a null is also what is not
     *  there, and the numbers of a part are near enough. */
    private fun unlike(actual: JsonElement?, wanted: JsonElement?, isWhole: Boolean = false, at: String = "it"): List<String> {
        fun wrong() = listOf("$at: $actual, not $wanted")
        return when {
            (actual ?: JsonNull) == (wanted ?: JsonNull) -> emptyList()
            actual is JsonArray && wanted is JsonArray ->
                if (actual.size != wanted.size) wrong() else actual.indices.flatMap { unlike(actual[it], wanted[it], isWhole, "$at[$it]") }
            actual is JsonObject && wanted is JsonObject ->
                (if (isWhole) wanted.keys + actual.keys else wanted.keys).flatMap { unlike(actual[it], wanted[it], isWhole, "$at.$it") }
            actual is JsonPrimitive && wanted is JsonPrimitive && !actual.isString && !wanted.isString -> {
                val (a, b) = (actual.doubleOrNull ?: return wrong()) to (wanted.doubleOrNull ?: return wrong())
                if (abs(a - b) <= if (isWhole) 0.0 else 0.001 + 1e-9) emptyList() else wrong()
            }
            else -> wrong()
        }
    }
}

// A scene by who is in it, as a case asks for it.

private fun jsonOf(vararg fields: Pair<String, JsonElement?>): JsonObject =
    JsonObject(fields.mapNotNull { (key, value) -> value?.let { key to it } }.toMap())

private fun StagePose.toJson() =
    jsonOf("x" to JsonPrimitive(x), "y" to JsonPrimitive(y), "turn" to JsonPrimitive(turn), "size" to JsonPrimitive(size))

private fun StagePlace.toJson() = JsonArray(listOf(JsonPrimitive(x), JsonPrimitive(y)))

private val StagePainted.name: String
    get() = when (what) {
        is StagePainted.Letter -> "letter $n"
        is StagePainted.Square -> "square $n"
        is StagePainted.Prop -> "prop $n"
        is StagePainted.Dark -> "dark"
    }

private fun StagePainted.toJson(): JsonObject {
    val own = when (val what = what) {
        is StagePainted.Letter -> jsonOf(
            "letter" to JsonPrimitive("${what.letter}"),
            "ink" to jsonOf("day" to what.ink.day?.let(::JsonPrimitive), "night" to what.ink.night?.let(::JsonPrimitive)),
            "paper" to what.paper?.let { scrap ->
                jsonOf(
                    "color" to JsonPrimitive(scrap.color), "face" to JsonPrimitive(scrap.face.word),
                    "corners" to JsonArray(scrap.corners.map { it.toJson() }),
                )
            },
        )
        is StagePainted.Square -> jsonOf(
            "color" to what.color?.let(::JsonPrimitive), "round" to JsonPrimitive(what.round),
            "eyes" to what.eyes?.let { jsonOf("open" to JsonPrimitive(it.open), "wide" to JsonPrimitive(it.wide), "look" to it.look.toJson()) },
        )
        is StagePainted.Prop -> jsonOf(
            "shapes" to JsonArray(
                what.shapes.map { jsonOf("path" to JsonPrimitive(it.path.toString()), "color" to JsonPrimitive(it.color), "line" to it.line?.let(::JsonPrimitive)) },
            ),
        )
        is StagePainted.Dark -> jsonOf(
            "torch" to what.torch?.let { jsonOf("x" to JsonPrimitive(it.at.x), "y" to JsonPrimitive(it.at.y), "wide" to JsonPrimitive(it.wide)) },
        )
    }
    return JsonObject(mapOf("n" to JsonPrimitive(n), "at" to at.toJson(), "see" to JsonPrimitive(see)) + own)
}

private fun StageScene.toJson(): JsonObject {
    fun of(kind: String) = JsonObject(painted.filter { it.name.startsWith(kind) }.associate { "${it.n}" to it.toJson() })
    return jsonOf(
        "board" to board.toJson(), "cells" to JsonObject(cells.associate { "${it.n}" to JsonPrimitive(it.color) }),
        "letters" to of("letter"), "squares" to of("square"), "props" to of("prop"),
        "dark" to painted.firstOrNull { it.what is StagePainted.Dark }?.toJson(),
        "over" to JsonArray(painted.map { JsonPrimitive(it.name) }),
    )
}
