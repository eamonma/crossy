// A composable drawn to pixels, under Robolectric's native graphics.

package crossy.ui.pictures

import android.content.ComponentName
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.RGBColor
import java.io.File
import kotlin.math.abs
import org.robolectric.Shadows.shadowOf

/** [width] by [height] dp of a screen with [density] pixels to each. */
internal class Shots(private val compose: ComposeTestRule, private val width: Int, private val height: Int = width, private val density: Float = 3f) {
    init {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    fun of(content: @Composable () -> Unit): Shot {
        val pixels = Bitmap.createBitmap((width * density).toInt(), (height * density).toInt(), Bitmap.Config.ARGB_8888)
        ActivityScenario.launch(ComponentActivity::class.java).use { scenario ->
            scenario.onActivity {
                it.setContent {
                    CompositionLocalProvider(LocalDensity provides Density(density)) { Box(Modifier.size(width.dp, height.dp)) { content() } }
                }
            }
            compose.waitForIdle()
            scenario.onActivity { it.findViewById<ViewGroup>(android.R.id.content).getChildAt(0).draw(Canvas(pixels)) }
        }
        return Shot(pixels, density)
    }
}

internal class Shot(val pixels: Bitmap, private val density: Float) {
    /** The colour at a place, in dp. */
    fun at(x: Float, y: Float) = RGBColor(pixels.getPixel((x * density).toInt(), (y * density).toInt()))

    /** The same in a square of a board [cols] wide that fills the width, in parts of the square. */
    fun at(cell: Int, cols: Int, x: Float, y: Float): RGBColor {
        val side = pixels.width / density / cols
        return at((cell % cols + x) * side, (cell / cols + y) * side)
    }
}

internal fun RGBColor.isNear(other: RGBColor, by: Int = 3): Boolean =
    abs(red - other.red) <= by && abs(green - other.green) <= by && abs(blue - other.blue) <= by

/** How many of its points, every other one each way and over [bottom], are in one of these colours (`0xRRGGBB`). */
internal fun Shot.count(colors: List<Int>, bottom: Int = pixels.height): Int = (0 until bottom step 2).sumOf { y ->
    (0 until pixels.width step 2).count { x -> RGBColor(pixels.getPixel(x, y)).let { seen -> colors.any { RGBColor(it).isNear(seen) } } }
}

/** Where somebody looks at them: a still is kept when `DRESSED_STILLS` names a folder. */
internal fun Shot.keep(name: String) {
    val folder = System.getenv("DRESSED_STILLS")?.let(::File) ?: return
    folder.mkdirs()
    File(folder, "$name.png").outputStream().use { pixels.compress(Bitmap.CompressFormat.PNG, 100, it) }
}
