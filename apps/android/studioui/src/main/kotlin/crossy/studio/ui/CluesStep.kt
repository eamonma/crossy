package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskClues
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskState
import crossy.ui.copy.Copy

/** The entry in hand with its clue, and every clue under it. Over a keyboard there is only the first. */
@Composable
internal fun CluesStep(
    state: DeskState,
    said: Said?,
    paint: StudioPaint,
    isWriting: Boolean,
    onWrite: (Boolean) -> Unit,
    onNext: () -> Unit,
    onPress: (DeskPress) -> Unit,
) {
    val puzzle = state.puzzle ?: return
    val entry = state.entry
    Column(Modifier.fillMaxWidth().background(paint.canvas)) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp)) {
            if (said != null) SaidLine(said, paint) else ClueHead(entry, puzzle.entries.size, state.place?.entry, paint, onPress)
            if (entry == null || entry.letters == null) {
                val words = Copy.studioClues.entry
                Text(entry?.let { words.notFilled(it.name) } ?: words.none, Modifier.padding(vertical = 14.dp), color = paint.quiet, fontSize = 15.sp)
            } else {
                ClueField(entry.name, entry.letters.orEmpty(), state.clues?.field, paint, isWriting, onWrite, onNext, { onPress(DeskPress.leaveClue()) }) {
                    onPress(DeskPress.writeClue(it))
                }
                state.clues?.warnings?.getOrNull(state.place?.entry ?: -1)?.firstOrNull()?.let { ClueWarning(it, paint, onPress) }
            }
        }
        if (!isWriting) ClueList(puzzle, state, paint, Modifier.weight(1f), onPress)
    }
}

@Composable
private fun ClueHead(entry: DeskPuzzle.Entry?, count: Int, at: Int?, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val words = Copy.studioClues.entry
    PanelHead(entry?.name ?: Copy.studioPhone.noEntry, paint, letters = entry?.run { letters ?: pattern }, fact = at?.let { words.position(it + 1, count) }) {
        for ((name, press, icon) in listOf(
            Triple(words.previous, DeskPress.previousEntry(), Icons.AutoMirrored.Filled.KeyboardArrowLeft),
            Triple(words.next, DeskPress.nextEntry(), Icons.AutoMirrored.Filled.KeyboardArrowRight),
        )) {
            IconButton({
                onPress(DeskPress.leaveClue())
                onPress(press)
            }) { Icon(icon, name, tint = paint.ink) }
        }
    }
}

/** What is typed goes to the desk at every letter. The keyboard's Next is the next entry with no clue. */
@Composable
internal fun ClueField(
    /** The entry's name and its letters: a field for each, with nothing of the last one in it. */
    entry: String,
    letters: String,
    field: DeskClues.Field?,
    paint: StudioPaint,
    isWriting: Boolean,
    onWrite: (Boolean) -> Unit,
    onNext: () -> Unit,
    onLeave: () -> Unit,
    onText: (String) -> Unit,
) {
    val asDesk = field?.text.orEmpty()
    val words = remember(entry, letters) { FieldText(asDesk) }
    var shown by remember(words) { mutableStateOf(TextFieldValue(asDesk, TextRange(asDesk.length))) }
    LaunchedEffect(words, asDesk) {
        if (words.heard(asDesk)) shown = TextFieldValue(asDesk, TextRange((field?.caret ?: asDesk.length).coerceIn(0, asDesk.length)))
    }
    val focus = remember { FocusRequester() }
    var hasKeyboard by remember { mutableStateOf(false) }
    val manager = LocalFocusManager.current
    LaunchedEffect(isWriting, words) { if (isWriting) focus.requestFocus() else manager.clearFocus() }
    OutlinedTextField(
        shown,
        change@{ now ->
            if (words.isEnter(now.text)) return@change onNext()
            val text = FieldText.oneLine(now.text)
            shown = now.copy(text = text)
            if (text != words.text) {
                words.typed(text)
                onText(text)
            }
        },
        Modifier.fillMaxWidth().focusRequester(focus)
            .onFocusChanged {
                if (it.isFocused) {
                    hasKeyboard = true
                    onWrite(true)
                } else if (hasKeyboard) {
                    hasKeyboard = false
                    onWrite(false)
                    onLeave()
                }
            }
            .semantics { contentDescription = Copy.studioClues.field.label(letters) },
        placeholder = { Text(Copy.studioClues.field.placeholder, color = paint.quiet) },
        maxLines = 3,
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
        keyboardActions = KeyboardActions(onNext = { onNext() }),
    )
}

@Composable
private fun ClueWarning(warning: DeskClues.Warning, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(warning.text, Modifier.weight(1f), color = paint.attention, fontSize = 13.sp)
        TextButton(
            { onPress(DeskPress.ignoreClueWarning(warning.id)) }, Modifier.semantics { contentDescription = Copy.studioClues.warning.ignore },
        ) { Text(Copy.studioWords.problems.ignore, color = paint.ink) }
    }
}

@Composable
private fun ClueList(puzzle: DeskPuzzle, state: DeskState, paint: StudioPaint, modifier: Modifier, onPress: (DeskPress) -> Unit) {
    val list = rememberLazyListState()
    val at = state.place?.entry
    val downFrom = puzzle.entries.indexOfFirst { !it.dir.isAcross }.let { if (it < 0) puzzle.entries.size else it }
    // A heading stands before each of the two.
    LaunchedEffect(at) { if (at != null) list.animateScrollToItem(maxOf(0, at + (if (at >= downFrom) 2 else 1) - 1)) }
    LazyColumn(modifier.fillMaxWidth().padding(top = 6.dp), state = list) {
        for ((name, entries, from) in listOf(
            Triple(Copy.studioPhone.keys.across, puzzle.entries.take(downFrom), 0),
            Triple(Copy.studioPhone.keys.down, puzzle.entries.drop(downFrom), downFrom),
        )) {
            item(key = name) { SectionHead(name, paint) }
            itemsIndexed(entries, key = { _, entry -> entry.name }) { i, entry ->
                val clue = entry.clue?.text ?: if (entry.letters == null) Copy.studioClues.state.notFilled else Copy.studioClues.noClueYet
                val warning = state.clues?.warnings?.getOrNull(from + i)?.firstOrNull()
                PanelRow(
                    clue, paint,
                    Modifier.semantics {
                        contentDescription = "${entry.name}, ${entry.letters ?: Copy.studioClues.state.notFilled}. $clue"
                        selected = from + i == at
                    },
                    mark = "${entry.number}", note = warning?.text ?: entry.letters ?: entry.pattern, isNoteForAttention = warning != null,
                    isQuiet = entry.clue == null, isChosen = from + i == at, onClick = { onPress(DeskPress.entry(from + i)) },
                )
            }
        }
    }
}
