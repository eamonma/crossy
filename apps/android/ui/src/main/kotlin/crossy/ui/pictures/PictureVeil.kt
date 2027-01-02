// How much of a picture is held back under the letters (PROTOCOL.md section 12, "A picture on the board"). The open
// squares get one veil of their own plain colour over it, only as strong as the letters need: none over a pale tint by
// day, and none ever on the black squares, which hold no letter. A number and a pencilled letter are fainter than ink by
// design, and would ask for so much that no picture was left. They stand on a rim of the square's own colour
// (LetterRims). The twin of apps/web/src/art/veil.ts.

package crossy.ui.pictures

import crossy.design.RGBColor

internal object PictureVeil {
    /** The contrast a letter keeps over any picture (WCAG 1.4.3). */
    const val LETTER_FLOOR = 4.5

    /** Where a picture was not measured: enough over any picture, by day and by night. */
    const val FULL = 0.76

    /** How much of the open squares a colour, with every rarer one, must cover to count. The stars of a night sky are
     *  no reason to hide the sky: a letter that meets one has its rim. */
    private const val RARE = 0.02
    private const val STEPS = 50

    /** The least veil of [square] under which a [letter] keeps its contrast on every one of these [colors]. */
    fun strength(colors: List<RGBColor>, square: RGBColor, letter: RGBColor): Double =
        (0 until STEPS).map { it.toDouble() / STEPS }
            .firstOrNull { veil -> colors.all { it.mixed(square, veil).contrast(letter) >= LETTER_FLOOR } } ?: 1.0

    /** Each of these colours once (`0xRRGGBB`), near ones as one, so that a photograph is as quick as a flat tint. */
    fun colors(pixels: List<Int>): List<RGBColor> {
        val near = pixels.groupBy { it and 0xF8F8F8 }.values.sortedBy { it.size }
        var covered = 0
        return near.filter {
            covered += it.size
            covered > pixels.size * RARE
        }.map { RGBColor(it.first()) }
    }
}
