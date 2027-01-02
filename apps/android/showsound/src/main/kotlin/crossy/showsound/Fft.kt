// What a sound is made of, as so many turning numbers (Cooley and Tukey's way, in place).

package crossy.showsound

import kotlin.math.cos
import kotlin.math.sin

internal class Fft(atLeast: Int) {
    /** A power of two. */
    val size: Int = generateSequence(4) { 2 * it }.first { it >= atLeast }
    private val cosines = DoubleArray(size / 2) { cos(Dsp.TAU * it / size) }
    private val sines = DoubleArray(size / 2) { -sin(Dsp.TAU * it / size) }

    fun forward(re: DoubleArray, im: DoubleArray) {
        putInBitOrder(re, im)
        var half = 1
        while (half < size) {
            val every = size / (2 * half)
            for (start in 0 until size step 2 * half) {
                for (k in 0 until half) {
                    val a = start + k
                    val b = a + half
                    val c = cosines[k * every]
                    val s = sines[k * every]
                    val turnedRe = re[b] * c - im[b] * s
                    val turnedIm = re[b] * s + im[b] * c
                    re[b] = re[a] - turnedRe
                    im[b] = im[a] - turnedIm
                    re[a] += turnedRe
                    im[a] += turnedIm
                }
            }
            half *= 2
        }
    }

    /** Each goes where its number is written backwards. */
    private fun putInBitOrder(re: DoubleArray, im: DoubleArray) {
        val unused = Integer.numberOfLeadingZeros(size) + 1
        for (i in 0 until size) {
            val j = Integer.reverse(i) ushr unused
            if (j <= i) continue
            re[i] = re[j].also { re[j] = re[i] }
            im[i] = im[j].also { im[j] = im[i] }
        }
    }
}
