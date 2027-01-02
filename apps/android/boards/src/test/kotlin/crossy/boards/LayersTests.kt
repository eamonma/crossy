package crossy.boards

import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

// A maker's pictures among the layers of a puzzle (PROTOCOL.md section 12, "A picture on the board"). One that this app
// cannot draw is passed over, and its neighbour is not.
class LayersTests {
    private val sum = "0a".repeat(32)

    private fun layers(text: String) = BoardReading.layers(Json.parseToJsonElement(text))
    private fun layer(picture: String = sum, alt: String = "null", frame: String = """{"x":-0.5,"y":0,"w":16,"h":15.5}""") =
        """{"picture":"$picture","alt":$alt,"frame":$frame}"""

    @Test
    fun picturesAreReadInOrder_withTheirWordsAndFrames_PROTOCOL12() {
        val other = "f".repeat(64)
        val frame = ArtFrame(-0.5, 0.0, 16.0, 15.5)
        assertEquals(
            listOf(ArtLayer.Picture(sum, null, frame), ArtLayer.Picture(other, "A moon", frame)),
            layers("[${layer()}, ${layer(other, "\"A moon\"")}]"),
        )
    }

    @Test
    fun aLayerThisAppCannotDrawIsPassedOver_andItsNeighbourIsNot_PROTOCOL12() {
        val cannot = listOf(
            """{"kit":"stars","frame":{"x":0,"y":0,"w":1,"h":1}}""",
            layer("ABC"), layer(sum.uppercase()), layer(sum + "0"), layer("../../secrets"),
            """{"picture":7,"alt":null,"frame":{"x":0,"y":0,"w":1,"h":1}}""", """{"picture":"$sum","alt":null}""",
            layer(frame = """{"x":0,"y":0,"w":1}"""), layer(frame = """{"x":"0","y":0,"w":1,"h":1}"""),
            layer(frame = """{"x":0,"y":0,"w":0,"h":1}"""), layer(frame = """{"x":26,"y":0,"w":1,"h":1}"""),
            layer(frame = """{"x":0,"y":0,"w":1,"h":76}"""), layer(frame = """{"x":1e999,"y":0,"w":1,"h":1}"""),
            "7", "null", "[]", "\"a\"",
        )
        for (one in cannot) {
            assertEquals(emptyList<ArtLayer>(), layers("[$one]"), one)
            assertEquals(1, layers("[$one, ${layer()}]").size, one)
        }
        for (none in listOf("7", "\"a\"", "{}", "true", "null")) assertEquals(emptyList<ArtLayer>(), layers(none), none)
        assertEquals(emptyList<ArtLayer>(), BoardReading.layers(null))
    }
}
