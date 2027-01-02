// What a show has on the board, one thing at a time, in the room's own letters and colors (vectors/stage/README.md,
// "What is painted, in order"). Made ready for one ground before the show begins: every letter, number and prop is an
// outline by then, so no moment sets type. In module units, down from the grid's corner. The twin of
// apps/web/src/art/ending/stageInk.ts and iOS ShowPainter.

package crossy.ui.show

import android.graphics.Canvas
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.Typeface
import crossy.stage.StageEyes
import crossy.stage.StageFace
import crossy.stage.StagePainted
import crossy.stage.StagePose
import crossy.stage.StageProp
import crossy.stage.StageScrap
import crossy.stage.StageTorch
import crossy.ui.GridGround
import crossy.ui.GridModule.UNIT
import crossy.ui.RebusFace
import crossy.ui.hands.BoardHand
import crossy.ui.hands.outline
import crossy.ui.pictures.WrittenOutlines
import crossy.ui.pictures.outline
import crossy.ui.pictures.saved

internal class ShowPainter(private val staged: StagedShow, private val ground: GridGround, readFace: ReadFace) {
    private val geometry = staged.geometry
    private val isDay = ground.board.cell.let { 0.3 * it.red + 0.59 * it.green + 0.11 * it.blue } > 127.5
    private val ink = ground.tokens.ink.argb
    private val letters: Map<Int, ShowLetter>
    private val cuts: Map<Cut, Path>
    private val props: List<List<Path>>
    private val squares: ShowSquares
    private val pen = ShowPen()

    /** What a square holds, cut out in a face. */
    private data class Cut(val value: String, val face: StageFace)

    init {
        fun outline(value: String, face: Typeface) = WrittenOutlines.letter(value, face).apply { offset(-UNIT / 2, -RebusFace.BOARD_CENTRE) }
        fun written(hand: BoardHand) = ShowLetter(hand.outline(UNIT).apply { offset(-UNIT / 2, -UNIT / 2) }, low = 0f)
        val values = staged.letters.values.toSet()
        val own = Typeface.create(Typeface.DEFAULT, ground.glyphWeight, false)
        val set = values.associateWith { ShowLetter(outline(it, own), low = RebusFace.BOARD_CENTRE - UNIT / 2) }
        // As it was written (D54), until it is cut out of a magazine.
        letters = staged.letters.mapValues { (cell, value) -> staged.hands[cell]?.let(::written) ?: set.getValue(value) }
        val isCutOut = staged.show.events.any { (it.paper ?: 0.0) > 0 }
        cuts = if (!isCutOut) emptyMap() else values.flatMap { value -> StageFace.entries.map { Cut(value, it) } }.associateWith { outline(it.value, readFace(it.face)) }
        props = staged.show.props.map { prop -> prop.shapes.map { it.path.outline() } }
        squares = ShowSquares(geometry, letters, ground)
    }

    fun momentAt(ms: Double): ShowMoment = staged.momentAt(ms, isDay)

    /** The board as it was solved. */
    fun drawRest(canvas: Canvas, place: ShowPlace) = squares.rest(canvas, place)

    /** The squares that are no longer as the board has them. No two share a place, so all of one kind are drawn together,
     *  which the graphics chip does many times faster than square by square. */
    fun drawFloor(canvas: Canvas, place: ShowPlace, floor: List<ShowMoment.Square>) {
        for (square in floor) squares.paper(canvas, square)
        for (square in floor) square.who?.takeIf { it.what is StagePainted.Square }?.let { paint(canvas, it) }
        for (square in floor) squares.lines(canvas, place, square.cell)
        for (square in floor) squares.printed(canvas, place, square.cell, square.counts)
        for (square in floor) square.who?.takeIf { it.what is StagePainted.Letter }?.let { paint(canvas, it) }
    }

    /** What is in no square, the lowest first. */
    fun drawOver(canvas: Canvas, place: ShowPlace, over: List<StagePainted>) {
        for (one in over) {
            paint(canvas, one)
            // One that is only itself lies under the board's lines, as it does at rest.
            if ((one.what as? StagePainted.Square)?.round == 0.0) squares.lines(canvas, place, one.n)
        }
    }

    private fun paint(canvas: Canvas, one: StagePainted) {
        when (val what = one.what) {
            is StagePainted.Letter -> canvas.saved {
                stand(one.at, per = 1f)
                what.paper?.let { cutOut(one, what, it) } ?: letter(one, what)
            }
            is StagePainted.Square -> canvas.saved {
                stand(one.at, per = UNIT)
                square(one.see, what)
            }
            is StagePainted.Prop -> canvas.saved {
                stand(one.at, per = UNIT)
                prop(one.see, what.shapes, props[one.n])
            }
            is StagePainted.Dark -> dark(canvas, one.see, what.torch)
        }
    }

