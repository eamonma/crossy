// A show as an ending (PROTOCOL.md section 12, "A show"): what Slop staged for the board that was solved, from the
// finished board back to the finished board. Where everything is at a moment is for :stage to say, and how each thing
// looks for crossy.ui.show. It lies exactly on the board, at its size, so its first moment is the board. The twin of iOS
// ShowPart and ShowBoard. What is heard of it is crossy.ui.finishsound's.

package crossy.ui.ending

import android.graphics.Canvas
import android.graphics.RectF
import crossy.stage.StagePose
import crossy.stage.StageShow
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.copy.Copy
import crossy.ui.pictures.BoardReach
import crossy.ui.pictures.saved
import crossy.ui.show.ReadFace
import crossy.ui.show.ShowPainter
import crossy.ui.show.ShowPlace
import crossy.ui.show.ShowSheet
import crossy.ui.show.StagedShow

internal class ShowEnding(val show: StageShow, private val solved: SolvedBoard, private val readFace: ReadFace) : EndingPiece {
    private val staged = StagedShow(show, solved.geometry, solved.letters, solved.hands)

    /** A show on one ground, and what of it is kept from frame to frame. */
    private class Scene(val ground: GridGround, val painter: ShowPainter, covers: RectF) {
        val rest = ShowSheet(covers)
        val floor = ShowSheet(covers)
    }

    @Volatile
    private var scene: Scene? = null

    override val length = show.lengthMs.toDouble()

    /** Every letter is back in its place by then, so the finish need not wait. */
    override fun tail(again: Boolean): Double = 0.0

    /** A show does not say what it is of. */
    override val words: List<String?> get() = listOf(Copy.solve.ending.show)

    /** The board stays where it is: whoever staged a show had that before them, and what leaves the board may go. */
    override val reach = BoardReach.NONE
    override val leaves = EndingPiece.Leaves.IN_A_WAVE_IF_WHOLE

    override suspend fun ready(ground: GridGround) {
        if (scene?.ground == ground) return
        // The board's frame is as much past its edge as half of a line is wide.
        val covers = RectF(0f, 0f, solved.geometry.cols * GridModule.UNIT, solved.geometry.rows * GridModule.UNIT)
            .apply { inset(-GridModule.FRAME_STROKE, -GridModule.FRAME_STROKE) }
        scene = Scene(ground, ShowPainter(staged, ground, readFace), covers)
    }

    override fun draw(canvas: Canvas, frame: EndingFrame) {
        val scene = scene ?: return
        val painter = scene.painter
        val place = ShowPlace.of(canvas, frame)
        val moment = painter.momentAt(if (frame.isStill) show.stillMs.toDouble() else minOf(frame.ms, length))
        canvas.saved {
            turn(moment.board)
            scene.rest.draw(this, place, what = Unit) { painter.drawRest(it, place) }
            scene.floor.draw(this, place, what = moment.floor) { painter.drawFloor(it, place, moment.floor) }
            painter.drawOver(this, place, moment.over)
        }
    }

    /** The whole board turns and grows about its middle. */
    private fun Canvas.turn(pose: StagePose) {
        val x = solved.geometry.cols * GridModule.UNIT / 2
        val y = solved.geometry.rows * GridModule.UNIT / 2
        translate(pose.x.toFloat() * GridModule.UNIT, pose.y.toFloat() * GridModule.UNIT)
        rotate(pose.turn.toFloat(), x, y)
        scale(pose.size.toFloat(), pose.size.toFloat(), x, y)
    }
}
