package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.ui.copy.Copy
import crossy.ui.layoutFrame
import crossy.ui.rememberSolveHapticPlayer
import kotlinx.coroutines.launch

/** The open puzzle: the bar, the grid, and under it what the step is worked on with. */
@Composable
internal fun PuzzleScreen(puzzle: StudioPuzzle, paint: StudioPaint, onBack: () -> Unit) {
    val state by puzzle.state.collectAsStateWithLifecycle()
    val kept by puzzle.kept.collectAsStateWithLifecycle()
    val step by puzzle.step.collectAsStateWithLifecycle()
    val isWriting by puzzle.isWriting.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val haptics = rememberSolveHapticPlayer()
    // Somebody else has signed in, and the puzzle is not theirs to see.
    LaunchedEffect(kept.isSomeoneElses) { if (kept.isSomeoneElses) onBack() }

    val picture = remember(state.puzzle, state.place, state.autofill?.survey, step) { GridPicture.of(state, step) } ?: return
    val said = kept.saving.said { scope.launch { puzzle.saveAgain() } } ?: state.said { puzzle.press(DeskPress.way(it)) }
    BoxWithConstraints(Modifier.fillMaxSize().background(paint.canvas)) {
        val density = LocalDensity.current
        fun inDp(px: Int) = with(density) { px.toDp().value }
        val bars = WindowInsets.systemBars
        val layout = StudioLayout.of(
            maxWidth.value, maxHeight.value, inDp(bars.getTop(density)), inDp(bars.getBottom(density)), density.fontScale,
        )
        PuzzleBar(step, state, paint, puzzle::go, puzzle::run, onBack, Modifier.layoutFrame(layout.bar))
        val grid = @Composable {
            StudioGrid(
                picture, paint, layout.grid.height.dp, Copy.studio.list.size(picture.cols, picture.rows), spoken(state),
                onSquare = { puzzle.press(DeskPress.square(it)) },
            )
        }
        if (step == DeskStep.FILL) {
            Box(Modifier.layoutFrame(layout.grid)) { grid() }
            FillCard(state, said, layout, paint, puzzle::press)
            FillKeys(
                state, layout, paint, haptics, puzzle::press,
                isRefused = { puzzle.state.value.says.any { it.kind == DeskSaying.Kind.REFUSAL } },
            )
        } else {
            val keyboard = inDp(WindowInsets.ime.getBottom(density))
            val foot = maxOf(keyboard, layout.room.safeArea.bottom)
            val isTyping = keyboard > layout.room.safeArea.bottom
            // Back puts the keyboard away and leaves the field as it was, so the field is let go of here.
            val focus = LocalFocusManager.current
            LaunchedEffect(isTyping) { if (!isTyping) focus.clearFocus() }
            GridOverPanel(
                layout, foot, isShort = isTyping || isWriting,
                Modifier.offset(0.dp, layout.grid.top.dp).size(maxWidth, maxHeight - layout.grid.top.dp),
                grid,
            ) {
                when (step) {
                    DeskStep.THEME -> ThemeStep(
                        state, said, paint, isTyping, puzzle::press, onAdd = { puzzle.pressed(DeskPress.addTheme(it)) == null }, onWritten = puzzle::written,
                    )
                    else -> CluesStep(state, said, paint, isWriting, puzzle::write, { scope.launch { puzzle.writeNext() } }, puzzle::press)
                }
            }
        }
    }
}

/**
 * The grid, and a panel under it to the foot of the screen. Where a keyboard covers the foot, the panel has only what is being
 * written, stands on the keyboard, and takes what it needs from the grid.
 */
@Composable
private fun GridOverPanel(
    layout: StudioLayout, foot: Float, isShort: Boolean, modifier: Modifier, grid: @Composable () -> Unit, panel: @Composable () -> Unit,
) {
    Layout(contents = listOf(grid, panel), modifier) { (grids, panels), room ->
        val under = room.maxHeight - foot.dp.roundToPx()
        val whole = layout.grid.height.dp.roundToPx()
        val wide = room.maxWidth
        val rest = (under - whole).coerceAtLeast(0)
        val lower = panels.single().measure(Constraints(wide, wide, rest, if (isShort) maxOf(under, rest) else rest))
        val upper = grids.single().measure(Constraints.fixed(wide, (under - lower.height).coerceIn(0, whole)))
        layout(wide, room.maxHeight) {
            upper.place(0, 0)
            lower.place(0, under - lower.height)
        }
    }
}

/** Where the cursor is, for a screen reader: the square, its letter and its entry. */
private fun spoken(state: DeskState): String {
    val puzzle = state.puzzle ?: return ""
    val cursor = state.place?.cursor ?: return ""
    val words = Copy.studioGrid.square
    val letter = puzzle.letters[cursor].ifEmpty { null }
    val entry = state.entry
    return listOfNotNull(
        Copy.studioPhone.square.place(cursor / puzzle.cols + 1, cursor % puzzle.cols + 1),
        entry?.let { Copy.studioPhone.square.entry(it.name, it.squares.indexOf(cursor) + 1, it.squares.size) },
        if (cursor in puzzle.blocks) words.blackSquare else letter ?: words.blank,
        words.suggested.takeIf { cursor in puzzle.suggested || cursor in puzzle.suggestedBlocks },
        words.locked.takeIf { cursor in puzzle.locked },
    ).joinToString(", ")
}
