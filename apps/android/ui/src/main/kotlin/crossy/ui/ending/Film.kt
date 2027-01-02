// A moving picture taken apart into its frames, each a small file of its own that the system can open.
//
// These pictures say to repeat for ever, and an ending is played once and stopped on its last frame. The system plays a
// moving picture by a clock of its own and hands out no frame of it (AnimatedImageDrawable), so this reads the file's own
// parts, which the API has checked and written out clean (apps/api/src/pictures/clean.ts), and PictureReel lays one frame
// on the other. The system still unpacks the pixels. Pure: bytes in, parts out, null for what this cannot read. The twin
// of apps/web/src/art/ending/film.ts.

package crossy.ui.ending

import java.io.ByteArrayOutputStream

/** [w] by [h] in its own pixels, or 0 for one that does not move, whose size is known when it is opened. */
internal class Film(val w: Int, val h: Int, val frames: List<Frame>) {
    /** [file] is a whole picture with this frame alone in it, which lies at [x], [y]. */
    class Frame(
        val file: ByteArray, val x: Int, val y: Int, val w: Int, val h: Int,
        /** How long it stands. */
        val ms: Int,
        /** It takes the place of what is under it, clear parts too, and is not laid over it. */
        val replaces: Boolean,
        val then: Then,
    )

    /** What becomes of a frame's place before the next one comes. */
    enum class Then { STAYS, CLEARS, GOES_BACK }

    /** One round of it, in ms: 0 for a picture that does not move. */
    val length: Int = if (frames.size == 1) 0 else frames.sumOf { it.ms }

    private val ends = frames.runningFold(0) { end, frame -> end + frame.ms }.drop(1)

    /** The frame that stands at [ms] of its one round. The last one stands for good. */
    fun frameAt(ms: Double): Int = ends.indexOfFirst { ms < it }.takeIf { it >= 0 } ?: frames.lastIndex

