// The reader's crews in the room's share sheet while its puzzle is being solved, over the link: whom they would rather
// not solve without. A row for each, like the sheet's other rows, with Undo beside the one that was pressed. What they
// say and when the server hears is CrewInviteModel's.

package crossy.ui.crews

import android.os.SystemClock
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.ShareRowItem
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.inplace.PlaceButton
import crossy.ui.readerWithin
import crossy.ui.toColor

/** The crews over the rest of the sheet, with the line that parts them. Nothing at all where there is nothing to do. */
@Composable
internal fun CrewInviteRows(model: CrewInviteModel) {
    DisposableEffect(model) {
        model.opened()
        onDispose { model.closed() }
    }
    val shown = model.shown() ?: return
    val ground = currentGround()
    Column(Modifier.fillMaxWidth().animateContentSize()) {
        shown.heading?.let { Text(it, Modifier.padding(start = 4.dp, bottom = 4.dp), fontSize = 14.sp, lineHeight = 19.sp, color = CrewColors.quiet(ground)) }
        for (row in shown.rows) key(row.crew.crewId) { InviteRow(row, model) }
        if (shown.canRemove) ShareRowItem(Copy.crews.page.removePuzzle, ground, bold = false, onClick = model::askToRemove)
        shown.note?.let {
            Text(
                it, Modifier.padding(horizontal = 4.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                fontSize = 15.sp, lineHeight = 21.sp, color = ground.tokens.ink.toColor(),
            )
        }
        HorizontalDivider(Modifier.padding(top = 6.dp, bottom = 14.dp), color = ground.tokens.gridLine.toColor())
    }
    model.question?.let { question ->
        CrewQuestionDialog(question, onDismiss = { model.question = null }, onInstead = {}, onYes = model::confirm)
    }
}

/** The row stays one thing on the screen whatever a press makes of it, so a screen reader stays on it and hears what it
 *  says next. */
@Composable
private fun InviteRow(row: CrewInviteRow, model: CrewInviteModel) {
    val isHeld = row.stands == CrewInviteRow.Stands.HELD
    val doubleTap = LocalViewConfiguration.current.doubleTapTimeoutMillis
    var pressedAt by remember { mutableLongStateOf(0) }
    // The keyboard goes from the button that was pressed to the one that takes its place.
    val button = remember { FocusRequester() }
    val undo = remember { FocusRequester() }
    var hasFocus by remember { mutableStateOf(false) }
    var isFollowed by remember { mutableStateOf(false) }
    LaunchedEffect(row.stands) {
        if (isFollowed) {
            if (isHeld) undo.requestFocus() else if (row.stands == CrewInviteRow.Stands.OFFERED) button.requestFocus()
        }
        isFollowed = false
    }
    val holds = Modifier.fillMaxWidth().holdsTime { model.hold(it) }.readerWithin(isHeld) { model.hold(it) }.onFocusChanged { hasFocus = it.hasFocus }
    val words: @Composable (Modifier) -> Unit = { modifier ->
        InviteWords(
            row, model.you,
            modifier.focusRequester(button).clip(RoundedCornerShape(12.dp)).then(
                when (row.stands) {
                    CrewInviteRow.Stands.OFFERED, CrewInviteRow.Stands.RESTS ->
                        Modifier.clickable(enabled = row.stands == CrewInviteRow.Stands.OFFERED, role = Role.Button) {
                            pressedAt = SystemClock.uptimeMillis()
                            isFollowed = hasFocus
                            model.invite(row.crew)
                        }
                    else -> Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }
                },
            ),
        )
    }
    val undoes: @Composable () -> Unit = {
        if (isHeld || row.stands == CrewInviteRow.Stands.SENDING) {
            // In the row's own words and size.
            PlaceButton(Copy.crews.said.undo, TextStyle(fontSize = 17.sp, lineHeight = 22.sp), Modifier.focusRequester(undo), enabled = isHeld) {
                // The second of two quick taps on the row is not Undo.
                if (SystemClock.uptimeMillis() - pressedAt < doubleTap) return@PlaceButton
                isFollowed = hasFocus
                model.undo()
            }
        }
    }
    if (isLargeText()) {
        Column(holds) {
            words(Modifier.fillMaxWidth())
            // Under the words, which start past the picture.
            Box(Modifier.padding(start = 46.dp, bottom = 8.dp)) { undoes() }
        }
    } else {
        Row(holds, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            words(Modifier.weight(1f))
            undoes()
        }
    }
}

@Composable
private fun InviteWords(row: CrewInviteRow, you: String, modifier: Modifier) {
    val ground = currentGround()
    val isButton = row.stands == CrewInviteRow.Stands.OFFERED || row.stands == CrewInviteRow.Stands.RESTS
    Row(
        modifier.alpha(if (row.stands == CrewInviteRow.Stands.RESTS) 0.4f else 1f).heightIn(min = 60.dp).padding(horizontal = 4.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CrewMark(CrewChair.of(row.crew.people, you, here = null), you, 44.dp)
        Column(Modifier.weight(1f)) {
            Text(
                row.says, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = if (isButton) FontWeight.SemiBold else FontWeight.Normal,
                color = ground.tokens.ink.toColor(),
            )
            row.line?.let { Text(it, Modifier.padding(top = 2.dp), fontSize = 14.sp, lineHeight = 19.sp, color = CrewColors.quiet(ground)) }
        }
    }
}
