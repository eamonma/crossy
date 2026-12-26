// The posters' lettering: two faces and the news's own, and letters that look cast in gold or chrome. A letter is
// drawn in its thickness first, a dark line pushed away from the light, then its two edges, then its face with a
// band across it, which is what makes a flat letter read as metal. The faces are the web's own files (assets/slop).

package crossy.ui.slop

import android.content.res.AssetManager
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import kotlin.math.min

/** The posters' two faces and the news's, and how wide each letter is in them. */
internal class SlopType private constructor(val bowlby: Typeface, val anton: Typeface, val saira: Typeface) {
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 100f }
    private val known = HashMap<Pair<SlopPoster.Face, String>, Float>()

    fun face(face: SlopPoster.Face): Typeface = if (face == SlopPoster.Face.WIDE) bowlby else anton

    /** A letter's width in ems, as it is drawn on the poster. */
    fun advance(face: SlopPoster.Face, letter: String): Float = known.getOrPut(face to letter) {
        val capital = SlopPoster.capital(letter)
        pen.typeface = if (capital == null) Typeface.DEFAULT_BOLD else face(face)
        pen.measureText(capital ?: letter) / 100 * if (capital == null) PLAIN else 1f
    }

    /** How wide a headline is on one row, in ems. */
    fun headline(line: String): Float {
        pen.typeface = saira
        return pen.measureText(SlopPoster.capitals(line)) / 100
    }

    /** How tall a capital is, in ems. */
    fun cap(face: SlopPoster.Face): Float {
        pen.typeface = face(face)
        return Rect().also { pen.getTextBounds("H", 0, 1, it) }.height() / 100f
    }

    /** How far a letter that is not metal reaches above its line, in ems of its own. */
    val plainAscent: Float by lazy {
        pen.typeface = Typeface.DEFAULT_BOLD
        -pen.ascent() / 100
    }

    companion object {
        /** The size of a letter that is not metal, beside one that is. */
        const val PLAIN = 0.82f
        private var kept: SlopType? = null
        fun of(assets: AssetManager): SlopType = kept ?: SlopType(
            Typeface.createFromAsset(assets, "slop/SlopBowlby.ttf"), Typeface.createFromAsset(assets, "slop/SlopAnton.ttf"),
            Typeface.createFromAsset(assets, "slop/SlopSaira.ttf"),
        ).also { kept = it }
    }
}

@Composable
internal fun rememberSlopType(): SlopType {
    val assets = LocalContext.current.applicationContext.assets
    return remember { SlopType.of(assets) }
}

internal enum class SlopMetalKind(val face: SlopPoster.Face, val isGold: Boolean) {
    GOLD(SlopPoster.Face.WIDE, true),
    CHROME(SlopPoster.Face.NARROW, false),

    /** Gold in the chrome's narrow letters, for a prompt that would be small in the wide ones. */
    NARROW(SlopPoster.Face.NARROW, true),
}

/** One letter and where its pen stands, in pixels. [grow] is 1 at rest. */
internal class SlopStruck(val letter: String, val x: Float, val baseline: Float, val em: Float, val grow: Float = 1f)

internal class SlopMetal(private val type: SlopType, private val kind: SlopMetalKind) {
    private val cap = type.cap(kind.face)
    private val skew = if (kind.face == SlopPoster.Face.WIDE) 0.123f else 0.158f

