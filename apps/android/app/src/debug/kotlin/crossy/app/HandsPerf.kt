// The board's frame times under two fingers, for the record (debug builds only): the fingers go out and in on the board
// of the hands bench, a step a frame, and every frame the window draws meanwhile is logged under the tag HandsPerf, by the
// UI thread's part, the render thread's and the whole.

package crossy.app

import android.app.Activity
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.FrameMetrics
import android.view.InputDevice
import android.view.MotionEvent
import kotlin.math.PI
import kotlin.math.cos

internal class HandsPerf(private val activity: Activity, private val label: String) {
    private val frames = ArrayList<Triple<Double, Double, Double>>()

    /** After the room has arrived. */
    fun start() {
        activity.window.decorView.postDelayed(::pinch, 4_000)
    }

    private fun pinch() {
        val thread = HandlerThread("hands-perf").apply { start() }
        activity.window.addOnFrameMetricsAvailableListener({ _, m, _ ->
            fun ms(vararg parts: Int) = parts.sumOf { m.getMetric(it) } / 1e6
            frames += Triple(
                ms(FrameMetrics.ANIMATION_DURATION, FrameMetrics.LAYOUT_MEASURE_DURATION, FrameMetrics.DRAW_DURATION),
                ms(FrameMetrics.SYNC_DURATION, FrameMetrics.COMMAND_ISSUE_DURATION, FrameMetrics.SWAP_BUFFERS_DURATION),
                ms(FrameMetrics.TOTAL_DURATION),
            )
        }, Handler(thread.looper))
        val view = activity.window.decorView
        val began = SystemClock.uptimeMillis()
        val (x, y) = view.width / 2f to view.height * 0.38f
        fun send(action: Int, apart: Float, pointers: Int = 2) {
            val at = (0 until pointers).map { i ->
                MotionEvent.PointerCoords().apply {
                    this.x = x + if (i == 0) -apart else apart
                    this.y = y
                    pressure = 1f
                    size = 1f
                }
            }
            val who = (0 until pointers).map { i -> MotionEvent.PointerProperties().apply { id = i; toolType = MotionEvent.TOOL_TYPE_FINGER } }
            val event = MotionEvent.obtain(
                began, SystemClock.uptimeMillis(), action, pointers, who.toTypedArray(), at.toTypedArray(), 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0,
            )
            activity.dispatchTouchEvent(event)
            event.recycle()
        }
        val second = MotionEvent.ACTION_POINTER_DOWN or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)
        send(MotionEvent.ACTION_DOWN, NEAR, pointers = 1)
        send(second, NEAR)
        fun step() {
            val t = (SystemClock.uptimeMillis() - began) / 1000.0
            if (t > SECONDS) {
                send(MotionEvent.ACTION_CANCEL, NEAR)
                return report()
            }
            // Out and back, twice.
            send(MotionEvent.ACTION_MOVE, NEAR + (FAR - NEAR) * (0.5 - 0.5 * cos(t / SECONDS * 4 * PI)).toFloat())
            Choreographer.getInstance().postFrameCallback { step() }
        }
        step()
    }

    private fun report() {
        for ((part, of) in listOf<Pair<String, (Triple<Double, Double, Double>) -> Double>>("ui" to { it.first }, "render" to { it.second }, "total" to { it.third })) {
            val sorted = frames.map(of).sorted()
            fun at(share: Double) = "%.1f".format(sorted[((sorted.size - 1) * share).toInt()])
            Log.i("HandsPerf", "$label $part frames=${sorted.size} p50=${at(0.5)} p90=${at(0.9)} p99=${at(0.99)} max=${at(1.0)}")
        }
    }

    private companion object {
        const val SECONDS = 6.0
        const val NEAR = 120f
        const val FAR = 460f
    }
}
