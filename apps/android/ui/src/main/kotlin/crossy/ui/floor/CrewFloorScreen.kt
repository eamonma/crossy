// A crew's floor, opened from the crew's page: every puzzle they have solved, round their table, over the whole screen.
// Its places are there at once, and the colours come in as they are read. And the way there, a picture of the floor on
// the crew's page. The twin of iOS CrewFloorScreen.

package crossy.ui.floor

import android.icu.util.Calendar
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.floor.FloorPlan
import crossy.floor.V2
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewWords
import crossy.ui.crews.CrewsModel
import crossy.ui.currentGround
import crossy.ui.inplace.HeadingWords
import crossy.ui.toColor
import kotlin.math.min
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What somebody goes to a crew's floor for. */
sealed interface CrewFloorVisit {
    data object Puzzles : CrewFloorVisit

    /** This one, taken up in the crystal. */
    data class Puzzle(val gameId: String) : CrewFloorVisit
    data object Hockey : CrewFloorVisit
}

/** The crew's puzzles as they are known now, worked out away from the main thread. */
private suspend fun CrewFloorModel.laid(known: FloorPlan?): FloorLaid? {
    val stones = stones?.takeIf { it.isNotEmpty() } ?: return null
    val tiles = tiles
    return withContext(Dispatchers.Default) { FloorLaid.of(stones, tiles, known, Calendar.getInstance()) }
}

/** [stage] has the floor itself, a puzzle in the hand and all, and outlives this page while a room is over it. */
@Composable
fun CrewFloorScreen(crewId: String, crews: CrewsModel, stage: FloorStage, onSolved: (gameId: String, completedAt: String) -> Unit, onBack: () -> Unit, comesFor: CrewFloorVisit = CrewFloorVisit.Puzzles) {
    val floor = remember(crews, crewId) { crews.floor(crewId) }
    val crew = crews.crew(crewId)
    val people = crew?.people.orEmpty()
    var laid by remember(floor) { mutableStateOf<FloorLaid?>(null) }
    var showsTimes by remember { mutableStateOf(false) }
    LaunchedEffect(floor) {
        floor.look()
        floor.fill()
    }
    LaunchedEffect(floor.stones, floor.tiles) { floor.laid(laid?.plan)?.let { laid = it } }
    // The last of them was taken out of the crew, and there is no floor to be on.
    var wasThere by remember(floor) { mutableStateOf(floor.isThere) }
    LaunchedEffect(floor.isThere) {
        if (wasThere && !floor.isThere) onBack()
        wasThere = floor.isThere
    }
    Box(Modifier.fillMaxSize()) {
        FloorScreen(
            stage, laid, laid?.tiles ?: floor.tiles, remember(people, crews.you) { FloorWords(people, crews.you) }, remember(people, crews.you) { FloorChair.of(people, crews.you) },
            currentGround(), name = crew?.let { CrewWords.name(it.brief, crews.you) }.orEmpty(), onBack = onBack, onOpen = { onSolved(it.face.gameId, it.completedAt) },
            showsTimes = showsTimes, onThree = { showsTimes = !showsTimes && stage.isDebug },
            hockey = remember(crews, crewId, comesFor) { FloorHockeyWay(crews.hockey, crewId, isAsked = comesFor == CrewFloorVisit.Hockey) },
            // By its place, once its colours are there.
            takesUp = remember(laid, comesFor) { (comesFor as? CrewFloorVisit.Puzzle)?.let { laid?.placeOf(it.gameId) } },
        )
        // Why a room did not open.
        HeadingWords(crews.places, crews.places.heading(null), modifier = Modifier.align(Alignment.TopCenter).windowInsetsPadding(WindowInsets.safeDrawing).padding(top = 56.dp))
    }
}

/** The way to the floor on the crew's page: a picture of it. */
@Composable
internal fun CrewFloorWay(floor: CrewFloorModel, chairs: List<FloorChair>, onClick: () -> Unit) {
    val ground = currentGround()
    val context = LocalContext.current
    val density = LocalDensity.current.density
    BoxWithConstraints(
        Modifier.fillMaxWidth().heightIn(min = 216.dp).background(ground.tokens.canvas.toColor()).semantics(mergeDescendants = true) {}
            .clickable(role = Role.Button, onClick = onClick),
    ) {
        val size = V2(maxWidth.value, 216f)
        var picture by remember { mutableStateOf<ImageBitmap?>(null) }
        LaunchedEffect(floor.stones, floor.tiles, chairs, ground, size) {
            val laid = floor.laid(known = null) ?: return@LaunchedEffect
            FloorGlimpse.draw(context, laid, chairs, FloorLook(ground), size, min(density, 3f))?.let { picture = it.asImageBitmap() }
        }
        Crossfade(picture, animationSpec = tween(300), modifier = Modifier.matchParentSize()) { shown ->
            if (shown != null) Image(shown, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        Text(
            Copy.crews.laid.see(count = floor.stones?.size ?: 0),
            fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
            modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp).clip(CircleShape).background(ground.cardFace.toColor().copy(alpha = 0.92f))
                .padding(horizontal = 14.dp, vertical = 9.dp),
        )
    }
}
