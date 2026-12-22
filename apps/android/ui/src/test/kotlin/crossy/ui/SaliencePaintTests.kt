// The floors of a board that has stepped back (design/solve/SALIENCE.md Y9 to Y11), on every ground and
// for every roster colour of the viewer and the friend. The math is restated here rather than borrowed.
// A coat lands as an sRGB alpha composite, the way Compose draws it; distances are OKLab times 100 and
// a square's weight is its distance from the plain square over its area, as the rule measures them.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.PI
import kotlin.math.cbrt
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

class SaliencePaintTests {
    private val styles = BoardMarkStyle.entries
    private val half = Salience.STEP_BACK.toDouble()

    private fun everyBoard(check: (ground: GridGround, style: BoardMarkStyle, tint: RGBColor, name: String) -> Unit) {
        for (ground in GridGround.entries) for (style in styles) for (identity in IdentityRoster.colors) {
            check(ground, style, ground.rosterColor(identity), "$ground $style ${identity.name}")
        }
    }

    private fun linked(ground: GridGround, style: BoardMarkStyle, tint: RGBColor, level: Float = 1f): Paint =
        Paint(ground.board.cell).coat(tint, SaliencePaint.linkedAlpha(style, level).toDouble())

    @Test
    fun aLinkedSquareWeighsAtLeastAsMuchAsAnyFriendsSquareThatSteppedBack_Y11_1() {
        var least = Double.MAX_VALUE
        var most = 0.0
        val before = mutableListOf<Double>()
        everyBoard { ground, style, tint, name ->
            val plain = Paint(ground.board.cell)
            val weight = distance(linked(ground, style, tint), plain)
            val heaviest = IdentityRoster.colors.maxOf { friendsWeight(ground, style, ground.rosterColor(it), 1 - half) }
            assertTrue(weight / heaviest >= 1.0, "$name: ${weight / heaviest}")
            least = min(least, weight / heaviest)
            most = max(most, weight / heaviest)
            val atRest = IdentityRoster.colors.maxOf { friendsWeight(ground, style, ground.rosterColor(it), 1.0) }
            before += distance(linked(ground, style, tint, level = 0f), plain) / atRest
        }
        println("Y11.1 linked to the heaviest friend: before ${before.min()} to ${before.max()}, after $least to $most")
    }

    @Test
    fun aLinkedSquareIsNeverMistakenForYourWord_Y11_2() {
        var least = Double.MAX_VALUE
        everyBoard { ground, style, tint, name ->
            val word = Paint(ground.board.cell).coat(tint, style.wordAlpha.toDouble())
            val apart = distance(linked(ground, style, tint), word)
            least = min(least, apart)
            assertTrue(apart >= 2.0, "$name: $apart from your word")
        }
        println("Y11.2 linked to your word: at least $least")
    }

    @Test
    fun yourOwnSquareIsStillTheStrongest_andApartFromALinkedOne_Y11_3() {
        var least = Double.MAX_VALUE
        everyBoard { ground, style, tint, name ->
            val plain = Paint(ground.board.cell)
            val own = Paint(ground.board.cell).coat(tint, style.cursorAlpha.toDouble())
            val linked = linked(ground, style, tint)
            least = min(least, distance(linked, own))
            assertTrue(distance(linked, own) >= 2.0, "$name: ${distance(linked, own)} from your square")
            assertTrue(distance(linked, plain) < distance(own, plain), "$name: your square leads")
        }
        println("Y11.3 linked to your square: at least $least")
    }

    @Test
    fun aLetterKeepsFourAndAHalfToOneOnALinkedSquare_inInkAndInPencil_Y11_4() {
        var plainest = Double.MAX_VALUE
        var least = Double.MAX_VALUE
        everyBoard { ground, style, tint, name ->
            val linked = linked(ground, style, tint)
            val ink = Paint(ground.tokens.ink)
            assertTrue(contrast(ink, linked) >= 4.5, "$name: ink ${contrast(ink, linked)}")
            val pencil = Paint(SaliencePaint.linkedPencil(ground, tint, style))
            plainest = min(plainest, contrast(Paint(ground.graphite), linked))
            least = min(least, contrast(pencil, linked))
            assertTrue(contrast(pencil, linked) >= 4.5, "$name: pencil ${contrast(pencil, linked)}")
            // And it is still pencil: lighter than ink on the same square.
            assertTrue(contrast(pencil, linked) < contrast(ink, linked) * 0.85, "$name: pencil still reads as pencil")
        }
        println("Y11.4 pencil on a linked square: $plainest as it rests, $least deepened")
    }

