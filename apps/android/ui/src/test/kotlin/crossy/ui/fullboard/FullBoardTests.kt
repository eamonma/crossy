// When somebody solving is told that the board is full and wrong: vectors/full-board/says.json. The twin of iOS
// FullBoardTests.

package crossy.ui.fullboard

import crossy.protocol.GameStatus
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class FullBoardTests {
    @Test
    fun everyCase_saysJson() {
        val cases = Json.parseToJsonElement(vectors().readText()).jsonArray.map { it.jsonObject }
        assertTrue(cases.isNotEmpty())
        for (case in cases) {
            var now = FullBoard.QUIET
            val said = case.getValue("when").jsonArray.map { step ->
                now = when (step) {
                    JsonPrimitive("putAway") -> FullBoard.OVER
                    else -> now.reading(reading(step.jsonObject))
                }
                now == FullBoard.SAYS
            }
            assertEquals(case.getValue("name").jsonPrimitive.content, case.getValue("then").jsonArray.map { it.jsonPrimitive.boolean }, said)
        }
    }

    private fun reading(step: JsonObject): FullBoardReading {
        fun yes(key: String) = step.getValue(key).jsonPrimitive.boolean
        return FullBoardReading(
            status = GameStatus.valueOf(step.getValue("status").jsonPrimitive.content.uppercase(java.util.Locale.ROOT)),
            isFull = yes("full"), lastLetter = if (step.getValue("lastLetter") is JsonNull) null else yes("lastLetter"),
            isWaiting = yes("waiting"), hasVote = yes("vote"), hasMarks = yes("marks"),
        )
    }

    private fun vectors(): File =
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }.map { File(it, "vectors/full-board/says.json") }.first { it.isFile }
}
