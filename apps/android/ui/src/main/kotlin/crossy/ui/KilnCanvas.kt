// The porcelain board in one canvas (design/post-game/ENDGAME.md 5.9; the board fired late and the
// animals, owner rulings 2026-12-19). One Compose Canvas draws the board's squares and letters, every
// tile and every animal: a tile is one cached bitmap (KilnSprites), a glaze on its way that bitmap
// over the bisque at its amount, a letter one text call with a paint set once. The web measured a
// node a tile at 56 ms a frame for a 225-tile wave on a mid phone and one canvas at 12 to 15 ms; this
// is the same shape.
//
// The order, as the stage layers it: the plain board, the flush tiles, the stage's veil over each
// square, the lifted tiles' shadows and faces (highest last), then the animals. A squareless title's
// spare tile and its animal stand in the caption band, outside the board.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas as NativeCanvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import crossy.design.Glazes
import crossy.design.RGBColor
import crossy.store.endgame.Animals
import crossy.store.endgame.Kiln
import crossy.store.endgame.Reveal
import crossy.ui.hands.BoardHand
import crossy.ui.hands.LocalFinishedHands
import crossy.ui.hands.drawHand
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/** Where an animal stands. */
internal sealed interface AnimalSpot {
    /** On a square of the board, its tile [lift] up. */
    data class OnSquare(val cell: Int, val lift: Double = 0.0) : AnimalSpot

    /** On the shelf under a board with no black square free, this many from the left. */
    data class OnShelf(val index: Int) : AnimalSpot

    /** On a spare tile in the caption band: its centre and side, in px, in the canvas. */
    data class InBand(val x: Float, val y: Float, val side: Float) : AnimalSpot
}

/** One animal in one frame. */
internal data class AnimalAt(
    val kind: String,
    val spot: AnimalSpot,
    /** The thrown frame while it is made; null once it stands. */
    val frame: Int?,
    val opacity: Double,
    val shadow: Double,
    val pour: Double,
    val sx: Double = 1.0,
    val sy: Double = 1.0,
    /** Four fifths at rest, and lower in its square. */
    val scale: Double = 1.0,
    val sit: Double = Animals.SIT,
)

/** A squareless title's spare tile in the band. */
internal data class SpareAt(val x: Float, val y: Float, val side: Float, val opacity: Double, val lift: Double)

/** Everything the kiln draws in one frame. */
internal class KilnPicture(
    val frame: Kiln.Frame,
    /** The stage's veil over each square, 0 to 1. */
    val veil: (Int) -> Double = { 0.0 },
    /** How much of the plain board under the porcelain shows: it goes with the stage at rest. */
    val boardAlpha: Float = 1f,
    val animals: List<AnimalAt> = emptyList(),
    val spare: SpareAt? = null,
    /** The board's flinch, px. */
    val flinch: Float = 0f,
)

/** Every coat a reveal may glaze in, for its sprites to be made before they are needed. */
internal fun coatsOf(seq: Reveal.Sequence?, owners: (Int) -> String?, cells: Int): Set<Kiln.Coat> {
    val out = linkedSetOf<Kiln.Coat>(Kiln.Coat.Clay, Kiln.Coat.Ink)
    seq?.cards?.forEach { if (it.kind == Reveal.CardKind.TITLE && it.userIds.isNotEmpty()) out += Kiln.Coat.Worn(it.userIds) }
    for (c in 0 until cells) out += Kiln.Coat.Own(owners(c))
    return out
}

/**
 * The porcelain board. [boardX], [boardY] and [cellPx] place the board in this canvas (px); [letters]
 * are the finished board's. [picture] is read every frame.
 */