    @Test
    fun aPencilLetterThatAlreadyClearsIsLeftAlone_Y11_4() {
        everyBoard { ground, style, tint, name ->
            if (contrast(Paint(ground.graphite), linked(ground, style, tint)) >= 4.55) {
                assertEquals(ground.graphite, SaliencePaint.linkedPencil(ground, tint, style), name)
            }
        }
    }

    @Test
    fun aFriendsSquareThatSteppedBackOnlyGainsContrast_Y11_4() {
        for (ground in GridGround.entries) for (identity in IdentityRoster.colors) {
            val colour = ground.rosterColor(identity)
            val alpha = BoardMarkStyle.TINT.teammateAlpha.toDouble()
            for (letter in listOf(ground.tokens.ink, ground.graphite)) {
                val full = contrast(Paint(letter), Paint(ground.board.cell).coat(colour, alpha))
                val back = contrast(Paint(letter), Paint(ground.board.cell).coat(colour, alpha * (1 - half)))
                assertTrue(back >= full - 0.01, "$ground ${identity.name}: $back after $full")
            }
        }
    }

    @Test
    fun aFriendsPuckAtHalfStrengthIsStillPlainToSee_Y10() {
        var least = Double.MAX_VALUE
        for (ground in GridGround.entries) for (identity in IdentityRoster.colors) {
            val plain = Paint(ground.board.cell)
            val away = distance(plain.coat(ground.rosterColor(identity), 1 - half), plain)
            least = min(least, away)
            assertTrue(away >= 15.0, "$ground ${identity.name}: $away")
        }
        println("Y10 a friend's puck at half: at least $least")
    }

    @Test
    fun atRestALinkedSquareAndItsPencilAreAsTheyWere_Y5() {
        for (style in styles) {
            assertEquals(style.crossReferenceAlpha, SaliencePaint.linkedAlpha(style, 0f))
            assertEquals(style.linkedAlpha, SaliencePaint.linkedAlpha(style, 1f))
        }
    }

    // MARK: The measure, restated

    /** The largest mark a friend's square carries, radius 7 in a square 36 wide, and the arrow. */
    private val marks: Double = PI * GridModule.BADGE_RADIUS.pow(2) / GridModule.UNIT.pow(2) +
        GridModule.ARROW_SIZE.pow(2) / 2 / GridModule.UNIT.pow(2)

    private fun friendsWeight(ground: GridGround, style: BoardMarkStyle, colour: RGBColor, strength: Double): Double {
        val plain = Paint(ground.board.cell)
        val coat = plain.coat(colour, style.teammateAlpha * strength)
        return (1 - marks) * distance(coat, plain) + marks * distance(coat.coat(colour, strength), plain)
    }

    /** An sRGB colour with unrounded components, 0 to 255. */
    private data class Paint(val r: Double, val g: Double, val b: Double) {
        constructor(c: RGBColor) : this(c.red.toDouble(), c.green.toDouble(), c.blue.toDouble())

        fun coat(top: RGBColor, alpha: Double) = Paint(
            top.red * alpha + r * (1 - alpha),
            top.green * alpha + g * (1 - alpha),
            top.blue * alpha + b * (1 - alpha),
        )
    }

    private fun linear(component: Double): Double {
        val c = component / 255.0
        return if (c <= 0.04045) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
    }

    private fun contrast(a: Paint, b: Paint): Double {
        fun luminance(p: Paint) = 0.2126 * linear(p.r) + 0.7152 * linear(p.g) + 0.0722 * linear(p.b)
        val (x, y) = luminance(a) to luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    private fun oklab(p: Paint): Triple<Double, Double, Double> {
        val (r, g, b) = Triple(linear(p.r), linear(p.g), linear(p.b))
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return Triple(
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        )
    }

    private fun distance(a: Paint, b: Paint): Double {
        val (x, y) = oklab(a) to oklab(b)
        return 100 * sqrt((x.first - y.first).pow(2) + (x.second - y.second).pow(2) + (x.third - y.third).pow(2))
    }
}
