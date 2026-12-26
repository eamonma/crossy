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
// An animal is five stills (assets/animals/<kind>/, the 256 px set with ink-dot eyes): the bisque, the
// shade, the sheen, the shadow, and the Thrown sheet of 30 bisque frames. Its glaze is clear: white
// porcelain, in no one's colour, run down the figure at the name under a soft edge.

package crossy.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import crossy.design.RGBColor
import crossy.store.endgame.Animals
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.ceil
import kotlin.math.roundToInt

/** The tile's four stills. */
internal class TileStills(val bisque: Bitmap, val shade: Bitmap, val sheen: Bitmap, val shadow: Bitmap)

/** One animal's five stills, and how its figure stands in them. */
internal class AnimalStills(
    val bisque: Bitmap,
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
            val bisque = d("bisque")
            val (top, span) = extent(bisque)
            AnimalStills(bisque, d("shade"), d("sheen"), d("shadow"), d("thrown"), top, span)
        }.getOrNull()?.also { animals[kind] = it }
    }

    /** The rows the figure covers, as shares of the still's height. */
    private fun extent(still: Bitmap): Pair<Float, Float> {
        val w = still.width
        val h = still.height
        val row = IntArray(w)
        var first = -1
        var last = -1
        for (y in 0 until h) {
            still.getPixels(row, 0, w, 0, y, w, 1)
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
        paint.color = Color.BLACK
        paint.alpha = (255 * g * 0.75f).roundToInt()
        c.drawBitmap(stills.shade, null, dst, paint)
        paint.alpha = (255 * g).roundToInt()
        c.drawBitmap(stills.sheen, null, dst, paint)
        return out
    }

    /** An animal's figure, [px] square, its clear glaze run [level] twelfths down it (0: bisque). */
    fun figure(kind: String, a: AnimalStills, level: Int, px: Int): Bitmap =
        figures.getOrPut("$kind@$level#$px") { composeFigure(a, level, px) }

    private fun composeFigure(a: AnimalStills, level: Int, px: Int): Bitmap {
        val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        c.drawBitmap(a.bisque, null, Rect(0, 0, px, px), paint)
        if (level <= 0) return out
        val glaze = porcelain(a, px)
        // The pour: the glaze runs down the figure under a soft edge.
        if (level < steps) {
            val pour = level.toFloat() / steps
            val top = a.top * px
            val span = a.span * px
            val soft = 0.22f * span
            val edge = top + pour * (span + soft)
            Canvas(glaze).drawRect(
                0f, 0f, px.toFloat(), px.toFloat(),
                Paint().apply {
                    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
                    shader = LinearGradient(0f, edge - soft, 0f, edge, Color.BLACK, Color.TRANSPARENT, Shader.TileMode.CLAMP)
                },
            )
        }
        c.drawBitmap(glaze, 0f, 0f, paint)
        glaze.recycle()
        return out
    }

    /** A figure under its clear glaze (the web's kilnDraw.ts `porcelain`): the bisque lit up by itself
     *  (screened, so its ink-dot eyes stay ink), its shading thinned to a grey, the satin white, and no
     *  wider than the bisque; under it all its rim, so a lit edge stands off a white board. */
    private fun porcelain(a: AnimalStills, px: Int): Bitmap {
        val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val dst = Rect(0, 0, px, px)
        fun lay(still: Bitmap, mode: PorterDuff.Mode, strength: Float = 1f) = c.drawBitmap(
            still, null, dst,
            Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
                xfermode = PorterDuffXfermode(mode)
                alpha = (255 * strength).roundToInt()
            },
        )
        lay(a.bisque, PorterDuff.Mode.SRC_OVER)
        lay(a.bisque, PorterDuff.Mode.SCREEN)
        lay(a.shade, PorterDuff.Mode.SRC_OVER, SHADE)
        lay(a.sheen, PorterDuff.Mode.SRC_OVER)
        lay(a.bisque, PorterDuff.Mode.DST_IN)
        // The rim: the figure's outline, blurred, black.
        val still = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        Canvas(still).drawBitmap(a.bisque, null, dst, Paint(Paint.FILTER_BITMAP_FLAG))
        val at = IntArray(2)
        val rim = still.extractAlpha(Paint().apply { maskFilter = BlurMaskFilter(RIM_BLUR * px, BlurMaskFilter.Blur.NORMAL) }, at)
        c.drawBitmap(
            rim, at[0].toFloat(), at[1].toFloat(),
            Paint().apply {
                xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OVER)
                color = Color.BLACK
                alpha = (255 * RIM).roundToInt()
            },
        )
        rim.recycle()
        still.recycle()
        return out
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
        /** A glazed figure keeps this much of its shading. */
        private const val SHADE = 0.35f
        /** The soft shade round a glazed figure: how dark, and its blur as a share of the still. */
        private const val RIM = 0.5f
        private const val RIM_BLUR = 0.026f
    }
}
