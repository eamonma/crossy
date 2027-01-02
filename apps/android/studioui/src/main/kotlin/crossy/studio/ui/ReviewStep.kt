package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.account.PublishView
import crossy.studio.account.PublishingState
import crossy.studio.account.Room
import crossy.studio.account.RoomState
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskReview
import crossy.studio.desk.DeskStep
import crossy.ui.copy.Copy
import kotlinx.coroutines.launch

/** Where a line is written that the puzzle needs before it is published. */
private enum class Field { TITLE, BYLINE }

private val DeskReview.Row.field: Field?
    get() = when {
        about != DeskStep.REVIEW -> null
        id.startsWith("TITLE_MISSING") -> Field.TITLE
        id.startsWith("NAME_FROM_FILE") -> Field.BYLINE
        else -> null
    }

/** What the puzzle says of itself to whoever solves it. */
internal data class PuzzleLines(
    val title: String,
    val byline: String,
    val note: String,
    /** A name on the puzzle came with a file, and the maker has not said that it is theirs. */
    val hasNameFromFile: Boolean,
)

internal class ReviewWays(
    val onPress: (DeskPress) -> Unit,
    /** To the next of its places, in the step where it is put right. */
    val onGo: (DeskReview.Row) -> Unit,
    val onClueWarnings: () -> Unit,
    val onPublish: () -> Unit,
    val onWithdraw: () -> Unit,
    val onStartRoom: () -> Unit,
    val onRoom: (Room) -> Unit,
    val onShare: (Room) -> Unit,
    val account: AccountWays,
)

/** What there is to do before the puzzle can be published, then the press that publishes, and then the rooms people solve it in. */
@Composable
internal fun ReviewStep(
    review: DeskReview?, lines: PuzzleLines, view: PublishView, publishing: PublishingState, now: Long, said: Said?, paint: StudioPaint,
    /** Over a keyboard there is only what is being written. */
    isTyping: Boolean,
    ways: ReviewWays,
) {
    val standing = standingOf(view, publishing, review, now)
    val words = Copy.studioWords.problems
    val rows = review?.list.orEmpty()
    val groups = listOf(words.errors to DeskReview.Kind.ERROR, words.toFinish to DeskReview.Kind.TO_FINISH)
        .map { (name, kind) -> name to rows.filter { it.kind == kind } }.filter { it.second.isNotEmpty() }
    val rooms = roomRows(view, publishing, standing.next, ways)
    var showsIgnored by rememberSaveable { mutableStateOf(false) }
    val list = rememberLazyListState()
    // The rooms, and what there is to do, come in over the fields: a moment after them, and as the keyboard goes. A list keeps its
    // place, and would hide them.
    LaunchedEffect(rooms.size, groups.isEmpty(), isTyping) { if (!isTyping) list.scrollToItem(0) }
    val fields = remember { mapOf(Field.TITLE to FocusRequester(), Field.BYLINE to FocusRequester()) }
    val scope = rememberCoroutineScope()
    fun goTo(row: DeskReview.Row) {
        val field = row.field ?: return ways.onGo(row)
        scope.launch {
            // It can be out of sight, and then it is not there to be given the keyboard.
            list.scrollToItem(rooms.size + groups.sumOf { it.second.size + 1 })
            withFrameNanos {}
            fields.getValue(field).requestFocus()
        }
    }
    Column(Modifier.fillMaxWidth().background(paint.canvas)) {
        if (!isTyping) Column(
            Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            Arrangement.spacedBy(2.dp),
        ) {
            if (said != null) SaidLine(said, paint) else PanelHead(standing.head, paint)
            standing.body?.let { Text(it, color = paint.quiet, fontSize = 14.sp) }
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), list) {
            if (!isTyping) {
                items(rooms, key = { it.name }) { room ->
                    PanelRow(room.name, paint, isQuiet = room.run == null, onClick = room.run) { room.icon?.let { Icon(it, contentDescription = null, tint = paint.quiet) } }
                }
                for ((name, todo) in groups) group(name, todo, paint, ::goTo)
            }
            item(key = "lines") { Lines(lines, fields, paint, ways.onPress) }
            if (isTyping) return@LazyColumn
            val (ignored, warnings) = rows.filter { it.kind == DeskReview.Kind.WARNING }.partition { it.ignored }
            val clues = review?.clues
            if (warnings.isNotEmpty() || clues != null) {
                item(key = words.warnings) { SectionHead(words.warnings, paint, warnings.size + if (clues == null) 0 else 1) }
                if (clues != null) item(key = "clues") { PanelRow(clues, paint, onClick = ways.onClueWarnings) { Goes(paint) } }
                items(warnings, key = { it.id }) { Warning(it, paint, ways) }
            }
            if (ignored.isNotEmpty()) {
                item(key = "ignored") {
                    TextButton({ showsIgnored = !showsIgnored }, Modifier.padding(horizontal = 4.dp)) { Text(words.ignored(ignored.size), color = paint.quiet) }
                }
                if (showsIgnored) items(ignored, key = { it.id }) { Warning(it, paint, ways) }
            }
            if (view is PublishView.Published || view is PublishView.Changed) item(key = "withdraw") { Withdraw(publishing.isWithdrawing, paint, ways.onWithdraw) }
        }
        if (!isTyping) Foot(standing, view, publishing, paint, ways)
    }
}

