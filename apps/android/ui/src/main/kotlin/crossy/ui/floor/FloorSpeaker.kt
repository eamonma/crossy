// Plays the floor's sound (FloorSounds). It is silent while the phone is, or only buzzes, and stops nobody's music.
// Nothing of it exists until somebody has asked for sound. The twin of iOS FloorSpeaker.

package crossy.ui.floor

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import crossy.floor.FloorSounds
import crossy.floor.FloorTold
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt

internal class FloorSpeaker(private val context: Context) {
    private val prefs = context.getSharedPreferences("crossy.floor", Context.MODE_PRIVATE)
    private val sounds = FloorSounds(isOn = prefs.getBoolean(KEY, false))
    private val ringer = context.getSystemService(AudioManager::class.java)
    private var pool: SoundPool? = null

    /** Each kind's notes, once they are ready to be played. */
    private val waves = HashMap<Pair<FloorSounds.Kind, Int>, Int>()

    /** Those that have been read, and what was to be heard before it had been. */
    private val ready = HashSet<Int>()
    private var early: FloorSounds.Note? = null

    /** Whether there is sound on this phone. Off until asked for, and remembered. */
    val isOn: Boolean get() = sounds.isOn

    /** From a touch. */
    fun wake() {
        if (!sounds.isOn || pool != null) return
        // The system's own sounds, so they go with the ringer and take nothing from music.
        val how = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val pool = SoundPool.Builder().setMaxStreams(MOST).setAudioAttributes(how).build()
        this.pool = pool
        pool.setOnLoadCompleteListener { _, id, _ ->
            synchronized(waves) { ready += id }
            playEarly()
        }
        // Worked out and written once for a phone, away from the thread that draws.
        val folder = File(context.cacheDir, "floor-sounds-1")
        Thread({
            runCatching {
                folder.mkdirs()
                for (kind in FloorSounds.Kind.entries) for (note in 0 until kind.notes) {
                    val file = File(folder, "${kind.name}-$note.wav")
                    if (!file.exists()) {
                        val part = File(folder, "${file.name}.part")
                        part.writeBytes(wav(kind.wave(note, RATE.toDouble())))
                        part.renameTo(file)
                    }
                    val id = pool.load(file.path, 1)
                    synchronized(waves) { if (this.pool === pool) waves[kind to note] = id }
                    playEarly()
                }
            }
        }, "crossy-floor-sound").start()
    }
    fun close() {
        pool?.release()
        pool = null
        synchronized(waves) {
            waves.clear()
            ready.clear()
            early = null
        }
    }

    /** The bell on the table rings, or is hushed. */
    fun set(on: Boolean, at: Double) {
        if (!on) play(sounds.hear(FloorTold.Stuck, note = 0, at = at))
        sounds.isOn = on
        prefs.edit().putBoolean(KEY, on).apply()
        if (!on) return
        wake()
        // The first time there is nothing to play yet, so it rings as soon as there is.
        synchronized(waves) { early = sounds.ring(at) }
        playEarly()
    }
    private fun playEarly() {
        val note = synchronized(waves) { early?.takeIf { waves[it.kind to it.note] in ready }?.also { early = null } }
        play(note)
    }
    fun hear(told: FloorTold, note: Int, at: Double) = play(sounds.hear(told, note, at))
    fun square(person: Int, at: Double) = play(sounds.square(person, at))

    private fun play(note: FloorSounds.Note?) {
        if (note == null || ringer?.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
        val id = synchronized(waves) { waves[note.kind to note.note] } ?: return
        val loud = (note.loud * VOLUME).coerceIn(0f, 1f)
        pool?.play(id, loud, loud, 1, 0, 1f)
    }

    private companion object {
        const val KEY = "sound"
        const val MOST = 14
        const val RATE = 44_100
        const val VOLUME = 0.34f

        /** One channel of sixteen bits, as a file. */
        fun wav(wave: FloatArray): ByteArray = ByteBuffer.allocate(44 + wave.size * 2).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray()).putInt(36 + wave.size * 2).put("WAVEfmt ".toByteArray()).putInt(16)
            putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
            put("data".toByteArray()).putInt(wave.size * 2)
            for (v in wave) putShort((v.coerceIn(-1f, 1f) * Short.MAX_VALUE).roundToInt().toShort())
        }.array()
    }
}
