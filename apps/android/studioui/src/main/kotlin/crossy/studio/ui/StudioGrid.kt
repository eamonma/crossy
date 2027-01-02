package crossy.studio.ui

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas as Drawing
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.drawFace

/**
 * The grid and the hands on it. Something that covers its foot, such as a keyboard, leaves the squares as large as they were:
 * what the maker is at is brought into sight. `restHeight` is the height it has with nothing over it.
 */
@Composable
internal fun StudioGrid(
    picture: GridPicture,
    paint: StudioPaint,
    hands: GridHands,
    motion: GridMotion,
    restHeight: Dp,
    name: String,
    at: String,
    actions: List<CustomAccessibilityAction>,
    onHold: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.clipToBounds()) {
        val (rows, cols) = picture.rows to picture.cols
        val (wide, high) = maxWidth.value to maxHeight.value
        var zoomed by remember(rows, cols) { mutableStateOf<GridCamera?>(null) }

        /** Somebody chose how large the squares are. Until then the grid has the size that suits its place, as that changes. */
        var isPinched by remember(rows, cols) { mutableStateOf(false) }
        val rest = remember(rows, cols, wide, restHeight) { GridCamera.initial(wide, restHeight.value, rows, cols) }
        // What is smaller than its place is in the middle of it, and the rest is held at its edges.
        fun settled(camera: GridCamera) = if (high >= restHeight.value) camera.clamped(wide, high, rows, cols) else camera.held(wide, high, rows, cols)
        val camera = settled((zoomed ?: rest).run { if (isPinched) this else copy(scale = rest.scale) })
        LaunchedEffect(picture.follows, high) {
            val (word, square) = picture.follows ?: return@LaunchedEffect
            camera.following(word, square, wide, high, rows, cols)?.let { zoomed = it.copy(scale = camera.scale) }
        }
        val latest by rememberUpdatedState(camera)
        val letters = remember(paint) { GridLetters(paint) }
        val buzz by rememberUpdatedState(onHold)
        val spoken = Modifier.semantics {
            contentDescription = name
            stateDescription = at
            liveRegion = LiveRegionMode.Polite
            customActions = actions
        }
        // A hand that is drawing starts at the grid's edge as often as not, where the system listens for Back. It gives way for as
        // much of an edge as it allows.
        val edges = if (hands.isDrawing) Modifier.systemGestureExclusion() else Modifier
        Drawing(
            Modifier.fillMaxSize().then(edges).then(spoken).pointerInput(rows, cols, wide, high, hands) {
                val place = object : GridPlace {
                    override fun square(at: Offset) = latest.cell(at.x / density, at.y / density, rows, cols)
                    override fun nearest(at: Offset): Int {
                        val side = GridModule.UNIT * latest.scale * density
                        val row = ((at.y - latest.offsetY * density) / side).toInt().coerceIn(0, rows - 1)
                        return row * cols + ((at.x - latest.offsetX * density) / side).toInt().coerceIn(0, cols - 1)
                    }

                    override fun moved(zoom: Float, from: Offset, to: Offset) {
                        isPinched = true
                        zoomed = latest.pinched(zoom, from.x / density, from.y / density, to.x / density, to.y / density, wide, high, rows, cols)
                    }
                }
                gridGestures(place, hands, onHold = { buzz() })
            },
        ) { drawStudioGrid(picture, paint, camera, letters, hands.stroke, motion) }
    }
}

/** As `clamped`, at the size it has: a place made smaller for a while does not make the squares smaller. */
private fun GridCamera.held(wide: Float, high: Float, rows: Int, cols: Int): GridCamera {
    fun axis(offset: Float, content: Float, room: Float) =
        if (content <= room) (room - content) / 2 else offset.coerceIn(room - content, 0f)
    return GridCamera(scale, axis(offsetX, GridCamera.boardWidth(cols) * scale, wide), axis(offsetY, GridCamera.boardHeight(rows) * scale, high))
}

/** The letters' pens, made once. */
internal class GridLetters(paint: StudioPaint) {
    private fun pen(color: Color, weight: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color.toArgb()
        typeface = Typeface.create(Typeface.DEFAULT, weight, false)
        textAlign = Paint.Align.CENTER
    }

