package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskWritten
import crossy.ui.copy.Copy
import kotlinx.coroutines.launch

/** The entries the puzzle is about: a field for the next one, those that are not in the grid yet, and those that are. */
@Composable
internal fun ThemeStep(
    state: DeskState,
    said: Said?,
    paint: StudioPaint,
    /** Only the field is on screen over a keyboard. */
    isTyping: Boolean,
    onPress: (DeskPress) -> Unit,
    onAdd: suspend (String) -> Boolean,
    onWritten: suspend (String) -> DeskWritten?,
) {
    state.hand?.let { return HandPanel(it, state, paint, onPress) }
    val entries = state.puzzle?.themeEntries.orEmpty()
    val (placed, waiting) = entries.partition { it.entry != null }
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxWidth().background(paint.canvas)) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp)) {
            if (said != null) SaidLine(said, paint)
            else {
                val words = Copy.studioPhone.theme
                val fact = if (entries.isEmpty()) words.noneYet else if (waiting.isEmpty()) words.inGrid(entries.size) else words.away(waiting.size)
                PanelHead(Copy.studio.panels.themeEntries.title, paint, fact = fact)
            }
            NextEntry(paint, onAdd, onWritten)
        }
        if (isTyping) return@Column
        val list = rememberLazyListState()
        // A grid that was built takes them all to another group, whose heading comes into sight with them.
        LaunchedEffect(placed.isEmpty()) { list.scrollToItem(0) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), list) {
            if (entries.isEmpty()) {
                item { Text(Copy.studioPhone.theme.noTheme, Modifier.padding(16.dp), color = paint.quiet, fontSize = 14.sp) }
            }
            val name = { entry: DeskPuzzle.ThemeEntry -> entry.entry?.let { state.puzzle?.entries?.getOrNull(it) } }
            // One heading says nothing when everything is under it.
            group(Copy.studioWords.theme.notInGrid.takeIf { placed.isNotEmpty() }, waiting, open, paint, name, onPress) { open = it }
            group(Copy.studioPhone.theme.placed, placed, open, paint, name, onPress) { open = it }
        }
        BuildFoot(state, paint) { onPress(DeskPress.command(it)) }
    }
}

@Composable
private fun NextEntry(paint: StudioPaint, onAdd: suspend (String) -> Boolean, onWritten: suspend (String) -> DeskWritten?) {
    var typed by rememberSaveable { mutableStateOf("") }
    var written by remember { mutableStateOf<DeskWritten?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(typed) { written = if (typed.isBlank()) null else onWritten(typed) }
    fun add() {
        val answer = typed
        if (answer.isNotBlank()) scope.launch { if (onAdd(answer) && typed == answer) typed = "" }
    }
    OutlinedTextField(
        typed, { typed = it.replace("\n", "") }, Modifier.fillMaxWidth().padding(top = 8.dp).semantics { contentDescription = Copy.studioWords.theme.field },
        placeholder = { Text(Copy.studioWords.theme.placeholder, color = paint.quiet) },
        trailingIcon = {
            TextButton(::add, enabled = written?.can == true, modifier = Modifier.semantics { contentDescription = Copy.studioPhone.theme.add }) {
                Text(Copy.studioWords.theme.add, color = if (written?.can == true) paint.ink else paint.quiet)
            }
        },
        supportingText = written?.let { { Text(it.says.ifEmpty { Copy.studioWords.entry.length(it.letters) }, color = paint.quiet) } },
        singleLine = true,
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { add() }),
    )
}

private fun LazyListScope.group(
    name: String?,
    entries: List<DeskPuzzle.ThemeEntry>,
    open: String?,
    paint: StudioPaint,
    placeOf: (DeskPuzzle.ThemeEntry) -> DeskPuzzle.Entry?,
    onPress: (DeskPress) -> Unit,
    onOpen: (String?) -> Unit,
) {
    if (entries.isEmpty()) return
    if (name != null) item(key = name) { SectionHead(name, paint, entries.size) }
    items(entries, key = { it.letters }) { entry ->
        val isOpen = open == entry.letters
        Column(Modifier.background(if (isOpen) paint.crossing else Color.Transparent)) {
            ThemeRow(entry, placeOf(entry), isOpen, paint) {
                onOpen(entry.letters.takeIf { !isOpen })
                entry.entry?.let { onPress(DeskPress.entry(it)) }
            }
            if (isOpen) ThemeControls(entry, paint, onPress)
        }
    }
}

