// What a file is sent as: the kind is read from how the file begins, and the server reads the rest (INV-6). The cases are
// the website's (apps/web/src/newGame/files.test.ts) and the iPhone's.

package crossy.ui.files

import crossy.protocol.APIErrorCode
import crossy.protocol.PuzzleDocument
import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PuzzleFileTests {
    private fun body(name: String, bytes: ByteArray) = (PuzzleFile(name, bytes).packed() as PuzzleFile.Packed.Body).bytes

    /** The format and the document it was sent in. */
    private fun sent(name: String, bytes: ByteArray): Pair<String, String> {
        val json = Json.parseToJsonElement(body(name, bytes).decodeToString()).jsonObject
        return json.getValue("format").jsonPrimitive.content to json.getValue("document").jsonPrimitive.content
    }
    private fun sent(name: String, text: String) = sent(name, text.toByteArray())

    @Test
    fun `a puz file is sent as its bytes, whatever they are and whatever it is called`() {
        val bytes = "\u0001\u0002ACROSS&DOWN\u0000".toByteArray() + ByteArray(70_000) { it.toByte() }
        for (name in listOf("saturday.puz", "SATURDAY.PUZ", "attachment", "a.txt")) {
            val (format, document) = sent(name, bytes)
            assertEquals("puz", format, name)
            assertArrayEquals(bytes, Base64.getDecoder().decode(document), name)
        }
    }

    @Test
    fun `a file called puz that is none is sent all the same, for the server to say so`() =
        assertEquals("puz" to "", sent("empty.puz", ""))

    @Test
    fun `an ipuz file is sent as its text, by its name or by its version`() {
        val text = """{ "version" : "http://ipuz.org/v2", "title": "Café" }"""
        for (name in listOf("a.ipuz", "a.json", "a")) assertEquals("ipuz" to text, sent(name, text), name)
        val call = """ipuz({"version":"http:\/\/ipuz.org\/v1"})"""
        assertEquals("ipuz" to call, sent("a.txt", call))
    }

    @Test
    fun `any other JSON is sent as it is, without a mark before it`() {
        val text = """ {"size":{"rows":1,"cols":2}}"""
        assertEquals(text, body("monday.json", text.toByteArray()).decodeToString())
        assertEquals(text, body("monday.json", "﻿$text".toByteArray()).decodeToString())
    }

    @Test
    fun `anything else is refused here, by the kind its name says`() {
        val none = FileRefusal.Server(APIErrorCode.VALIDATION)
        for ((name, why) in listOf(
            "scan.pdf" to FileRefusal.OtherFormat(".pdf"), "Barred.JPZ" to FileRefusal.OtherFormat(".jpz"), "monday.json" to none, "README" to none,
        )) assertEquals(PuzzleFile.Packed.No(why), PuzzleFile(name, "<xml>".toByteArray()).packed(), name)
    }

    /** The server takes a body of two megabytes, and a whole file in base64 is well inside it. */
    @Test
    fun `the largest file fits the server's body`() =
        assertTrue(body("a.puz", ByteArray(PuzzleDocument.MAX_FILE_BYTES) { -1 }).size < 2 shl 20)
}