@Composable
internal fun KilnCanvas(
    geometry: GridGeometry,
    ground: GridGround,
    people: EndgamePeople,
    letters: Map<Int, String>,
    boardX: Float,
    boardY: Float,
    cellPx: Float,
    coats: Set<Kiln.Coat>,
    kinds: List<String>,
    modifier: Modifier,
    picture: () -> KilnPicture,
) {
    val context = LocalContext.current
    val stills = remember { KilnStills.tile(context) }
    val sprites = remember(stills) { KilnSprites(stills) }
    val hands = LocalFinishedHands.current
    val painter = remember(ground, cellPx, people, sprites, hands) { KilnPainter(KilnPaint(ground, cellPx), sprites, stills, people, hands) }
    val tilePx = sprites.sideFor(cellPx)
    // The sprites, made off the main thread before the waves need them.
    LaunchedEffect(sprites, tilePx, coats, people) {
        withContext(Dispatchers.Default) { for (coat in coats) sprites.tile(coatColors(coat, people), tilePx) }
    }
    LaunchedEffect(sprites, kinds, cellPx) {
        withContext(Dispatchers.Default) {
            val px = figurePx(cellPx)
            for (kind in kinds) {
                val a = KilnStills.animal(context, kind) ?: continue
                for (l in 0..12) sprites.figure(kind, a, l, px)
            }
        }
    }
    Canvas(modifier.clearAndSetSemantics {}) {
        val p = picture()
        drawIntoCanvas { c ->
            val n = c.nativeCanvas
            n.save()
            n.translate(boardX, boardY + p.flinch)
            painter.board(n, p, geometry, letters, cellPx)
            n.restore()
            p.spare?.let { painter.spare(n, it) }
            for (a in p.animals) {
                val stillsOf = KilnStills.animal(context, a.kind) ?: continue
                painter.animal(n, a, stillsOf, geometry, boardX, boardY + p.flinch, cellPx)
            }
        }
    }
}

/** The paints and type a board is drawn with, set once. */
internal class KilnPaint(ground: GridGround, cell: Float) {
    val s = cell / GridModule.UNIT
    val square = Paint().apply { color = ground.board.cell.argb }
    val block = Paint().apply { color = ground.board.block.argb }
    val line = Paint().apply {
        color = ground.board.gridLine.argb
        strokeWidth = maxOf(GridModule.HAIRLINE * s, 1f)
    }
    val veil = Paint().apply { color = ground.tokens.canvas.argb }
    /** By night the resting porcelain takes the room's low key: lights off by moonlight. */
    val moon = if (ground.isDark) MOON else 0.0
    val bitmap = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val face = Typeface.create(Typeface.DEFAULT, ground.glyphWeight, false)
    val letter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ground.tokens.ink.argb
        typeface = face
        textAlign = Paint.Align.CENTER
    }
    /** The letter on a tile: dark on bisque and on every glaze. */
    val tileLetter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = TILE_INK
        typeface = Typeface.create(Typeface.DEFAULT, 600, false)
        textAlign = Paint.Align.CENTER
    }
    val number = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ground.board.number.argb
        textSize = GridModule.NUMBER_FONT_SIZE * s
    }
    val tileNumber = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = TILE_INK
        textSize = GridModule.NUMBER_FONT_SIZE * s
    }
    val shelf = Paint().apply { color = ground.board.gridLine.argb }

    companion object {
        const val TILE_INK = 0xFF17161A.toInt()
        private const val MOON = 0.16
    }
}

internal fun coatColors(coat: Kiln.Coat, people: EndgamePeople): List<RGBColor> = when (coat) {
    Kiln.Coat.Clay -> emptyList()
    Kiln.Coat.Ink -> listOf(Glazes.INK)
    is Kiln.Coat.Own -> listOf(Glazes.thin(people.glazeOf(coat.userId)))
    is Kiln.Coat.Worn -> coat.userIds.map(people::glazeOf)
}

private fun figurePx(cellPx: Float): Int = (Animals.FRAME * cellPx * 1.12).roundToInt().coerceAtLeast(16)

