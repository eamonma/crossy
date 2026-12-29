// The two lines of an ask that pass over the room. One says that somebody asked (design/solve/ASKING.md A14), in the
// room bar's frame as a call's line is (FLARE.md F11): whoever asked, the clue's words, a press to go there and the
// way back. The other is the caller's own, with the faces of whoever is away under it (A8): most people find out here
// that one person can be asked, so each face is a button with the whole name on it.

package crossy.ui.asks

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.FlarePaint
import crossy.ui.GridGround
import crossy.ui.RoomCalled
import crossy.ui.RosterAvatars
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.crews.CrewColors
import crossy.ui.toColor

/** The line whole. Its × is done with the clue (A26). [height] is the bar's. At the largest text the line is taller than the bar and stands over the top of the board. */
@Composable
internal fun AskLineView(
    showing: AskLine.Showing, action: AskLine.Action, backTo: String?, height: Dp, ground: GridGround, avatars: RosterAvatars,
    onPress: () -> Unit, onDismiss: () -> Unit, modifier: Modifier = Modifier,
) {
    val ink = ground.tokens.ink.toColor()
    val mark = AskMark(showing.people)
    val label = showing.clue.label
    val spoken = Copy.asking.askedClue(names = mark.names, label = label, clue = showing.clue.text)
    val dismiss = Copy.asking.dismiss.clue(label = label)
    val does = when (action) {
        is AskLine.Action.Go -> Copy.asking.goTo(label = label)
        is AskLine.Action.Back -> backTo
        AskLine.Action.None -> null
    }
    // Who and what come first and whole. The clue's own words stand under them where there is a line left.
    var titleLines by remember(showing.clue, showing.people) { mutableIntStateOf(1) }
    Box(modifier.background(ground.tokens.canvas.toColor()).heightIn(min = height).padding(vertical = 4.dp), contentAlignment = Alignment.CenterStart) {
        CappedText(1.5f) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = height - 8.dp).clip(RoundedCornerShape(14.dp)).background(FlarePaint.lineWash(ground.tokens.ink, ground).toColor())
                    .then(if (does == null) Modifier else Modifier.clickable(onClickLabel = does, role = Role.Button, onClick = onPress))
                    .semantics(mergeDescendants = true) {
                        contentDescription = spoken
                        customActions = listOf(CustomAccessibilityAction(dismiss) { onDismiss(); true })
                    },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                AskFaces(mark, 30.dp, ground, avatars, Modifier.padding(start = 8.dp, end = 10.dp))
                Column(Modifier.weight(1f).padding(vertical = 2.dp)) {
                    Text(
                        Copy.asking.asked(names = mark.names, label = label), color = ink, fontSize = 14.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold,
                        maxLines = 4, overflow = TextOverflow.Ellipsis, onTextLayout = { titleLines = it.lineCount },
                    )
                    val back = backTo?.takeIf { action is AskLine.Action.Back }
                    if (back != null) {
                        Text(back, color = ink, fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    } else if (titleLines <= 2 && showing.clue.text.isNotBlank()) {
                        Text(
                            showing.clue.text, color = FlarePaint.lineQuiet(ground).toColor(), fontSize = 13.sp, lineHeight = 16.sp,
                            maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                IconButton(onDismiss) { Icon(Icons.Filled.Close, contentDescription = dismiss, tint = CrewColors.quiet(ground)) }
            }
        }
    }
}

/** Under the words of the call: as many of whoever is away as one line holds, and the first alone however long the
 *  name. The line does not leave while a finger or the focus is on it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CalledLine(
    text: String, called: RoomCalled, ground: GridGround, avatars: RosterAvatars, onHeld: (Boolean) -> Unit, onAsk: (RosterMember) -> Unit, modifier: Modifier = Modifier,
) {
    val held by rememberUpdatedState(onHeld)
    Column(
        modifier
            .shadow(8.dp, RoundedCornerShape(20.dp), clip = false)
            .clip(RoundedCornerShape(20.dp))
            .background(ground.tokens.canvas.toColor())
            .onFocusChanged { held(it.hasFocus) }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    held(true)
                    do { val fingers = awaitPointerEvent(PointerEventPass.Final).changes } while (fingers.any { it.pressed })
                    held(false)
                }
            }
            .padding(start = 10.dp, end = 10.dp, top = 11.dp, bottom = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text, color = ground.tokens.ink.toColor(), fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
        Text(Copy.asking.menu.people, color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 17.sp)
        FlowRow(maxLines = 1, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (person in called.away.take(4)) AskChip(person, called, ground, avatars) { onAsk(person) }
        }
    }
}

@Composable
private fun AskChip(person: RosterMember, called: RoomCalled, ground: GridGround, avatars: RosterAvatars, onClick: () -> Unit) {
    val name = AskWords.name(person.displayName)
    val spoken = Copy.asking.menu.person(name = name, label = called.clue.label)
    Row(
        Modifier.heightIn(min = 48.dp).padding(vertical = 3.dp).clip(CircleShape).background(ground.tokens.ink.toColor().copy(alpha = 0.08f))
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = spoken }
            .padding(start = 6.dp, end = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AskFace(person, 30.dp, ground, avatars)
        Text(name, color = ground.tokens.ink.toColor(), fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
