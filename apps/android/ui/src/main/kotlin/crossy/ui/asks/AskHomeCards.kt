// Home's word of an ask (design/solve/ASKING.md A20): a note tucked under the card of a room the reader is in, and a
// card of its own for a room they are not. The person who asked comes first in both. Either has Dismiss for all that
// waits in the room (A26). Holding either mutes the room (A21) or dismisses, and both are actions by name for whoever
// does not hold.

package crossy.ui.asks

import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.TextButton
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.AskedRoom
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewMainButton
import crossy.ui.crews.CrewOtherButton
import crossy.ui.crews.CrewPaper
import crossy.ui.crews.CrewPuzzlePicture
import crossy.ui.crews.LocalCrewAvatars
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places
import crossy.ui.toColor
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun AskedCard(room: AskedRoom, asks: AskHomeModel, modifier: Modifier = Modifier) {
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    val open = { scope.launch { asks.press(room) }; Unit }
    val isBusy = room.face.gameId in asks.busy
    Column(modifier.fillMaxWidth().clip(CrewPaper).background(CrewColors.bubble(ground))) {
        Pressable(room, asks, RoundedCornerShape(0.dp), !isBusy, open) { AskedWords(room, 40.dp, isSmall = false, Modifier.padding(16.dp)) }
        HorizontalDivider(color = ground.tokens.ink.toColor().copy(alpha = 0.12f))
        FlowRow(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                Modifier.widthIn(max = if (isLargeText()) Dp.Infinity else 220.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CrewPuzzlePicture(room.face, 40.dp)
                Text(
                    room.called, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
                    maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CrewOtherButton(Copy.asking.dismiss.button, isWide = false) { asks.dismiss(room) }
                if (!room.inRoom) CrewMainButton(Copy.asking.home.join, isWide = false, enabled = !isBusy, onClick = open)
            }
        }
    }
}

/** Under the card of a room the reader is in, tucked behind its foot. */
@Composable
internal fun AskedNote(room: AskedRoom, asks: AskHomeModel, isNarrow: Boolean = false, modifier: Modifier = Modifier) {
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    val shape = RoundedCornerShape(bottomStart = 14.dp, bottomEnd = 14.dp)
    Pressable(
        room, asks, shape, room.face.gameId !in asks.busy, { scope.launch { asks.press(room) } },
        modifier.tucked(TUCK).padding(horizontal = 3.dp).clip(shape).background(ground.tokens.ink.toColor().copy(alpha = if (ground.isDark) 0.14f else 0.07f)),
    ) {
        val dismiss = @Composable { modifier: Modifier ->
            TextButton({ asks.dismiss(room) }, modifier, colors = ButtonDefaults.textButtonColors(contentColor = CrewColors.quiet(ground))) {
                Text(Copy.asking.dismiss.button, fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        // Under the words where the card is half the page, and beside them where it is all of it.
        if (isNarrow || isLargeText()) {
            Column {
                AskedWords(room, 24.dp, isSmall = true, Modifier.padding(horizontal = 12.dp).padding(top = TUCK + 9.dp))
                dismiss(Modifier.align(Alignment.End).padding(end = 2.dp))
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { AskedWords(room, 28.dp, isSmall = true, Modifier.padding(start = 12.dp).padding(top = TUCK + 9.dp, bottom = 10.dp)) }
                dismiss(Modifier.padding(top = TUCK, end = 2.dp))
            }
        }
    }
}

private val TUCK = 12.dp

/** What the note has turned into: what its press came to, and then the room it had until the page moves. [height] is the
 *  note's, the part behind the card not counted. */
@Composable
internal fun AskedNoteTurned(places: Places, gameId: String, height: Dp, isNarrow: Boolean) = PlaceTurned(
    places, Place.Note(gameId), height + TUCK, Modifier.tucked(TUCK).padding(horizontal = 3.dp), under = TUCK,
    shape = RoundedCornerShape(bottomStart = 14.dp, bottomEnd = 14.dp), isNarrow = isNarrow,
)

/** Drawn [by] further up than it stands, behind what is over it. */
private fun Modifier.tucked(by: Dp): Modifier = layout { measurable, constraints ->
    val placed = measurable.measure(constraints)
    layout(placed.width, placed.height - by.roundToPx()) { placed.place(0, -by.roundToPx()) }
}

/** Whoever asked, what they asked about, and the clue's words. */
@Composable
private fun AskedWords(room: AskedRoom, face: Dp, isSmall: Boolean, modifier: Modifier) {
    val ground = currentGround()
    val faces = @Composable { AskFaces(AskMark(room.people), face, ground, LocalCrewAvatars.current) }
    val words = @Composable { size: Modifier ->
        Column(size, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                room.line, fontSize = if (isSmall) 13.sp else 17.sp, lineHeight = if (isSmall) 17.sp else 22.sp, fontWeight = FontWeight.SemiBold,
                color = ground.tokens.ink.toColor(),
            )
            room.words?.let {
                Text(
                    it, fontSize = if (isSmall) 13.sp else 15.sp, lineHeight = if (isSmall) 17.sp else 20.sp, color = CrewColors.quiet(ground),
                    maxLines = if (isLargeText()) Int.MAX_VALUE else if (isSmall) 2 else 3, overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
    // The largest text needs the whole of a narrow card.
    if (isLargeText()) {
        Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            faces()
            words(Modifier)
        }
    } else {
        Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(if (isSmall) 8.dp else 12.dp)) {
            faces()
            words(Modifier.weight(1f))
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Pressable(
    room: AskedRoom, asks: AskHomeModel, shape: Shape, enabled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    var menu by remember { mutableStateOf(false) }
    val title = if (room.muted) Copy.asking.mute.unmute else Copy.asking.mute.mute
    fun turn() {
        menu = false
        scope.launch { asks.mute(!room.muted, room.face.gameId) }
    }
    fun dismiss() {
        menu = false
        asks.dismiss(room)
    }
    Box {
        Box(
            modifier.clip(shape)
                .combinedClickable(
                    enabled = enabled, role = Role.Button,
                    onLongClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        menu = true
                    },
                    onClick = onClick,
                )
                .semantics(mergeDescendants = true) {
                    customActions = listOf(CustomAccessibilityAction(title) { turn(); true }, CustomAccessibilityAction(Copy.asking.dismiss.button) { dismiss(); true })
                },
        ) { content() }
        DropdownMenu(
            menu, onDismissRequest = { menu = false }, shape = RoundedCornerShape(16.dp), containerColor = CrewColors.tableLit(currentGround()),
        ) {
            DropdownMenuItem({ Text(Copy.asking.dismiss.button) }, onClick = ::dismiss)
            DropdownMenuItem({ Text(title) }, onClick = ::turn)
        }
    }
}
