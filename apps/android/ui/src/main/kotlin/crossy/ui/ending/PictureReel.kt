// A film run through once: its frames laid one on the other, in order, a few ahead of their time and away from the main
// thread, so that drawing one costs the main thread a picture and no more. A frame says only what changes, so none can be
// passed over. The twin of apps/web/src/art/ending/reel.ts.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import kotlin.math.ceil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** One run of [film]. [onOpened] hears of each picture as it is opened, and of the frame it is. */
internal class PictureReel(private val film: Film, points: Int, private val onOpened: (frame: Int, picture: Bitmap) -> Unit = { _, _ -> }) {
    private val frames = FrameLayer(film, points)
    private val lock = Any()
    private val ready = ArrayDeque<Bitmap>()

    /** The frame that stands, and how many have been opened. */
    private var at = -1
    private var opened = 0
    private var standing: Bitmap? = null
    private var isOpening = false

    /** A frame will not open, so it stands at the one before for good. */
    private var isStuck = false

    /** The first frame is there. Away from the main thread, as [run] is. */
    fun open() = openNext()

    /** Every frame, to the last. */
    fun run(): Bitmap? {
        while (openNext()) Unit
        return at(Double.MAX_VALUE)
    }

    /** The picture [ms] into its one round, as far as it has been opened. */
    fun at(ms: Double): Bitmap? = synchronized(lock) {
        val to = film.frameAt(ms)
        while (at < to && ready.isNotEmpty()) {
            standing = ready.removeFirst()
            at += 1
        }
        if (!isOpening && ready.size < AHEAD && isMore) {
            isOpening = true
            away.launch {
                openNext()
                synchronized(lock) { isOpening = false }
            }
        }
        standing
    }

    private val isMore: Boolean get() = !isStuck && opened < film.frames.size

    /** Whether there is another. */
    private fun openNext(): Boolean {
        val next = synchronized(lock) { opened.takeIf { isMore } } ?: return false
        val picture = frames.next()
        picture?.let { onOpened(next, it) }
        synchronized(lock) {
            if (picture == null) isStuck = true else {
                ready.addLast(picture)
                opened += 1
            }
            return isMore
        }
    }

    private companion object {
        /** How many frames are opened before their time. */
        const val AHEAD = 4

        /** Nothing runs in it but the opening of a frame that was asked for. */
        val away = CoroutineScope(Dispatchers.Default)
    }
}

/** The frames of [film], each as the whole picture stands with it. [points] is the longest side that the screen shows.
 *  Used from one thread at a time. */
private class FrameLayer(private val film: Film, private val points: Int) {
    private var picture: Bitmap? = null
    private var canvas = Canvas()

    /** The last frame that was laid: -1 before the first. */
    private var at = -1

    /** What was in its place, for one that gives it back. */
    private var before: Bitmap? = null

    private val clear = Paint().apply { blendMode = BlendMode.CLEAR }
    private val over = Paint()
    private val instead = Paint().apply { blendMode = BlendMode.SRC }

    /** The picture once the next frame has been laid, and as large as it is shown. Null for one that will not open. */
    fun next(): Bitmap? {
        val frame = film.frames[at + 1]
        val opened = BitmapFactory.decodeByteArray(frame.file, 0, frame.file.size) ?: return null
        val picture = picture ?: Bitmap.createBitmap(film.w.takeIf { it > 0 } ?: opened.width, film.h.takeIf { it > 0 } ?: opened.height, Bitmap.Config.ARGB_8888)
            .also {
                picture = it
                canvas = Canvas(it)
            }
        film.frames.getOrNull(at)?.let(::leave)
        before = if (frame.then == Film.Then.GOES_BACK) Bitmap.createBitmap(picture, frame.x, frame.y, frame.w, frame.h) else null
        canvas.drawBitmap(opened, frame.x.toFloat(), frame.y.toFloat(), if (frame.replaces) instead else over)
        at += 1
        return shown(picture)
    }

    private fun leave(frame: Film.Frame) {
        when (frame.then) {
            Film.Then.STAYS -> Unit
            Film.Then.CLEARS -> canvas.drawRect(Rect(frame.x, frame.y, frame.x + frame.w, frame.y + frame.h), clear)
            Film.Then.GOES_BACK -> before?.let { canvas.drawBitmap(it, frame.x.toFloat(), frame.y.toFloat(), instead) }
        }
    }

    /** One of its own, since the next frame is laid on this picture. */
    private fun shown(picture: Bitmap): Bitmap {
        val scale = points.toFloat() / maxOf(picture.width, picture.height)
        val (width, height) = ceil(picture.width * scale).toInt() to ceil(picture.height * scale).toInt()
        val shown = if (width >= picture.width) picture.copy(Bitmap.Config.ARGB_8888, false) else Bitmap.createScaledBitmap(picture, width, height, true)
        return shown.apply { prepareToDraw() }
    }
}
