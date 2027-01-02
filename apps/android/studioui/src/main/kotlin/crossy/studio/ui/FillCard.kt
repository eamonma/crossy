package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskCommand
import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskWords
import crossy.ui.copy.Copy
import crossy.ui.layoutFrame

/** What the card is about, by what the maker is at. */
private enum class Face { WORKING, REBUS, BLACK, AREA, ENDED, ENTRY }

private fun DeskState.face(isListing: Boolean): Face {
    val run = autofill?.run
    val accepts = commands["fill.acceptAll"]?.reason == null && "fill.acceptAll" in commands
    return when {
        run?.status == DeskAutofill.Run.Status.WORKING || run?.isArriving == true -> Face.WORKING
        place?.rebus != null -> Face.REBUS
        place?.tool == DeskPlace.Tool.BLACK_SQUARES -> Face.BLACK
        place?.area != null || place?.selecting == true -> Face.AREA
        run?.hasEnded == true && (accepts || "autofill.longer" in commands || hasFixes && !isListing) -> Face.ENDED
        else -> Face.ENTRY
    }
}

/** Two lines: what is in hand, and what can be done with it. What is said takes the first, which is words. */
@Composable
internal fun FillCard(
    state: DeskState, news: Said?, layout: StudioLayout, paint: StudioPaint, onAsk: suspend (List<String>) -> List<DeskCommand>, onPress: (DeskPress) -> Unit,
    /** Null: every word is on screen already. */
    onWords: (() -> Unit)?,
) {
    val isListing = onWords == null
    val face = state.face(isListing)
    // The list says it too, over what could be done about it.
    val said = news?.takeUnless { isListing && it.text == state.whyStuck }
    val onRun = { id: String -> onPress(DeskPress.command(id)) }
    Column(Modifier.layoutFrame(layout.card).clip(CARD).background(paint.surface).border(1.dp, paint.line, CARD)) {
        Row(Modifier.fillMaxWidth().weight(1f).padding(start = 14.dp, end = if (face == Face.BLACK) 4.dp else 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) {
                when {
                    face == Face.WORKING -> Line(state.standing?.text ?: Copy.studioPhone.arriving, paint.ink)
                    said != null -> SaidLine(said, paint)
                    face == Face.REBUS -> PanelHead(Copy.studioControls.rebus, paint, letters = state.place?.rebus, isOneLine = true)
                    face == Face.BLACK -> BlackHead(state, paint)
                    face == Face.AREA -> AreaHead(state, paint)
                    else -> EntryHead(state, paint, onWords)
                }
            }
            // It keeps its place whatever is said.
            if (face == Face.BLACK) {
                TextButton({ onRun("tool.select") }, Modifier.semantics { contentDescription = Copy.studioPhone.black.done }) {
                    Text(Copy.studioControls.bar.done, color = paint.ink, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(layout.cardRow.dp), contentAlignment = Alignment.CenterStart) {
            when (face) {
                Face.WORKING -> state.autofill?.run?.let { Progress(it.progress, paint) }
                Face.REBUS -> Line(Copy.studioPhone.rebus.body, paint.quiet, Modifier.padding(horizontal = 14.dp))
                Face.BLACK -> BlackRow(state, paint, onPress)
                Face.AREA -> AreaRow(state, paint, onAsk, onRun)
                Face.ENDED -> EndedRow(state, paint, onRun, onWords)
                Face.ENTRY -> WordsThatFit(state, paint, onPress)
            }
        }
    }
}
private val CARD = RoundedCornerShape(14.dp)

@Composable
private fun Line(text: String, color: Color, modifier: Modifier = Modifier) =
    Text(text, modifier, color = color, fontSize = 14.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)

/** What autofill is doing, or what the grid is asked for. */
private val DeskState.standing: DeskSaying? get() = says.firstOrNull { it.kind == DeskSaying.Kind.NOW && it.way != null }

/** It ended, and what it found is on its way into the grid. */
internal val DeskAutofill.Run.isArriving: Boolean get() = status == DeskAutofill.Run.Status.ENDED && !placed

/** Its letters are in, if it had any, and the grid is as it left it. */
private val DeskAutofill.Run.hasEnded: Boolean get() = status == DeskAutofill.Run.Status.ENDED && placed && !stale

@Composable
private fun Progress(progress: DeskAutofill.Progress, paint: StudioPaint) {
    val bar = Modifier.fillMaxWidth().padding(horizontal = 14.dp)
    if (progress.entries == 0) LinearProgressIndicator(bar, color = paint.ink, trackColor = paint.crossing)
    else LinearProgressIndicator({ progress.filled.toFloat() / progress.entries }, bar, color = paint.ink, trackColor = paint.crossing)
}

/** How it ended is said over this, and here is everything there is to do about that. */
@Composable
private fun EndedRow(state: DeskState, paint: StudioPaint, onRun: (String) -> Unit, onWords: (() -> Unit)?) {
    val accepts = state.commands["fill.acceptAll"]?.takeIf { it.reason == null }
    val longer = state.commands["autofill.longer"]
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 12.dp, end = 12.dp, bottom = 4.dp), Arrangement.spacedBy(8.dp),
        Alignment.CenterVertically,
    ) {
        if (accepts != null) {
            CommandButton(accepts, paint, onRun, isFilled = true)
            CommandButton(state.commands["fill.clearAll"], paint, onRun)
        }
        CommandButton(longer, paint, onRun, isFilled = accepts == null)
        if (state.hasFixes && onWords != null) {
            StudioButton(Copy.studioWords.fill.fixes.title, paint, isFilled = accepts == null && longer == null, onClick = onWords)
        }
    }
}

// MARK: An entry

@Composable
private fun EntryHead(state: DeskState, paint: StudioPaint, onWords: (() -> Unit)?) {
    val entry = state.entry ?: return PanelHead(Copy.studioPhone.noEntry, paint, isOneLine = true)
    val fits = state.words?.takeIf { it.entry == state.place?.entry }?.heading
    val isStuck = state.autofill?.survey?.words?.getOrNull(state.place?.entry ?: -1) == 0
    val fact = when {
        entry.locked -> Copy.studioWords.fill.word.locked
        entry.letters != null && entry.squares.any { it in state.puzzle!!.suggested } -> Copy.studioWords.fill.word.suggested
        else -> fits ?: Copy.studioWords.entry.length(entry.squares.size)
    }
    val opens = if (onWords == null) Modifier else Modifier.clickable(onClickLabel = Copy.studioWords.fill.wordsLabel(entry.name), onClick = onWords)
    Row(opens, verticalAlignment = Alignment.CenterVertically) {
        PanelHead(entry.name, paint, Modifier.weight(1f), letters = entry.letters ?: entry.pattern, fact = fact, isTrouble = isStuck, isOneLine = true)
        if (onWords != null) Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, Modifier.size(20.dp), tint = if (isStuck) paint.trouble else paint.quiet)
    }
}

