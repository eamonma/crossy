// The website's sample shows on a bench, to hold at any moment (debug builds only; app's ShowLabActivity opens it). The
// lab of dressed puzzles has them in a room, as somebody sees and hears one.

package crossy.ui.show

import android.graphics.RectF
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.currentGround
import crossy.ui.ending.EndingFrame
import crossy.ui.ending.ShowEnding
import crossy.ui.pictures.saved
import crossy.ui.toColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * @param name the show it opens with, or the first
 * @param startsAt how far in, in ms. It is held there, unless it [plays] from there
 * @param isBare the board and nothing else, for a picture or for the frame times
 * @param onRoom opens a show's room, by its name
 */
@Composable
fun ShowLabScreen(name: String?, startsAt: Double, plays: Boolean, isBare: Boolean, onRoom: (String) -> Unit, setDark: (Boolean) -> Unit) {
    val assets = LocalContext.current.assets
    val samples = remember(assets) { ShowSample.all(assets) }
    val ground = currentGround()
    var index by remember { mutableIntStateOf(samples.indexOfFirst { it.name == name }.coerceAtLeast(0)) }
    val sample = samples[index]
    var ms by remember { mutableDoubleStateOf(startsAt) }
    var isPlaying by remember { mutableStateOf(plays) }
    val length = sample.show.lengthMs.toDouble()
    LaunchedEffect(isPlaying, sample) {
        if (!isPlaying) return@LaunchedEffect
        val from = ms
        val began = withFrameMillis { it }
        while (ms < length) ms = withFrameMillis { minOf(length, from + it - began) }
        isPlaying = false
    }
    Column(Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()).safeDrawingPadding(), Arrangement.Center) {
        if (!isBare) Text(sample.title, Modifier.align(Alignment.CenterHorizontally).padding(16.dp))
        Box(Modifier.weight(1f).fillMaxWidth()) { Bench(sample, ground) { ms } }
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
            TextButton({ onRoom(sample.name) }) { Text("In a room") }
            TextButton({ setDark(!ground.isDark) }) { Text(if (ground.isDark) "Day" else "Night") }
        }
    }
}

/** The show alone, in the middle, with no clock but [ms]. */
@Composable
private fun Bench(sample: ShowSample, ground: GridGround, ms: () -> Double) {
    val assets = LocalContext.current.assets
    val piece by produceState<ShowEnding?>(null, sample, ground) {
        value = ShowEnding(sample.show, sample.board, ShowFaces(assets)::read).also { withContext(Dispatchers.Default) { it.ready(ground) } }
    }
    Canvas(Modifier.fillMaxSize()) {
        val geometry = sample.board.geometry
        val margin = MARGIN.toPx()
        val scale = (size.width - 2 * margin) / (geometry.cols * GridModule.UNIT)
        val top = (size.height - geometry.rows * GridModule.UNIT * scale) / 2
        drawContext.canvas.nativeCanvas.saved {
            translate(margin, top)
            scale(scale, scale)
            val room = RectF(-margin / scale, -top / scale, (size.width - margin) / scale, (size.height - top) / scale)
            piece?.draw(this, EndingFrame(ms(), isStill = false, room))
        }
    }
}

/** Beside the board. */
private val MARGIN = 6.dp