    /** To where a thing is, [per] module units to one of its own. */
    private fun Canvas.stand(at: StagePose, per: Float) {
        translate(at.x.toFloat() * UNIT, at.y.toFloat() * UNIT)
        rotate(at.turn.toFloat())
        scale(at.size.toFloat() * per, at.size.toFloat() * per)
    }

    // Each about its own middle: a letter in module units, the rest in squares.

    private fun Canvas.letter(one: StagePainted, letter: StagePainted.Letter) {
        val written = letters[one.n] ?: return
        val away = ShowMoment.away(one.at, ShowMoment.homeOf(one.n, geometry))
        translate(0f, written.low * (1 - away).toFloat())
        drawPath(written.outline, pen.filling(inkOf(letter), one.see))
    }

    private fun Canvas.cutOut(one: StagePainted, letter: StagePainted.Letter, paper: StageScrap) {
        val scrap = Path()
        for ((x, y) in paper.corners) {
            if (scrap.isEmpty) scrap.moveTo(x.toFloat() * UNIT, y.toFloat() * UNIT) else scrap.lineTo(x.toFloat() * UNIT, y.toFloat() * UNIT)
        }
        scrap.close()
        // It lies on the board and does not belong to it.
        saved {
            translate(0.9f, 1.6f)
            drawPath(scrap, pen.filling(SHADE, 0.22 * one.see))
        }
        drawPath(scrap, pen.filling(ShowPen.color(paper.color), one.see))
        val cut = staged.letters[one.n]?.let { cuts[Cut(it, paper.face)] } ?: return
        drawPath(cut, pen.filling(inkOf(letter), one.see))
    }

    private fun inkOf(letter: StagePainted.Letter): Int = (if (isDay) letter.ink.day else letter.ink.night)?.let(ShowPen::color) ?: ink

    private fun Canvas.square(see: Double, square: StagePainted.Square) {
        val round = square.round.toFloat()
        val up = square.round / ROUNDEST
        if (up > 0) drawRoundRect(-0.46f, -0.42f, 0.54f, 0.58f, round, round, pen.filling(SHADE, 0.3 * up * see))
        drawRoundRect(-0.5f, -0.5f, 0.5f, 0.5f, round, round, pen.filling(square.color?.let(ShowPen::color) ?: ground.board.block.argb, see))
        val eyes = square.eyes ?: return
        drawRoundRect(-0.5f, -0.5f, 0.5f, 0.5f, round, round, pen.drawing(RIM, width = 0.03f, alpha = 0.7 * up * see))
        eye(-0.22f, see, eyes)
        eye(0.22f, see, eyes)
    }

    private fun Canvas.eye(x: Float, see: Double, eyes: StageEyes) = saved {
        translate(x, -0.05f)
        scale(eyes.wide.toFloat(), eyes.open.toFloat())
        drawCircle(0f, 0f, 0.2f, pen.filling(EYE, see))
        drawCircle(eyes.look.x.toFloat() * 0.085f, eyes.look.y.toFloat() * 0.085f, 0.105f, pen.filling(PUPIL, see))
    }

    private fun Canvas.prop(see: Double, shapes: List<StageProp.Shape>, outlines: List<Path>) {
        shapes.zip(outlines) { shape, outline ->
            val color = ShowPen.color(shape.color)
            drawPath(outline, shape.line?.let { pen.drawing(color, it.toFloat(), see, isRound = true) } ?: pen.filling(color, see))
        }
    }

    /** Over the whole board, with a round hole where a torch shines. */
    private fun dark(canvas: Canvas, see: Double, torch: StageTorch?) {
        val past = 0.05f * UNIT
        val paint = pen.filling(NIGHT, DARKEST * see)
        if (torch != null) {
            val clear = NIGHT and 0xFFFFFF
            paint.shader = RadialGradient(
                torch.at.x.toFloat() * UNIT, torch.at.y.toFloat() * UNIT, torch.wide.toFloat() * UNIT, intArrayOf(clear, clear, NIGHT), floatArrayOf(0f, 0.7f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(-past, -past, geometry.cols * UNIT + past, geometry.rows * UNIT + past, paint)
        paint.shader = null
    }

    private companion object {
        const val ROUNDEST = 0.2
        const val DARKEST = 0.84
        const val SHADE = 0xFF000000.toInt()
        const val EYE = 0xFFF1EDE2.toInt()
        const val PUPIL = 0xFF141317.toInt()
        const val RIM = 0xFF9A9DC0.toInt()
        const val NIGHT = 0xFF0B0D1A.toInt()
    }
}