/**
 * The words that fit, where a phone's keyboard has its suggestions. The row starts with the word in the grid. A press puts a
 * word in, a press on another puts that one in its place, and a press on one that was put in from here takes it out again.
 */
@Composable
private fun WordsThatFit(state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    if (state.autofill?.words?.status == DeskAutofill.Words.Status.FAILED) {
        return Row(Modifier.padding(start = 14.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Line(Copy.studioPhone.words.failed, paint.ink, Modifier.weight(1f))
            TextButton({ onPress(DeskPress.retryWords()) }) { Text(Copy.studioWords.list.retry, color = paint.attention) }
        }
    }
    val words = state.words?.takeIf { it.entry == state.place?.entry }
    val here = state.entry?.letters
    val good = words?.list.orEmpty().filter { it.works != DeskWords.Works.NO && it.word != here }
    if (good.isEmpty() && here == null) {
        val none = words?.none ?: words?.why ?: if (state.entry == null) Copy.studioWords.entry.none else ""
        return Line(none, paint.quiet, Modifier.padding(horizontal = 14.dp))
    }
    val takesOut = here?.let { word -> ({ onPress(DeskPress.word(word)) }).takeIf { words?.put == word } }
    val first = @Composable { if (here != null) WordChip(here, paint.ink, "$here, ${Copy.studioPhone.words.inGrid}", paint.entry, takesOut) }
    if (good.isEmpty()) {
        return Row(Modifier.padding(start = 4.dp, end = 14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            first()
            Line(words?.none ?: words?.why.orEmpty(), paint.quiet)
        }
    }
    val list = rememberLazyListState()
    LaunchedEffect(words?.entry) { list.scrollToItem(0) }
    // A word that comes into the grid is first in the row, and a row that was at its start goes on showing that.
    LaunchedEffect(here) { if (list.firstVisibleItemIndex <= 1) list.scrollToItem(0) }
    LazyRow(state = list, modifier = Modifier.fillMaxSize().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (here != null) item(key = "here") { first() }
        items(good, key = { it.word }) { word ->
            val works = word.works == DeskWords.Works.YES
            val spoken = listOfNotNull(word.word, Copy.studioWords.fill.score(word.score), Copy.studioWords.fill.works.takeIf { works }, word.note)
            WordChip(word.word, if (works) paint.ink else paint.quiet, spoken.joinToString(", "), paint.surface) { onPress(DeskPress.word(word.word)) }
        }
    }
}

@Composable
private fun WordChip(word: String, ink: Color, spoken: String, ground: Color, onClick: (() -> Unit)?) {
    Box(
        Modifier.height(40.dp).clip(CHIP).background(ground).clickable(enabled = onClick != null) { onClick?.invoke() }
            .semantics { contentDescription = spoken }.padding(horizontal = 11.dp),
        contentAlignment = Alignment.Center,
    ) { Text(word, color = ink, fontSize = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.5.sp) }
}
private val CHIP = RoundedCornerShape(8.dp)

// MARK: Black squares, with their key kept on

/** What is wrong with the pattern is said for as long as it is so. */
@Composable
private fun BlackHead(state: DeskState, paint: StudioPaint) {
    val puzzle = state.puzzle ?: return
    val wrong = puzzle.pattern.firstOrNull()
    if (wrong != null) Line(wrong.text, paint.ink)
    else PanelHead(Copy.studio.stats.blackSquares, paint, fact = "${puzzle.numbers.blackSquares}", isOneLine = true)
}

@Composable
private fun BlackRow(state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val puzzle = state.puzzle ?: return
    val (entries, most) = puzzle.numbers.wordCount to puzzle.rules.maxWordCount
    Row(Modifier.fillMaxWidth().padding(start = 2.dp, end = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        SymmetryButton(puzzle.rules.symmetry, paint) { onPress(DeskPress.symmetry(it)) }
        val isOver = most != null && entries > most
        Text(
            if (most == null) Copy.studioPhone.entries(entries) else Copy.studioPhone.black.entriesOf(entries, most), Modifier.weight(1f), fontSize = 14.sp,
            lineHeight = 16.sp, maxLines = 2, color = if (isOver) paint.trouble else paint.quiet, textAlign = TextAlign.End,
        )
    }
}

/** Which squares turn black with the one that is pressed, and the others there are. */
@Composable
internal fun SymmetryButton(symmetry: String, paint: StudioPaint, onChoose: (String) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Box {
        TextButton({ isOpen = true }, Modifier.semantics { contentDescription = "${Copy.studio.create.symmetry}, ${symmetryName(symmetry)}" }) {
            Text(symmetryName(symmetry), color = paint.ink, maxLines = 1)
            Icon(Icons.Filled.ArrowDropDown, contentDescription = null, tint = paint.ink)
        }
        DropdownMenu(isOpen, { isOpen = false }) {
            ChoiceItems(name = null, SYMMETRIES, symmetry, paint, ::symmetryName) {
                isOpen = false
                onChoose(it)
            }
        }
    }
}

// MARK: An area

@Composable
private fun AreaHead(state: DeskState, paint: StudioPaint) {
    val count = state.place?.area?.size ?: 0
    if (count > 1) PanelHead(Copy.studioControls.menu.squares(count), paint, isOneLine = true) else Line(Copy.studioPhone.area.hint, paint.ink)
}

@Composable
private fun AreaRow(state: DeskState, paint: StudioPaint, onAsk: suspend (List<String>) -> List<DeskCommand>, onRun: (String) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 2.dp, bottom = 4.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        val accepts = state.commands["fill.acceptArea"]?.takeIf { it.reason == null }
        CommandButton(accepts, paint, onRun, isFilled = true)
        CommandButton(state.commands["autofill.area"], paint, onRun, isFilled = accepts == null)
        CommandButton(state.commands["fill.clearArea"], paint, onRun)
        Box(Modifier.weight(1f))
        Box {
            IconButton({ isOpen = true }) { Icon(Icons.Filled.MoreVert, Copy.studioControls.tools.more, tint = paint.ink) }
            CommandMenu(isOpen, Menus.AREA, paint, onAsk, onRun, { isOpen = false })
        }
    }
}