// MARK: The puzzle's own lines

@Composable
private fun Lines(lines: PuzzleLines, fields: Map<Field, FocusRequester>, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val words = Copy.studioControls.setup
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), Arrangement.spacedBy(8.dp)) {
        LineField(words.title, lines.title, paint, Modifier.focusRequester(fields.getValue(Field.TITLE)), needs = Copy.studioPhone.review.titlePrompt.takeIf { lines.title.isBlank() }) { onPress(DeskPress.title(it)) }
        LineField(words.byline, lines.byline, paint, Modifier.focusRequester(fields.getValue(Field.BYLINE)), hint = words.bylinePlaceholder) { onPress(DeskPress.byline(it)) }
        if (lines.hasNameFromFile) NameFromFile(paint) { onPress(DeskPress.ownNames()) }
        LineField(words.solversNote, lines.note, paint, lineCount = 4) { onPress(DeskPress.note(it)) }
    }
}

/** A puzzle from a file is somebody else's until the maker says otherwise. To write another byline says so too. */
@Composable
private fun NameFromFile(paint: StudioPaint, onMine: () -> Unit) {
    Column {
        Text(Copy.studioPhone.review.fromFile, color = paint.attention, fontSize = 14.sp)
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(value = false, role = Role.Switch) { onMine() },
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Text(Copy.studioControls.setup.mine, Modifier.weight(1f), color = paint.ink, fontSize = 15.sp)
            Switch(checked = false, onCheckedChange = null)
        }
    }
}

/** What is typed is the puzzle's at every letter, as everywhere in the Studio. */
@Composable
private fun LineField(
    name: String, text: String, paint: StudioPaint, modifier: Modifier = Modifier, hint: String? = null, needs: String? = null, lineCount: Int = 1,
    onText: (String) -> Unit,
) {
    val words = remember(name) { FieldText(text) }
    var shown by remember(words) { mutableStateOf(text) }
    LaunchedEffect(words, text) { if (words.heard(text)) shown = text }
    val focus = LocalFocusManager.current
    OutlinedTextField(
        shown,
        { typed ->
            val next = if (lineCount == 1) FieldText.oneLine(typed) else typed
            shown = next
            if (next != words.text) {
                words.typed(next)
                onText(next)
            }
        },
        modifier.fillMaxWidth(), label = { Text(name) }, placeholder = hint?.let { { Text(it, color = paint.quiet) } },
        supportingText = needs?.let { { Text(it, color = paint.attention) } }, singleLine = lineCount == 1, maxLines = lineCount,
        keyboardOptions = KeyboardOptions(
            if (lineCount == 1) KeyboardCapitalization.Words else KeyboardCapitalization.Sentences, imeAction = if (lineCount == 1) ImeAction.Done else ImeAction.Default,
        ),
        keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
    )
}

// MARK: What there is to do

private fun LazyListScope.group(name: String, rows: List<DeskReview.Row>, paint: StudioPaint, onGo: (DeskReview.Row) -> Unit) {
    item(key = name) { SectionHead(name, paint, rows.size) }
    items(rows, key = { it.id }) { row ->
        val leads = row.places.isNotEmpty() || row.about != DeskStep.REVIEW || row.field != null
        // What to do about a name from a file is said at the field.
        PanelRow(row.text, paint, note = row.advice.takeIf { row.field == null }, onClick = if (leads) ({ onGo(row) }) else null) { if (leads) Goes(paint) }
    }
}

