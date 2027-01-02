// What the server says a solved puzzle ends with (PROTOCOL.md section 12, "Reading an ending"), and the piece that plays
// it. Asked for once the game is completed and never before (INV-6). A kind this app does not know is no ending, and
// never an error.

package crossy.ui.ending

import crossy.boards.BoardReading
import crossy.boards.Strip
import crossy.stage.StageReading
import crossy.stage.StageShow
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

internal sealed interface EndingAnswer {
    data object None : EndingAnswer
    data class OfBoards(val strip: Strip) : EndingAnswer
    data class OfAShow(val show: StageShow) : EndingAnswer

    /** A maker's own, the lowest first. */
    data class OfPictures(val pictures: List<EndingPicture>) : EndingAnswer

    companion object {
        fun of(sent: JsonElement?): EndingAnswer {
            val said = sent as? JsonObject ?: return None
            BoardReading.strip(said["strip"])?.let { return OfBoards(it) }
            StageReading.show(said["show"])?.let { return OfAShow(it) }
            val pictures = (said["art"] as? JsonArray).orEmpty().mapNotNull(EndingPicture::of)
            return if (pictures.isEmpty()) None else OfPictures(pictures)
        }
    }
}

/** All that it is made of, fetched and opened, or null where nothing of it came. Away from the main thread. */
internal suspend fun EndingAnswer.open(on: SolvedBoard, source: EndingSource): EndingPiece? = when (this) {
    EndingAnswer.None -> null
    is EndingAnswer.OfBoards -> StripEnding.open(strip, on, source.read)
    is EndingAnswer.OfAShow -> ShowEnding(show, on, source.readFace)
    is EndingAnswer.OfPictures -> PicturesEnding.open(pictures, on, source.read)
}
