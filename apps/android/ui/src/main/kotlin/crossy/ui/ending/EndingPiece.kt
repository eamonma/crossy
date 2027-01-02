// Whatever a solved puzzle ends with: a thing that plays once on the solved board and can be played again. When it
// begins, what waits for it, the way out of it, less motion, Plain grid and the TV's time are the host's (PuzzleEnding),
// alike for every kind. A kind is read and opened in EndingAnswer, and drawn by itself on the canvas that EndingStage
// gives it.

package crossy.ui.ending

import android.graphics.Canvas
import android.graphics.RectF
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.hands.BoardHand
import crossy.ui.pictures.BoardArt
import crossy.ui.pictures.BoardReach

internal interface EndingPiece {
    /** How long it plays, in ms: 0 for one that does not move. */
    val length: Double

    /** How long it stays once it has played, in ms, the first time or [again]. */
    fun tail(again: Boolean): Double

    /** What is said of it to whoever cannot see it, in order. Null for a part its maker did not describe. */
    val words: List<String?>

    /** How far anything of it goes past the grid at any time. The board steps back to make room for it. */
    val reach: BoardReach

    /** How it goes, once it is over. */
    val leaves: Leaves

    /** It can be drawn on this ground from here on, without anybody waiting for a frame. Called before each play, and
     *  again where the ground changes while it plays. Away from the main thread. */
    suspend fun ready(ground: GridGround)

    /** The same for the one moment that stands for all of it, where that takes more, for somebody who asked for less
     *  motion. */
    suspend fun readyStill(ground: GridGround) = ready(ground)

    /** As it is at a moment, on the ground it was made ready for. [canvas] is in module units, down from the grid's
     *  corner, and has the room's paper on it. Called on the main thread, at every frame. */
    fun draw(canvas: Canvas, frame: EndingFrame)

    enum class Leaves {
        /** From corner to corner, in the finish's own wave: it was a whole board. */
        IN_A_WAVE,

        /** The same once it has come to its end, and at once where it is skipped: it had the board's own squares moving,
         *  and the finish has other things to do with them. */
        IN_A_WAVE_IF_WHOLE,

        /** It fades away over the board it was laid on. */
        FADING,
    }
}

/** [ms] is how far into it the play is, and goes on past its length while it stays. [isStill] asks for the one moment
 *  that stands for all of it, for somebody who asked for less motion: what [ms] says is then nothing. [room] is all that
 *  can be seen, in module units, the grid's corner at 0. */
internal class EndingFrame(val ms: Double, val isStill: Boolean, val room: RectF)

/** The board that was solved. [closest] is how many of the screen's pixels a square has where an ending plays, and [art]
 *  what its maker had on it while it was solved, on a ground it is ready for. [hands] are its letters that were written
 *  by hand. */
class SolvedBoard(
    val geometry: GridGeometry, val letters: Map<Int, String>, val closest: Int, internal val art: (GridGround) -> BoardArt? = { null },
    val hands: Map<Int, BoardHand> = emptyMap(),
)
