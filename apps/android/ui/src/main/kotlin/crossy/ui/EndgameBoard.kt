// The endgame's stage (design/post-game/ENDGAME-SURFACE.md section 4): how a square is drawn while
// the play, a step or a word detail has the board. It follows the solve board's conventions (the
// 36-unit module, BoardTokens, the lattice, numbers and glyph weights of CrossyGrid) and draws in one
// Canvas pass from [StageState], which the play writes once per frame. Nothing here keeps a clock
// of its own for the position: the board shows the position it is handed, so the board, the log and
// the captions stay one position (EndgamePlay draws all three from one `Player.frame`).
//
//   empty             the bare square
//   a correct letter  the letter over a wash of the square's owner's colour at 0.3, whoever typed
//                     the standing letter
//   a wrong letter    the letter inside a ring in the typist's colour: inset 2.6, stroke 2.4,
//                     corner radius 2, no wash
//   lit               an ink outline around the lit squares taken together, every other square
//                     veiled by the ground (0.36, 0.42 dark; 0.70 and 0.72 for a word alone)
//   a pick, at rest   an ink dot, radius 2, centred 6.5 in from the top and right edges, at 0.85
//
// Right and wrong differ by fill against ring; identity colours are the only chroma. INV-6: the
// letters drawn are keystrokes a member typed (or the game view's finished board); no solution.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import crossy.protocol.EndgameKeystroke
import crossy.store.endgame.PlayLog
import crossy.ui.hands.LocalFinishedHands
import crossy.ui.hands.drawHand
import crossy.ui.personalities.PersonalityLight
import crossy.ui.personalities.PersonalityPaint
import crossy.ui.personalities.rememberPersonalityLooks

/** The stage's numbers, in module units of a 36-unit square, and its timings. */
internal object Stage {
    const val WASH_ALPHA = 0.3f
    const val RING_INSET = 2.6f
    const val RING_STROKE = 2.4f
    const val RING_RADIUS = 2f
    const val LIT_STROKE = 2.6f
    const val VEIL_LIGHT = 0.36f
    const val VEIL_DARK = 0.42f
    const val VEIL_STRONG_LIGHT = 0.70f
    const val VEIL_STRONG_DARK = 0.72f
    const val DOT_RADIUS = 2f
    const val DOT_INSET = 6.5f
    const val DOT_ALPHA = 0.85f
    /** A square that changes fades over this, ease-out. Under a finger it does not fade. */
    const val FADE_NANOS = 140_000_000L
    /** The flash: the actor's colour over the square at 0.9, fading out over 300 ms. */
    const val FLASH_ALPHA = 0.9f
    const val FLASH_NANOS = 300_000_000L
    /** More keystrokes than this in one frame is a jump, and a jump does not flash. */
    const val FLASH_MOST = 3

}

/** How a position change is shown. */
enum class StageMotion {
    /** Squares fade over 140 ms; erasures and landings on another person's letter flash. Play. */
    PLAY,

    /** Squares fade, nothing flashes: a glide, a scrub that has settled. */
    FADE,

    /** Squares change at once: a finger drives, or a step lands. */
    INSTANT,
}

/**
 * What the board shows, written by whoever has the board (the play, a step, the list, a word's
 * replay) and read by [EndgameBoard] in its draw. A plain holder: position and light are snapshot
 * state so a write redraws the Canvas and nothing else.
 */
@Stable
class StageState(private val log: PlayLog?) {
    /** The position the board shows (keystrokes landed). */
    var pos by mutableStateOf(log?.count?.toDouble() ?: 0.0)
        private set

    /** The squares lit, outlined in ink with the rest veiled; empty lights nothing. */
    var lit by mutableStateOf<Set<Int>>(emptySet())
        private set

    /** A word replaying alone: the veil is heavy. */
    var strong by mutableStateOf(false)
        private set

    /** The rest of the board dims around the lit squares: at rest, and for a word replaying alone.
     *  While the replay plays the outline is the highlight (ENDGAME-SURFACE.md section 2.8, rule 8). */
    var veiled by mutableStateOf(true)

    /** At rest the pick dots show; anywhere else they do not. */
    var atRest by mutableStateOf(true)

    /** Squares the word detail paints on its own: a square here shows this keystroke (null for
     *  empty) whatever the position says. */
    var override by mutableStateOf<Map<Int, EndgameKeystroke?>?>(null)
        private set

    /** The frame clock the fades and flashes are drawn against. */
    var clock by mutableLongStateOf(0L)
        internal set

    /** Bumped on every change that may start a fade or a flash, so the board's frame loop wakes. */
    var version by mutableIntStateOf(0)
        private set

