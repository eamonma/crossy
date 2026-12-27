// The floor with no crew, for a hand to try at every count (debug builds only; app's FloorLabActivity opens it). Three
// fingers, tapped anywhere on the floor, show how long its frames take, and hide that again.

package crossy.ui.floor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.floor.V2
import crossy.ui.currentGround
import crossy.ui.crews.CrewWords
import crossy.ui.toColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** [does]: something done by itself once the floor is up, for a picture of it: take, over, table, back or play. */
@Composable
fun FloorLabScreen(startsAt: Int, isCalmAtFirst: Boolean, showsTimesAtFirst: Boolean, isSpoken: Boolean, does: String?, setDark: (Boolean) -> Unit, onDone: () -> Unit) {
    val context = LocalContext.current
    val stage = remember { FloorStage(context) }
    DisposableEffect(stage) { onDispose { stage.close() } }
    val ground = currentGround()
    var count by remember { mutableStateOf(startsAt) }
    var isCalm by remember { mutableStateOf(isCalmAtFirst) }
    var showsTimes by remember { mutableStateOf(showsTimesAtFirst) }
    var made by remember { mutableStateOf<Pair<FloorLaid, FloorFixture.Answer>?>(null) }
    var opened by remember { mutableStateOf<String?>(null) }
    var isChoosing by remember { mutableStateOf(false) }
    LaunchedEffect(count) {
        made = withContext(Dispatchers.Default) { FloorFixture.answer(count).let { FloorLaid.of(it.stones, it.tiles) to it } }
    }
    LaunchedEffect(does) {
        if (does == null) return@LaunchedEffect
        while (!stage.sight.hasDrawn) delay(100)
        delay(3500)
        val world = stage.world ?: return@LaunchedEffect
        when (does) {
            "take" -> stage.takeUp(count * 3 / 5)
            "over" -> {
                stage.takeUp(count * 3 / 5)
                delay(2500)
                stage.turnOver()
            }
            "table" -> stage.turn(count)
            "back" -> stage.turn(count * 2 / 5)
            "play" -> stage.playAll()
            // Round and round, for the frame times.
            "slide" -> while (true) {
                world.send(kotlin.random.Random.nextInt(count))
                stage.wake()
                delay(900)
            }
            "far" -> {
                world.look(170f, world.plan.slabs[count / 2].middle, V2(world.frame.size.x / 2, world.frame.size.y / 2))
                stage.wake()
            }
        }
    }
    val name = opened
    if (name != null) {
        // A stand-in, so that going in and coming back can be tried. The floor is not on the screen meanwhile.
        BackHandler { opened = null }
        Column(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            Alignment.CenterHorizontally,
        ) {
            Text(name, fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Text("Its own room opens here.")
            Button({ opened = null }) { Text("Back to the floor") }
        }
        return
    }
    Box(Modifier.fillMaxSize()) {
        FloorScreen(
            stage, made?.first, made?.second?.tiles.orEmpty(), remember { FloorWords(FloorFixture.PEOPLE, FloorFixture.YOU) }, FloorFixture.chairs, ground,
            name = "The lab's crew", onBack = onDone, onOpen = { opened = CrewWords.puzzle(it.face) }, showsTimes = showsTimes, onThree = { showsTimes = !showsTimes },
            isCalmed = isCalm, isSpoken = isSpoken || rememberIsSpoken(),
        )
        Box(Modifier.align(Alignment.TopEnd).windowInsetsPadding(WindowInsets.safeDrawing).padding(end = 8.dp)) {
            TextButton({ isChoosing = true }) { Text("$count", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor()) }
            DropdownMenu(isChoosing, { isChoosing = false }) {
                for (n in FloorFixture.COUNTS) DropdownMenuItem({ Text(if (n == 1) "1 puzzle" else "$n puzzles") }, { count = n; isChoosing = false })
                HorizontalDivider()
                DropdownMenuItem({ Text(if (ground.isDark) "Day" else "Night") }, { setDark(!ground.isDark); isChoosing = false })
                DropdownMenuItem({ Text(if (isCalm) "Full motion" else "Less motion") }, { isCalm = !isCalm; isChoosing = false })
                DropdownMenuItem({ Text(if (showsTimes) "Hide frame times" else "Show frame times") }, { showsTimes = !showsTimes; isChoosing = false })
            }
        }
    }
}
