package crossy.design

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// The colours a room gives (vectors/identity/room-colors.json), a crew's given first (D28).
class RoomSlotsTests {
    private val cases = Json.parseToJsonElement(
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/identity/room-colors.json") }.first { it.isFile }.readText(),
    ).jsonObject.getValue("assignRoomColors").jsonArray.map { it.jsonObject }

    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
    private fun JsonObject.given() = getValue("given").jsonObject
    private fun JsonObject.slots(): Map<String, Int> =
        get("slots")?.jsonObject?.mapValues { it.value.jsonPrimitive.int }.orEmpty()

    @Test
    fun everyCaseIsBoundToThisSuite_theGivenFirstOnesToo() {
        assertEquals(13, cases.size, "vectors/identity/room-colors.json case count")
        assertTrue(cases.any { it.given().slots().isNotEmpty() })
    }

    @TestFactory
    fun everybodyGetsTheColourTheServerWillGiveThem_D28(): List<DynamicTest> = cases.map { case ->
        dynamicTest(case.text("name")) {
            val order = case.given().getValue("members").jsonArray.map { it.jsonObject }
                .sortedWith(compareBy({ it.text("joinedAt") }, { it.text("userId") }))
                .map { it.text("userId") }
            val then = case.getValue("then").jsonObject.getValue("assigned").jsonArray.map { it.jsonObject }
                .associate { it.text("userId") to it.getValue("slot").jsonPrimitive.int }
            assertEquals(then, RoomSlots.assign(order, case.given().slots()))
        }
    }
}
