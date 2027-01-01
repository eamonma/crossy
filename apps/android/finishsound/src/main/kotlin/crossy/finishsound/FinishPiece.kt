// The piece of one finish: the chords with the puzzle's notes over them, as one sound. The twin of
// apps/web/src/finishSound/piece.ts. Players started one by one would drift, so there is one sound, started once.

package crossy.finishsound

/** One sound, an ear at a time. */
class FinishStereo(val left: FloatArray, val right: FloatArray)

/**
 * Every file, decoded.
 * @property chords all that is the same every time
 */
class FinishFiles(val rate: Int, val chords: FinishStereo, val notes: Map<Int, FinishStereo>)

/** What one puzzle sounds like. It is made only once the puzzle is finished (INV-6). */
class FinishPiece internal constructor(private val files: FinishFiles, played: List<FinishNote>) {
    constructor(puzzle: FinishGrid, files: FinishFiles) : this(files, FinishNotes.read(puzzle))

    private class Struck(val sound: FinishStereo, val from: Int, val left: Float, val right: Float)

    private val struck = played.mapNotNull { note ->
        files.notes[note.note]?.let { Struck(it, ((note.at * files.rate + 500L) / 1000).toInt(), note.left.toFloat(), note.right.toFloat()) }
    }

    /** A frame is a number for each ear. */
    val frames: Int = files.chords.left.size

    /** Puts [count] frames, from the one numbered [from], into [out], the left ear and the right in turn. A part at a
     *  time, so the first is ready to be heard before the last is worked out. */
    fun read(from: Int, count: Int, out: FloatArray) {
        for (i in 0 until count) {
            out[2 * i] = files.chords.left[from + i]
            out[2 * i + 1] = files.chords.right[from + i]
        }
        for (note in struck) {
            val sound = note.sound
            for (i in maxOf(0, note.from - from) until minOf(count, note.from + sound.left.size - from)) {
                out[2 * i] += sound.left[from + i - note.from] * note.left
                out[2 * i + 1] += sound.right[from + i - note.from] * note.right
            }
        }
    }

    companion object {
        const val CHORDS = "chords.mp3"

        /** A note's file, in packages/finish-sound/sounds, which is a folder of the app's assets. */
        fun file(note: Int): String = "$note.mp3"
    }
}
