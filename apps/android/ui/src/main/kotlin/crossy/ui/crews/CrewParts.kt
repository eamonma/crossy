// The pieces the crews screens share: their buttons, their papers, a line said once, and a page with
// nothing to show.

package crossy.ui.crews

import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.getValue
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How many invitations wait outside the room, for the room's back button. */
val LocalCrewsWaiting = compositionLocalOf { 0 }

internal val CrewPaper = RoundedCornerShape(20.dp)

/** A capsule on one line, and no rounder on two. */
private val CrewCapsule = RoundedCornerShape(28.dp)

/** The one filled button on a screen, in ink. [spoken] is what a screen reader says where the words on it
 *  are shorter than what it does. */
@Composable
internal fun CrewMainButton(
    title: String,
    modifier: Modifier = Modifier,
    isWide: Boolean = true,
    enabled: Boolean = true,
    spoken: String? = null,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = CrewCapsule,
        modifier = modifier
            .then(if (isWide) Modifier.fillMaxWidth().heightIn(min = 52.dp) else Modifier)
            .then(if (spoken != null) Modifier.semantics { contentDescription = spoken } else Modifier),
    ) {
        Text(title, fontSize = if (isWide) 16.sp else 14.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    }
}

/** The other button. Under a wide one it is words alone; beside a small one it is a quiet pill. */
@Composable
internal fun CrewOtherButton(
    title: String,
    modifier: Modifier = Modifier,
    isWide: Boolean = true,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val ink = currentGround().tokens.ink.toColor()
    if (isWide) {
        TextButton(onClick, modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = enabled, colors = ButtonDefaults.textButtonColors(contentColor = ink)) {
            Text(title, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    } else {
        FilledTonalButton(
            onClick, modifier, enabled = enabled, shape = CrewCapsule,
            colors = ButtonDefaults.filledTonalButtonColors(containerColor = ink.copy(alpha = 0.08f), contentColor = ink),
        ) {
            Text(title, fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    }
}

/** Two small buttons one under the other: at the largest text they fill the touch target that otherwise
 *  keeps them apart. */
@Composable
internal fun crewButtonGap(): Arrangement.Vertical = Arrangement.spacedBy(if (isLargeText()) 8.dp else 0.dp)

@Composable
internal fun CrewCloseButton(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    IconButton(onClick, modifier) {
        Icon(Icons.Filled.Close, contentDescription = label, tint = CrewColors.quiet(currentGround()))
    }
}

/** What the crews say at the foot of a page: a line for each crew just left, and under them the one line said
 *  after a press whose own control has gone, with Undo where there is one. */
@Composable
fun CrewSaidBars(crews: CrewsModel) {
    val scope = rememberCoroutineScope()
    Column {
        CrewLeftBars(crews)
        crews.message?.let { message ->
            SaidBar(message.text, Copy.crews.said.undo, if (message.hasUndo) ({ scope.launch { crews.undo(message) } }) else null)
        }
    }
}

/** A line for each crew just left, with the time to undo it. A finger or the keyboard on the line stops the
 *  time, and a line swiped away leaves nothing to undo. */
@Composable
fun CrewLeftBars(crews: CrewsModel) {
    for (left in crews.left) key(left.crewId) {
        UndoBar(
            Copy.crews.said.left(crew = left.called), Copy.crews.said.undo, onHeld = { crews.hold(left.crewId, it) }, onAway = { crews.putAway(left.crewId) },
        ) { crews.stay(left.crewId) }
    }
}

/** One line on a bar with the way to undo what it says. A finger or the focus on it stops its time ([onHeld]), and one
 *  swiped away leaves nothing to undo. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun UndoBar(text: String, undo: String, onHeld: (Boolean) -> Unit, onAway: () -> Unit, modifier: Modifier = Modifier, onUndo: () -> Unit) {
    val away by rememberUpdatedState(onAway)
    val swipe = rememberSwipeToDismissBoxState(confirmValueChange = { to -> (to != SwipeToDismissBoxValue.Settled).also { if (it) away() } })
    SwipeToDismissBox(swipe, backgroundContent = {}, modifier = modifier.holdsTime(onHeld)) { SaidBar(text, undo, onAct = onUndo) }
}

/** A finger or the focus here stops a time that runs out ([onHeld]), until it goes. */
@Composable
internal fun Modifier.holdsTime(onHeld: (Boolean) -> Unit): Modifier {
    val held by rememberUpdatedState(onHeld)
    DisposableEffect(Unit) { onDispose { held(false) } }
    return onFocusChanged { held(it.hasFocus) }.pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            held(true)
            do { val fingers = awaitPointerEvent(PointerEventPass.Final).changes } while (fingers.any { it.pressed })
            held(false)
        }
    }
}

/** One line on a bar, which a screen reader hears, and beside it the one thing to press when there is one. */
@Composable
internal fun SaidBar(text: String, act: String, onAct: (() -> Unit)?, modifier: Modifier = Modifier) {
    val tokens = currentGround().tokens
    Snackbar(
        modifier = modifier.padding(horizontal = 12.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
        containerColor = tokens.ink.toColor(),
        contentColor = tokens.canvas.toColor(),
        action = if (onAct == null) null else {
            {
                TextButton(onAct, colors = ButtonDefaults.textButtonColors(contentColor = tokens.canvas.toColor())) {
                    Text(act, fontWeight = FontWeight.SemiBold)
                }
            }
        },
    ) { Text(text) }
}

/** A page with nothing to show: what happened, and the one way on. */
@Composable
internal fun CrewNothingHere(title: String, line: String?, button: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val ground = currentGround()
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            title, fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, color = ground.tokens.ink.toColor(),
            textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() },
        )
        if (line != null) Text(line, fontSize = 15.sp, lineHeight = 21.sp, color = CrewColors.quiet(ground), textAlign = TextAlign.Center)
        CrewMainButton(button, Modifier.padding(top = 8.dp), isWide = false, onClick = onClick)
    }
}

/** A card standing on the page. */
@Composable
internal fun Modifier.crewCard(): Modifier = clip(CrewPaper).background(currentGround().cardFace.toColor())

/** The time now, once a minute, for a line that says how long ago. */
@Composable
internal fun minuteClock(): State<Long> = produceState(System.currentTimeMillis()) {
    while (true) {
        delay(60_000)
        value = System.currentTimeMillis()
    }
}
