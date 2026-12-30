// The pieces the crews screens share: their buttons, their papers, and a page with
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
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.delay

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
