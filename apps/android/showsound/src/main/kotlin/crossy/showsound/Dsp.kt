// Sound made from arithmetic: a sample rate and numbers in, samples out. The twin of apps/web/src/sound/dsp.ts, operation
// for operation, so that a sound made here is the website's. Every sum is a Double and every sample a Float, as there.

package crossy.showsound

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sin

/** One side, or both. */
class ShowTone(val sides: List<FloatArray>) {
    val left: FloatArray get() = sides.first()
    val right: FloatArray get() = sides.last()
}

/** What something is at a time, in seconds. */
internal typealias Curve = (Double) -> Double

internal object Dsp {
    const val TAU = 2 * PI

    /** The hertz of a midi note. */
    fun midi(note: Int): Double = 440 * 2.0.pow((note - 69) / 12.0)

    fun blank(rate: Double, seconds: Double): FloatArray = FloatArray(maxOf(1, ceil(rate * seconds).toInt()))

    /** A seeded random source (mulberry32), so every build of a sound is the same sound. */
    class Random(seed: Int) {
        private var a = seed

        fun next(): Double {
            a += 0x6d2b79f5
            var t = a
            t = (t xor (t ushr 15)) * (t or 1)
            t = t xor (t + (t xor (t ushr 7)) * (t or 61))
            return (t xor (t ushr 14)).toUInt().toDouble() / 4_294_967_296.0
        }
    }

    // Partials: the modes of a struck thing.

    /**
     * @property f hertz
     * @property a linear amplitude
     * @property t60 seconds to fall 60 dB
     * @property attack seconds of rise; a struck thing has almost none
     * @property at start, in seconds
     */
    class Partial(val f: Double, val a: Double, val t60: Double, val attack: Double = 0.0004, val at: Double = 0.0)

    /** Adds decaying sines. */
    fun ring(out: FloatArray, rate: Double, partials: List<Partial>) {
        for (p in partials) {
            if (p.f >= rate * 0.47) continue
            val start = (p.at * rate).toInt()
            val attack = maxOf(1 / rate, p.attack)
            val k = 6.908 / p.t60
            val w = TAU * p.f / rate
            for (i in start until out.size) {
                val n = i - start
                val t = n / rate
                val decay = exp(-k * t)
                if (decay < 1e-5) break
                val rise = 1 - exp(-t / attack)
                out[i] = (out[i] + p.a * rise * decay * sin(w * n)).toFloat()
            }
        }
    }

    // Noise and filters.

    fun noise(rate: Double, seconds: Double, random: Random): FloatArray =
        blank(rate, seconds).also { out -> for (i in out.indices) out[i] = (random.next() * 2 - 1).toFloat() }

    enum class Filter { LOW, HIGH, BAND }

    /** One biquad (the Audio EQ Cookbook's). */
    fun filter(input: FloatArray, rate: Double, kind: Filter, f: Double, q: Double = 0.707): FloatArray {
        val w0 = TAU * minOf(f, rate * 0.45) / rate
        val c = cos(w0)
        val alpha = sin(w0) / (2 * q)
        val b0: Double
        val b1: Double
        val b2: Double
        when (kind) {
            Filter.LOW -> { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0 }
            Filter.HIGH -> { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0 }
            Filter.BAND -> { b0 = alpha; b1 = 0.0; b2 = -alpha }
        }
        val a0 = 1 + alpha
        val a1 = -2 * c
        val a2 = 1 - alpha
        var x1 = 0.0
        var x2 = 0.0
        var y1 = 0.0
        var y2 = 0.0
        return FloatArray(input.size) { i ->
            val x = input[i].toDouble()
            val y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
            x2 = x1
            x1 = x
            y2 = y1
            y1 = y
            y.toFloat()
        }
    }

    /** A filtered, shaped breath of noise: the contact in an impact, a mallet's felt. */
    fun puff(
        rate: Double, random: Random, seconds: Double, t60: Double, attack: Double = 0.0, high: Double? = null, low: Double? = null,
        band: Pair<Double, Double>? = null,
    ): FloatArray {
        var n = noise(rate, seconds, random)
        if (band != null) n = filter(n, rate, Filter.BAND, band.first, band.second)
        if (high != null) n = filter(n, rate, Filter.HIGH, high)
        if (low != null) n = filter(n, rate, Filter.LOW, low)
        return shape(n, rate, attack, t60)
    }

