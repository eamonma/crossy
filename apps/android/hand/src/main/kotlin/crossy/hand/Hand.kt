// What a hand is, its limits, and its bytes (packages/hand/HAND.md, "The bytes").
package crossy.hand

/**
 * [x] and [y] are in squares from the top left corner of the letter's own square, y downward. [width] is how wide the line is
 * here, in squares, and [time] the seconds since the writing began.
 */
data class HandPoint(val x: Double, val y: Double, val width: Double, val time: Double)

/** Why something is not a hand. */
enum class HandRefusal { VERSION, NONE, LINES, POINTS, SHORT, OVER, LONG, TEXT }

sealed interface HandRead {
    data class Read(val hand: Hand) : HandRead
    data class Refused(val why: HandRefusal) : HandRead
}

/** One letter as somebody wrote it: lines, each of one point or more. */
data class Hand(val lines: List<List<HandPoint>>) {
    /** How long it took to write. */
    val seconds: Double get() = lines.lastOrNull()?.lastOrNull()?.time ?: 0.0

    /** Null for no lines, a line of no points, or more than there may be. */
    fun bytes(): ByteArray? {
        val points = lines.sumOf { it.size }
        if (lines.isEmpty() || lines.any { it.isEmpty() }) return null
        if (lines.size > MOST_LINES || points > MOST_POINTS) return null
        val bytes = ByteArray(2 + lines.size + 4 * points)
        var at = 0
        fun put(byte: Int) {
            bytes[at++] = byte.toByte()
        }
        put(VERSION)
        put(lines.size)
        var before = 0
        for (line in lines) {
            put(line.size)
            for (point in line) {
                val now = whole(point.time * 64, 1 shl 30)
                val x = whole((point.x + 0.5) * 1024, 2047)
                val y = whole((point.y + 0.5) * 1024, 2047)
                val width = whole(point.width * 128 - 1, 15)
                val bits = (x shl 21) or (y shl 10) or (width shl 6) or (now - before).coerceIn(0, 63)
                before = now
                for (shift in intArrayOf(24, 16, 8, 0)) put(bits ushr shift)
            }
        }
        return bytes
    }

    companion object {
        internal const val VERSION = 1
        const val MOST_LINES = 12
        const val MOST_POINTS = 64
        const val LONGEST_BYTES = 2 + MOST_LINES + 4 * MOST_POINTS

        /** The nearest whole number from 0 to [most], a half going up. What is no number is 0. */
        private fun whole(value: Double, most: Int): Int {
            if (!(value > 0)) return 0
            return if (value < most) (value + 0.5).toInt() else most
        }

        fun read(bytes: ByteArray): HandRead {
            var at = 0
            fun next(): Int? = if (at < bytes.size) bytes[at++].toInt() and 255 else null
            val version = next() ?: return HandRead.Refused(HandRefusal.SHORT)
            if (version != VERSION) return HandRead.Refused(HandRefusal.VERSION)
            val count = next() ?: return HandRead.Refused(HandRefusal.SHORT)
            if (count == 0) return HandRead.Refused(HandRefusal.NONE)
            if (count > MOST_LINES) return HandRead.Refused(HandRefusal.LINES)

            val lines = mutableListOf<List<HandPoint>>()
            var left = MOST_POINTS
            var ticks = 0
            while (lines.size < count) {
                val many = next() ?: return HandRead.Refused(HandRefusal.SHORT)
                if (many == 0) return HandRead.Refused(HandRefusal.NONE)
                if (many > left) return HandRead.Refused(HandRefusal.POINTS)
                if (at + 4 * many > bytes.size) return HandRead.Refused(HandRefusal.SHORT)
                left -= many
                lines += List(many) {
                    var bits = 0
                    repeat(4) { bits = (bits shl 8) or (bytes[at++].toInt() and 255) }
                    ticks += bits and 63
                    HandPoint(
                        x = (bits ushr 21) / 1024.0 - 0.5,
                        y = (bits ushr 10 and 2047) / 1024.0 - 0.5,
                        width = ((bits ushr 6 and 15) + 1) / 128.0,
                        time = ticks / 64.0,
                    )
                }
            }
            return if (at == bytes.size) HandRead.Read(Hand(lines)) else HandRead.Refused(HandRefusal.OVER)
        }
    }
}
