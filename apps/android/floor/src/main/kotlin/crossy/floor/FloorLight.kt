// The one light over everything, as numbers: a sun or a moon, the sky, what it is reflected from, and the lamp in
// the crystal. Colours are squared: how much light there is, and not how bright that looks.

package crossy.floor

class FloorLight internal constructor(
    isDark: Boolean,
    /** Which way the sun is. */
    val sun: V3,
    val lampAt: V3,
    val lampReach: Float,
    lamp: V3,
    reach: Float,
) {
    val sunColour: V3 = if (isDark) V3(0.17f, 0.2f, 0.29f) else V3(1.3f, 1.23f, 1.1f)
    val sky: V3 = if (isDark) V3(0.115f, 0.13f, 0.19f) else V3(0.4f, 0.42f, 0.465f)
    val earth: V3 = if (isDark) V3(0.05f, 0.055f, 0.08f) else V3(0.36f, 0.35f, 0.34f)
    val lampColour: V3 = lamp * if (isDark) mix(2.5f, 1.7f, reach) else mix(0.42f, 0.34f, reach)

    /** How much the colours shine by themselves in the dark. */
    val shine: Float = if (isDark) 0.24f else 0f
}
