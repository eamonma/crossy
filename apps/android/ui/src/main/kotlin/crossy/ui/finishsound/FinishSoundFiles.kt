// The piece's files, decoded. They are packages/finish-sound/sounds itself, a folder of this module's assets.

package crossy.ui.finishsound

import android.content.res.AssetManager
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import crossy.finishsound.FinishFiles
import crossy.finishsound.FinishNotes
import crossy.finishsound.FinishPiece
import crossy.finishsound.FinishStereo

internal object FinishSoundFiles {
    /** Longer than any phone needs for one file, for a decoder that never ends. */
    private const val LONGEST_MS = 2000L
    private const val WAIT_US = 5000L

    /** Every file, or null if one cannot be read: a piece with a note missing is not the piece. */
    fun read(assets: AssetManager): FinishFiles? {
        val (rate, chords) = decode(assets, FinishPiece.CHORDS) ?: return null
        val notes = FinishNotes.all.associateWith { note ->
            val (itsRate, sound) = decode(assets, FinishPiece.file(note)) ?: return null
            if (itsRate != rate) return null
            sound
        }
        return FinishFiles(rate, chords, notes)
    }

    private fun decode(assets: AssetManager, name: String): Pair<Int, FinishStereo>? {
        val from = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            assets.openFd(name).use { from.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
            if (from.trackCount == 0) return null
            from.selectTrack(0)
            // It says how much silence the encoder put round the sound, and the decoder takes that away.
            val format = from.getTrackFormat(0)
            val made = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME) ?: return null)
            codec = made
            made.configure(format, null, null, 0)
            made.start()
            return heard(made, from)
        } finally {
            codec?.release()
            from.release()
        }
    }

    private fun heard(codec: MediaCodec, from: MediaExtractor): Pair<Int, FinishStereo>? {
        val end = SystemClock.elapsedRealtime() + LONGEST_MS
        val info = MediaCodec.BufferInfo()
        val parts = ArrayList<ShortArray>()
        var isFed = false
        while (SystemClock.elapsedRealtime() < end) {
            if (!isFed) {
                val i = codec.dequeueInputBuffer(WAIT_US)
                if (i >= 0) {
                    val size = codec.getInputBuffer(i)?.let { from.readSampleData(it, 0) } ?: -1
                    isFed = size < 0
                    codec.queueInputBuffer(i, 0, maxOf(0, size), maxOf(0, from.sampleTime), if (isFed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
                    from.advance()
                }
            }
            val o = codec.dequeueOutputBuffer(info, WAIT_US)
            if (o < 0) continue
            codec.getOutputBuffer(o)?.let { out ->
                out.position(info.offset).limit(info.offset + info.size)
                parts += ShortArray(info.size / 2).also { out.order(java.nio.ByteOrder.nativeOrder()).asShortBuffer().get(it) }
            }
            codec.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return sound(codec.outputFormat, parts)
        }
        return null
    }

    private fun sound(format: MediaFormat, parts: List<ShortArray>): Pair<Int, FinishStereo>? {
        val is16 = !format.containsKey(MediaFormat.KEY_PCM_ENCODING) || format.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_16BIT
        val ears = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        if (!is16 || ears != 2) return null
        val frames = parts.sumOf { it.size } / 2
        val sound = FinishStereo(FloatArray(frames), FloatArray(frames))
        var i = 0
        for (part in parts) for (v in part) {
            (if (i % 2 == 0) sound.left else sound.right)[i / 2] = v / 32768f
            i += 1
        }
        return format.getInteger(MediaFormat.KEY_SAMPLE_RATE) to sound
    }
}
