// The lab's dressed puzzles, as a server would tell them (apps/android/fixtures/boards, which
// apps/web/scripts/android-boards.ts writes).

package crossy.ui.pictures

import crossy.boards.ArtLayer
import crossy.boards.BoardReading
import crossy.protocol.ClientPuzzle
import crossy.protocol.ProtocolJson
import crossy.ui.GridGeometry
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

internal class DressedSample private constructor(val name: String) {
    private val told = ProtocolJson.parseToJsonElement(File(FOLDER, "$name.json").readText()).jsonObject

    val puzzle: ClientPuzzle = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), told.getValue("puzzle"))
    val geometry = GridGeometry.from(puzzle)
    val layers: List<ArtLayer> = BoardReading.layers(puzzle.art)

    /** The answer of `GET /games/{id}/ending`. */
    val ending: JsonElement = told.getValue("ending")

    /** The solved grid. */
    val letters: Map<Int, String> =
        told.getValue("letters").jsonPrimitive.content.withIndex().filter { it.value != '#' }.associate { it.index to "${it.value}" }

    override fun toString() = name

    companion object {
        /** Gradle runs unit tests from the module directory. */
        private val FOLDER = File("../fixtures/boards")

        val current = DressedSample("current")
        val windowBox = DressedSample("window-box")
        val lanterns = DressedSample("lanterns")

        /** The hardest first board for whoever solves: strong colours under every letter. */
        val quilt = DressedSample("quilt")
        val windowBox21 = DressedSample("window-box-21")

        /** A maker's own pictures: dusk on the board, and the moon coming up once it is solved. */
        val moonrise = DressedSample("moonrise")

        /** The bytes of a picture that it names. */
        fun picture(hash: String): ByteArray? = listOf("moonrise-board.png", "moonrise.gif").map { File(FOLDER, it).readBytes() }
            .find { file -> MessageDigest.getInstance("SHA-256").digest(file).joinToString("") { "%02x".format(it) } == hash }

        /** The heaviest there is. */
        val windowBox25 = DressedSample("window-box-25")
    }
}

/** What the board of a puzzle with these layers draws on [ground], once all of it is ready. */
internal fun artOf(geometry: GridGeometry, layers: List<ArtLayer>, ground: crossy.ui.GridGround, read: ReadPicture = { null }): BoardArt? {
    val pictures = BoardPictures(geometry, layers, read)
    runBlocking { pictures.prepare(ground, isPlain = false, closest = 216) }
    return pictures.art(ground)
}
