// Snake as it is played and drawn, exactly over the board's squares. The rules are :slop's. Nothing in it is a
// letter or a number, since on this grid one could be taken for an answer.

package crossy.ui.slop

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.semantics.clearAndSetSemantics
import crossy.slop.SlopPattern
import crossy.slop.Snake
import crossy.slop.SnakeTreat
import crossy.slop.SnakeWay
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/** What the hand feels of a game. */
internal enum class SnakeFeel { TURN, WALL, CRASH, EAT, PLACE }

/** A game as it is being played: the rules and the time between two squares. Nothing moves unless somebody is
 *  looking, since whoever draws it says how much time has gone by. */
@Stable
internal class SnakeGame(
    private val pattern: SlopPattern, private val roll: () -> Double = Random::nextDouble, private val feel: (SnakeFeel) -> Unit = {},
) {
    var snake = Snake.on(pattern.size, pattern.blocks, roll = roll)
        private set

    /** Where every square of it was one step ago. */
    var before: List<Int> = snake.cells
        private set

    /** Share of the way to the next square. */
    var part = 0f
        private set
    var hasMoved by mutableStateOf(false)
        private set
    var isFrozen by mutableStateOf(false)
        private set

    /** The longest it has been. */
    var best by mutableIntStateOf(Snake.FIRST_LENGTH)
        private set

    /** Counts the frames there have been, so that each is drawn. */
    var frame by mutableIntStateOf(0)
        private set

    /** Seconds since it last ate and last crashed. */
    var sinceMeal = 9f
        private set
    var sinceCrash = 9f
        private set
    var lost: List<Int> = emptyList()
        private set

    val goes: Boolean get() = snake.way != null && !isFrozen

    /** Squares a second. A larger board has longer runs. */
    private val pace = if (pattern.size == 9) 5f else 6f

    fun steer(way: SnakeWay) {
        if (isFrozen) return
        snake = snake.turned(way) ?: return
        if (!hasMoved) {
            // The first swipe is answered at once.
            hasMoved = true
            part = 1f
        }
        feel(SnakeFeel.TURN)
    }

    /** Somebody would rather begin on another square. Only before the first move. */
    fun press(cell: Int): Boolean {
        if (hasMoved || isFrozen || !pattern.isOpen(cell)) return false
        snake = Snake.on(pattern.size, pattern.blocks, start = cell, roll = roll)
        before = snake.cells
        frame += 1
        feel(SnakeFeel.PLACE)
        return true
    }

    fun advance(seconds: Float) {
        if (!goes) return
        sinceMeal += seconds
        sinceCrash += seconds
        part += seconds * pace
        while (part >= 1) {
            part -= 1
            val was = snake
            snake = was.step(roll)
            val hurt = snake.crashes > was.crashes
            before = if (hurt) snake.cells else was.cells
            if (snake.isStalled && !was.isStalled) feel(SnakeFeel.WALL)
            if (hurt) {
                lost = snake.lost
                sinceCrash = 0f
                feel(SnakeFeel.CRASH)
            }
            if (snake.eaten > was.eaten) {
                sinceMeal = 0f
                feel(SnakeFeel.EAT)
            }
            if (snake.best > best) best = snake.best
        }
        frame += 1
    }

    /** The puzzle is ready. The square to start on, or null for somebody who never played. */
    fun freeze(): Int? {
        isFrozen = true
        return snake.head.takeIf { hasMoved }
    }
}

@Composable
internal fun SnakeView(game: SnakeGame, color: Color, isAwake: Boolean, modifier: Modifier = Modifier) {
    LaunchedEffect(game, isAwake, game.isFrozen, game.hasMoved) {
        if (!isAwake || game.isFrozen || !game.hasMoved) return@LaunchedEffect
        var last = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            // A screen that was away comes back to where it was.
            game.advance(minOf(0.1f, (now - last) / 1e9f))
            last = now
        }
    }
    Canvas(modifier.clearAndSetSemantics {}) {
        game.frame
        // In the web's units: 36 to a square.
        val wide = game.snake.size * UNIT
        withTransform({ scale(size.width / wide, size.height / wide, Offset.Zero) }) { snake(game, color) }
    }
}

