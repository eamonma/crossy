// The synthetic rooms the endgame's tests and review lab play (apps/android/fixtures/endgame, see its
// README): invented people, seeded play, in the shapes the two routes send. They pass through the
// same strict readers the live routes do, so a fixture the readers refuse fails here first.

package crossy.store.endgame

import crossy.protocol.ClientPuzzle
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameWire
import crossy.protocol.KeystrokesResponse
import crossy.protocol.ProtocolJson
import crossy.protocol.WirePick
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

data class EndgameRoom(
    val key: String,
    val puzzle: ClientPuzzle,
    val members: List<Pair<String, String>>,
    val keystrokes: KeystrokesResponse,
    val picks: List<WirePick>,
) {
    val words: Map<String, GridWord>
        get() = indexWords(
            puzzle.clues.across.map { GridWord(ClueRef(it.number, Direction.ACROSS), it.cellIndices, it.text) },
            puzzle.clues.down.map { GridWord(ClueRef(it.number, Direction.DOWN), it.cellIndices, it.text) },
        )

    val playable: Int get() = puzzle.rows * puzzle.cols - puzzle.blocks.size

    fun nameOf(userId: String): String? = members.firstOrNull { it.first == userId }?.second
}

object EndgameRooms {
    val keys = listOf("four", "seven", "big", "solo", "sittings")

    private val dir: File by lazy {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null) {
            val candidate = File(at, "apps/android/fixtures/endgame")
            if (candidate.isDirectory) return@lazy candidate
            at = at.parentFile
        }
        error("apps/android/fixtures/endgame not found above ${System.getProperty("user.dir")}")
    }

    private val cache = HashMap<String, EndgameRoom>()

    fun room(key: String): EndgameRoom = cache.getOrPut(key) {
        val root = ProtocolJson.parseToJsonElement(File(dir, "$key.json").readText()).jsonObject
        EndgameRoom(
            key = key,
            puzzle = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), root.getValue("puzzle")),
            members = root.getValue("members").jsonArray.map {
                it.jsonObject.getValue("userId").jsonPrimitive.content to it.jsonObject.getValue("name").jsonPrimitive.content
            },
            keystrokes = EndgameWire.readKeystrokes(root.getValue("keystrokes").toString())
                ?: error("$key: the keystrokes reader refused the fixture"),
            picks = EndgameWire.readPicks(root.getValue("picks").toString())
                ?: error("$key: the picks reader refused the fixture"),
        )
    }
}

/** A catalog that says every key the table knows as `key(arg=value, ...)`, people as markers. Enough
 *  to test the rendering rules without Android's resources; the English wording is :ui's test. */
object PlainCatalog : SentenceCatalog {
    override fun format(key: String, args: Map<String, Any>): String? {
        if (key !in PickSentences.KEYS) return null
        val body = args.entries.sortedBy { it.key }.joinToString(", ") { "${it.key}=${it.value}" }
        return "$key($body)."
    }

    override fun join(before: String, after: String): String = "$before $after"

    override fun clueName(clue: ClueRef): String =
        "${clue.number} ${if (clue.direction == Direction.ACROSS) "Across" else "Down"}"

    override val unknownPerson: String = "Someone"
}