    /** A capital leans about its middle, so half of what it leans is to the left of its pen. In ems. */
    private val lean = skew * cap / 2
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = type.face(kind.face)
        textSkewX = -skew
        strokeJoin = Paint.Join.ROUND
    }

    // From the top of a capital to its foot.
    private val face = LinearGradient(0f, 0f, 0f, 1f, if (kind.isGold) GOLD else CHROME, if (kind.isGold) GOLD_AT else CHROME_AT, Shader.TileMode.CLAMP)
    private val glint = LinearGradient(0f, 0f, 1f, 0f, intArrayOf(0x00ffffff, if (kind.isGold) 0x6cfff2bf else 0x6cf2faff, 0x00ffffff), null, Shader.TileMode.CLAMP)

    /** [wide]: how much of the screen's width the light falls over, in pixels. */
    fun draw(canvas: Canvas, letters: List<SlopStruck>, wide: Float) {
        // Every letter's thickness before any letter's face, so no letter is behind its neighbour's.
        each(canvas, letters) { letter, em ->
            pen.style = Paint.Style.FILL_AND_STROKE
            pen.strokeWidth = em * RIM
            pen.shader = null
            pen.color = if (kind.isGold) 0x6b4a0509 else 0x6b0a0f5c
            canvas.drawText(letter, em * 0.095f, em * 0.255f, pen)
            pen.color = if (kind.isGold) 0xff82090f.toInt() else 0xff0f178a.toInt()
            val steps = (em * 0.15f / 3).toInt().coerceIn(3, 14)
            for (step in steps downTo 1) canvas.drawText(letter, em * 0.05f * step / steps, em * 0.15f * step / steps, pen)
        }
        each(canvas, letters) { letter, em ->
            pen.style = Paint.Style.FILL_AND_STROKE
            pen.strokeWidth = em * RIM
            pen.color = if (kind.isGold) 0xff4a0509.toInt() else 0xff0a0f5c.toInt()
            canvas.drawText(letter, 0f, 0f, pen)
        }
        val at = Matrix()
        each(canvas, letters) { letter, em ->
            val edge = maxOf(1f, em * 0.014f)
            pen.style = Paint.Style.FILL_AND_STROKE
            pen.strokeWidth = edge
            pen.color = if (kind.isGold) 0xff8a4a02.toInt() else 0xff39465f.toInt()
            canvas.drawText(letter, edge * 0.7f, edge * 0.8f, pen)
            pen.color = if (kind.isGold) 0xfffff8d2.toInt() else 0xffffffff.toInt()
            canvas.drawText(letter, -edge * 0.5f, -edge * 0.7f, pen)
            pen.style = Paint.Style.FILL
            pen.color = -0x1
            at.setScale(1f, cap * em)
            at.postTranslate(0f, -cap * em)
            face.setLocalMatrix(at)
            pen.shader = face
            canvas.drawText(letter, 0f, 0f, pen)
            pen.shader = null
        }
        // One band of light over the whole line.
        val band = wide * 0.24f
        for (one in letters) {
            at.setScale(band, 1f)
            at.postSkew(-0.35f, 0f)
            at.postTranslate(wide * 0.5f - band / 2, 0f)
            glint.setLocalMatrix(at)
            pen.textSize = one.em
            pen.shader = glint
            canvas.drawText(one.letter, one.x - lean * one.em, one.baseline, pen)
        }
        pen.shader = null
    }

    private inline fun each(canvas: Canvas, letters: List<SlopStruck>, draw: (String, Float) -> Unit) {
        for (one in letters) {
            pen.textSize = one.em
            canvas.save()
            canvas.translate(one.x - lean * one.em, one.baseline)
            if (one.grow != 1f) canvas.scale(one.grow, one.grow, type.advance(kind.face, one.letter) * one.em / 2, -cap * one.em / 2)
            draw(one.letter, one.em)
            canvas.restore()
        }
    }

    /** Rows of type in a box, as large as fit, letter by letter. */
    fun lay(rows: List<String>, left: Float, top: Float, box: Size): List<SlopStruck> {
        if (rows.isEmpty() || box.height < 8) return emptyList()
        val each = box.height / rows.size
        return rows.flatMapIndexed { index, row ->
            val letters = SlopPoster.capitals(row).map { it.toString() }
            val wide = letters.sumOf { type.advance(kind.face, it).toDouble() }.toFloat()
            // Beside the letters: how far they lean, the dark line round them and their thickness to the right.
            val em = min(box.width / (wide + 2 * lean + RIM + 0.095f), each / (cap + 0.26f))
            var x = left + (box.width - (wide + 0.095f) * em) / 2
            val foot = top + each * (index + 0.5f) + (cap - 0.1f) * em / 2
            letters.mapNotNull { letter ->
                val struck = SlopStruck(letter, x, foot, em)
                x += type.advance(kind.face, letter) * em
                struck.takeIf { letter != " " }
            }
        }
    }

    private companion object {
        /** The dark line round a letter, both sides together, in ems. */
        const val RIM = 0.13f
        val GOLD = intArrayOf(0xfffffbe0.toInt(), 0xffffe45c.toInt(), 0xfff6a90f.toInt(), 0xffa65402.toInt(), 0xffffc928.toInt(), 0xfffff3ac.toInt())
        val GOLD_AT = floatArrayOf(0.08f, 0.30f, 0.48f, 0.53f, 0.66f, 0.88f)
        val CHROME = intArrayOf(0xffffffff.toInt(), 0xffccd9e6.toInt(), 0xffffffff.toInt(), 0xff37475f.toInt(), 0xffa9b9ce.toInt(), 0xffffffff.toInt())
        val CHROME_AT = floatArrayOf(0.18f, 0.38f, 0.50f, 0.54f, 0.68f, 0.84f)
    }
}

/** Rows of metal as large as fit where this stands. A picture: whatever it says is also in words, or is a joke. */
@Composable
internal fun SlopRows(rows: List<String>, kind: SlopMetalKind, modifier: Modifier = Modifier) {
    val type = rememberSlopType()
    val metal = remember(type, kind) { SlopMetal(type, kind) }
    // Kept as a picture between frames, since what is behind it moves.
    Canvas(modifier.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.clearAndSetSemantics {}) {
        drawIntoCanvas { metal.draw(it.nativeCanvas, metal.lay(rows, 0f, 0f, size), size.width) }
    }
}