    internal val changedAt = HashMap<Int, Long>()
    internal val flashes = HashMap<Int, Pair<String, Long>>()
    internal var busyUntil = 0L

    /** Show a position. `now` is the frame's time in nanos (System.nanoTime's base). */
    fun show(position: Double, motion: StageMotion, now: Long = System.nanoTime()) {
        val log = log ?: return
        val before = log.indexAt(pos)
        val after = log.indexAt(position)
        pos = position
        clock = now
        if (before == after) return
        if (motion != StageMotion.INSTANT) {
            for (cell in log.touched(before, after)) changedAt[cell] = now
            busyUntil = maxOf(busyUntil, now + Stage.FADE_NANOS)
        } else {
            for (cell in log.touched(before, after)) changedAt.remove(cell)
        }
        // The flash: in forward play, a keystroke that erases a letter or lands on another person's.
        if (motion == StageMotion.PLAY && after > before && after - before <= Stage.FLASH_MOST) {
            for (i in before until after) {
                val e = log.events[i]
                val prior = log.standing(e.cell, i) ?: continue
                if (e.value == null || prior.userId != e.userId) {
                    flashes[e.cell] = e.userId to now
                    busyUntil = maxOf(busyUntil, now + Stage.FLASH_NANOS)
                }
            }
        }
        version += 1
    }

    /** Light these squares (empty lifts the light); `heavy` for a word alone. */
    fun light(cells: Collection<Int>, heavy: Boolean = false) {
        val next = cells.toSet()
        if (next != lit) lit = next
        if (heavy != strong) strong = heavy
    }

    /** Paint one square on its own (the word replay), fading in and flashing like play. */
    fun paint(cell: Int, keystroke: EndgameKeystroke?, flashBy: String?, now: Long = System.nanoTime()) {
        override = (override ?: emptyMap()) + (cell to keystroke)
        changedAt[cell] = now
        clock = now
        busyUntil = maxOf(busyUntil, now + Stage.FADE_NANOS)
        if (flashBy != null) {
            flashes[cell] = flashBy to now
            busyUntil = maxOf(busyUntil, now + Stage.FLASH_NANOS)
        }
        version += 1
    }

    /** Hand the word detail's squares in at once: each cell to what it shows. */
    fun overrideAll(cells: Map<Int, EndgameKeystroke?>) {
        override = cells
        for (cell in cells.keys) changedAt.remove(cell)
        version += 1
    }

    /** Give the board back to the position. */
    fun clearOverride() {
        override = null
        changedAt.clear()
        flashes.clear()
        version += 1
    }
}

/**
 * Draw the stage. With a [PlayLog] in [stage], squares come from the keystrokes at the stage's
 * position; without one (a person without the keystrokes, or nothing answered) [letters] is the
 * finished board, each square in the colour of its person in [owners], or in ink where that is not
 * known. [dots] are the squares carrying a pick dot at rest. [light] is one person's squares lit on the
 * finished board, every other one stepped back.
 */