@Composable
private fun ThemeRow(entry: DeskPuzzle.ThemeEntry, place: DeskPuzzle.Entry?, isOpen: Boolean, paint: StudioPaint, onClick: () -> Unit) {
    val note = when {
        entry.tooLong -> Copy.studioWords.theme.tooLong
        entry.revealer -> Copy.studioWords.theme.revealer
        else -> null
    }
    PanelRow(
        entry.written, paint, Modifier.semantics { if (place != null) contentDescription = "${entry.written}, ${Copy.studioWords.theme.inGrid(place.name)}" },
        mark = place?.tag, note = note, isNoteForAttention = entry.tooLong, onClick = onClick,
    ) {
        Text("${entry.letters.length}", color = paint.quiet, fontSize = 14.sp, modifier = Modifier.padding(horizontal = 8.dp))
        Icon(if (isOpen) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = paint.quiet)
    }
}

@Composable
private fun ThemeControls(entry: DeskPuzzle.ThemeEntry, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    // In large text the buttons go to a line of their own.
    val shown = remember { BringIntoViewRequester() }
    LaunchedEffect(Unit) { shown.bringIntoView() }
    FlowRow(
        Modifier.fillMaxWidth().bringIntoViewRequester(shown).padding(start = 16.dp, end = 8.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Switch(
            entry.revealer, { onPress(DeskPress.revealer(entry.letters, it)) },
            Modifier.semantics { contentDescription = Copy.studioWords.theme.revealer },
            colors = SwitchDefaults.colors(uncheckedTrackColor = paint.canvas, uncheckedBorderColor = paint.quiet, uncheckedThumbColor = paint.quiet),
        )
        Text(Copy.studioWords.theme.revealer, Modifier.weight(1f), color = paint.ink, fontSize = 15.sp, maxLines = 1)
        val words = Copy.studioPhone.theme
        StudioButton(
            if (entry.entry == null) Copy.studioControls.hand.placeShort else words.move, paint, isEnabled = !entry.tooLong,
            spoken = if (entry.entry == null) words.placeNamed(entry.written) else words.moveNamed(entry.written),
        ) { onPress(DeskPress.lift(entry.letters)) }
        TextButton(
            { onPress(DeskPress.removeTheme(entry.letters)) },
            Modifier.semantics { contentDescription = Copy.studioWords.theme.remove(entry.written) },
        ) { Text(Copy.studioWords.theme.removeShort, color = paint.trouble) }
    }
}

/** It keeps what is the maker's, so it asks nothing. */
@Composable
private fun BuildFoot(state: DeskState, paint: StudioPaint, onRun: (String) -> Unit) {
    if (state.puzzle?.themeEntries.orEmpty().isEmpty()) return
    val isBusy = state.autofill?.run?.status == DeskAutofill.Run.Status.WORKING
    val build = state.commands["autofill.build"]
    val accepts = state.commands["fill.acceptAll"]?.takeIf { it.reason == null }
    val isNext = !isBusy && accepts == null
    val keeps = Copy.studioWords.theme.buildReplaces.takeIf { state.puzzle!!.blocks.isNotEmpty() }
    PanelFoot(paint, says = (build?.reason ?: keeps).takeIf { isNext }) {
        when {
            isBusy -> {
                StudioButton(Copy.studioPhone.keys.stop, paint, spoken = Copy.studioControls.stopAutofill) { onRun("autofill.stop") }
                LinearProgressIndicator(Modifier.weight(1f), color = paint.ink, trackColor = paint.crossing)
            }
            accepts != null -> {
                CommandButton(accepts, paint, onRun, isFilled = true)
                CommandButton(state.commands["fill.clearAll"], paint, onRun)
            }
            else -> CommandButton(build, paint, onRun, isFilled = true)
        }
    }
}
