// Plays the piece of a finish. It is silent while the phone is, or only buzzes, and stops nobody's music, as
// FloorSpeaker is and does. Everything here is on a thread of its own, away from what draws the finish.
//
// A room being solved has the files read and the track made but not playing. The finish has only to fill and start it.
// Where that takes too long, or cannot be done, the finish is silent: a finish that is heard late is worse. The twin
// of iOS FinishSpeaker.
//
// A show's sounds (:showsound) are one sound too, made while the last letter settles. It is started where the show is by
// then, so that each is heard as it is seen. How long the phone's own output takes is not known before it plays, and is
// not made up for.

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
import crossy.finishsound.FinishNotes
import crossy.finishsound.FinishPiece
import crossy.showsound.ShowScore
import crossy.showsound.ShowTone
import crossy.stage.StageShow
import crossy.ui.reactionNow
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

    // All are the thread's alone.
    private var files: FinishFiles? = null
    private var track: AudioTrack? = null
    private var score: Pair<StageShow, ShowScore>? = null

    /** What is to be heard: [read] puts so many frames, from one on, into a list, the left ear and the right in turn. */
    private class Sound(val frames: Int, val read: (from: Int, count: Int, out: FloatArray) -> Unit)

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

    override fun make(show: StageShow) {
        turn.incrementAndGet()
        thread.execute { runCatching { scored(show) }.onFailure { Log.i(TAG, "the show is silent: $it") } }
    }

    override fun play(show: StageShow, startedAt: Double, begins: () -> Unit) {
        val mine = turn.incrementAndGet()
        thread.execute {
            runCatching { if (turn.get() == mine) start(show, startedAt, mine, begins) }
                .onFailure { Log.i(TAG, "the show is silent: $it") }
            // The files stay for a finish that may follow.
            closeTrack()
        }
    }

    override fun end(rings: Boolean) {
        if (!rings) turn.incrementAndGet()
    }

    override fun rest() = thread.execute(::close)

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
        closeTrack()
        files = null
        score = null
    }

    private fun closeTrack() {
        track?.release()
        track = null
    }

    private fun isSilenced(): Boolean =
        context.getSystemService(AudioManager::class.java)?.ringerMode != AudioManager.RINGER_MODE_NORMAL

    private fun start(puzzle: FinishGrid, loud: Float, late: Long, mine: Int) {
        if (isSilenced()) return
        open()
        val piece = FinishPiece(puzzle, files ?: return)
        play(Sound(piece.frames, piece::read), loud, mine, FADE_STEPS) {
            val left = late - SystemClock.elapsedRealtime()
            Log.i(TAG, if (left < 0) "silent: ${-left} ms too late" else "started with $left ms to spare")
            left >= 0
        }
    }

    private fun start(show: StageShow, startedAt: Double, mine: Int, begins: () -> Unit) {
        if (isSilenced()) return
        val score = scored(show) ?: return
        val late = ((reactionNow() - startedAt) * 1000).toLong().coerceAtLeast(0)
        // A little late and with its first sound already due, all of it is that late and none of it is lost.
        val from = if (late <= LATE_SHOW_MS && score.beginsMs < late) 0 else (late * score.rate / 1000).toInt()
        val (left, right) = score.sound.left to score.sound.right
        val sound = Sound(frames = left.size - from) { at, count, out ->
            for (i in 0 until count) {
                out[2 * i] = left[from + at + i]
                out[2 * i + 1] = right[from + at + i]
            }
        }
        play(sound, loud = 1f, mine, SKIP_STEPS) {
            Log.i(TAG, "a show is heard from $late ms in, its first sound at ${score.beginsMs} ms")
            begins()
            true
        }
    }

    /** A show's sounds, made once, or null where the files cannot be read. */
    private fun scored(show: StageShow): ShowScore? {
        score?.let { (made, score) -> if (made == show) return score }
        open()
        val files = files ?: return null
        val rate = files.rate.toDouble()
        val chord = ShowScore.landing(ShowTone(listOf(files.chords.left, files.chords.right)), FinishNotes.LANDS_AT, rate)
        return ShowScore.of(show, rate, chord).also { score = show to it }
    }

    /** All of a sound, until it has been heard or somebody wants it gone, which takes [fadeSteps]. [isInTime] is asked when
     *  it can begin. */
    private fun play(sound: Sound, loud: Float, mine: Int, fadeSteps: Int, isInTime: () -> Boolean) {
        open()
        val track = track ?: return
        if (sound.frames <= 0) return
        track.setVolume(loud)
        // A track starts once it is full.
        val first = FloatArray(2 * minOf(sound.frames, track.bufferSizeInFrames))
        sound.read(0, first.size / 2, first)
        var at = track.write(first, 0, first.size, AudioTrack.WRITE_NON_BLOCKING) / 2
        if (at <= 0 || !isInTime()) return
        track.play()
        val part = FloatArray(2 * CHUNK)
        var faded = 0
        while (at < sound.frames && faded < fadeSteps) {
            if (turn.get() != mine) {
                faded += 1
                track.setVolume(loud * (fadeSteps - faded) / fadeSteps)
            }
            val count = minOf(CHUNK, sound.frames - at)
            sound.read(at, count, part)
            val wrote = track.write(part, 0, 2 * count, AudioTrack.WRITE_BLOCKING)
            if (wrote <= 0) return
            at += wrote / 2
        }
        if (faded > 0) return track.pause()
        // What has been written still has to be heard.
        track.stop()
        for (wait in 0 until 50) {
            if (turn.get() != mine || track.playbackHeadPosition >= sound.frames) return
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

        /** And how long it takes one who skips a show, as on the website: near a seventh of a second. */
        private const val SKIP_STEPS = 6

        /** How late a show's sounds may be, all of them, before what has passed is left out. */
        private const val LATE_SHOW_MS = 120L
    }
}
