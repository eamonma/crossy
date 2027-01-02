package crossy.studio.ui

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.drawFace

/**
 * The grid and the hands on it: a press takes the cursor to a square, two fingers zoom, and one moves a grid that is larger
 * than its place. Something that covers its foot, such as a keyboard, leaves the squares as large as they were: what the
 * maker is at is brought into sight. `restHeight` is the height it has with nothing over it.
 */
@Composable
internal fun StudioGrid(
    picture: GridPicture,
    paint: StudioPaint,
    restHeight: Dp,
    name: String,
    at: String,
    onSquare: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.clipToBounds()) {
        val (rows, cols) = picture.rows to picture.cols
        val (wide, high) = maxWidth.value to maxHeight.value
        var zoomed by remember(rows, cols) { mutableStateOf<GridCamera?>(null) }
        val rest = remember(rows, cols, wide, restHeight) { GridCamera.initial(wide, restHeight.value, rows, cols) }
        // What is smaller than its place is in the middle of it, and the rest is held at its edges.
        fun settled(camera: GridCamera) = if (high >= restHeight.value) camera.clamped(wide, high, rows, cols) else camera.held(wide, high, rows, cols)
        val camera = settled(zoomed ?: rest)
        LaunchedEffect(picture.cursor, picture.entry, high) {
            val cursor = picture.cursor ?: return@LaunchedEffect
            camera.following(picture.entry, cursor, wide, high, rows, cols)?.let { zoomed = it.copy(scale = camera.scale) }
        }
        val latest by rememberUpdatedState(camera)
        val press by rememberUpdatedState(onSquare)
        val letters = remember(paint) { GridLetters(paint) }
        Canvas(
            Modifier.fillMaxSize()
                .semantics {
                    contentDescription = name
                    stateDescription = at
                    liveRegion = LiveRegionMode.Polite
                }
                .pointerInput(rows, cols) {
                    detectTapGestures { p -> latest.cell(p.x / density, p.y / density, rows, cols)?.let { press(it) } }
                }
                .pointerInput(rows, cols, wide, high) {
                    awaitEachGesture {
                        awaitFirstDown(requireUnconsumed = false)
                        do {
                            val event = awaitPointerEvent()
                            val middle = event.calculateCentroid(useCurrent = false)
                            val (zoom, pan) = event.calculateZoom() to event.calculatePan()
                            if (middle == Offset.Unspecified || zoom == 1f && pan == Offset.Zero) continue
                            val now = middle + pan
                            zoomed = latest.pinched(
                                zoom, middle.x / density, middle.y / density, now.x / density, now.y / density, wide, high, rows, cols,
                            )
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        } while (event.changes.any { it.pressed })
                    }
                },
        ) { drawStudioGrid(picture, paint, camera, letters) }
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
    val suggestedOnCursor = pen(paint.onCursor.copy(alpha = 0.6f), SUGGESTED_WEIGHT)
    val number = pen(paint.number, NUMBER_WEIGHT).apply { textAlign = Paint.Align.LEFT }
    val numberOnCursor = pen(paint.onCursor.copy(alpha = 0.75f), NUMBER_WEIGHT).apply { textAlign = Paint.Align.LEFT }

    private companion object {
        const val SUGGESTED_WEIGHT = 400
        const val NUMBER_WEIGHT = 500
    }
}

private fun DrawScope.drawStudioGrid(picture: GridPicture, paint: StudioPaint, camera: GridCamera, letters: GridLetters) {
    val puzzle = picture.puzzle
    val cols = picture.cols
    val side = GridModule.UNIT * camera.scale * density
    val (left, top) = camera.offsetX * density to camera.offsetY * density
    val seen = camera.visibleCells(size.width / density, size.height / density, picture.rows, cols)
    fun corner(square: Int) = Offset(left + square % cols * side, top + square / cols * side)
    fun isSeen(square: Int) = square / cols in seen.rowStart until seen.rowEnd && square % cols in seen.colStart until seen.colEnd
    fun coat(squares: Collection<Int>, color: Color) {
        for (square in squares) if (isSeen(square) && square !in picture.blocks) drawRect(color, corner(square), Size(side, side))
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
    for (square in puzzle.circled) if (isSeen(square)) {
        drawCircle(paint.quiet, side * 0.45f, corner(square) + Offset(side / 2, side / 2), style = Stroke(maxOf(1f, side * 0.03f)))
    }
    for (square in picture.blocks) if (isSeen(square)) {
        // One that autofill put in is loose in its square, like a tile nobody has pressed home.
        val isLoose = square in puzzle.suggestedBlocks
        val inset = if (isLoose) side * LOOSE else 0f
        val color = if (isLoose && !paint.ground.isDark) paint.suggested else paint.block
        drawRect(if (square in puzzle.voids) paint.canvas else color, corner(square) + Offset(inset, inset), Size(side - inset * 2, side - inset * 2))
    }
    picture.cursor?.takeIf(::isSeen)?.let { cursor ->
        if (cursor !in picture.blocks) drawRect(paint.cursor, corner(cursor), Size(side, side))
        else drawRect(paint.cursor, corner(cursor) + Offset(side * 0.06f, side * 0.06f), Size(side * 0.88f, side * 0.88f), style = Stroke(side * 0.1f))
    }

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
        if (square in picture.blocks) continue
        val at = corner(square)
        val isCursor = square == picture.cursor
        picture.numbers[square]?.let {
            canvas.drawText(it, at.x + side * 0.07f, at.y + side * 0.04f + small * 0.9f, if (isCursor) letters.numberOnCursor else letters.number)
        }
        val letter = puzzle.letters[square]
        if (letter.isNotEmpty()) {
            val isSuggested = square in puzzle.suggested
            val pen = when {
                isCursor -> if (isSuggested) letters.suggestedOnCursor else letters.ownOnCursor
                else -> if (isSuggested) letters.suggested else letters.own
            }
            drawFace(canvas, letter, at.x, at.y, side, pen)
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

/** How far in from its square's edge a suggested black square stands. */
private const val LOOSE = 0.13f

/** A number's size in its square. */
private const val NUMBER = 0.28f
