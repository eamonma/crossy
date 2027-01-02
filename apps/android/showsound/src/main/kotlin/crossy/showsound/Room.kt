// The small room that a show's sounds are in, as the website has it: the same walls (apps/web/src/sound/dsp.ts,
// `roomResponse`), and a convolver that levels them as a browser's does.

package crossy.showsound

import kotlin.math.exp
import kotlin.math.sqrt

internal object ShowRoom {
    private const val T60 = 0.42
    private const val LOW = 6200.0
    private const val PRE_DELAY = 0.006
    private const val EARLY = 0.5
    private const val SEED = 20_261_231

    /** How much louder it comes back than it goes, in dB. */
    const val BACK = 6.0

    /** What comes back of one click, of unit energy. */
    fun response(rate: Double): ShowTone {
        val sides = listOf(side(rate, SEED), side(rate, SEED + 7919))
        val g = 1 / sqrt(energy(sides[0]).takeIf { it > 0 } ?: 1.0)
        return ShowTone(sides.map { side -> FloatArray(side.size) { (side[it] * g).toFloat() } })
    }

    /** A short pre-delay, a few early reflections, and a tail of noise that darkens as it dies. */
    private fun side(rate: Double, seed: Int): FloatArray {
        val random = Dsp.Random(seed)
        val tail = Dsp.blank(rate, T60 * 1.15 + PRE_DELAY)
        val k = 6.908 / T60
        val pre = (PRE_DELAY * rate).toInt()
        for (i in pre until tail.size) {
            val t = (i - pre) / rate
            // Density builds over the first 40 ms, the way a room's does.
            tail[i] = ((random.next() * 2 - 1) * exp(-k * t) * minOf(1.0, t / 0.04)).toFloat()
        }
        repeat(6) {
            val at = pre + ((0.004 + random.next() * 0.03) * rate).toInt()
            if (at < tail.size) tail[at] = (tail[at] + (if (random.next() > 0.5) 1 else -1) * EARLY).toFloat()
        }
        // Brighter early, darker late: a crossfade between two lowpasses.
        val dark = Dsp.filter(tail, rate, Dsp.Filter.LOW, LOW * 0.55)
        val bright = Dsp.filter(tail, rate, Dsp.Filter.LOW, LOW)
        for (i in tail.indices) {
            val x = minOf(1.0, i / rate / (T60 * 0.5))
            tail[i] = (bright[i] * (1 - x) + dark[i] * x).toFloat()
        }
        return Dsp.filter(tail, rate, Dsp.Filter.HIGH, 180.0)
    }

    private fun energy(side: FloatArray): Double = side.sumOf { it.toDouble() * it }

    /** A browser levels a room by its power before anything sounds in it (Web Audio, ConvolverNode, `normalize`). */
    fun level(room: ShowTone, rate: Double): Double {
        val power = room.sides.sumOf(::energy) / room.sides.sumOf { it.size }
        return 0.00125 * 44_100 / rate / maxOf(0.000125, sqrt(power))
    }

    /** [sound] as it comes back from walls that answer a click with [room], as long as both together. A part at a time,
     *  and two parts at once: what comes back of the one is real, and of the other imaginary. */
    fun convolved(sound: FloatArray, room: FloatArray): FloatArray {
        val fft = Fft(atLeast = 2 * room.size)
        val part = fft.size - room.size + 1
        val wallRe = DoubleArray(fft.size).also { for (i in room.indices) it[i] = room[i].toDouble() }
        val wallIm = DoubleArray(fft.size)
        fft.forward(wallRe, wallIm)
        val out = FloatArray(sound.size + room.size - 1)
        val re = DoubleArray(fft.size)
        val im = DoubleArray(fft.size)
        fun take(from: Int, into: DoubleArray) {
            for (i in into.indices) into[i] = if (i < part) sound.getOrElse(from + i) { 0f }.toDouble() else 0.0
        }
        fun give(from: Int, back: DoubleArray) {
            for (i in 0 until minOf(fft.size, out.size - from)) out[from + i] = (out[from + i] + back[i] / fft.size).toFloat()
        }
        for (from in sound.indices step 2 * part) {
            take(from, re)
            take(from + part, im)
            fft.forward(re, im)
            for (i in re.indices) {
                val real = re[i] * wallRe[i] - im[i] * wallIm[i]
                im[i] = re[i] * wallIm[i] + im[i] * wallRe[i]
                re[i] = real
            }
            // The way back is the way there with the two changed about.
            fft.forward(im, re)
            give(from, re)
            give(from + part, im)
        }
        return out
    }
}