    val own = pen(paint.ink, paint.ground.glyphWeight)
    val suggested = pen(paint.suggested, SUGGESTED_WEIGHT)
    val ownOnCursor = pen(paint.onCursor, paint.ground.glyphWeight)
    val warm = pen(paint.attention, SUGGESTED_WEIGHT)
    val inTheWay = pen(paint.trouble, paint.ground.glyphWeight)
    val suggestedOnCursor = pen(paint.onCursor.copy(alpha = 0.6f), SUGGESTED_WEIGHT)
    val number = pen(paint.number, NUMBER_WEIGHT).apply { textAlign = Paint.Align.LEFT }
    val numberOnCursor = pen(paint.onCursor.copy(alpha = 0.75f), NUMBER_WEIGHT).apply { textAlign = Paint.Align.LEFT }

    private companion object {
        const val SUGGESTED_WEIGHT = 400
        const val NUMBER_WEIGHT = 500
    }
}

private fun DrawScope.drawStudioGrid(picture: GridPicture, paint: StudioPaint, camera: GridCamera, letters: GridLetters, stroke: BlackStroke?, motion: GridMotion) {
    // Read here and nowhere else, so that a letter on its way draws the grid and composes nothing.
    motion.frame
    val scene = motion.scene?.takeIf { it.count == picture.puzzle.letters.size } ?: return
    // A stroke is drawn as it goes, and is the puzzle's once the finger lifts.
    val blocks = if (stroke == null) picture.blocks else if (stroke.adding) picture.blocks + stroke.shown else picture.blocks - stroke.shown
    val puzzle = picture.puzzle
    val cols = picture.cols
    val side = GridModule.UNIT * camera.scale * density
    val (left, top) = camera.offsetX * density to camera.offsetY * density
    val seen = camera.visibleCells(size.width / density, size.height / density, picture.rows, cols)
    fun corner(square: Int) = Offset(left + square % cols * side, top + square / cols * side)
    fun isSeen(square: Int) = square / cols in seen.rowStart until seen.rowEnd && square % cols in seen.colStart until seen.colEnd
    fun coat(squares: Collection<Int>, color: Color) {
        for (square in squares) if (isSeen(square) && square !in blocks) drawRect(color, corner(square), Size(side, side))
    }

    drawRect(
        paint.square, Offset(left + seen.colStart * side, top + seen.rowStart * side),
        Size((seen.colEnd - seen.colStart) * side, (seen.rowEnd - seen.rowStart) * side),
    )
    coat(puzzle.theme, paint.theme)
    coat(picture.stuck, paint.stuck)
    coat(picture.crossing, paint.crossing)
    coat(picture.entry, paint.entry)
    coat(puzzle.shaded, paint.shade)
    coat(picture.held.keys - picture.clash, paint.held)
    coat(picture.clash, paint.stuck)
    for (row in seen.rowStart until seen.rowEnd) for (col in seen.colStart until seen.colEnd) {
        val (square, light) = (row * cols + col).let { it to scene.light[it] }
        if (light > 0.02f && square !in blocks) drawRect(paint.light, corner(square), Size(side, side), alpha = light)
    }
    for (square in puzzle.circled) if (isSeen(square)) {
        drawCircle(paint.quiet, side * 0.45f, corner(square) + Offset(side / 2, side / 2), style = Stroke(maxOf(1f, side * 0.03f)))
    }
    for (row in seen.rowStart until seen.rowEnd) for (col in seen.colStart until seen.colEnd) {
        val square = row * cols + col
        if (square in puzzle.voids) drawRect(paint.canvas, corner(square), Size(side, side))
        if (square in picture.held) continue
        val isDrawn = stroke != null && square in stroke.shown
        if (isDrawn && !stroke!!.adding || !isDrawn && scene.black[square] < 0.01f) continue
        // One that autofill put in is loose in its square, like a tile nobody has pressed home. One on its way in grows from its
        // middle, and one on its way out shrinks to it.
        val wide = if (isDrawn) side else side * scene.side(square)
        val color = if (isDrawn || paint.ground.isDark) paint.block else lerp(paint.block, paint.suggested, scene.loose[square])
        val inset = (side - wide) / 2
        drawRect(color, corner(square) + Offset(inset, inset), Size(wide, wide), alpha = if (isDrawn) 1f else (scene.black[square] * 1.6f).coerceAtMost(1f))
    }
    picture.cursor?.takeIf(::isSeen)?.let { cursor ->
        if (cursor !in blocks) drawRect(paint.cursor, corner(cursor), Size(side, side))
        else drawRect(paint.cursor, corner(cursor) + Offset(side * 0.06f, side * 0.06f), Size(side * 0.88f, side * 0.88f), style = Stroke(side * 0.1f))
    }

    for (square in picture.ends) if (isSeen(square)) {
        drawRect(paint.block.copy(alpha = 0.7f), corner(square) + Offset(side * 0.16f, side * 0.16f), Size(side * 0.68f, side * 0.68f))
    }
    for (square in picture.area) if (isSeen(square)) drawRect(paint.area, corner(square), Size(side, side))

    val hair = maxOf(1f, 0.75f * density)
    for (col in seen.colStart..seen.colEnd) {
        val x = left + col * side
        drawLine(paint.lattice, Offset(x, top + seen.rowStart * side), Offset(x, top + seen.rowEnd * side), hair)
    }
    for (row in seen.rowStart..seen.rowEnd) {
        val y = top + row * side
        drawLine(paint.lattice, Offset(left + seen.colStart * side, y), Offset(left + seen.colEnd * side, y), hair)
    }

    val canvas = drawContext.canvas.nativeCanvas
    val small = side * NUMBER
    letters.number.textSize = small
    letters.numberOnCursor.textSize = small
    for (row in seen.rowStart until seen.rowEnd) for (col in seen.colStart until seen.colEnd) {
        val square = row * cols + col
        val held = picture.held[square]
        if (square in blocks && held == null) continue
        val at = corner(square)
        val isCursor = square == picture.cursor
        picture.numbers[square]?.let {
            canvas.drawText(it, at.x + side * 0.07f, at.y + side * 0.04f + small * 0.9f, if (isCursor) letters.numberOnCursor else letters.number)
        }
        if (held != null) {
            val pen = if (square in picture.clash) letters.inTheWay else letters.ownOnCursor
            canvas.write(held, at, side, pen, 1f)
            // A rebus is open: what is typed goes on in this square.
            if (isCursor) drawLine(pen.toComposeColor(), at + Offset(side * 0.2f, side * 0.9f), at + Offset(side * 0.8f, side * 0.9f), side * 0.05f)
            continue
        }
        val ghost = scene.ghostInk[square] * (1 - scene.ink[square])
        if (ghost > 0.03f) canvas.write(scene.ghost[square], at, side, letters.suggested, ghost * 0.9f)
        val ink = scene.ink[square]
        if (ink > 0.02f) {
            val (letter, own) = scene.letter[square] to scene.own[square]
            // A letter comes up into its square as it darkens, warm while it is new. The maker's own are never warm.
            val from = if (motion.hasLessMotion) at else at + Offset(0f, (1 - ink) * side * 0.1f)
            if (own < 0.98f) canvas.write(letter, from, side, if (isCursor) letters.suggestedOnCursor else letters.suggested, ink * (1 - own))
            if (own > 0.02f) canvas.write(letter, from, side, if (isCursor) letters.ownOnCursor else letters.own, ink * own)
            val warm = scene.fresh[square] * (1 - own) * ink
            if (warm > 0.03f && !isCursor) canvas.write(letter, from, side, letters.warm, warm * 0.85f)
        } else if (square in picture.few && !isCursor) {
            drawCircle(paint.attention, side * 0.065f, at + Offset(side * 0.86f, side * 0.15f))
        }
        if (square in puzzle.locked) {
            val corner = Path().apply {
                moveTo(at.x + side, at.y + side * 0.76f)
                lineTo(at.x + side, at.y + side)
                lineTo(at.x + side * 0.76f, at.y + side)
                close()
            }
            drawPath(corner, paint.quiet)
        }
    }
}

private fun Paint.toComposeColor() = Color(color)

private fun Canvas.write(letter: String, at: Offset, side: Float, pen: Paint, ink: Float) {
    val whole = pen.alpha
    pen.alpha = (whole * ink).toInt()
    drawFace(this, letter, at.x, at.y, side, pen)
    pen.alpha = whole
}

/** A number's size in its square. */
private const val NUMBER = 0.28f