    /** Multiplied by an envelope: a rise, then an exponential fall. */
    private fun shape(input: FloatArray, rate: Double, attack: Double, t60: Double): FloatArray {
        val k = 6.908 / t60
        return FloatArray(input.size) { i ->
            val t = i / rate
            val rise = if (attack <= 0) 1.0 else minOf(1.0, t / attack)
            (input[i] * rise * exp(-k * t)).toFloat()
        }
    }

    // Voices.

    /** From nothing up in [rise] seconds and down in the last [fall] of [length], both gently. */
    fun swell(length: Double, rise: Double, fall: Double): Curve = { t ->
        val up = sin(minOf(1.0, t / rise) * PI / 2)
        val down = sin(((length - t) / fall).coerceIn(0.0, 1.0) * PI / 2)
        up * up * (down * down)
    }

    /** From one to the other along [seconds], as the ear hears it even. */
    fun slide(from: Double, to: Double, seconds: Double): Curve = { from * (to / from).pow(minOf(1.0, it / seconds)) }

    /** A voice whose pitch moves, of harmonics that are each as loud as [loud] says of their hertz and number. */
    inline fun voice(rate: Double, seconds: Double, pitch: Curve, level: Curve, harmonics: Int, loud: (hz: Double, n: Int) -> Double): FloatArray {
        val out = blank(rate, seconds)
        var phase = 0.0
        for (i in out.indices) {
            val t = i / rate
            val hz = pitch(t)
            phase += TAU * hz / rate
            var sum = 0.0
            var n = 1
            while (n <= harmonics && n * hz < rate * 0.45) {
                sum += loud(n * hz, n) * sin(n * phase)
                n += 1
            }
            out[i] = (sum * level(t)).toFloat()
        }
        return out
    }

    /** Noise through a band that moves (a state variable filter, so it can). */
    fun breath(rate: Double, seconds: Double, random: Random, middle: Curve, level: Curve, width: Double): FloatArray {
        val out = noise(rate, seconds, random)
        var low = 0.0
        var band = 0.0
        for (i in out.indices) {
            val t = i / rate
            val f = 2 * sin(PI * minOf(middle(t), rate / 7) / rate)
            low += f * band
            band += f * (out[i] - low - width * band)
            out[i] = (band * level(t)).toFloat()
        }
        return out
    }

    // Assembly.

    fun mix(out: FloatArray, sound: FloatArray, rate: Double, at: Double = 0.0, gain: Double = 1.0) =
        add(out, sound, (at * rate).toInt(), gain)

    /** As much of [sound] as there is room for, from the sample numbered [start] on. */
    fun add(out: FloatArray, sound: FloatArray, start: Int, gain: Double) {
        for (i in 0 until minOf(sound.size, out.size - start)) out[start + i] = (out[start + i] + sound[i] * gain).toFloat()
    }

    fun peak(sides: List<FloatArray>): Double = sides.maxOf { side -> side.maxOf { abs(it) } }.toDouble()

    /** Scaled to a peak, the last few milliseconds faded to nothing, and with no silence after it. */
    fun finish(sides: List<FloatArray>, rate: Double): List<FloatArray> {
        val now = peak(sides)
        val g = if (now > 0) 0.9 / now else 1.0
        val last = maxOf(0, sides.maxOf { side -> side.indexOfLast { abs(it).toDouble() * g > 0.0004 } })
        val end = minOf(sides[0].size, last + (rate * 0.02).toInt())
        val fade = minOf(end, (rate * 0.012).toInt())
        return sides.map { side ->
            val out = FloatArray(end) { (side[it] * g).toFloat() }
            for (i in 0 until fade) out[end - 1 - i] = (out[end - 1 - i] * (i.toDouble() / fade)).toFloat()
            out
        }
    }

    /** The loudness of a sound's loudest stretch: the RMS of its loudest tenth of a second, both ears averaged, in dB
     *  below full scale. */
    fun loudest(sides: List<FloatArray>, rate: Double): Double {
        val length = sides[0].size
        val window = (rate * 0.1).toInt().coerceIn(1, length)
        // Added up once, so that each stretch is a difference.
        val sums = DoubleArray(length + 1)
        for (i in 0 until length) sums[i + 1] = sums[i] + sides.sumOf { it[i].toDouble() * it[i] }
        val best = (0..length - window step maxOf(1, window / 4)).maxOf { (sums[it + window] - sums[it]) / (window * sides.size) }
        return 10 * log10(best + 1e-12)
    }
}