/** Draws a frame of the kiln: the board, its tiles, the spare tile and the animals. */
private class KilnPainter(
    private val paint: KilnPaint,
    private val sprites: KilnSprites,
    private val stills: TileStills,
    private val people: EndgamePeople,
    private val hands: Map<Int, BoardHand>,
) {
    private val colorsOf = HashMap<Kiln.Coat, List<RGBColor>>()
    private val covered = HashSet<Int>()
    private val tiled = HashSet<Int>()
    private val dst = RectF()

    fun board(n: NativeCanvas, p: KilnPicture, geometry: GridGeometry, letters: Map<Int, String>, cell: Float) {
        val cols = geometry.cols
        val rows = geometry.rows
        covered.clear()
        tiled.clear()
        for (t in p.frame.under) {
            if (t.opacity >= 0.999) covered += t.cell
            if (t.opacity > 0) tiled += t.cell
        }
        // The plain board under the porcelain: it shows in the sockets the lifted tiles leave.
        if (p.boardAlpha > 0f) {
            val a = (255 * p.boardAlpha).roundToInt()
            paint.square.alpha = a
            paint.block.alpha = a
            paint.line.alpha = a
            paint.letter.alpha = a
            paint.number.alpha = a
            for (c in 0 until cols * rows) {
                if (c in covered) continue
                val x = (c % cols) * cell
                val y = (c / cols) * cell
                n.drawRect(x, y, x + cell, y + cell, if (c in geometry.blocks) paint.block else paint.square)
            }
            for (i in 0..cols) n.drawLine(i * cell, 0f, i * cell, rows * cell, paint.line)
            for (j in 0..rows) n.drawLine(0f, j * cell, cols * cell, j * cell, paint.line)
            for ((c, number) in geometry.numbers) {
                if (c in geometry.blocks || c in covered) continue
                n.drawText(number.toString(), (c % cols) * cell + GridModule.NUMBER_LEADING * paint.s, (c / cols) * cell + GridModule.NUMBER_BASELINE * paint.s, paint.number)
            }
            for ((c, v) in letters) {
                if (c in covered || c in geometry.blocks || v.isEmpty()) continue
                letter(n, c, v, (c % cols) * cell, (c / cols) * cell, cell, paint.letter)
            }
        }
        tiles(n, p.frame.under, geometry, letters, cell, shadows = false)
        // The stage's veil, each square by its own amount, and the night's low key on the porcelain.
        for (c in 0 until cols * rows) {
            val v = maxOf(p.veil(c), if (c in tiled) paint.moon else 0.0)
            if (v <= 0) continue
            paint.veil.alpha = (255 * v.coerceAtMost(1.0)).roundToInt()
            val x = (c % cols) * cell
            val y = (c / cols) * cell
            n.drawRect(x, y, x + cell, y + cell, paint.veil)
        }
        tiles(n, p.frame.over, geometry, letters, cell, shadows = true)
    }

    /** In the hand it was written in (D54), on a tile as it was on the square, or in print. */
    private fun letter(n: NativeCanvas, c: Int, value: String, left: Float, top: Float, cell: Float, paint: Paint) {
        val hand = hands[c]
        if (hand != null) drawHand(n, hand, left, top, cell, paint) else drawFace(n, value, left, top, cell, paint)
    }

    private fun tiles(
        n: NativeCanvas,
        tiles: List<Kiln.Tile>,
        geometry: GridGeometry,
        letters: Map<Int, String>,
        cell: Float,
        shadows: Boolean,
    ) {
        if (tiles.isEmpty()) return
        val cols = geometry.cols
        val px = sprites.sideFor(cell)
        val bisque = sprites.tile(emptyList(), px)
        val side = KilnSprites.FRAME * cell
        if (shadows) {
            val shadow = stills.shadow
            for (t in tiles) {
                if (t.lift <= 0 || t.opacity <= 0) continue
                val off = CAST * (t.lift.toFloat() - 1) * cell
                val cx = (t.cell % cols + 0.5f) * cell + off
                val cy = (t.cell / cols + 0.5f) * cell + off
                paint.bitmap.alpha = (255 * t.opacity * t.lift).roundToInt().coerceIn(0, 255)
                dst.set(cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
                n.drawBitmap(shadow, null, dst, paint.bitmap)
            }
        }
        val sorted = if (shadows) tiles.sortedBy { it.lift } else tiles
        for (t in sorted) {
            if (t.opacity <= 0) continue
            val lift = t.lift.toFloat()
            val scale = 1 + KilnSprites.GROW * lift
            val cx = (t.cell % cols + 0.5f + LEAN_X * lift) * cell
            val cy = (t.cell / cols + 0.5f + LEAN_Y * lift) * cell
            n.save()
            n.translate(cx, cy)
            if (t.turn != 0.0) n.rotate(t.turn.toFloat())
            n.scale(scale, scale)
            val half = side / 2
            dst.set(-half, -half, half, half)
            val colors = colorsOf.getOrPut(t.coat) { coatColors(t.coat, people) }
            val op = t.opacity.toFloat()
            if (t.glaze < 1 || colors.isEmpty()) {
                paint.bitmap.alpha = (255 * op).roundToInt()
                n.drawBitmap(bisque, null, dst, paint.bitmap)
            }
            if (t.glaze > 0 && colors.isNotEmpty()) {
                paint.bitmap.alpha = (255 * op * t.glaze.toFloat()).roundToInt()
                n.drawBitmap(sprites.tile(colors, px), null, dst, paint.bitmap)
            }
            val v = letters[t.cell]
            if (!v.isNullOrEmpty()) {
                paint.tileLetter.alpha = (255 * op).roundToInt()
                letter(n, t.cell, v, -cell / 2, -cell / 2, cell, paint.tileLetter)
            }
            geometry.numbers[t.cell]?.let { num ->
                paint.tileNumber.alpha = (255 * op * 0.55f).roundToInt()
                n.drawText(num.toString(), -cell / 2 + GridModule.NUMBER_LEADING * paint.s + 0.03f * cell, -cell / 2 + GridModule.NUMBER_BASELINE * paint.s + 0.03f * cell, paint.tileNumber)
            }
            n.restore()
        }
    }

    fun spare(n: NativeCanvas, s: SpareAt) {
        if (s.opacity <= 0) return
        val lift = s.lift.toFloat()
        val side = KilnSprites.FRAME * s.side * (1 + KilnSprites.GROW * lift)
        val cx = s.x + LEAN_X * lift * s.side
        val cy = s.y + LEAN_Y * lift * s.side
        val off = CAST * (lift - 1) * s.side
        paint.bitmap.alpha = (255 * s.opacity * s.lift).roundToInt().coerceIn(0, 255)
        val base = KilnSprites.FRAME * s.side
        n.drawBitmap(stills.shadow, null, RectF(s.x + off - base / 2, s.y + off - base / 2, s.x + off + base / 2, s.y + off + base / 2), paint.bitmap)
        paint.bitmap.alpha = (255 * s.opacity).roundToInt()
        n.drawBitmap(stills.bisque, null, RectF(cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2), paint.bitmap)
    }

    fun animal(
        n: NativeCanvas,
        a: AnimalAt,
        stills: AnimalStills,
        geometry: GridGeometry,
        boardX: Float,
        boardY: Float,
        cell: Float,
    ) {
        if (a.opacity <= 0) return
        // Where its foot is, and the side of a square there.
        val (fx, fy, sq) = when (val s = a.spot) {
            is AnimalSpot.OnSquare -> {
                val lift = s.lift.toFloat()
                val grow = 1 + KilnSprites.GROW * lift
                Triple(
                    boardX + (s.cell % geometry.cols + 0.5f + LEAN_X * lift) * cell,
                    boardY + (s.cell / geometry.cols + 0.5f + LEAN_Y * lift + a.sit.toFloat() * grow) * cell,
                    cell * grow,
                )
            }
            is AnimalSpot.OnShelf -> {
                // The shelf: a hairline under the board, the animals along it from the left.
                val shelfY = boardY + geometry.rows * cell + SHELF_DROP * cell
                n.drawRect(boardX, shelfY, boardX + geometry.cols * cell, shelfY + maxOf(1f, 0.02f * cell), paint.shelf)
                Triple(boardX + (0.6f + SHELF_STEP * s.index) * cell * SHELF_SCALE, shelfY, cell * SHELF_SCALE)
            }
            is AnimalSpot.InBand -> Triple(s.x, s.y + Animals.SIT.toFloat() * s.side, s.side)
        }
        val scale = a.scale.toFloat()
        val side = KilnSprites.FRAME * sq * scale
        if (a.shadow > 0) {
            paint.bitmap.alpha = (255 * 0.6 * a.shadow * a.opacity).roundToInt().coerceIn(0, 255)
            n.drawBitmap(stills.shadow, null, RectF(fx - side / 2, fy - side / 2, fx + side / 2, fy + side / 2), paint.bitmap)
        }
        val w = side * a.sx.toFloat()
        val h = side * a.sy.toFloat()
        val top = fy - Animals.FOOT_Y.toFloat() * h
        val dst = RectF(fx - w / 2, top, fx + w / 2, top + h)
        paint.bitmap.alpha = (255 * a.opacity).roundToInt()
        val frame = a.frame
        if (frame != null) {
            val px = stills.thrown.width / Animals.COLUMNS
            val sx = (frame % Animals.COLUMNS) * px
            val sy = (frame / Animals.COLUMNS) * px
            n.drawBitmap(stills.thrown, Rect(sx, sy, sx + px, sy + px), dst, paint.bitmap)
            return
        }
        n.drawBitmap(sprites.figure(a.kind, stills, sprites.level(a.pour), figurePx(cell)), null, dst, paint.bitmap)
    }
}

/** Up, a tile leans away from the key light, at the upper left; its shadow lies down and right. */
private const val LEAN_X = -0.03f
private const val LEAN_Y = -0.06f
private const val CAST = 0.13f
/** The shelf under a board with no black square: a little under it, the animals at half a square. */
private const val SHELF_DROP = 0.55f
private const val SHELF_SCALE = 0.6f
private const val SHELF_STEP = 1.4f

/**
 * The finish fired late (owner ruling 2026-12-19): the board turns to bisque in one wave from the top
 * left, the blocks to ink, in place of the bloom, where the titles will play or a TV in the room will
 * stage them. [startedAt] is the finish on [reactionNow]'s clock. The reveal's board takes over from
 * it where it ends, the same porcelain.
 */
@Composable
fun KilnFinish(
    geometry: GridGeometry,
    ground: GridGround,
    people: EndgamePeople,
    letters: Map<Int, String>,
    startedAt: Double,
    reduceMotion: Boolean,
    modifier: Modifier,
    /** The review lab's stills: the wave held at this second after the finish. */
    holdAt: Double? = null,
) {
    val board = remember(geometry) { Kiln.Board(geometry.cols, geometry.rows, geometry.blocks) }
    var since by remember(startedAt, holdAt) { mutableDoubleStateOf(holdAt ?: (reactionNow() - startedAt)) }
    LaunchedEffect(startedAt, holdAt) {
        if (holdAt != null) return@LaunchedEffect
        val end = Kiln.F0 + Kiln.waveLength(Kiln.SPREAD) + 0.1
        while (since < end) {
            withFrameNanos { }
            since = reactionNow() - startedAt
        }
    }
    val coats = remember { setOf<Kiln.Coat>(Kiln.Coat.Clay, Kiln.Coat.Ink) }
    BoxWithConstraints(modifier) {
        val cellPx = with(LocalDensity.current) { (maxWidth / geometry.cols).toPx() }
        KilnCanvas(geometry, ground, people, letters, 0f, 0f, cellPx, coats, emptyList(), Modifier.fillMaxSize()) {
            KilnPicture(Kiln.Frame(Kiln.finish(board, since, reduceMotion), emptyList()))
        }
    }
}
