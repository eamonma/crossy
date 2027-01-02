// The kiln's frame times, for the record (debug builds only): every frame the window draws through the
// finish's bisque wave and the closing wave (or, on a quiet phone, its glaze wave after the TV's
// titles), from FrameMetrics, logged under the tag KilnPerf, then a summary of each. The lab of dressed puzzles
// (DressedLabActivity) times an ending with it.
//
//   adb shell am start -n party.crossy.app/crossy.app.EndgameLabActivity \
//       --es titles thursday-four --es finish 1 --es perf 1
//   adb logcat -s KilnPerf

package crossy.app

import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.FrameMetrics
import android.view.Window
import crossy.store.endgame.Animals
import crossy.store.endgame.Kiln
import crossy.store.endgame.Reveal
import crossy.store.endgame.TitleWords
import crossy.ui.EndgameTitleCatalog

/** A lab room's reveal, as the endgame will build it, and its named moments for stills. */
internal class LabTimeline(room: TitlesLabRoom, scene: Reveal.Scene) {
    val seq: Reveal.Sequence = run {
        val solo = scene == Reveal.Scene.SOLO
        Reveal.sequence(
            TitleWords.sayAll(room.titles, EndgameTitleCatalog), room.people.map { it.userId }, solo, Reveal.BEAT,
            EndgameTitleCatalog.closing(solo), TitleWords.duration(room.finishSeconds, EndgameTitleCatalog),
        )!!
    }

    /** A named moment on the reveal's clock: [card] is a title's index. */
    fun at(name: String, card: Int): Double? {
        val c = seq.cards.getOrNull(card) ?: return null
        val landing = c.steps.lastOrNull()?.start ?: c.start
        val closing = seq.cards.last()
        return when (name) {
            "lead" -> seq.cards.first().start - 0.3
            "thrown" -> Animals.riseAt(c) + Animals.RISE_FOR * 0.5
            "beat" -> c.step(Reveal.Step.BEAT)?.let { it.start + 0.6 }
            "pour" -> landing + 0.45
            "named" -> landing + 1.2
            "closing" -> closing.start + Kiln.CLOSING_AT + Kiln.SPREAD * Kiln.CLOSING_SPREAD * 0.45 + 0.25
            "quietglaze" -> seq.restAt + Kiln.SPREAD * 0.5 + 0.25
            "rest" -> Kiln.quietEnd(seq) + 2
            else -> null
        }
    }
}

internal class KilnPerf(private val firedAt: Double, private val waves: Map<String, ClosedFloatingPointRange<Double>>) {
    /** The waves of a live finish over [room]: the finish's and the closing one (or the quiet phone's). */
    constructor(room: TitlesLabRoom, scene: Reveal.Scene, firedAt: Double) : this(firedAt, wavesOf(room, scene))

    companion object {
        const val TAG = "KilnPerf"

        private fun wavesOf(room: TitlesLabRoom, scene: Reveal.Scene): Map<String, ClosedFloatingPointRange<Double>> {
            val seq = LabTimeline(room, scene).seq
            val reveal = Reveal.AFTER_FINISH
            val second = if (scene.quiet) {
                "quiet" to (reveal + seq.restAt).let { it..it + Kiln.waveLength(Kiln.SPREAD) }
            } else {
                val at = reveal + seq.cards.last().start + Kiln.CLOSING_AT
                "closing" to at..at + Kiln.waveLength(Kiln.SPREAD * Kiln.CLOSING_SPREAD)
            }
            return mapOf("finish" to Kiln.F0..Kiln.F0 + Kiln.waveLength(Kiln.SPREAD), second)
        }
    }

    fun start(window: Window) {
        val thread = HandlerThread("kiln-perf").apply { start() }
        val frames = HashMap<String, MutableList<Double>>()
        // The UI thread's part (animation, layout, draw: this code's), the render thread's (sync,
        // issuing commands and the swap) and the GPU's, each frame. The GPU's overlaps the others.
        val ui = HashMap<String, MutableList<Double>>()
        val render = HashMap<String, MutableList<Double>>()
        val gpu = HashMap<String, MutableList<Double>>()
        val end = waves.values.maxOf { it.endInclusive } + 0.5
        var reported = false
        window.addOnFrameMetricsAvailableListener({ _, m, _ ->
            val at = m.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP) / 1e9 - firedAt
            val ms = m.getMetric(FrameMetrics.TOTAL_DURATION) / 1e6
            val wave = waves.entries.firstOrNull { at in it.value }?.key
            if (wave != null) {
                val u = (m.getMetric(FrameMetrics.ANIMATION_DURATION) + m.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION) +
                    m.getMetric(FrameMetrics.DRAW_DURATION)) / 1e6
                val r = (m.getMetric(FrameMetrics.SYNC_DURATION) + m.getMetric(FrameMetrics.COMMAND_ISSUE_DURATION) +
                    m.getMetric(FrameMetrics.SWAP_BUFFERS_DURATION)) / 1e6
                val g = (if (Build.VERSION.SDK_INT >= 31) m.getMetric(FrameMetrics.GPU_DURATION) else 0L) / 1e6
                frames.getOrPut(wave) { mutableListOf() } += ms
                ui.getOrPut(wave) { mutableListOf() } += u
                render.getOrPut(wave) { mutableListOf() } += r
                gpu.getOrPut(wave) { mutableListOf() } += g
                Log.i(TAG, "frame $wave ${"%.3f".format(at)} total=${"%.2f".format(ms)} ui=${"%.2f".format(u)} render=${"%.2f".format(r)} gpu=${"%.2f".format(g)}")
            }
            if (!reported && at > end) {
                reported = true
                for ((name, list) in frames) {
                    val span = waves.getValue(name)
                    Log.i(TAG, "summary $name rate frames=${list.size} seconds=${"%.2f".format(span.endInclusive - span.start)} fps=${"%.1f".format(list.size / (span.endInclusive - span.start))}")
                    for ((part, values) in listOf("total" to list, "ui" to ui.getValue(name), "render" to render.getValue(name), "gpu" to gpu.getValue(name))) {
                        val sorted = values.sorted()
                        fun pct(p: Double) = sorted[((sorted.size - 1) * p).toInt()]
                        Log.i(
                            TAG,
                            "summary $name $part frames=${sorted.size} mean=${"%.2f".format(sorted.average())} p50=${"%.2f".format(pct(0.5))} " +
                                "p90=${"%.2f".format(pct(0.9))} p95=${"%.2f".format(pct(0.95))} max=${"%.2f".format(sorted.last())} " +
                                "over16.7=${sorted.count { it > 16.67 }}",
                        )
                    }
                }
            }
        }, Handler(thread.looper))
    }
}
