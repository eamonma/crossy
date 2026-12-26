// The kiln's colours (design/post-game/ENDGAME.md 5.9; owner rulings 2026-12-19, the board fired
// late and the animals): what the porcelain board and the animals are glazed in, from a person's
// colour. The web says these as CSS color-mix and relative oklch; this is the same arithmetic in
// numbers, so the three platforms fire the same pots.
//
// - The thin glaze: the closing wave glazes each square in its first solver's colour thinned over
//   the bone body, three fifths colour (color-mix in oklch, c 60%, bone), so the titles' squares,
//   glazed full, still stand out.
// - The amber guard: the gold player's colour fires toward umber (68%), so its satin never reads as the house gold.
// - The deep glaze: an animal's shading deepens toward a darker glaze of the same hue, half the
//   lightness and 12 degrees warmer (oklch(from c calc(l * 0.5) c calc(h - 12))), its chroma drawn
//   in until it fits sRGB, as a browser does. Black under amber reads as mustard.
package crossy.design

import kotlin.math.atan2
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

object Glazes {
    /** Crosstopher's ink glaze: the blocks' porcelain. */
    val INK = RGBColor(0x17161A)
    /** The brand's bone: the body a thin glaze shows through. */
    val BONE = RGBColor(0xEDEAE2)
    /** What the amber guard fires the gold player's colour toward. */
    val UMBER = RGBColor(0x5A2E0E)
    /** The house gold, the one colour a glaze must never read as. */
    val GOLD = RGBColor(0xD9A43A)
    /** The satin, and the pale body where an animal's glaze breaks thin: warm white. */
    val SATIN = RGBColor(0xFFF9F0)

    /** How much of a person's colour the closing wave's thin glaze keeps. */
    const val THIN = 0.6
    /** How much of that colour the amber guard keeps. */
    const val AMBER = 0.68

    /** color-mix(in oklch, [a] [amount], [b]): lightness, chroma and hue (the shorter way round) run
     *  straight between the two. */
    fun mix(a: RGBColor, b: RGBColor, amount: Double): RGBColor {
        if (amount >= 1.0) return a
        if (amount <= 0.0) return b
        val p = lch(a)
        val q = lch(b)
        var dh = p[2] - q[2]
        if (dh > 180) dh -= 360
        if (dh < -180) dh += 360
        val h = q[2] + dh * amount
        return fromLch(p[0] * amount + q[0] * (1 - amount), p[1] * amount + q[1] * (1 - amount), h)
    }

    /** A square's own glaze under the closing wave: its solver's colour, thin over bone. */
    fun thin(c: RGBColor): RGBColor = mix(c, BONE, THIN)

    /** The amber guard: the gold player's colour fired deeper, toward umber; every other colour as it is. */
    fun amberGuard(identity: IdentityColor?, c: RGBColor): RGBColor =
        if (identity == IdentityRoster.gold) mix(c, UMBER, AMBER) else c

    /** The deep glaze of a colour, for an animal's hollows. */
    fun deep(c: RGBColor): RGBColor {
        val (l, ch, h) = lch(c).toList()
        var chroma = ch
        val hue = h - 12.0
        repeat(60) {
            val rgb = linearOf(l * 0.5, chroma, hue)
            if (rgb.all { it >= -1e-4 && it <= 1 + 1e-4 }) return fromLinear(rgb)
            chroma *= 0.96
        }
        return fromLinear(linearOf(l * 0.5, chroma, hue))
    }

    /** The Euclidean distance between two colours in OKLab. */
    fun distance(a: RGBColor, b: RGBColor): Double {
        val p = oklab(a)
        val q = oklab(b)
        return sqrt((p[0] - q[0]).pow(2) + (p[1] - q[1]).pow(2) + (p[2] - q[2]).pow(2))
    }

    // OKLab and OKLCH

    private fun linear(c: Int): Double {
        val x = c / 255.0
        return if (x <= 0.04045) x / 12.92 else ((x + 0.055) / 1.055).pow(2.4)
    }

    private fun encode(x: Double): Int {
        val c = x.coerceIn(0.0, 1.0)
        val e = if (c <= 0.0031308) c * 12.92 else 1.055 * c.pow(1 / 2.4) - 0.055
        return (e * 255).roundToInt().coerceIn(0, 255)
    }

    fun oklab(c: RGBColor): DoubleArray {
        val r = linear(c.red)
        val g = linear(c.green)
        val b = linear(c.blue)
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return doubleArrayOf(
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
        )
    }

    /** Lightness, chroma and hue in degrees. */
    fun lch(c: RGBColor): DoubleArray {
        val (l, a, b) = oklab(c).toList()
        return doubleArrayOf(l, sqrt(a * a + b * b), (Math.toDegrees(atan2(b, a)) + 360) % 360)
    }

    private fun linearOf(l: Double, c: Double, h: Double): DoubleArray {
        val a = c * cos(Math.toRadians(h))
        val b = c * sin(Math.toRadians(h))
        val l3 = (l + 0.3963377774 * a + 0.2158037573 * b).pow(3)
        val m3 = (l - 0.1055613458 * a - 0.0638541728 * b).pow(3)
        val s3 = (l - 0.0894841775 * a - 1.2914855480 * b).pow(3)
        return doubleArrayOf(
            4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
            -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
            -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3,
        )
    }

    private fun fromLinear(rgb: DoubleArray) = RGBColor(encode(rgb[0]), encode(rgb[1]), encode(rgb[2]))

    /** From lightness, chroma and hue, clipped into sRGB (color-mix's result is in gamut between two
     *  colours that are). */
    fun fromLch(l: Double, c: Double, h: Double): RGBColor = fromLinear(linearOf(l, c, h))
}