@Composable
private fun Goes(paint: StudioPaint) = Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = paint.quiet)

/** It stops nothing, and can be ignored where it is read. */
@Composable
private fun Warning(row: DeskReview.Row, paint: StudioPaint, ways: ReviewWays) {
    val words = Copy.studioWords.problems
    Row(Modifier.fillMaxWidth().padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        PanelRow(row.text, paint, Modifier.weight(1f), note = row.advice, isQuiet = row.ignored, onClick = { ways.onGo(row) })
        TextButton({ ways.onPress(DeskPress.ignore(row.id, !row.ignored)) }) { Text(if (row.ignored) words.unignore else words.ignore, color = paint.attention) }
    }
}

// MARK: Publishing, and the rooms after

/** `run` is null for what is under way. */
private class RoomRow(val name: String, val icon: ImageVector? = null, val run: (() -> Unit)?)

/** What else can be done with the rooms on what was published. The filled button has what comes next. */
private fun roomRows(view: PublishView, publishing: PublishingState, next: Next?, ways: ReviewWays): List<RoomRow> {
    if (view !is PublishView.Published && view !is PublishView.Changed) return emptyList()
    val words = Copy.studioPublish.room
    return when (val room = publishing.room) {
        RoomState.Looking -> emptyList()
        RoomState.None -> if (next == Next.START_ROOM) emptyList() else listOf(RoomRow(words.start, run = ways.onStartRoom))
        RoomState.Starting -> listOf(RoomRow(words.starting, run = null))
        is RoomState.Open -> listOfNotNull(
            RoomRow(words.enter, Icons.AutoMirrored.Filled.KeyboardArrowRight) { ways.onRoom(room.room) }.takeIf { next != Next.OPEN_ROOM },
            RoomRow(Copy.studioPhone.review.shareLink, Icons.Filled.Share) { ways.onShare(room.room) },
            RoomRow(words.another, run = ways.onStartRoom),
        )
    }
}

@Composable
private fun Withdraw(isWithdrawing: Boolean, paint: StudioPaint, onWithdraw: () -> Unit) {
    val words = Copy.studioPublish.withdraw
    var asks by remember { mutableStateOf(false) }
    if (isWithdrawing) return PanelRow(words.working, paint, isQuiet = true, onClick = null)
    PanelRow(words.action, paint, isQuiet = true, onClick = { asks = true })
    if (asks) AlertDialog(
        onDismissRequest = { asks = false }, title = { Text(words.title) }, text = { Text(words.body) },
        confirmButton = {
            TextButton({
                asks = false
                onWithdraw()
            }) { Text(words.confirm, color = paint.trouble) }
        },
        dismissButton = { TextButton({ asks = false }) { Text(words.cancel) } },
    )
}

@Composable
private fun Foot(standing: Standing, view: PublishView, publishing: PublishingState, paint: StudioPaint, ways: ReviewWays) {
    val isBusy = view is PublishView.Busy
    if (standing.next == null && !isBusy) return
    PanelFoot(paint) {
        when (standing.next) {
            null -> LinearProgressIndicator(Modifier.weight(1f).padding(vertical = 18.dp), color = paint.ink, trackColor = paint.crossing)
            Next.SIGN_IN -> StudioButton(Copy.studioPhone.signIn, paint, isFilled = true, onClick = ways.account.onSignIn)
            Next.SAVE_TO_ACCOUNT -> StudioButton(Copy.studio.account.save, paint, isFilled = true, onClick = ways.account.onSaveToAccount)
            Next.RESTORE -> StudioButton(Copy.studio.gone.action, paint, isFilled = true, onClick = ways.account.onRestore)
            Next.PUBLISH -> StudioButton(Copy.studioPublish.publish.action, paint, isFilled = true, onClick = ways.onPublish)
            Next.PUBLISH_CHANGES -> StudioButton(Copy.studioPublish.published.publishChanges, paint, isFilled = true, onClick = ways.onPublish)
            Next.START_ROOM -> StudioButton(Copy.studioPublish.room.start, paint, isFilled = true, onClick = ways.onStartRoom)
            Next.OPEN_ROOM -> StudioButton(Copy.studioPublish.room.enter, paint, isFilled = true) { (publishing.room as? RoomState.Open)?.let { ways.onRoom(it.room) } }
        }
    }
}
