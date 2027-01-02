// The website's sample shows with no room, to play and to hold at any moment (debug builds only; app's ShowLabActivity
// opens it). Nothing is heard here.

package crossy.ui.show

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.currentGround
import crossy.ui.toColor

/**
 * @param name the show it opens with, or the first
 * @param startsAt how far in, in ms. It is held there, unless it [plays] from there
 * @param isBare the board and nothing else, for a picture or for the frame times
 */
@Composable
fun ShowLabScreen(name: String?, startsAt: Double, plays: Boolean, isBare: Boolean, setDark: (Boolean) -> Unit) {
    val assets = LocalContext.current.assets
    val samples = remember(assets) { ShowSample.all(assets) }
    val ground = currentGround()
    var index by remember { mutableIntStateOf(samples.indexOfFirst { it.name == name }.coerceAtLeast(0)) }
    var ms by remember { mutableDoubleStateOf(startsAt) }
    var isPlaying by remember { mutableStateOf(plays) }
    val sample = samples[index]
    val length = sample.staged.show.lengthMs.toDouble()
    LaunchedEffect(isPlaying, sample) {
        if (!isPlaying) return@LaunchedEffect
        val from = ms
        val began = withFrameMillis { it }
        while (ms < length) ms = withFrameMillis { minOf(length, from + it - began) }
        isPlaying = false
    }
    Column(Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()).safeDrawingPadding(), Arrangement.Center) {
        if (!isBare) Text(sample.title, Modifier.align(Alignment.CenterHorizontally).padding(16.dp))
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
            val geometry = sample.staged.geometry
            val width = maxWidth.value - 2 * MARGIN
            val scale = width / (geometry.cols * GridModule.UNIT)
            val camera = GridCamera(scale, offsetX = MARGIN, offsetY = (maxHeight.value - geometry.rows * GridModule.UNIT * scale) / 2)
            ShowBoard(sample.staged, ground, camera, Modifier.fillMaxSize()) { ms }
        }
        if (isBare) return@Column
        Slider(ms.toFloat(), { ms = it.toDouble(); isPlaying = false }, Modifier.padding(horizontal = 16.dp), valueRange = 0f..length.toFloat())
        Row(Modifier.fillMaxWidth().padding(8.dp), Arrangement.SpaceEvenly) {
            TextButton({
                if (ms >= length) ms = 0.0
                isPlaying = !isPlaying
            }) { Text(if (isPlaying) "Pause" else "Play") }
            TextButton({
                index = (index + 1) % samples.size
                ms = 0.0
                isPlaying = true
            }) { Text("Next show") }
            TextButton({ setDark(!ground.isDark) }) { Text(if (ground.isDark) "Day" else "Night") }
        }
    }
}

/** Beside the board, in dp. */
private const val MARGIN = 6f
