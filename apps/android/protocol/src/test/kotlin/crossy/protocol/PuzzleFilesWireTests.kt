// What `POST /puzzles` is sent and answers about a person's own file (PROTOCOL.md section 12, "Puzzle files"). Twin of
// iOS PuzzleFilesWireTests.

package crossy.protocol

import java.io.File
import kotlinx.serialization.encodeToString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PuzzleFilesWireTests {
    private fun view(more: String = ""): PuzzleView = ProtocolJson.decodeFromString(
        """{"puzzleId":"p","puzzle":{"rows":1,"cols":1,"blocks":[],"circles":[],"clues":{"across":[],"down":[]}}$more}""",
    )
    private fun envelope(json: String): APIErrorEnvelope = ProtocolJson.decodeFromString(json)

    @Test
    fun anAnswerThatSaysNothingMore_isANewPuzzleWithNothingLeftOut() {
        assertFalse(view().duplicate)
        assertEquals(emptyList<String>(), view().leftOut)
    }

    @Test
    fun anAnswerSaysItIsAnOldPuzzle_andWhatWasLeftOut_withANameFromANewerServer() {
        val view = view(""","duplicate":true,"leftOut":["shades","smells"]""")
        assertTrue(view.duplicate)
        assertEquals(listOf("shades", "smells"), view.leftOut)
        assertEquals(listOf(LeftOut.SHADES, null), view.leftOut.map(LeftOut::fromWire))
        assertEquals(view, ProtocolJson.decodeFromString<PuzzleView>(ProtocolJson.encodeToString(view)))
    }

    @Test
    fun aRefusalCarriesWhatItKnows_andWhatCannotBeReadNeverCostsTheCode() {
        assertEquals(12, envelope("""{"error":"FILE_DAMAGED","message":"m","clues":12}""").clues)
        assertEquals("sudoku", envelope("""{"error":"NOT_A_CROSSWORD","message":"m","kind":"sudoku"}""").kind)
        val odd = envelope("""{"error":"FILE_DAMAGED","message":"m","clues":"x","kind":4}""")
        assertEquals(APIErrorCode.FILE_DAMAGED, odd.code)
        assertNull(odd.clues)
        assertNull(odd.kind)
    }

    @Test
    fun aDocumentIsSentWithItsFormat() {
        assertEquals("""{"format":"puz","document":"AAE="}""", PuzzleDocument(PuzzleDocument.Format.PUZ, "AAE=").body().decodeToString())
        assertEquals("""{"format":"ipuz","document":"{\"a\":\"é\"}"}""", PuzzleDocument(PuzzleDocument.Format.IPUZ, """{"a":"é"}""").body().decodeToString())
    }

    /** The names and the limit are the server's own (packages/protocol/src/puzzle-files.ts). */
    @Test
    fun theNamesAndTheLimitAreTheServers() {
        val source = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "packages/protocol/src/puzzle-files.ts") }.first(File::isFile).readText()
        val list = Regex("""LEFT_OUT = \[([^\]]*)]""").find(source)!!.groupValues[1]
        assertEquals(Regex(""""(\w+)"""").findAll(list).map { it.groupValues[1] }.toList(), LeftOut.entries.map { it.wire })
        assertTrue("PUZZLE_FILE_MAX_BYTES = 1 << 20;" in source)
        assertEquals(1 shl 20, PuzzleDocument.MAX_FILE_BYTES)
    }
}
