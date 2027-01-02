// What the server says a solved puzzle ends with (PROTOCOL.md section 12, "Reading an ending"), and the piece that plays
// it. Asked for once the game is completed and never before (INV-6). A kind this app does not know is no ending, and
// never an error.

package crossy.ui.ending

import crossy.boards.BoardReading
import crossy.boards.Strip
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

internal sealed interface EndingAnswer {
    data object None : EndingAnswer
    data class OfBoards(val strip: Strip) : EndingAnswer

    companion object {
        fun of(sent: JsonElement?): EndingAnswer {
            val said = sent as? JsonObject ?: return None
            BoardReading.strip(said["strip"])?.let { return OfBoards(it) }
            return None
        }
    }
}

/** All that it is made of, fetched and opened, or null where nothing of it came. Away from the main thread. */
internal suspend fun EndingAnswer.open(on: SolvedBoard, source: EndingSource): EndingPiece? = when (this) {
    EndingAnswer.None -> null
    is EndingAnswer.OfBoards -> StripEnding.open(strip, on, source.read)
}
