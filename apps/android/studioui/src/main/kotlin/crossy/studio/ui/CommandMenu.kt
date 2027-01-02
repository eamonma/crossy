package crossy.studio.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskCommand

/** The commands of each menu, by the desk's names. Those that do not belong where the maker is are not in it. */
internal object Menus {
    val AUTOFILL = listOf("fill.acceptAll", "fill.clearAll", "autofill.around", "select.squares", "fill.hardest")
    val AREA = listOf(
        "fill.acceptArea", "fill.clearAreaSuggestions", "fill.clearAreaKeep", "locks.area", "marks.circle", "marks.shade",
        "blackSquares.addArea", "blackSquares.removeArea",
    )
}

/** Commands as they stand when the menu opens. One that cannot run says why under its name. */
@Composable
internal fun CommandMenu(
    isOpen: Boolean,
    ids: List<String>,
    paint: StudioPaint,
    onAsk: suspend (List<String>) -> List<DeskCommand>,
    onRun: (String) -> Unit,
    onClose: () -> Unit,
    more: @Composable () -> Unit = {},
) {
    var commands by remember { mutableStateOf(emptyList<DeskCommand>()) }
    LaunchedEffect(isOpen) { if (isOpen) commands = onAsk(ids) }
    DropdownMenu(isOpen && commands.isNotEmpty(), onClose) {
        for (command in commands) {
            val note = command.reason ?: command.preview
            DropdownMenuItem(
                text = {
                    Column {
                        val takesOut = command.id.startsWith("fill.clear") && command.reason == null
                        Text(command.title, color = if (takesOut) paint.trouble else if (command.reason == null) paint.ink else paint.quiet, fontSize = 16.sp)
                        if (note != null) Text(note, color = paint.quiet, fontSize = 13.sp)
                    }
                },
                onClick = {
                    onClose()
                    onRun(command.id)
                },
                enabled = command.reason == null,
            )
        }
        more()
    }
}

/** One of a few, in a menu of its own or at the foot of another. */
@Composable
internal fun <T> ChoiceItems(name: String?, choices: List<T>, chosen: T, paint: StudioPaint, words: (T) -> String, onChoose: (T) -> Unit) {
    if (name != null) {
        HorizontalDivider(color = paint.line)
        DropdownMenuItem({ Text(name, color = paint.quiet, fontSize = 14.sp) }, onClick = {}, enabled = false)
    }
    for (one in choices) {
        DropdownMenuItem(
            { Text(words(one), color = paint.ink, fontSize = 16.sp) }, onClick = { onChoose(one) },
            trailingIcon = if (one == chosen) ({ Icon(Icons.Filled.Check, contentDescription = null, tint = paint.ink) }) else null,
        )
    }
}