    companion object {
        /** The frames of a picture, or null for one that is no picture the server keeps. */
        fun of(file: ByteArray): Film? = try {
            val bytes = Bytes(file)
            when {
                bytes.has("GIF8", 0) -> gif(bytes)
                bytes.has("RIFF", 0) && bytes.has("WEBP", 8) -> webp(bytes)
                // A PNG never moves here: the API keeps no part of one that would.
                bytes.has("PNG", 1) -> still(file)
                else -> null
            }?.takeIf { it.frames.isNotEmpty() }
        } catch (_: IndexOutOfBoundsException) {
            // Cut short: a read past the end.
            null
        }

        private fun still(file: ByteArray) = Film(0, 0, listOf(Frame(file, 0, 0, 0, 0, ms = 0, replaces = false, then = Then.STAYS)))

        /** A frame said to stand for no time at all stands as long as every browser lets it. */
        private fun standing(ms: Int): Int = if (ms <= SHORTEST) INSTEAD else ms
        private const val SHORTEST = 10
        private const val INSTEAD = 100

        // MARK: GIF

        private const val TRAILER = 0x3B
        private const val EXTENSION = 0x21
        private const val CONTROL = 0xF9
        private const val IMAGE = 0x2C

        private fun gif(bytes: Bytes): Film? {
            fun tableSize(flags: Int) = if (flags and 0x80 == 0) 0 else 3 shl (flags and 7) + 1
            var at = 13
            fun take(length: Int): ByteArray = bytes.part(at, length).also { at += length }

            /** To the end of a run of blocks, each with its length before it. */
            fun blocks(): ByteArray {
                var end = at
                while (bytes[end] != 0) end += bytes[end] + 1
                return take(end + 1 - at)
            }
            val flags = bytes[10]
            val table = take(tableSize(flags))
            val frames = mutableListOf<Frame>()
            var control: Bytes? = null
            while (true) {
                when (bytes[at++]) {
                    TRAILER -> return Film(bytes.two(6), bytes.two(8), frames)
                    EXTENSION -> {
                        val kind = bytes[at++]
                        val data = blocks()
                        if (kind == CONTROL) control = Bytes(data)
                    }
                    IMAGE -> {
                        val (x, y) = bytes.two(at) to bytes.two(at + 2)
                        val (w, h) = bytes.two(at + 4) to bytes.two(at + 6)
                        val size = bytes.part(at + 4, 4)
                        val shape = bytes[at + 8]
                        at += 9
                        val own = take(tableSize(shape))
                        val codes = take(1) + blocks()
                        val packed = control?.get(1) ?: 0
                        val file = written("GIF89a".ascii(), size, bytes(flags, 0, 0), table) +
                            // Of what is said about the frame, only which colour is clear.
                            written(bytes(EXTENSION, CONTROL, 4, packed and 1, 0, 0, control?.get(4) ?: 0, 0)) +
                            written(bytes(IMAGE, 0, 0, 0, 0), size, bytes(shape), own, codes, bytes(TRAILER))
                        val then = when (packed shr 2 and 7) {
                            2 -> Then.CLEARS
                            3 -> Then.GOES_BACK
                            else -> Then.STAYS
                        }
                        frames += Frame(file, x, y, w, h, standing((control?.two(2) ?: 0) * 10), replaces = false, then = then)
                        control = null
                    }
                    else -> return null
                }
            }
        }

        // MARK: WebP

        private const val CLEAR = 0x10
        private const val MOVES = 0x02

        private class Part(val name: String, val data: ByteArray)

        private fun parts(bytes: Bytes, from: Int): List<Part> = buildList {
            var at = from
            while (at + 8 <= bytes.size) {
                val length = bytes.three(at + 4) or (bytes[at + 7] shl 24)
                add(Part(String(bytes.part(at, 4), Charsets.US_ASCII), bytes.part(at + 8, length)))
                at += 8 + length + length % 2
            }
        }

        private fun webp(bytes: Bytes): Film? {
            if ((bytes.three(4) or (bytes[7] shl 24)) + 8 != bytes.size) return null
            val parts = parts(bytes, from = 12)
            val header = parts.find { it.name == "VP8X" }?.let { Bytes(it.data) }
            if (header == null || header[0] and MOVES == 0) return still(bytes.all)
            return Film(header.three(4) + 1, header.three(7) + 1, parts.filter { it.name == "ANMF" }.map { frame(Bytes(it.data)) })
        }

        private fun frame(data: Bytes): Frame {
            val (w, h) = data.three(6) + 1 to data.three(9) + 1
            val inner = parts(data, from = 16)
            // How clear it is comes in a part of its own, which needs the header that says so.
            val header = if (inner.none { it.name == "ALPH" }) ByteArray(0) else part("VP8X", bytes(CLEAR, 0, 0, 0) + three(w - 1) + three(h - 1))
            val file = part("RIFF", written("WEBP".ascii(), header, *inner.map { part(it.name, it.data) }.toTypedArray()))
            return Frame(
                file, x = data.three(0) * 2, y = data.three(3) * 2, w, h, standing(data.three(12)),
                replaces = data[15] and 2 != 0, then = if (data[15] and 1 != 0) Then.CLEARS else Then.STAYS,
            )
        }

        private fun part(name: String, data: ByteArray): ByteArray =
            written(name.ascii(), three(data.size), bytes(data.size ushr 24), data, ByteArray(data.size % 2))

        // MARK: Bytes

        /** The smaller bytes of a number come first. A read past the end throws. */
        private class Bytes(val all: ByteArray) {
            val size get() = all.size
            operator fun get(at: Int): Int = all[at].toInt() and 0xFF
            fun two(at: Int): Int = this[at] or (this[at + 1] shl 8)
            fun three(at: Int): Int = two(at) or (this[at + 2] shl 16)
            fun part(at: Int, length: Int): ByteArray {
                if (length < 0 || at + length > size) throw IndexOutOfBoundsException()
                return all.copyOfRange(at, at + length)
            }
            fun has(text: String, at: Int): Boolean = size >= at + text.length && part(at, text.length).contentEquals(text.ascii())
        }

        private fun String.ascii() = toByteArray(Charsets.US_ASCII)
        private fun bytes(vararg all: Int) = ByteArray(all.size) { all[it].toByte() }
        private fun three(value: Int) = bytes(value, value shr 8, value shr 16)
        private fun written(vararg parts: ByteArray): ByteArray = ByteArrayOutputStream().also { out -> parts.forEach(out::write) }.toByteArray()
    }
}
