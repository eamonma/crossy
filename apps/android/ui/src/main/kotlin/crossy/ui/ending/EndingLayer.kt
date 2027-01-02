// A room's ending over its finished room: over the board while it plays, with the one way out of it, and spoken of once.

package crossy.ui.ending

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.EndgameFrame
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.toColor

private val SKIP_HEIGHT = 48.dp
private val AIR = 12.dp

private const val SKIP_FADES_MS = 200

/** Laid over the finished room, whose board is where [frame] says. A phone's finish leaves everything round the board
 *  empty until it begins, so the board may step back into all of it. Under a finished board is its page, and one that was
 *  asked for again keeps to the board's own part of the room. */
@Composable
internal fun EndingLayer(ending: PuzzleEnding, geometry: GridGeometry, ground: GridGround, frame: EndgameFrame) {
    var isSaid by remember(ending) { mutableStateOf(false) }
    val view = LocalView.current
    LaunchedEffect(ending.play) {
        if (ending.play == null || isSaid) return@LaunchedEffect
        isSaid = true
        @Suppress("DEPRECATION")
        view.announceForAccessibility(ending.words)
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val again = ending.motion?.play?.again == true
        val height = if (again) frame.bayY else maxHeight
        // In the strip between the board and the page, or at the foot of the empty room.
        val skipTop = if (again) frame.bayY else maxHeight - AIR - SKIP_HEIGHT
        val home = GridCamera(frame.boardW.value / GridCamera.boardWidth(geometry.cols), frame.boardX.value, frame.boardY.value)
        EndingStage(
            ending, geometry, ground, home, room = Rect(0f, 0f, maxWidth.value, minOf(height, skipTop).value), Modifier.fillMaxWidth().height(height),
        )
        SkipEnding(isShown = ending.play != null, ground, skipTop, onSkip = ending::skip)
    }
}

/** The one way out of an ending while it plays, there from its first moment. */
@Composable
private fun SkipEnding(isShown: Boolean, ground: GridGround, top: Dp, onSkip: () -> Unit) {
    AnimatedVisibility(isShown, Modifier.offset(y = top).fillMaxWidth(), enter = fadeIn(tween(SKIP_FADES_MS)), exit = fadeOut(tween(SKIP_FADES_MS))) {
        Box(contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .heightIn(min = SKIP_HEIGHT)
                    .clip(CircleShape)
                    .background(ground.tokens.cell.toColor())
                    .border(1.dp, ground.tokens.gridLine.toColor(), CircleShape)
                    .clickable(role = Role.Button, onClick = onSkip)
                    .semantics { traversalIndex = -1f }
                    .padding(horizontal = 20.dp),
                contentAlignment = Alignment.Center,
            ) { Text(Copy.solve.ending.skip, color = ground.tokens.ink.toColor(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold) }
        }
    }
}
