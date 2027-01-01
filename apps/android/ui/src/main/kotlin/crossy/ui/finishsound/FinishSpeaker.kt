// Plays the piece of a finish. It is silent while the phone is, or only buzzes, and stops nobody's music, as
// FloorSpeaker is and does. Everything here is on a thread of its own, away from what draws the finish.
//
// A room being solved has the files read and the track made but not playing. The finish has only to fill and start it.
// Where that takes too long, or cannot be done, the finish is silent: a finish that is heard late is worse. The twin
// of iOS FinishSpeaker.

package crossy.ui.finishsound

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Process
import android.os.SystemClock
import android.util.Log
import crossy.finishsound.FinishFiles
import crossy.finishsound.FinishGrid
import crossy.finishsound.FinishPiece
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

internal class FinishSpeaker(private val context: Context) : FinishPlaying {
    private val thread = ThreadPoolExecutor(1, 1, 5, TimeUnit.SECONDS, LinkedBlockingQueue()) { run ->
        Thread({
            Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
            run.run()
        }, "crossy-finish-sound").apply { isDaemon = true }
    }.apply { allowCoreThreadTimeOut(true) }

    /** Counts what was asked for. A piece that is playing sees that it is no longer wanted. */
    private val turn = AtomicInteger()

    // Both are the thread's alone.
    private var files: FinishFiles? = null
    private var track: AudioTrack? = null

    override fun ready() {
        turn.incrementAndGet()
        thread.execute { runCatching(::open).onFailure { close() } }
    }

    override fun play(puzzle: FinishGrid, loud: Float, withinMs: Long) {
        val mine = turn.incrementAndGet()
        val late = SystemClock.elapsedRealtime() + withinMs
        thread.execute {
            runCatching { if (turn.get() == mine) start(puzzle, loud, late, mine) }
                .onFailure { Log.i(TAG, "silent: $it") }
            close()
        }
    }

    override fun stop() {
        turn.incrementAndGet()
        thread.execute(::close)
    }

    private fun open() {
        val files = files ?: FinishSoundFiles.read(context.assets)?.also { files = it } ?: return
        if (track != null) return
        // The system's own sounds, so they go with the ringer and take nothing from music.
        val how = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val what = AudioFormat.Builder().setSampleRate(files.rate).setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build()
        val least = AudioTrack.getMinBufferSize(files.rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT)
        track = AudioTrack.Builder().setAudioAttributes(how).setAudioFormat(what).setTransferMode(AudioTrack.MODE_STREAM)
            .setBufferSizeInBytes(maxOf(least, files.rate * FRAME / 5)).build()
    }

    private fun close() {
        track?.release()
        track = null
        files = null
    }

    private fun start(puzzle: FinishGrid, loud: Float, late: Long, mine: Int) {
        val ringer = context.getSystemService(AudioManager::class.java)
        if (ringer?.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
        open()
        val files = files ?: return
        val track = track ?: return
        val piece = FinishPiece(puzzle, files)
        track.setVolume(loud)
        // A track starts once it is full.
        val first = FloatArray(2 * minOf(piece.frames, track.bufferSizeInFrames))
        piece.read(0, first.size / 2, first)
        var at = track.write(first, 0, first.size, AudioTrack.WRITE_NON_BLOCKING) / 2
        val now = SystemClock.elapsedRealtime()
        if (at <= 0 || now > late) {
            Log.i(TAG, "silent: ${now - late} ms too late")
            return
        }
        track.play()
        Log.i(TAG, "started with ${late - now} ms to spare")
        val part = FloatArray(2 * CHUNK)
        var faded = 0
        while (at < piece.frames && faded < FADE_STEPS) {
            if (turn.get() != mine) {
                faded += 1
                track.setVolume(loud * (FADE_STEPS - faded) / FADE_STEPS)
            }
            val count = minOf(CHUNK, piece.frames - at)
            piece.read(at, count, part)
            val wrote = track.write(part, 0, 2 * count, AudioTrack.WRITE_BLOCKING)
            if (wrote <= 0) return
            at += wrote / 2
        }
        if (faded > 0) return track.pause()
        // What has been written still has to be heard.
        track.stop()
        for (wait in 0 until 50) {
            if (turn.get() != mine || track.playbackHeadPosition >= piece.frames) return
            Thread.sleep(10)
        }
    }

    companion object {
        /** Past this a finish has begun without its sound. The colors wait for the server, so a little is not noticed. */
        const val LATE_MS = 350L
        private const val TAG = "FinishSound"

        /** In bytes: a number of four for each ear. */
        private const val FRAME = 8

        /** In frames: near 23 ms, so a fade of eleven is a quarter of a second. */
        private const val CHUNK = 1024
        private const val FADE_STEPS = 11
    }
}
