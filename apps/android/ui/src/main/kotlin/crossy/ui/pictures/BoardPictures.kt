// What a room's puzzle is dressed in, from its layers to what the board draws (PROTOCOL.md section 12, "A picture on the
// board"). The board never waits for it: it is the plain grid until the pictures have come, and stays it when they do
// not. The twin of apps/web/src/art/BoardArt.tsx.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.RectF
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.boards.ArtLayer
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Brings the bytes of the picture with this hash, or null where there is none to be had. */
typealias ReadPicture = suspend (hash: String) -> ByteArray?

/** [layers] are the puzzle's, the first drawn lowest. */
@Stable
internal class BoardPictures(
    private val geometry: GridGeometry,
    private val layers: List<ArtLayer>,
    private val read: ReadPicture,
    private val away: CoroutineDispatcher = Dispatchers.Default,
) {
    private class Drawn(val ground: GridGround, val art: BoardArt, val isSharp: Boolean)

    private var board: DressedBoard? = null
    private var drawn by mutableStateOf<Drawn?>(null)

    /** What [reach] is, once it is known which pictures came. */
    private var came by mutableStateOf<BoardReach?>(null)
    private val bounds = RectF(0f, 0f, GridCamera.boardWidth(geometry.cols), GridCamera.boardHeight(geometry.rows))

    /** The puzzle is dressed, whether or not it is drawn so. */
    val isDressed: Boolean get() = layers.isNotEmpty()

    /** What is said of it to somebody who cannot see it, drawn or not. */
    val words: String?
        get() = layers.map { it.alt ?: Copy.solve.grid.picture }.distinct().takeIf { it.isNotEmpty() }?.joinToString(" ")

    /** How far it passes the grid. The puzzle says where everything goes, so the board opens where it will stay and does
     *  not move as the pictures come. One that does not come is not reached for. */
    val reach: BoardReach get() = came ?: BoardReach.of(layers.map { it.frame }, bounds)

    /** What to draw on this ground, or null for the plain grid. The colours of day are never under the letters of night. */
    fun art(ground: GridGround): BoardArt? = drawn?.takeIf { it.ground == ground }?.art

    /** Reads and opens the pictures once, and draws the board for a ground the first time it lies on it. [closest] is how
     *  many pixels a square has at the closest zoom. With Plain grid on it lets go of them instead. */
    suspend fun prepare(ground: GridGround, isPlain: Boolean, closest: Int) {
        if (!isDressed) return
        if (isPlain) {
            board = null
            drawn = null
            return
        }
        if (drawn?.let { it.ground == ground && it.isSharp } == true) return
        val board = board ?: open(closest).also {
            board = it
            came = it.reach
        }
        if (board.isEmpty) return
        val held = withContext(away) { board.held(ground) }
        val first = withContext(away) { BoardSheets.first(board, ground, held) }
        drawn = Drawn(ground, BoardArt(first, board.squares, board.isDrawn), isSharp = false)
        val sharp = withContext(away) { first.sharper(board, ground, held, closest) }
        drawn = Drawn(ground, BoardArt(sharp, board.squares, board.isDrawn), isSharp = true)
    }

    private suspend fun open(closest: Int): DressedBoard {
        val pictures = HashMap<Int, Bitmap>()
        for ((i, layer) in layers.withIndex()) {
            if (layer !is ArtLayer.Picture) continue
            val file = read(layer.hash) ?: continue
            withContext(away) { PictureFile.open(file, layer.frame, closest) }?.let { pictures[i] = it }
        }
        return withContext(away) { DressedBoard(BoardSquares(geometry), layers, pictures) }
    }
}
