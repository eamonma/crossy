// A title's porcelain animal is glazed clear at its name (design/post-game/ENDGAME.md ruling 57): the
// matt bisque turns to white porcelain, in no one's colour, and the veto's stays bisque (Animals).

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Color
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class KilnFigureTests {
    private val context = ApplicationProvider.getApplicationContext<android.app.Application>()

    /** Every solid pixel of a sprite, eyes and all. */
    private fun solid(b: Bitmap): List<Int> {
        val all = IntArray(b.width * b.height)
        b.getPixels(all, 0, b.width, 0, 0, b.width, b.height)
        return all.filter { Color.alpha(it) > 250 }
    }

    private fun light(c: Int): Double = (Color.red(c) + Color.green(c) + Color.blue(c)) / 3.0

    @Test
    fun atTheNameAnAnimalTurnsWhite_inNoOnesColour() {
        val sprites = KilnSprites(KilnStills.tile(context))
        for (kind in listOf("sprinter", "seesaw", "hunt")) {
            val stills = KilnStills.animal(context, kind)!!
            val bisque = solid(sprites.figure(kind, stills, 0, 128))
            val white = solid(sprites.figure(kind, stills, 12, 128))
            assertTrue("$kind is lit up by its glaze", white.map(::light).average() > bisque.map(::light).average() + 10)
            for (c in white) {
                val rgb = listOf(Color.red(c), Color.green(c), Color.blue(c))
                assertTrue("$kind has a colour: $rgb", rgb.max() - rgb.min() < 32)
            }
        }
    }
}
