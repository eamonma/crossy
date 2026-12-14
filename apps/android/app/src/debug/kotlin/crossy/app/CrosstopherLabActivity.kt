// Crosstopher's bench, debug builds only: Welcome and the finish wake held at one moment, or run live,
// for review and screenshots without a backend (the iOS `-crosstopherLab` twin). Not a product
// surface: the release build never carries it.
//
//   adb shell am start -n dev.crossy.android/crossy.app.CrosstopherLabActivity --es lab welcome [--es moment asleep|waking|watching]
//   adb shell am start -n dev.crossy.android/crossy.app.CrosstopherLabActivity --es lab wake [--es phase waking|look|live]

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import crossy.design.crosstopher.FinishWake
import crossy.design.crosstopher.FinishWakeBeats
import crossy.design.crosstopher.FinishWakeChooser
import crossy.design.crosstopher.WelcomeWake
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clues
import crossy.ui.CrossyGrid
import crossy.ui.CrossyTheme
import crossy.ui.FinishWakeLayer
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.SignInScreen
import crossy.ui.copy.CopyRuntime
import crossy.ui.reactionNow
import kotlinx.coroutines.delay

class CrosstopherLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val lab = intent.getStringExtra("lab") ?: "welcome"
        val moment = intent.getStringExtra("moment")?.let { m -> WelcomeWake.Moment.entries.firstOrNull { it.name.equals(m, ignoreCase = true) } }
        val phase = intent.getStringExtra("phase") ?: "waking"
        setContent {
            val ground = if (isSystemInDarkTheme()) GridGround.OBSERVATORY else GridGround.STUDIO
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
                ) {
                    when (lab) {
                        "wake" -> WakeBench(ground, phase)
                        else -> SignInScreen(busyProvider = null, error = null, onProvider = {}, heldMoment = moment)
                    }
                }
            }
        }
    }
}

/** A 5 by 5 board, solved, its last square beside the block at the end of the first row. */
private val BENCH = ClientPuzzle(
    rows = 5,
    cols = 5,
    blocks = listOf(4, 20),
    circles = emptyList(),
    clues = Clues(across = emptyList(), down = emptyList()),
)
private const val LETTERS = "CROSSOVERTAPESNIDEBTPANE"

@Composable
private fun WakeBench(ground: GridGround, phase: String) {
    val geometry = remember { GridGeometry.from(BENCH) }
    val values = remember {
        var k = 0
        (0 until 25).filter { it !in BENCH.blocks }.associateWith { LETTERS[k++ % LETTERS.length].toString() }
    }
    val wake: FinishWake = remember {
        FinishWakeChooser.wake(bloom = true, finalCell = 3, reduce = false, cols = 5, blocks = BENCH.blocks.toSet())!!
    }
    val heldAt = when (phase) {
        "enter" -> 0.2
        "look" -> 1.5
        "close" -> 2.9
        "live" -> null
        else -> 0.5
    }
    var startedAt by remember { mutableStateOf(reactionNow()) }
    // Live: the wake again every four seconds.
    LaunchedEffect(heldAt) {
        if (heldAt != null) return@LaunchedEffect
        while (true) {
            delay(((FinishWakeBeats.DURATION + 0.65) * 1000).toLong())
            startedAt = reactionNow()
        }
    }
    Box(
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top)).padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        val board = Modifier.fillMaxWidth().aspectRatio(1f)
        CrossyGrid(
            geometry = geometry,
            values = values,
            selection = null,
            activeWord = emptySet(),
            presence = emptyMap(),
            ground = ground,
            cursorTint = ground.tokens.ink,
            modifier = board,
        )
        FinishWakeLayer(wake = wake, startedAt = startedAt, geometry = geometry, ground = ground, heldAt = heldAt, modifier = board)
    }
}
