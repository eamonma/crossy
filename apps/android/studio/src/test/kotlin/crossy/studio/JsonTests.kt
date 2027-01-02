package crossy.studio

import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

/** JSON goes back as it came (INV-S15). */
class JsonTests {
    @ParameterizedTest
    @ValueSource(
        strings = [
            "null", "true", "0", "-0", "12", "-1.5", "1e3", "1E-7", "\"\"", "\"é\"", "[]", "{}", "[1,[2,[]],{}]",
            // Past what a double holds.
            "9007199254740993", "0.12345678901234567891", "1e400", "50.0",
            // Order is kept, and keys that are numbers do not move.
            """{"b":1,"a":2,"10":3,"9":4}""",
            // One accent spelled two ways is two keys.
            "{\"\u00e9\":1,\"e\u0301\":2}",
            "\"\\n\\t\\\"\\\\ \\u0000 😀 \u2028\"",
        ],
    )
    fun whatWasSentGoesBack_INVS15(text: String) = assertEquals(text, readJson(text).toString())

    @ParameterizedTest
    @ValueSource(
        strings = [
            "", "nul", "tru", "01", "1.", ".5", "+1", "1e", "-", "NaN", "\"", "[", "[1,]", "[1 2]", "{a:1}", "{\"a\"}", "1 2", "[]]",
        ],
    )
    fun whatIsNotJsonDoesNotRead(text: String) = assertNull(readJson(text))

    /** Writing it would put another character in its place, so the document is refused and never changed. */
    @ParameterizedTest
    @ValueSource(strings = ["\"\\ud83d\"", "\"\\ude00\"", "\"\\ud83dx\"", "{\"\\ud83d\":1}"])
    fun halfOfAPairIsRefused_INVS15(text: String) = assertNull(readJson(text))

    @Test
    fun nestingHasALimit() {
        assertNull(readJson("[".repeat(5_000) + "]".repeat(5_000)))
        assertTrue(readJson("[".repeat(200) + "]".repeat(200)) != null)
    }

    @Test
    fun equalMeansTheSameValues_andNoNumberIsRounded() {
        fun same(a: String, b: String) = sameJson(readJson(a), readJson(b))
        for ((a, b) in listOf("50" to "50.0", "50" to "5e1", "0" to "-0", """{"a":1,"b":[2]}""" to """{"b":[2],"a":1}""")) {
            assertTrue(same(a, b), "$a $b")
        }
        for ((a, b) in listOf(
            "9007199254740992" to "9007199254740993", "1e400" to "1e401", "[1,2]" to "[2,1]", """{"a":null}""" to "{}",
            "1" to "true", "1" to "\"1\"", "null" to "0",
        )) assertFalse(same(a, b), "$a $b")
        assertFalse(sameJson(JsonPrimitive("\u00e9"), JsonPrimitive("e\u0301")))
    }
}
