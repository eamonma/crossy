package crossy.boards

import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

// A number is as long here as every other reader has it, since a strip is measured by its JSON.
class WrittenTests {
    @Test
    fun aNumberIsAsLongAsEveryReaderWritesIt_PROTOCOL12() {
        val all = mapOf(
            0.0 to "0", -0.0 to "0", 12.0 to "12", 300.0 to "300", -3.5 to "-3.5", 0.1 to "0.1", 0.00001 to "0.00001",
            -0.0000012 to "-0.0000012", 1e-7 to "1e-7", 1.5e-9 to "1.5e-9", 1e20 to "100000000000000000000", 1e21 to "1e+21",
            1.5e300 to "1.5e+300", 0.1 + 0.2 to "0.30000000000000004",
        )
        // A large E is as long as a small one, and as good JSON.
        for ((value, text) in all) assertEquals(text, written(value).toString().lowercase())
    }

    @Test
    fun theBytesAreThoseOfTheJson_PROTOCOL12() {
        val text = """{"a":[1,-2.5,true,false,null],"b${'é'}":"\"\\\n\u0001 ${"🌊"}","c":{},"d":[]}"""
        assertEquals(text.encodeToByteArray().size, bytes(Json.parseToJsonElement(text)))
    }
}