private const val UNIT = 36f
private val INK = Color(0xff1b130c)
private val RIM = Color(0xff3a1804)

private val SnakeWay.look: Offset
    get() = when (this) {
        SnakeWay.UP -> Offset(0f, -1f)
        SnakeWay.RIGHT -> Offset(1f, 0f)
        SnakeWay.DOWN -> Offset(0f, 1f)
        SnakeWay.LEFT -> Offset(-1f, 0f)
    }

private fun DrawScope.snake(game: SnakeGame, color: Color) {
    val snake = game.snake
    val wide = snake.size * UNIT
    fun middle(cell: Int) = Offset((cell % snake.size + 0.5f) * UNIT, (cell / snake.size + 0.5f) * UNIT)
    // The short way between two squares, which can be out at one edge and in at the other.
    fun near(d: Float) = if (abs(d) > wide / 2) d - (if (d < 0) -wide else wide) else d
    fun near(d: Offset) = Offset(near(d.x), near(d.y))
    fun between(a: Int, b: Int, share: Float) = middle(a) + near(middle(b) - middle(a)) * share

    for (food in snake.food) withTransform({ middle(food.cell).let { translate(it.x, it.y) } }) { treat(food.treat) }
    // What a crash cost, going.
    val hurt = game.sinceCrash / 0.42f
    if (hurt < 1) {
        game.lost.forEachIndexed { i, cell ->
            val side = 18 * (1 - hurt)
            val at = middle(cell) + Offset(sin(i * 2.4f), cos(i * 1.7f)) * (16 * hurt)
            drawRect(color, at - Offset(side / 2, side / 2), Size(side, side), alpha = 1 - hurt)
        }
    }
    val share = if (game.goes) minOf(1f, game.part) else 1f
    val before = if (snake.isStalled || snake.way == null) snake.cells else game.before
    val head = if (before.first() == snake.head) middle(snake.head) else between(before.first(), snake.head, share)
    val line = mutableListOf(head)
    snake.cells.drop(1).mapTo(line, ::middle)
    if (before.last() != snake.cells.last() && snake.cells.size > 1) line += between(snake.cells.last(), before.last(), 1 - share)
    val body = Path().apply {
        moveTo(head.x, head.y)
        for ((was, at) in line.zipWithNext()) {
            val d = near(at - was)
            lineTo(was.x + d.x, was.y + d.y)
            // Out at one side, and in at the other.
            if ((d - (at - was)).getDistance() > 1) {
                moveTo(at.x - d.x, at.y - d.y)
                lineTo(at.x, at.y)
            }
        }
    }
    drawPath(body, INK, style = Stroke(23f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    drawPath(body, color, style = Stroke(19.5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    fun over(at: Float) = if (at < UNIT / 2) wide else if (at > wide - UNIT / 2) -wide else 0f
    for (at in setOf(head, head + Offset(over(head.x), over(head.y)))) {
        withTransform({
            translate(at.x, at.y)
            if (hurt < 1) rotate(sin(hurt * 2 * PI.toFloat()) * -11, Offset.Zero)
        }) { head(game, color) }
    }
}

private fun DrawScope.head(game: SnakeGame, color: Color) {
    val ate = game.sinceMeal / 0.26f
    if (ate < 1) drawCircle(SlopColors.gold2, 17 * (1 + ate * 1.1f), Offset.Zero, alpha = 1 - ate, style = Stroke(3f))
    val corner = Offset(-15.5f, -15.5f)
    drawRoundRect(color, corner, Size(31f, 31f), CornerRadius(6f))
    drawRoundRect(INK, corner, Size(31f, 31f), CornerRadius(6f), style = Stroke(2f))
    val look = game.snake.way?.look ?: Offset.Zero
    for (x in listOf(-7.2f, 7.2f)) {
        drawCircle(Color(0xfffffaf0), 6.2f, Offset(x, -2f))
        drawCircle(INK, 3.1f, Offset(x, -2f) + look * 3.4f)
    }
}

private fun oval(x: Float, y: Float, rx: Float, ry: Float) = Rect(x - rx, y - ry, x + rx, y + ry)

private fun DrawScope.oval(fill: Color, box: Rect, rim: Float = 0f) {
    drawOval(fill, box.topLeft, box.size)
    if (rim > 0) drawOval(RIM, box.topLeft, box.size, style = Stroke(rim))
}

private fun DrawScope.treat(kind: SnakeTreat) = when (kind) {
    SnakeTreat.HAM -> withTransform({ rotate(-29f, Offset.Zero) }) {
        val bone = Path().apply {
            addRect(Rect(7f, -2.6f, 16f, 2.6f))
            addOval(oval(16.6f, -2.6f, 2.9f, 2.9f))
            addOval(oval(16.6f, 2.6f, 2.9f, 2.9f))
        }
        drawPath(bone, RIM, style = Stroke(3f))
        drawPath(bone, Color(0xfffff6e0))
        oval(Color(0xffc23a4a), oval(-2f, 0f, 12.5f, 9.5f), rim = 1.6f)
        oval(Color(0xffffe3d8), oval(-4.5f, 0f, 8.6f, 7.6f))
        oval(Color(0xffff8f9f), oval(-4.5f, 0f, 6.6f, 5.7f))
        oval(Color(0xfffff6e0), oval(-4.5f, 0f, 1.9f, 1.9f))
    }
    SnakeTreat.SHRIMP -> {
        val shell = oval(0.6f, 1f, 7.6f, 7.6f)
        for ((tone, width) in listOf(RIM to 10.6f, Color(0xffff7a4d) to 7.8f)) {
            drawArc(tone, -146f, 248f, useCenter = false, shell.topLeft, shell.size, style = Stroke(width, cap = StrokeCap.Round))
        }
        for (degrees in listOf(-90, -45, 0, 45)) {
            val way = Offset(cos(degrees * PI / 180).toFloat(), sin(degrees * PI / 180).toFloat())
            drawLine(Color(0xffffd0b8), shell.center + way * 4.2f, shell.center + way * 11f, 1.5f)
        }
        val tail = Path().apply {
            moveTo(-1.5f, 8.6f)
            lineTo(-9f, 5.6f)
            lineTo(-6.6f, 9f)
            lineTo(-9.6f, 12.6f)
            close()
        }
        drawPath(tail, Color(0xffe6452a))
        drawPath(tail, RIM, style = Stroke(1.6f))
        val feelers = Path().apply {
            moveTo(-7f, -4.6f)
            quadraticTo(-13f, -8f, -12f, -13f)
            moveTo(-6f, -5f)
            quadraticTo(-9f, -11f, -5f, -14f)
        }
        drawPath(feelers, RIM, style = Stroke(1.3f))
        oval(RIM, oval(-4.6f, -5.2f, 1.5f, 1.5f))
    }
    SnakeTreat.CAN -> {
        val tin = Path().apply {
            moveTo(-9f, -8f)
            lineTo(-9f, 9f)
            quadraticTo(0f, 15f, 9f, 9f)
            lineTo(9f, -8f)
            close()
        }
        drawPath(tin, Color(0xffc80f22))
        drawRect(Color(0xffffd84d), Offset(-9f, -2.6f), Size(18f, 7f))
        drawPath(tin, RIM, style = Stroke(1.6f))
        oval(Color(0xffe8edf2), oval(0f, -8f, 9f, 3.4f), rim = 1.6f)
        oval(1.5f, -8.2f, 3.2f, 1.3f).let { drawOval(Color(0xff7c8894), it.topLeft, it.size, style = Stroke(1.6f)) }
    }
}
