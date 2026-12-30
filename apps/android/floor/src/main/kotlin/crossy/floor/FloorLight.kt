// The one light over everything, as numbers: a sun or a moon, the sky, what it is reflected from, and the lamp in
// the crystal. Colours are squared: how much light there is, and not how bright that looks.

package crossy.floor

/** [even]: so much of the way to one large soft lamp nearly straight above, as over a table where a game is played: no long
 *  shadow, and the same at every place. It stands a little to one side, so that things keep their roundness. */
class FloorLight internal constructor(isDark: Boolean, sun: V3, val lampAt: V3, val lampReach: Float, lamp: V3, reach: Float, even: Float = 0f) {
    /** Which way the sun is. */
    val sun: V3 = if (even > 0) (sun + (ABOVE - sun) * even).unit else sun
    val sunColour: V3 = (if (isDark) V3(0.17f, 0.2f, 0.29f) else V3(1.3f, 1.23f, 1.1f)).toward(if (isDark) NIGHT_LAMP else DAY_LAMP, even)
    val sky: V3 = (if (isDark) V3(0.115f, 0.13f, 0.19f) else V3(0.4f, 0.42f, 0.465f)).toward(if (isDark) NIGHT_ALL else DAY_ALL, even)
    val earth: V3 = (if (isDark) V3(0.05f, 0.055f, 0.08f) else V3(0.36f, 0.35f, 0.34f)).toward(if (isDark) NIGHT_BACK else DAY_BACK, even)
    val lampColour: V3 = lamp * ((if (isDark) mix(2.5f, 1.7f, reach) else mix(0.42f, 0.34f, reach)) * (1 - even * if (isDark) 0.84f else 1f))

    /** How much the colours shine by themselves in the dark. */
    val shine: Float = if (isDark) 0.24f else 0f

    private fun V3.toward(o: V3, t: Float): V3 = if (t > 0) this + (o - this) * t else this

    private companion object {
        val ABOVE = V3(-0.36f, 0.3f, 0.95f).unit

        // The day's is no brighter than the floor was, or the glass would have nothing left to be brighter than.
        const val MORE = 1.35f
        const val LESS = 0.84f
        val NIGHT_LAMP = V3(0.2f, 0.2f, 0.21f) * MORE
        val NIGHT_ALL = V3(0.27f, 0.285f, 0.33f) * LESS
        val NIGHT_BACK = V3(0.12f, 0.125f, 0.15f) * LESS
        val DAY_LAMP = V3(0.46f, 0.45f, 0.43f) * MORE
        val DAY_ALL = V3(0.53f, 0.535f, 0.55f) * LESS
        val DAY_BACK = V3(0.42f, 0.42f, 0.42f) * LESS
    }
}