@Composable
internal fun EndgameBoard(
    geometry: GridGeometry,
    ground: GridGround,
    log: PlayLog?,
    stage: StageState,
    people: EndgamePeople,
    modifier: Modifier = Modifier,
    letters: Map<Int, String> = emptyMap(),
    owners: Map<Int, String> = emptyMap(),
    dots: Set<Int> = emptySet(),
    description: String? = null,
    light: PersonalityLight? = null,
) {
    val looksNow = rememberPersonalityLooks(light)
    val hands = LocalFinishedHands.current
    val measurer = rememberTextMeasurer()
    val glyphs = remember(ground) { GlyphCache() }
    val colors = remember(people) { HashMap<String?, androidx.compose.ui.graphics.Color>() }
    val tokens = ground.tokens
    val board = ground.board
    val cols = geometry.cols
    val rows = geometry.rows

    // Fades and flashes run their own frames once the play stops handing in new ones.
    LaunchedEffect(stage.version) {
        while (true) {
            val now = withFrameNanos { it }
            if (now > stage.busyUntil) break
            stage.clock = maxOf(stage.clock, now)
        }
    }

    Canvas(
        modifier = modifier.then(
            if (description == null) Modifier else Modifier.semantics { contentDescription = description },
        ),
    ) {
        val s = size.width / (cols * GridModule.UNIT)
        val cell = GridModule.UNIT * s
        val now = stage.clock
        val index = log?.indexAt(stage.pos) ?: 0
        val override = stage.override
        val lit = stage.lit
        val veil = tokens.canvas.toColor().copy(
            alpha = when {
                stage.strong && ground.isDark -> Stage.VEIL_STRONG_DARK
                stage.strong -> Stage.VEIL_STRONG_LIGHT
                ground.isDark -> Stage.VEIL_DARK
                else -> Stage.VEIL_LIGHT
            },
        )
        val glyphWeight = FontWeight(ground.glyphWeight)
        val ink = tokens.ink.toColor()
        // Text is measured once per glyph and size, never per frame: a 21 by 21 play redraws every
        // square sixty times a second.
        if (glyphs.scale != s) {
            glyphs.layouts.clear()
            glyphs.scale = s
        }
        fun glyph(value: String, units: Float, color: androidx.compose.ui.graphics.Color, weight: FontWeight?) =
            glyphs.layouts.getOrPut("$value|$units") {
                measurer.measure(value, TextStyle(color = color, fontSize = (units * s).toSp(), fontWeight = weight))
            }
        val looks = looksNow()
        val litWash = PersonalityPaint.wash(ground)
        val litInk = PersonalityPaint.litInk(ground).toColor()
        fun colorOf(userId: String?) = colors.getOrPut(userId) { people.colorOf(userId).toColor() }

        fun fade(c: Int): Float {
            val at = stage.changedAt[c] ?: return 1f
            val f = ((now - at).toDouble() / Stage.FADE_NANOS).coerceIn(0.0, 1.0)
            return (1 - (1 - f) * (1 - f) * (1 - f)).toFloat()
        }

        // A square's wash: its owner's, or while one person is lit theirs near solid and everyone else's
        // stepped back.
        fun wash(c: Int, origin: Offset, owner: String, alpha: Float) {
            for (look in looks.all) {
                val (color, share) = when {
                    look.light == null -> colorOf(owner) to Stage.WASH_ALPHA
                    c in look.light.cells -> look.light.color.toColor() to litWash
                    else -> colorOf(owner) to PersonalityLight.REST_WASH
                }
                drawRect(color, origin, Size(cell, cell), alpha = share * look.weight * alpha)
            }
        }

        for (row in 0 until rows) for (col in 0 until cols) {
            val c = row * cols + col
            val origin = Offset(col * cell, row * cell)
            if (c in geometry.blocks) {
                drawRect(board.block.toColor(), origin, Size(cell, cell))
                continue
            }
            drawRect(board.cell.toColor(), origin, Size(cell, cell))
            val standing = when {
                log == null -> null
                override != null && c in override -> override[c]
                else -> log.standing(c, index)
            }
            val value = if (log != null) standing?.value else letters[c]
            if (standing != null && standing.correct) {
                val owner = log?.ownerOf(c) ?: standing.userId
                wash(c, origin, owner, fade(c))
            } else if (log == null && !value.isNullOrEmpty()) {
                owners[c]?.let { wash(c, origin, it, 1f) }
            }
            // A shaded circle is the solve board's soft ink wash (CrossyGrid), over the owner's colour and
            // under the ring, the number and the letter.
            if (c in geometry.shadedCircles) {
                drawCircle(
                    ink.copy(alpha = GridModule.SHADE_ALPHA),
                    GridModule.CIRCLE_RADIUS * s,
                    Offset(origin.x + cell / 2, origin.y + cell / 2),
                )
            }
            if (standing != null && !standing.correct) {
                val inset = Stage.RING_INSET * s
                val stroke = Stage.RING_STROKE * s
                drawRoundRect(
                    color = colorOf(standing.userId),
                    alpha = fade(c),
                    topLeft = Offset(origin.x + inset + stroke / 2, origin.y + inset + stroke / 2),
                    size = Size(cell - 2 * inset - stroke, cell - 2 * inset - stroke),
                    cornerRadius = CornerRadius(Stage.RING_RADIUS * s),
                    style = Stroke(stroke),
                )
            }
            // Every square on the type ladder, as the solve board sets it (design/solve/REBUS.md R24).
            // The letter that stands in the finished board is in the hand it was written in (D54). One that was
            // written over since is in print: what was written then is not the board's to know.
            val hand = hands[c]?.takeIf { log == null || standing == log.standing(c, log.count) }
            if (!value.isNullOrEmpty()) for (look in looks.all) {
                val isLit = look.light != null && c in look.light.cells
                val share = look.weight * if (look.light == null || isLit) 1f else PersonalityLight.REST_INK
                val alpha = share * if (log != null) fade(c) else 1f
                if (hand != null) drawHand(hand, origin.x, origin.y, cell, if (isLit) litInk else ink, alpha)
                else drawSquareValue(value, origin.x, origin.y, unit = s, alpha = alpha) { line, sizePx, tracked ->
                    glyphs.layouts.getOrPut("$line|$sizePx|$tracked|$isLit") {
                        measurer.measure(line, squareValueStyle(if (isLit) litInk else ink, sizePx, glyphWeight, tracked) { it.toSp() })
                    }
                }
            }
        }

        // The lattice and the closing frame, as the solve board draws them.
        val hairline = maxOf(GridModule.HAIRLINE * s, 1f)
        val line = board.gridLine.toColor()
        for (i in 0..cols) drawLine(line, Offset(i * cell, 0f), Offset(i * cell, rows * cell), hairline)
        for (j in 0..rows) drawLine(line, Offset(0f, j * cell), Offset(cols * cell, j * cell), hairline)
        drawRect(line, Offset.Zero, Size(cols * cell, rows * cell), style = Stroke(GridModule.FRAME_STROKE * s))

        // Circles and clue numbers.
        for (c in geometry.circles) {
            if (c in geometry.blocks) continue
            drawCircle(
                board.number.toColor(),
                GridModule.CIRCLE_RADIUS * s,
                Offset((c % cols) * cell + cell / 2, (c / cols) * cell + cell / 2),
                style = Stroke(maxOf(GridModule.CIRCLE_STROKE * s, 1f)),
            )
        }
        for ((c, number) in geometry.numbers) {
            if (c in geometry.blocks) continue
            val layout = glyph(number.toString(), GridModule.NUMBER_FONT_SIZE, board.number.toColor(), null)
            drawText(layout, color = if (looks.isLit(c)) litInk else androidx.compose.ui.graphics.Color.Unspecified, topLeft = Offset((c % cols) * cell + GridModule.NUMBER_LEADING * s, (c / cols) * cell + 1f))
        }

        // The flash: the actor's colour over the square, fading out.
        val stale = mutableListOf<Int>()
        for ((c, flash) in stage.flashes) {
            val f = (now - flash.second).toDouble() / Stage.FLASH_NANOS
            if (f >= 1.0 || f < 0.0) {
                if (f >= 1.0) stale += c
                continue
            }
            val alpha = (Stage.FLASH_ALPHA * (1 - f) * (1 - f)).toFloat()
            drawRect(colorOf(flash.first), Offset((c % cols) * cell, (c / cols) * cell), Size(cell, cell), alpha = alpha)
        }
        stale.forEach { stage.flashes.remove(it) }

        // The light: every other square veiled by the ground, then an ink outline around the lit
        // squares taken together. Blocks keep their full weight.
        if (lit.isNotEmpty()) {
            if (stage.veiled || stage.strong) {
                for (c in 0 until cols * rows) {
                    if (c in geometry.blocks || c in lit) continue
                    drawRect(veil, Offset((c % cols) * cell, (c / cols) * cell), Size(cell, cell))
                }
            }
            val stroke = Stage.LIT_STROKE * s
            // Each open edge is a band inside its lit square, so corners meet cleanly and nothing
            // spills onto the neighbouring square.
            for (c in lit) {
                if (c !in 0 until cols * rows) continue
                val x = (c % cols) * cell
                val y = (c / cols) * cell
                val col = c % cols
                if (c / cols == 0 || (c - cols) !in lit) drawRect(ink, Offset(x, y), Size(cell, stroke))
                if (c / cols == rows - 1 || (c + cols) !in lit) drawRect(ink, Offset(x, y + cell - stroke), Size(cell, stroke))
                if (col == 0 || (c - 1) !in lit) drawRect(ink, Offset(x, y), Size(stroke, cell))
                if (col == cols - 1 || (c + 1) !in lit) drawRect(ink, Offset(x + cell - stroke, y), Size(stroke, cell))
            }
        }

        // The pick dots, at rest only, and not while one person's squares are lit.
        val unlit = looks.unlit
        if (stage.atRest && lit.isEmpty() && unlit > 0f) {
            for (c in dots) {
                if (c in geometry.blocks) continue
                drawCircle(
                    ink.copy(alpha = Stage.DOT_ALPHA * unlit),
                    Stage.DOT_RADIUS * s,
                    Offset((c % cols) * cell + cell - Stage.DOT_INSET * s, (c / cols) * cell + Stage.DOT_INSET * s),
                )
            }
        }
    }
}

/** Measured glyphs for one board size, so a frame draws text it has already laid out. */
private class GlyphCache {
    var scale = -1f
    val layouts = HashMap<String, androidx.compose.ui.text.TextLayoutResult>()
}

/** The square under a point on a board of this size, or null for a block or outside it. */
internal fun stageCellAt(geometry: GridGeometry, widthPx: Float, x: Float, y: Float): Int? {
    val cell = widthPx / geometry.cols
    if (x < 0 || y < 0) return null
    val col = (x / cell).toInt()
    val row = (y / cell).toInt()
    if (col >= geometry.cols || row >= geometry.rows) return null
    val c = row * geometry.cols + col
    return if (c in geometry.blocks) null else c
}
