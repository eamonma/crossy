// The kiln's stills and the sprites made from them (design/post-game/ENDGAME.md 5.9; the board fired
// late and the animals, owner rulings 2026-12-19). Each glaze is composited once into a bitmap at the
// size it is drawn and cached, so a frame of the whole board is one bitmap a tile: the web's measure
// (one canvas, each glaze a cached sprite) held a 225-tile wave where a node a tile did not.
//
// The tile is four stills rendered in Blender and shared with the web and iOS (res/drawable-nodpi
// kiln_*): the bisque, the glazed body's shading, the satin and the shadow. A glaze is the colour
// clipped to the tile (one person's flat, or a shared title's people in equal diagonal bands),
// darkened by the shading at three quarters and lit by the satin.
//
// An animal is six stills (assets/animals/<kind>/, the 256 px set with ink-dot eyes): the bisque, the
// mask where the glaze lies, the shade, the sheen, the shadow, and the Thrown sheet of 30 bisque
// frames. Its glaze is the colour (or equal bands across the figure, each run a little into the
// next) under the mask, the deep glaze of that colour under the shade at 0.9, the satin under the
// sheen, over the bisque; at the name it runs down the figure under a soft edge.

package crossy.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import crossy.design.Glazes
import crossy.design.RGBColor
import crossy.store.endgame.Animals
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.ceil
import kotlin.math.roundToInt

/** The tile's four stills. */
internal class TileStills(val bisque: Bitmap, val shade: Bitmap, val sheen: Bitmap, val shadow: Bitmap)

/** One animal's six stills, and how its figure stands in them. */
internal class AnimalStills(
    val bisque: Bitmap,
    val mask: Bitmap,
    val shade: Bitmap,
    val sheen: Bitmap,
    val shadow: Bitmap,
    val thrown: Bitmap,
    /** The figure's top and height in the still, as shares of its side: where the glaze runs down. */
    val top: Float,
    val span: Float,
)

/** The stills, decoded once for the process. */
internal object KilnStills {
    @Volatile private var tile: TileStills? = null
    private val animals = ConcurrentHashMap<String, AnimalStills>()

    fun tile(context: Context): TileStills = tile ?: synchronized(this) {
        tile ?: run {
            val r = context.resources
            fun d(id: Int) = BitmapFactory.decodeResource(r, id, BitmapFactory.Options().apply { inScaled = false })
            TileStills(d(R.drawable.kiln_bisque), d(R.drawable.kiln_shade), d(R.drawable.kiln_sheen), d(R.drawable.kiln_shadow))
                .also { tile = it }
        }
    }

    /** [kind]'s animal, or null for a kind this build has no animal for. */
    fun animal(context: Context, kind: String): AnimalStills? {
        if (kind !in Animals.KINDS) return null
        animals[kind]?.let { return it }
        return runCatching {
            fun d(name: String): Bitmap = context.assets.open("animals/$kind/$name.webp").use { BitmapFactory.decodeStream(it) }
            val mask = d("mask")
            val (top, span) = extent(mask)
            AnimalStills(d("bisque"), mask, d("shade"), d("sheen"), d("shadow"), d("thrown"), top, span)
        }.getOrNull()?.also { animals[kind] = it }
    }

    /** The rows the figure's mask covers, as shares of the still's height. */
    private fun extent(mask: Bitmap): Pair<Float, Float> {
        val w = mask.width
        val h = mask.height
        val row = IntArray(w)
        var first = -1
        var last = -1
        for (y in 0 until h) {
            mask.getPixels(row, 0, w, 0, y, w, 1)
            if (row.any { (it ushr 24) > 12 }) {
                if (first < 0) first = y
                last = y
            }
        }
        if (first < 0) return 0f to 1f
        return first.toFloat() / h to (last - first).toFloat() / h
    }
}

/** Every sprite one board's porcelain needs, made once at the board's size. */
internal class KilnSprites(private val stills: TileStills) {
    private val tiles = ConcurrentHashMap<String, Bitmap>()
    private val figures = ConcurrentHashMap<String, Bitmap>()

    /** Pour levels a figure is cached at. */
    private val steps = 12

    fun level(pour: Double): Int = (pour.coerceIn(0.0, 1.0) * steps).roundToInt()

    /** A tile's face, [px] square, the render's frame (1.6 squares) across: bisque, or glazed full in
     *  [colors]. A glaze on its way is the glazed face over the bisque at its amount. */
    fun tile(colors: List<RGBColor>, px: Int): Bitmap {
        val key = "${colors.joinToString(",") { it.rgb24.toString() }}#$px"
        return tiles.getOrPut(key) { composeTile(colors, px) }
    }

    private fun composeTile(colors: List<RGBColor>, px: Int): Bitmap {
        val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val dst = Rect(0, 0, px, px)
        c.drawBitmap(stills.bisque, null, dst, paint)
        if (colors.isEmpty()) return out
        val g = 1f
        val k = px / FRAME
        val half = HALF * k
        val mid = px / 2f
        val face = RectF(mid - half, mid - half, mid + half, mid + half)
        // The glaze, clipped to the tile: flat, or equal bands along the diagonal, top left first.
        c.save()
        c.clipPath(Path().apply { addRoundRect(face, CORNER * k, CORNER * k, Path.Direction.CW) })
        paint.alpha = (255 * g).roundToInt()
        if (colors.size == 1) {
            paint.color = colors[0].argb
            paint.alpha = (255 * g).roundToInt()
            c.drawRect(face, paint)
        } else {
            val span = 4 * half / colors.size
            for ((i, col) in colors.withIndex()) {
                val p = -2 * half + i * span
                val q = p + span + 0.004f * k
                paint.color = col.argb
                paint.alpha = (255 * g).roundToInt()
                val big = 2 * px.toFloat()
                c.drawPath(
                    Path().apply {
                        moveTo(mid + p + big, mid - big)
                        lineTo(mid + q + big, mid - big)
                        lineTo(mid + q - big, mid + big)
                        lineTo(mid + p - big, mid + big)
                        close()
                    },
                    paint,
                )
            }
        }
        c.restore()
        paint.color = android.graphics.Color.BLACK
        paint.alpha = (255 * g * 0.75f).roundToInt()
        c.drawBitmap(stills.shade, null, dst, paint)
        paint.alpha = (255 * g).roundToInt()
        c.drawBitmap(stills.sheen, null, dst, paint)
        return out
    }

