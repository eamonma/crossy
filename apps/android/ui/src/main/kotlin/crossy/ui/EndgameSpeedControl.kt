// The speed control (design/post-game/ENDGAME-SURFACE.md section 2.6), leading the play's transport:
// the chosen speed in the transport's own type with no chip around it, quiet at 1x and in full ink at
// any other speed or while a finger holds the board. A tap steps up one, round to 0.5x after 2x; a
// long press lists the steps; TalkBack adjusts it a step at a time as a slider. Its slot is as wide as
// its widest label, so stepping moves nothing beside it.

package crossy.ui

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToInt

@Composable
internal fun SpeedControl(
    chosen: Double,
    held: Boolean,
    ground: GridGround,
    onChoose: (Double) -> Unit,
) {
    val tokens = ground.tokens
    val reading = EndgameSpeed.reading(chosen, held)
    val spoken = EndgameSpeed.spoken(chosen, held)
    val style = EndgameType.time
    val view = LocalView.current
    val currentChosen by rememberUpdatedState(chosen)
    val currentChoose by rememberUpdatedState(onChoose)
    var listOpen by remember { mutableStateOf(false) }
    // A change gives a light tick, as on iOS.
    fun choose(speed: Double) {
        if (abs(speed - currentChosen) < 1e-9) return
        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        currentChoose(speed)
    }
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val widest = remember(style, density) {
        measurer.measure(EndgameSpeed.widest(), style).size.width / density.density
    }
    val index = EndgameSpeed.STEPS.indexOfFirst { abs(it - chosen) < 1e-9 }.coerceAtLeast(0)
    Box(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .width(maxOf(48f, widest + 16f).dp)
            .semantics {
                contentDescription = spoken.label
                stateDescription = spoken.value
                progressBarRangeInfo = ProgressBarRangeInfo(index.toFloat(), 0f..(EndgameSpeed.STEPS.size - 1).toFloat(), EndgameSpeed.STEPS.size - 2)
                setProgress { value ->
                    val i = value.roundToInt().coerceIn(0, EndgameSpeed.STEPS.size - 1)
                    choose(EndgameSpeed.STEPS[i])
                    true
                }
                onClick { choose(EndgameSpeed.next(after = currentChosen)); true }
            }
            .pointerInput(Unit) {
                detectTapGestures(
                    onTap = { choose(EndgameSpeed.next(after = currentChosen)) },
                    onLongPress = { listOpen = true },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            EndgameSpeed.label(reading.speed),
            style = style,
            color = (if (reading.quiet) tokens.number else tokens.ink).toColor(),
        )
        DropdownMenu(
            expanded = listOpen,
            onDismissRequest = { listOpen = false },
            containerColor = tokens.canvas.toColor(),
        ) {
            SpeedMenuItems(chosen, ground) { choose(it); listOpen = false }
        }
    }
}

/** The steps as menu rows, fastest first, the chosen one selected: the long press's list and the TV
 *  menu's speed. */
@Composable
internal fun SpeedMenuItems(chosen: Double, ground: GridGround, onChoose: (Double) -> Unit) {
    val ink = ground.tokens.ink.toColor()
    for (step in EndgameSpeed.STEPS.reversed()) {
        val on = abs(step - chosen) < 1e-9
        DropdownMenuItem(
            text = { Text(EndgameSpeed.label(step), color = ink, style = EndgameType.time) },
            onClick = { onChoose(step) },
            leadingIcon = {
                androidx.compose.material3.RadioButton(
                    selected = on,
                    onClick = null,
                    modifier = Modifier.clearAndSetSemantics {},
                )
            },
            modifier = Modifier.semantics {
                selected = on
                role = Role.RadioButton
            },
        )
    }
}
