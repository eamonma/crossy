// A puzzle file on its way to the server. The kind of file is all that is read here, from how the file begins: the
// answers are in it, and the server alone reads those (INV-6). What another app says the file is counts for nothing,
// since most call every one of these application/octet-stream. Its name decides only what somebody is told of a file
// nothing is recognised in. The twin of iOS PuzzleFile and of apps/web/src/newGame/files.ts.

package crossy.ui.files

import crossy.protocol.APIErrorCode
import crossy.protocol.PuzzleDocument
import java.util.Base64

class PuzzleFile(val name: String, val bytes: ByteArray) {
    /** The body for `POST /puzzles`, or why there is none. */
    sealed interface Packed {
        class Body(val bytes: ByteArray) : Packed
        data class No(val why: FileRefusal) : Packed
    }

    fun packed(): Packed {
        if (end == ".puz" || PUZ_MAGIC in String(bytes, 0, minOf(bytes.size, HEAD), Charsets.ISO_8859_1))
            return written(PuzzleDocument.Format.PUZ, Base64.getEncoder().encodeToString(bytes))
        // Some programs put a mark before the first letter, which is no JSON.
        val text = bytes.decodeToString().removePrefix("﻿")
        if (end == ".ipuz" || IPUZ_VERSION.containsMatchIn(text)) return written(PuzzleDocument.Format.IPUZ, text)
        // Any other JSON goes as it is, for the server to say what it makes of it.
        if (text.trimStart().firstOrNull().let { it == '{' || it == '[' }) return Packed.Body(text.encodeToByteArray())
        return Packed.No(if (end.isEmpty() || end == ".json") FileRefusal.Server(APIErrorCode.VALIDATION) else FileRefusal.OtherFormat(end))
    }

    /** The end of the name, `.puz`, in small letters, or nothing where there is none. */
    private val end: String get() = END.find(name)?.value?.lowercase().orEmpty()

    private fun written(format: PuzzleDocument.Format, document: String) = Packed.Body(PuzzleDocument(format, document).body())

    private companion object {
        const val PUZ_MAGIC = "ACROSS&DOWN\u0000"

        /** How much of a file is looked through for that. */
        const val HEAD = 4_096
        val IPUZ_VERSION = Regex(""""version"\s*:\s*"https?:\\?/\\?/(?:www\.)?ipuz\.org""")
        val END = Regex("""\.[A-Za-z0-9]{1,12}$""")
    }
}