    /** An animal's figure, [px] square, glazed in [colors] (empty: bisque), the glaze run [level]
     *  twelfths down it. */
    fun figure(kind: String, a: AnimalStills, colors: List<RGBColor>, level: Int, px: Int): Bitmap {
        val key = "$kind:${colors.joinToString(",") { it.rgb24.toString() }}@$level#$px"
        return figures.getOrPut(key) { composeFigure(a, if (colors.isEmpty()) 0 else level, colors, Animals.KINDS.getValue(kind), px) }
    }

    private fun composeFigure(a: AnimalStills, level: Int, colors: List<RGBColor>, kind: Animals.Kind, px: Int): Bitmap {
        val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val dst = Rect(0, 0, px, px)
        c.drawBitmap(a.bisque, null, dst, paint)
        if (level <= 0 || colors.isEmpty()) return out
        val glaze = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val g = Canvas(glaze)
        g.drawBitmap(a.mask, null, dst, paint)
        // The colour under the mask: one, or equal bands across the figure, each run into the next.
        val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN) }
        if (colors.size == 1) {
            fill.color = colors[0].argb
        } else {
            fill.shader = bandShader(colors.map { it.argb }, kind.glazedFrom.toFloat() * px, kind.glazedTo.toFloat() * px)
        }
        g.drawRect(0f, 0f, px.toFloat(), px.toFloat(), fill)
        // The deep glaze where the shade says, then the satin, both inside the glaze.
        val deep = if (colors.size == 1) Glazes.deep(colors[0]) else null
        val atop = Paint(Paint.FILTER_BITMAP_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_ATOP) }
        if (deep != null) {
            atop.colorFilter = PorterDuffColorFilter(deep.argb, PorterDuff.Mode.SRC_IN)
            atop.alpha = (255 * SHADE).roundToInt()
            g.drawBitmap(a.shade, null, dst, atop)
        } else {
            // Bands: each band's own deep glaze, through the shade.
            val shaded = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
            val s = Canvas(shaded)
            s.drawBitmap(a.shade, null, dst, paint)
            s.drawRect(
                0f, 0f, px.toFloat(), px.toFloat(),
                Paint().apply {
                    xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
                    shader = bandShader(colors.map { Glazes.deep(it).argb }, kind.glazedFrom.toFloat() * px, kind.glazedTo.toFloat() * px)
                },
            )
            atop.colorFilter = null
            atop.alpha = (255 * SHADE).roundToInt()
            g.drawBitmap(shaded, 0f, 0f, atop)
            shaded.recycle()
        }
        atop.colorFilter = PorterDuffColorFilter(Glazes.SATIN.argb, PorterDuff.Mode.SRC_IN)
        atop.alpha = 255
        g.drawBitmap(a.sheen, null, dst, atop)
        // The pour: the glaze runs down the figure under a soft edge.
        if (level < steps) {
            val pour = level.toFloat() / steps
            val top = a.top * px
            val span = a.span * px
            val soft = 0.22f * span
            val edge = top + pour * (span + soft)
            g.drawRect(
                0f, 0f, px.toFloat(), px.toFloat(),
                Paint().apply {
                    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
                    shader = LinearGradient(0f, edge - soft, 0f, edge, android.graphics.Color.BLACK, android.graphics.Color.TRANSPARENT, Shader.TileMode.CLAMP)
                },
            )
        }
        c.drawBitmap(glaze, 0f, 0f, paint)
        glaze.recycle()
        return out
    }

    /** Equal bands across [from] to [to], left to right, each run a little into the next. */
    private fun bandShader(colors: List<Int>, from: Float, to: Float): Shader {
        val n = colors.size
        val stops = arrayListOf(0f)
        val cs = arrayListOf(colors[0])
        for (j in 1 until n) {
            val at = j.toFloat() / n
            stops += at - SOFT / 2
            cs += colors[j - 1]
            stops += at + SOFT / 2
            cs += colors[j]
        }
        stops += 1f
        cs += colors[n - 1]
        return LinearGradient(from, 0f, to, 0f, cs.toIntArray(), stops.toFloatArray(), Shader.TileMode.CLAMP)
    }

    /** The side of a sprite for a square of [cell] px, at its largest (a tile all the way up). */
    fun sideFor(cell: Float): Int = ceil(FRAME * cell * (1 + GROW)).toInt().coerceAtLeast(8)

    companion object {
        /** The render's frame: 1.6 squares across, centred on the tile. */
        const val FRAME = 1.6f
        /** Half a tile's side and its corner: the render's own. */
        const val HALF = 0.47f
        const val CORNER = 0.11f
        /** Up, a tile grows toward the eye. */
        const val GROW = 0.12f
        /** How far the shading runs to the deep glaze. */
        private const val SHADE = 0.9f
        /** Where two glazes meet on a figure they run into each other over this much of it. */
        private const val SOFT = 0.07f
    }
}
