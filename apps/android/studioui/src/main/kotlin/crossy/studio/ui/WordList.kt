package crossy.studio.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskWords
import crossy.ui.copy.Copy

/**
 * Every word that fits the entry in hand, with what each does to the entries that cross it. Over them, when the grid can't be
 * filled: why, and what could be changed. The grid and the card stay in use beside it.
 */
@Composable
internal fun WordList(state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit, modifier: Modifier, onClose: (() -> Unit)?) {
    val words = state.words?.takeIf { it.entry == state.place?.entry }
    val (bad, good) = words?.list.orEmpty().partition { it.works == DeskWords.Works.NO }
    var showsBad by rememberSaveable { mutableStateOf(false) }
    val list = rememberLazyListState()
    LaunchedEffect(words?.entry) { list.scrollToItem(0) }
    // Fixes that were asked for, or came with the end of a search, are over the words. A list keeps its place when something comes in
    // over it, and would hide them.
    LaunchedEffect(state.hasFixes) { if (state.hasFixes) list.scrollToItem(0) }
    LaunchedEffect(state.whyStuck) { if (state.whyStuck != null && list.firstVisibleItemIndex <= 1) list.scrollToItem(0) }
    Column(modifier.fillMaxSize().background(paint.canvas)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 16.dp, end = if (onClose == null) 16.dp else 4.dp), verticalAlignment = Alignment.CenterVertically) {
            val name = state.entry?.let { Copy.studioWords.fill.wordsLabel(it.name) } ?: Copy.studioPhone.noEntry
            PanelHead(name, paint, Modifier.weight(1f), fact = words?.heading, isOneLine = onClose != null)
            if (onClose != null) TextButton(onClose) { Text(Copy.studioControls.bar.done, color = paint.ink, fontWeight = FontWeight.SemiBold) }
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), list) {
            trouble(state, paint, onPress)
            items(good, key = { it.word }) { WordRow(it, words?.put == it.word, paint, onPress) }
            val none = words?.none ?: words?.why?.takeIf { good.isEmpty() }
            if (none != null) item(key = "none") { Text(none, Modifier.padding(horizontal = 16.dp, vertical = 12.dp), color = paint.quiet, fontSize = 15.sp) }
            if (bad.isEmpty()) return@LazyColumn
            item(key = "bad") {
                TextButton({ showsBad = !showsBad }, Modifier.padding(horizontal = 4.dp)) {
                    Text(if (showsBad) Copy.studioWords.fill.hideBad else Copy.studioWords.fill.showBad(bad.size), color = paint.ink)
                }
            }
            if (showsBad) items(bad, key = { it.word }) { WordRow(it, isIn = false, paint, onPress) }
        }
    }
}

/** A press puts the word in. Holding it offers to keep it out of the whole puzzle. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun WordRow(word: DeskWords.Word, isIn: Boolean, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    var isHeld by remember { mutableStateOf(false) }
    val works = word.works == DeskWords.Works.YES
    val exclude = Copy.studioWords.fill.exclude(word.word)
    val spoken = listOfNotNull(word.word, Copy.studioWords.fill.score(word.score), Copy.studioWords.fill.works.takeIf { works }, word.note)
    Box {
        Row(
            Modifier.fillMaxWidth().background(if (isIn) paint.entry else paint.canvas)
                .combinedClickable(
                    onClickLabel = Copy.studioWords.fill.use(word.word), onLongClickLabel = exclude, onLongClick = { isHeld = true },
                ) { onPress(DeskPress.word(word.word)) }
                .semantics { contentDescription = spoken.joinToString(", ") }.heightIn(min = 52.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                val ink = if (word.works == DeskWords.Works.NO) paint.quiet else paint.ink
                Text(word.word, color = ink, fontSize = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.5.sp)
                word.note?.takeIf { it.isNotEmpty() }?.let { Text(it, color = paint.quiet, fontSize = 13.sp) }
            }
            if (works) Text(Copy.studioWords.fill.works, color = paint.works, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Text("${word.score}", color = paint.quiet, fontSize = 13.sp)
        }
        DropdownMenu(isHeld, { isHeld = false }, offset = DpOffset(16.dp, 0.dp)) {
            DropdownMenuItem({ Text(exclude, color = paint.trouble, fontSize = 16.sp) }, {
                isHeld = false
                onPress(DeskPress.excludeWord(word.word))
            })
        }
    }
}

// MARK: When the grid can't be filled

/** Why it can't be filled, for as long as it can't. */
internal val DeskState.cannotFill: String? get() = says.firstOrNull { it.kind == DeskSaying.Kind.NOW && it.way == null }?.text

/** Something can be looked for, is being looked for, or was. */
internal val DeskState.hasFixes: Boolean get() = (autofill?.fixes?.status ?: DeskAutofill.Fixes.Status.IDLE) != DeskAutofill.Fixes.Status.IDLE

/** What the list says over its fixes. Autofill said why as it ended, and looked for fixes by itself. */
internal val DeskState.whyStuck: String?
    get() = cannotFill ?: if (hasFixes) says.firstOrNull { it.kind == DeskSaying.Kind.NEWS }?.text else null

private fun LazyListScope.trouble(state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val fixes = state.autofill?.fixes ?: return
    val why = state.whyStuck
    if (why == null && !state.hasFixes) return
    item(key = "trouble") {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), Arrangement.spacedBy(10.dp)) {
            if (why != null) Text(why, color = paint.ink, fontSize = 15.sp)
            if (!state.hasFixes) StudioButton(Copy.studioWords.fill.findFixes, paint, isFilled = true) { onPress(DeskPress.findFixes()) }
            fixes.says?.let { says ->
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (fixes.status == DeskAutofill.Fixes.Status.LOOKING) CircularProgressIndicator(Modifier.size(18.dp), paint.ink, strokeWidth = 2.dp)
                    Text(says, color = paint.quiet, fontSize = 14.sp)
                }
            }
        }
    }
    itemsIndexed(fixes.list) { i, fix ->
        PanelRow(fix.text, paint, note = fix.cost.ifEmpty { null }, isNoteForAttention = true, onClick = { onPress(DeskPress.fix(i)) }) {
            Text(Copy.studioPhone.useFix, Modifier.padding(start = 12.dp), color = paint.attention, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
