// The few shapes every panel is made of: one head, one row, one button, one foot.
package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskCommand

/**
 * What a panel is about: an entry's name with its letters as one word, or the panel's own; then one thing to know of it. In
 * large text that goes to a line of its own, and where there is room for one line only, it goes.
 */
@Composable
internal fun PanelHead(
    name: String,
    paint: StudioPaint,
    modifier: Modifier = Modifier,
    letters: String? = null,
    fact: String? = null,
    isTrouble: Boolean = false,
    isOneLine: Boolean = false,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.SpaceBetween, maxLines = if (isOneLine) 1 else 2) {
            Row(Modifier.padding(end = 12.dp).alignByBaseline()) {
                Text(
                    name, Modifier.alignByBaseline().semantics { heading() }, color = paint.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold,
                    maxLines = if (letters == null) 2 else 1,
                )
                if (letters != null) {
                    Text(
                        letters, Modifier.alignByBaseline().padding(start = 10.dp), color = paint.quiet, fontSize = 15.sp,
                        fontFamily = FontFamily.Monospace, letterSpacing = 1.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (fact != null) {
                Text(
                    fact, Modifier.alignByBaseline(), color = if (isTrouble) paint.trouble else paint.quiet, fontSize = 14.sp, maxLines = 1,
                    fontWeight = if (isTrouble) FontWeight.SemiBold else null,
                )
            }
        }
        actions()
    }
}

/** The name over a group of rows, and how many there are. */
@Composable
internal fun SectionHead(name: String, paint: StudioPaint, count: Int? = null) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 4.dp).semantics(mergeDescendants = true) { heading() }) {
        Text(name, color = paint.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (count != null) Text("$count", color = paint.quiet, fontSize = 14.sp, modifier = Modifier.padding(start = 6.dp))
    }
}

/** One thing in a list: a mark before it, its words with a note under them, and a fact after. */
@Composable
internal fun PanelRow(
    words: String,
    paint: StudioPaint,
    modifier: Modifier = Modifier,
    mark: String? = null,
    note: String? = null,
    isNoteForAttention: Boolean = false,
    isQuiet: Boolean = false,
    isChosen: Boolean = false,
    /** Null: there is nothing to press. */
    onClick: (() -> Unit)?,
    end: @Composable RowScope.() -> Unit = {},
) {
    Row(
        modifier.fillMaxWidth().background(if (isChosen) paint.entry else paint.canvas)
            .then(if (onClick == null) Modifier.semantics(mergeDescendants = true) {} else Modifier.clickable(onClick = onClick))
            .heightIn(min = 52.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(Modifier.weight(1f)) {
            if (mark != null) {
                Text(mark, Modifier.alignByBaseline().widthIn(min = 36.dp).padding(end = 10.dp), color = paint.quiet, fontSize = 14.sp)
            }
            Column(Modifier.weight(1f).alignByBaseline()) {
                Text(words, color = if (isQuiet) paint.quiet else paint.ink, fontSize = 16.sp)
                if (note != null) Text(note, color = if (isNoteForAttention) paint.attention else paint.quiet, fontSize = 13.sp)
            }
        }
        end()
    }
}

/** A thing to press. The one thing to do next is filled. */
@Composable
internal fun StudioButton(
    words: String,
    paint: StudioPaint,
    modifier: Modifier = Modifier,
    isFilled: Boolean = false,
    isEnabled: Boolean = true,
    spoken: String? = null,
    onClick: () -> Unit,
) {
    val said = if (spoken == null) modifier else modifier.semantics { contentDescription = spoken }
    if (isFilled) {
        Button(onClick, said, enabled = isEnabled, contentPadding = BUTTON) { Text(words, maxLines = 1, overflow = TextOverflow.Ellipsis) }
    } else {
        FilledTonalButton(
            onClick, said, enabled = isEnabled, contentPadding = BUTTON,
            colors = ButtonDefaults.filledTonalButtonColors(containerColor = paint.button, contentColor = paint.ink),
        ) { Text(words, maxLines = 1, overflow = TextOverflow.Ellipsis) }
    }
}
private val BUTTON = PaddingValues(horizontal = 16.dp)

/** One of the desk's commands. The desk names it and says whether it can run; one that does not belong here is not drawn. */
@Composable
internal fun CommandButton(command: DeskCommand?, paint: StudioPaint, onRun: (String) -> Unit, modifier: Modifier = Modifier, isFilled: Boolean = false) {
    if (command == null) return
    StudioButton(command.short, paint, modifier, isFilled, isEnabled = command.reason == null, spoken = command.title) { onRun(command.id) }
}

/** What a panel's main button stands on: what there is to know in a line, then the buttons. */
@Composable
internal fun PanelFoot(paint: StudioPaint, says: String? = null, buttons: @Composable RowScope.() -> Unit) {
    Box(Modifier.fillMaxWidth().background(paint.canvas)) {
        HorizontalDivider(color = paint.line)
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
            if (says != null) Text(says, color = paint.quiet, fontSize = 13.sp, modifier = Modifier.padding(bottom = 6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, content = buttons)
        }
    }
}
