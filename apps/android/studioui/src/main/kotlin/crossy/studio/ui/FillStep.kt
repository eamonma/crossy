package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskWords
import crossy.ui.ArrowGlyph
import crossy.ui.ChevronGlyph
import crossy.ui.DeckKey
import crossy.ui.DeckKeyCap
import crossy.ui.DeckRepeat
import crossy.ui.LetterRows
import crossy.ui.SolveHapticPlayer
import crossy.ui.copy.Copy
import crossy.ui.fixedSp
import crossy.ui.layoutFrame

// MARK: The card

/** Two lines: what is in hand, and what can be done with it. What is said takes the first. */
@Composable
internal fun FillCard(state: DeskState, said: Said?, layout: StudioLayout, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val run = state.autofill?.run
    val onRun = { id: String -> onPress(DeskPress.command(id)) }
    Column(Modifier.layoutFrame(layout.card).clip(CARD).background(paint.surface).border(1.dp, paint.line, CARD)) {
        Box(Modifier.fillMaxWidth().weight(1f).padding(horizontal = 14.dp), contentAlignment = Alignment.CenterStart) {
            when {
                run?.status == DeskAutofill.Run.Status.WORKING -> Text(state.standing?.text.orEmpty(), color = paint.ink, fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                said != null -> SaidLine(said, paint)
                else -> EntryHead(state, paint)
            }
        }
        Box(Modifier.fillMaxWidth().height(StudioLayout.ROW.dp), contentAlignment = Alignment.CenterStart) {
            when {
                run?.status == DeskAutofill.Run.Status.WORKING -> Progress(run.progress, paint)
                run?.hasLetters == true && state.commands["fill.acceptAll"]?.reason == null && state.commands["fill.acceptAll"] != null ->
                    Row(Modifier.padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CommandButton(state.commands["fill.acceptAll"], paint, onRun, isFilled = true)
                        CommandButton(state.commands["fill.clearAll"], paint, onRun)
                    }
                else -> WordsThatFit(state, paint, onPress)
            }
        }
    }
}
private val CARD = RoundedCornerShape(14.dp)

/** What autofill is doing, or what the grid is asked for. */
private val DeskState.standing: DeskSaying? get() = says.firstOrNull { it.kind == DeskSaying.Kind.NOW && it.way != null }

/** It ended, its letters are in, and the grid is as it left it. */
private val DeskAutofill.Run.hasLetters: Boolean get() = status == DeskAutofill.Run.Status.ENDED && placed && !stale

@Composable
private fun EntryHead(state: DeskState, paint: StudioPaint) {
    val entry = state.entry ?: return PanelHead(Copy.studioPhone.noEntry, paint, isOneLine = true)
    val fits = state.words?.takeIf { it.entry == state.place?.entry }?.heading
    val isStuck = state.autofill?.survey?.words?.getOrNull(state.place?.entry ?: -1) == 0
    val fact = when {
        entry.locked -> Copy.studioWords.fill.word.locked
        entry.letters != null && entry.squares.any { it in state.puzzle!!.suggested } -> Copy.studioWords.fill.word.suggested
        else -> fits ?: Copy.studioWords.entry.length(entry.squares.size)
    }
    PanelHead(entry.name, paint, letters = entry.letters ?: entry.pattern, fact = fact, isTrouble = isStuck, isOneLine = true)
}

@Composable
private fun Progress(progress: DeskAutofill.Progress, paint: StudioPaint) {
    val bar = Modifier.fillMaxWidth().padding(horizontal = 14.dp)
    if (progress.entries == 0) LinearProgressIndicator(bar, color = paint.ink, trackColor = paint.crossing)
    else LinearProgressIndicator({ progress.filled.toFloat() / progress.entries }, bar, color = paint.ink, trackColor = paint.crossing)
}

/**
 * The words that fit, where a phone's keyboard has its suggestions. The row starts with the word in the grid. A press puts a
 * word in, a press on another puts that one in its place, and a press on one that was put in from here takes it out again.
 */
@Composable
private fun WordsThatFit(state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val words = state.words?.takeIf { it.entry == state.place?.entry }
    val here = state.entry?.letters
    val good = words?.list.orEmpty().filter { it.works != DeskWords.Works.NO && it.word != here }
    if (good.isEmpty() && here == null) {
        val none = words?.none ?: words?.why ?: if (state.entry == null) Copy.studioWords.entry.none else ""
        return Text(none, Modifier.padding(horizontal = 14.dp), color = paint.quiet, fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
    val list = rememberLazyListState()
    LaunchedEffect(words?.entry) { list.scrollToItem(0) }
    LazyRow(state = list, modifier = Modifier.fillMaxSize().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (here != null) item(key = "here") {
            val takesOut = { onPress(DeskPress.word(here)) }.takeIf { words?.put == here }
            WordChip(here, paint.ink, "$here, ${Copy.studioPhone.words.inGrid}", paint.entry, takesOut)
        }
        if (good.isEmpty()) item(key = "none") {
            Text(words?.none ?: words?.why.orEmpty(), Modifier.padding(horizontal = 10.dp), color = paint.quiet, fontSize = 14.sp, maxLines = 1)
        }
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

// MARK: The keys

/** The solving room's own letters, and a row under them for what a maker does and a solver does not. */
@Composable
internal fun FillKeys(state: DeskState, layout: StudioLayout, paint: StudioPaint, haptics: SolveHapticPlayer, onPress: (DeskPress) -> Unit, isRefused: () -> Boolean) {
    val isBusy = state.autofill?.run?.status == DeskAutofill.Run.Status.WORKING
    val repeat = remember { DeckRepeat() }
    DisposableEffect(Unit) { onDispose { repeat.cancel() } }
    val onRun = { id: String -> onPress(DeskPress.command(id)) }
    fun key(key: DeckKey) {
        if (isBusy) return
        when (key) {
            is DeckKey.Letter -> onPress(DeskPress.key("${key.character}"))
            DeckKey.Backspace -> onPress(DeskPress.key("Backspace"))
            DeckKey.Rebus -> onRun("fill.rebus")
        }
    }
    LetterRows(
        layout.room, paint.ground, rebusActive = false, repeat, onKey = ::key, onKeyTick = haptics::keyTick,
        onHeldBackspace = {
            key(DeckKey.Backspace)
            !isRefused()
        },
        onRepeatTick = haptics::repeatTick, modifier = Modifier.faint(isBusy),
    )
    fun down(run: () -> Unit): () -> Unit = {
        repeat.cancel()
        haptics.keyTick()
        run()
    }
    val (ink, quiet) = paint.ink to Modifier.faint(isBusy)
    DeckKeyCap(layout.black, paint.ground, Copy.studioControls.menu.black, down { if (!isBusy) onPress(DeskPress.key(".")) }, modifier = quiet) {
        Box(Modifier.size(20.dp).background(paint.block, RoundedCornerShape(2.dp)).border(1.dp, paint.quiet, RoundedCornerShape(2.dp)))
    }
    DeckKeyCap(layout.previous, paint.ground, Copy.studioClues.entry.previous, down { onPress(DeskPress.previousEntry()) }, modifier = quiet) {
        ChevronGlyph(ink, pointsRight = false, Modifier.size(10.dp, 16.dp))
    }
    val isAcross = state.place?.direction?.isAcross != false
    val way = if (isAcross) Copy.studioPhone.keys.across else Copy.studioPhone.keys.down
    DeckKeyCap(layout.direction, paint.ground, "$way. ${Copy.studioControls.switchEntry}", down { onRun("select.switch") }, modifier = quiet) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            ArrowGlyph(ink, down = !isAcross, Modifier.size(15.dp))
            Spacer(Modifier.width(6.dp))
            Text(way, color = ink, fontSize = fixedSp(15f), fontWeight = FontWeight.Medium, maxLines = 1)
        }
    }
    DeckKeyCap(layout.next, paint.ground, Copy.studioClues.entry.next, down { onPress(DeskPress.nextEntry()) }, modifier = quiet) {
        ChevronGlyph(ink, pointsRight = true, Modifier.size(10.dp, 16.dp))
    }
    val grid = state.commands["autofill.grid"]
    val name = if (isBusy) Copy.studioControls.stopAutofill else grid?.title ?: Copy.studioControls.short.autofill
    DeckKeyCap(
        layout.autofill, paint.ground, name, down { onRun(if (isBusy) "autofill.stop" else "autofill.grid") },
        modifier = Modifier.faint(!isBusy && grid?.reason != null),
    ) {
        Text(
            if (isBusy) Copy.studioPhone.keys.stop else Copy.studioControls.short.autofill, color = ink, fontSize = fixedSp(15f),
            fontWeight = FontWeight.SemiBold, maxLines = 1,
        )
    }
}

/** Before the place of a key and not after it, so nothing may be cut to this one's own bounds. */
private fun Modifier.faint(isOn: Boolean): Modifier = if (!isOn) this else graphicsLayer {
    alpha = 0.35f
    compositingStrategy = CompositingStrategy.ModulateAlpha
}.semantics { disabled() }
