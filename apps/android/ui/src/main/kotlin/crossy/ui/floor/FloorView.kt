// The view the floor is drawn on: a surface of its own under the page, which the chip draws to without the page being
// drawn again. It has nothing of the floor in it but the surface and the fingers, and there may be two of it for a
// moment, or none (FloorStage).

package crossy.ui.floor

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.Rect
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import crossy.floor.V2
import kotlin.math.roundToInt

@SuppressLint("ViewConstructor")
internal class FloorView(context: Context, private val stage: FloorStage) : SurfaceView(context), SurfaceHolder.Callback {
    private val density = resources.displayMetrics.density
    private var drawnAt = 0f

    init {
        holder.setFormat(PixelFormat.RGBA_8888)
        holder.addCallback(this)
        // The floor is said by the list over it, and is no thing by itself.
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun surfaceCreated(holder: SurfaceHolder) = Unit
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, wide: Int, high: Int) {
        val rate = display?.refreshRate?.takeIf { it > 20 } ?: 60f
        stage.take(
            by = this, holder.surface, wide, high, V2(width / density, height / density), screen = density, period = 1.0 / rate,
            rotation = display?.rotation ?: 0, onDensity = ::drawAt,
        )
        stage.onCrystal = ::keepOff
    }
    override fun surfaceDestroyed(holder: SurfaceHolder) = stage.give(this)

    /** So many points drawn to each of the phone's own. The screen makes the surface as large as itself. */
    private fun drawAt(points: Float) {
        if (points == drawnAt) return
        drawnAt = points
        if (points >= density) holder.setSizeFromLayout()
        else holder.setFixedSize((width / density * points).roundToInt(), (height / density * points).roundToInt())
    }
    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        val points = drawnAt
        drawnAt = 0f
        if (points > 0) drawAt(points)
        if (isRinkUp) keepAllOff()
    }

    /** The crystal drawn from the edge of the screen is not the system's swipe back. Android gives an app so much of an
     *  edge and no more, which is enough for the crystal. */
    private fun keepOff(at: V2, radius: Float) {
        if (isRinkUp) return
        val far = maxOf(radius * 1.2f, 40f)
        val box = Rect(((at.x - far) * density).toInt(), ((at.y - far) * density).toInt(), ((at.x + far) * density).toInt(), ((at.y + far) * density).toInt())
        systemGestureExclusionRects = listOf(box)
    }

    /** A hand on a mallet goes anywhere at any speed, and none of that is the system's. With its bar out of the way Android
     *  gives all of an edge. */
    var isRinkUp = false
        set(value) {
            if (field == value) return
            field = value
            keepAllOff()
        }
    private fun keepAllOff() {
        systemGestureExclusionRects = if (isRinkUp) listOf(Rect(0, 0, width, height)) else emptyList()
    }

    // The fingers

    private fun at(event: MotionEvent, index: Int) = V2(event.getX(index) / density, event.getY(index) / density)

    /** A press here has no one thing it does, and a screen reader has the list for all of them. */
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val fingers = stage.fingers
        val time = event.eventTime / 1000.0
        val index = event.actionIndex
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                parent?.requestDisallowInterceptTouchEvent(true)
                requestUnbufferedDispatch(event)
                stage.touched()
                fingers.down(event.getPointerId(index), at(event, index), time)
            }
            MotionEvent.ACTION_MOVE -> for (i in 0 until event.pointerCount) {
                val id = event.getPointerId(i)
                // Where it has been since the last time this was asked, for how fast it goes.
                for (k in 0 until event.historySize) {
                    fingers.move(id, V2(event.getHistoricalX(i, k) / density, event.getHistoricalY(i, k) / density), event.getHistoricalEventTime(k) / 1000.0)
                }
                fingers.move(id, at(event, i), time)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> fingers.up(event.getPointerId(index), time)
            MotionEvent.ACTION_CANCEL -> fingers.cancel(time)
            else -> return false
        }
        stage.wake()
        return true
    }
}
