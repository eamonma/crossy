package crossy.studio.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskCommand
import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskState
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

/** The solving room's own letters, and a row under them for what a maker does and a solver does not. */
@Composable
internal fun FillKeys(
    state: DeskState,
    layout: StudioLayout,
    paint: StudioPaint,
    haptics: SolveHapticPlayer,
    onPress: (DeskPress) -> Unit,
    onBlack: (at: Long) -> Unit,
    onAsk: suspend (List<String>) -> List<DeskCommand>,
    isRefused: () -> Boolean,
) {
    val isBusy = state.autofill?.run?.status == DeskAutofill.Run.Status.WORKING
    val isBlack = state.place?.tool == DeskPlace.Tool.BLACK_SQUARES
    val isRebus = state.place?.rebus != null
    val repeat = remember { DeckRepeat() }
    DisposableEffect(Unit) { onDispose { repeat.cancel() } }
    val onRun = { id: String -> onPress(DeskPress.command(id)) }
    // Letters have nothing to do while autofill works or black squares are drawn.
    val isIdle = isBusy || isBlack
    fun key(key: DeckKey) {
        if (isIdle) return
        when (key) {
            is DeckKey.Letter -> onPress(DeskPress.key("${key.character}"))
            DeckKey.Backspace -> onPress(DeskPress.key("Backspace"))
            DeckKey.Rebus -> if (isRebus) onPress(DeskPress.key("Enter")) else onRun("fill.rebus")
        }
    }
    LetterRows(
        layout.letters, layout.keyHeight, layout.rowPitch, paint.ground, isRebus, repeat, onKey = ::key, onKeyTick = haptics::keyTick,
        onHeldBackspace = {
            key(DeckKey.Backspace)
            !isRefused()
        },
        onRepeatTick = haptics::repeatTick, modifier = Modifier.faint(isIdle),
    )
    fun down(run: () -> Unit): () -> Unit = {
        repeat.cancel()
        haptics.keyTick()
        run()
    }
    val (ink, quiet) = paint.ink to Modifier.faint(isIdle)
    BlackKey(layout, paint, isBlack, Modifier.faint(isBusy), down { if (!isBusy) onBlack(SystemClock.uptimeMillis()) }, onRun)
    DeckKeyCap(layout.previous, paint.ground, Copy.studioClues.entry.previous, down { if (!isIdle) onPress(DeskPress.previousEntry()) }, modifier = quiet) {
        ChevronGlyph(ink, pointsRight = false, Modifier.size(10.dp, 16.dp))
    }
    val isAcross = state.place?.direction?.isAcross != false
    val way = if (isAcross) Copy.studioPhone.keys.across else Copy.studioPhone.keys.down
    DeckKeyCap(
        layout.direction, paint.ground, "$way. ${Copy.studioControls.switchEntry}", down { if (!isIdle) onRun("select.switch") }, modifier = quiet,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            ArrowGlyph(ink, down = !isAcross, Modifier.size(15.dp))
            Spacer(Modifier.width(6.dp))
            Text(way, color = ink, fontSize = fixedSp(15f), fontWeight = FontWeight.Medium, maxLines = 1)
        }
    }
    DeckKeyCap(layout.next, paint.ground, Copy.studioClues.entry.next, down { if (!isIdle) onPress(DeskPress.nextEntry()) }, modifier = quiet) {
        ChevronGlyph(ink, pointsRight = true, Modifier.size(10.dp, 16.dp))
    }
    // Stop puts letters that are still arriving in the grid at once. The other keys work on them as they are.
    AutofillKey(state, layout, paint, isBusy || state.autofill?.run?.isArriving == true, onAsk, onPress) { down(it)() }
}

/** As Shift is: a press for one square, two for every square pressed, and then it wears what it makes. */
@Composable
private fun BlackKey(layout: StudioLayout, paint: StudioPaint, isOn: Boolean, modifier: Modifier, onDown: () -> Unit, onRun: (String) -> Unit) {
    val words = Copy.studioPhone.keys
    val keep = CustomAccessibilityAction(if (isOn) words.turnOff else words.keepOn) {
        onRun(if (isOn) "tool.select" else "tool.blackSquares")
        true
    }
    val spoken = Modifier.semantics {
        selected = isOn
        customActions = listOf(keep)
    }
    DeckKeyCap(layout.black, paint.ground, Copy.studioControls.menu.black, onDown, modifier = modifier.then(spoken)) {
        val tile = RoundedCornerShape(2.dp)
        if (isOn) Box(Modifier.matchParentSize().background(paint.ink, RoundedCornerShape(10.dp)))
        Box(Modifier.size(20.dp).background(if (isOn) paint.canvas else paint.block, tile).border(1.dp, paint.quiet, tile))
    }
}

/** A press fills the grid, and holding it offers other ways to. While autofill works the same key stops it. */
@Composable
private fun AutofillKey(
    state: DeskState,
    layout: StudioLayout,
    paint: StudioPaint,
    isBusy: Boolean,
    onAsk: suspend (List<String>) -> List<DeskCommand>,
    onPress: (DeskPress) -> Unit,
    press: (() -> Unit) -> Unit,
) {
    var isOpen by remember { mutableStateOf(false) }
    val grid = state.commands["autofill.grid"]
    val onRun = { id: String -> onPress(DeskPress.command(id)) }
    DeckKeyCap(
        layout.autofill, paint.ground, if (isBusy) Copy.studioControls.stopAutofill else grid?.title ?: Copy.studioControls.short.autofill,
        onDown = { press { onRun(if (isBusy) "autofill.stop" else "autofill.grid") } }, modifier = Modifier.faint(!isBusy && grid?.reason != null),
        onHold = ({ isOpen = true }).takeIf { !isBusy },
    ) {
        Text(
            if (isBusy) Copy.studioPhone.keys.stop else Copy.studioControls.short.autofill, color = paint.ink, fontSize = fixedSp(15f),
            fontWeight = FontWeight.SemiBold, maxLines = 1,
        )
        // As a phone's keyboard marks a key with more in it.
        if (!isBusy) Text("…", Modifier.align(Alignment.TopEnd).padding(end = 6.dp), color = paint.quiet, fontSize = fixedSp(11f), lineHeight = fixedSp(11f))
    }
    Box(Modifier.layoutFrame(layout.autofill)) {
        val puzzle = state.puzzle
        CommandMenu(isOpen, Menus.AUTOFILL, paint, onAsk, onRun, { isOpen = false }) {
            if (puzzle != null) ChoiceItems(Copy.studioWords.fill.minScore, SCORES, puzzle.minScore, paint, { "$it" }) { onPress(DeskPress.minScore(it)) }
            if (puzzle != null && puzzle.excluded.isNotEmpty()) {
                ChoiceItems(Copy.studioPhone.words.excluded, puzzle.excluded, null, paint, { Copy.studioControls.allow(it.orEmpty()) }) {
                    if (it != null) onPress(DeskPress.allowWord(it))
                }
            }
        }
    }
}
private val SCORES = listOf(50, 60, 70, 80, 90)

private fun Modifier.faint(isOn: Boolean): Modifier = if (isOn) alpha(0.35f).semantics { disabled() } else this
