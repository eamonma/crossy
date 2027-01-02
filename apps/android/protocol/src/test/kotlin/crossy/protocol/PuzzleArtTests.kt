package crossy.protocol

import kotlinx.serialization.json.JsonArray
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// What is drawn on a puzzle's board (PROTOCOL.md section 12, "A picture on the board") is kept as it was sent, and is
// read by :boards. Nothing in it can cost the puzzle.
class PuzzleArtTests {
    private fun puzzle(more: String) =
        ProtocolJson.decodeFromString(ClientPuzzle.serializer(), """{"rows":1,"cols":1,"blocks":[],"circles":[],"clues":{"across":[],"down":[]}$more}""")

    @Test
    fun theArtIsKeptAsItWasSent_whateverItSays_PROTOCOL12() {
        val sent = """[{"picture":"a","alt":null,"frame":{"x":0,"y":0,"w":1,"h":1}},{"strength":1e999},7]"""
        val art = puzzle(""","art":$sent""").art as JsonArray
        assertEquals(3, art.size)
        assertEquals(ProtocolJson.parseToJsonElement(sent), art)
        for (strange in listOf("7", "{}", "\"a\"")) assertEquals(strange, puzzle(""","art":$strange""").art.toString())
    }

    @Test
    fun aPuzzleNobodyDressedHasNone_andSaysNothingOfIt() {
        val plain = puzzle("")
        assertNull(plain.art)
        assertFalse("art" in ProtocolJson.encodeToString(ClientPuzzle.serializer(), plain))
    }
}
