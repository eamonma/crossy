// A puzzle file on the wire (PROTOCOL.md section 12, "Puzzle files"): what it is sent in, how large it may be, and the
// names of what was left out of it. Twin of packages/protocol/src/puzzle-files.ts. What is in the file is the server's
// alone to read (INV-6).

package crossy.protocol

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** The `{format, document}` body of `POST /puzzles`. */
@Serializable
public data class PuzzleDocument(val format: Format, val document: String) {
    /** The formats a person's own file can have. */
    @Serializable
    public enum class Format {
        /** [document] is standard base64 of the file's bytes. */
        @SerialName("puz")
        PUZ,

        /** [document] is the file's text. */
        @SerialName("ipuz")
        IPUZ,
    }

    /** Written out, as the route takes it. */
    public fun body(): ByteArray = ProtocolJson.encodeToString(serializer(), this).encodeToByteArray()

    public companion object {
        /** The largest file the server reads, in bytes. */
        public const val MAX_FILE_BYTES: Int = 1 shl 20
    }
}

/** What a file had that the puzzle does not, in the order the answer lists them ([PuzzleView.leftOut]). */
public enum class LeftOut {
    LETTERS, SHADES, AREAS, MARKS, GAPS, NUMBERS, PICTURES, SOUNDS, EXPLANATIONS, DIFFICULTY, WORDS;

    public val wire: String get() = name.lowercase()

    public companion object {
        /** Null for a name this client does not know. */
        public fun fromWire(name: String): LeftOut? = entries.firstOrNull { it.wire == name }
    }
}
