package crossy.studio.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.studio.StudioDocument
import crossy.studio.account.Room
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.ui.copy.Copy
import crossy.ui.layoutFrame
import crossy.ui.rememberReduceMotion
import crossy.ui.rememberSolveHapticPlayer
import crossy.studio.printOf
import crossy.studio.problemsOf
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The open puzzle: the bar, the grid, and under it what the step is worked on with. */
@Composable
internal fun PuzzleScreen(puzzle: StudioPuzzle, paint: StudioPaint, ways: AccountWays, rooms: RoomWays, onBack: () -> Unit) {
    val state by puzzle.state.collectAsStateWithLifecycle()
    val kept by puzzle.kept.collectAsStateWithLifecycle()
    val step by puzzle.step.collectAsStateWithLifecycle()
    val isWriting by puzzle.isWriting.collectAsStateWithLifecycle()
    val showsWords by puzzle.showsWords.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val haptics = rememberSolveHapticPlayer()
    // Somebody else has signed in, and the puzzle is not theirs to see.
    LaunchedEffect(kept.isSomeoneElses) { if (kept.isSomeoneElses) onBack() }

    val picture = remember(state.puzzle, state.place, state.hand, state.autofill?.survey, step) { GridPicture.of(state, step) } ?: return
    val motion = remember(puzzle) { GridMotion(puzzle::story, puzzle::placed) }
    motion.hasLessMotion = rememberReduceMotion()
    LaunchedEffect(motion) { puzzle.state.collect(motion::hear) }
    LaunchedEffect(motion) { motion.run() }
    val hands = remember(puzzle) { GridHands({ puzzle.state.value }, puzzle::press) }
    BackHandler(state.hasBegun, puzzle::endWhatIsBegun)
    val trouble = kept.account?.status?.trouble?.takeIf { lasts(it == AccountSays.Offline) || it != AccountSays.Offline }
    val said = kept.saving.said { scope.launch { puzzle.saveAgain() } } ?: state.systemSays?.said(puzzle::startAgain) ?: state.said { puzzle.press(DeskPress.way(it)) }
    BoxWithConstraints(Modifier.fillMaxSize().background(paint.canvas)) {
        val density = LocalDensity.current
        fun inDp(px: Int) = with(density) { px.toDp().value }
        val covered = WindowInsets.systemBars.union(WindowInsets.displayCutout)
        val way = LocalLayoutDirection.current
        val insets = ScreenInsets(
            inDp(covered.getLeft(density, way)), inDp(covered.getTop(density)), inDp(covered.getRight(density, way)), inDp(covered.getBottom(density)),
        )
        // A keyboard comes up over the foot of the grid and the panel, and both end at it.
        val foot = maxHeight.value - maxOf(inDp(WindowInsets.ime.getBottom(density)), insets.bottom)
        val isTyping = foot < maxHeight.value - insets.bottom
        val layout = StudioLayout.of(maxWidth.value, maxHeight.value, insets, density.fontScale)
            .run { if (isTyping) overKeyboard(StudioLayout.isLow(maxHeight.value)) else this }
            .run { if (trouble != null) withSign(density.fontScale) else this }
            .gridAtTheTop(picture.rows, picture.cols)
        if (layout.bar.height > 0) PuzzleBar(step, state, paint, puzzle::go, puzzle::run, onBack, Modifier.layoutFrame(layout.bar))
        if (trouble != null && layout.sign.height > 0) AccountSign(trouble, paint, { puzzle.sayInFull(trouble) }, Modifier.layoutFrame(layout.sign))
        val grid = @Composable { modifier: Modifier ->
            val notice by puzzle.notice.collectAsStateWithLifecycle()
            GridAndNotice(notice, paint, ways, { notice?.let { puzzle.sayInFull(it.says) } }, puzzle::putNoticeAway, modifier) {
                StudioGrid(
                    picture, paint, hands, motion, layout.grid.height.dp, Copy.studio.list.size(picture.cols, picture.rows), spoken(state),
                    gridActions(state, puzzle::press), onHold = haptics::keyTick,
                )
            }
        }
        if (step == DeskStep.FILL) {
            grid(Modifier.layoutFrame(layout.grid))
            val isListing = showsWords && !layout.wordsAreBeside
            FillCard(
                state, said, layout, paint, puzzle::commands, puzzle::press,
                onWords = ({ puzzle.showWords(true) }).takeIf { !isListing && !layout.wordsAreBeside },
            )
            LaunchedEffect(layout.wordsAreBeside) { if (layout.wordsAreBeside) puzzle.showWords(true) }
            if (isListing || layout.wordsAreBeside) {
                WordList(state, paint, puzzle::press, Modifier.layoutFrame(layout.words), onClose = ({ puzzle.showWords(false) }).takeIf { isListing })
            }
            BackHandler(isListing) { puzzle.showWords(false) }
            if (!isListing) FillKeys(
                state, layout, paint, haptics, puzzle::press, puzzle::blackKey, puzzle::commands,
                isRefused = { puzzle.state.value.says.any { it.kind == DeskSaying.Kind.REFUSAL } },
            )
            return@BoxWithConstraints
        }
        // Back puts the keyboard away and leaves the field as it was, so the field is let go of here.
        val focus = LocalFocusManager.current
        LaunchedEffect(isTyping) { if (!isTyping) focus.clearFocus() }
        val panel = @Composable {
            when (step) {
                DeskStep.THEME -> ThemeStep(
                    state, said, paint, isTyping, puzzle::press, onAdd = { puzzle.pressed(DeskPress.addTheme(it)) == null }, onWritten = puzzle::written,
                )
                DeskStep.REVIEW -> Review(puzzle, state, kept.document, said, paint, isTyping, ways, rooms)
                else -> CluesStep(state, said, paint, isWriting, puzzle::write, { scope.launch { puzzle.writeNext() } }, puzzle::press)
            }
        }
        if (layout.isBeside) {
            grid(Modifier.layoutFrame(layout.grid.copy(bottom = minOf(layout.grid.bottom, foot))))
            Box(Modifier.layoutFrame(layout.panel.copy(bottom = minOf(layout.panel.bottom, foot)))) { panel() }
        } else {
            GridOverPanel(layout, foot, isShort = isTyping || isWriting, grid = { grid(Modifier) }, panel)
        }
    }
}

/** Where the app has the rooms. */
internal class RoomWays(val onRoom: (Room) -> Unit, val onShare: (Room) -> Unit)

@Composable
private fun Review(
    puzzle: StudioPuzzle, state: DeskState, document: StudioDocument, said: Said?, paint: StudioPaint, isTyping: Boolean, ways: AccountWays, rooms: RoomWays,
) {
    val scope = rememberCoroutineScope()
    val publishing by puzzle.publishing.collectAsStateWithLifecycle()
    val (problems, print) = remember(document) { problemsOf(document) to printOf(document) }
    val view = publishing.view(problems, print)
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            value = System.currentTimeMillis()
            delay(HALF_A_MINUTE)
        }
    }
    ReviewStep(
        state.review, PuzzleLines(document.title, document.byline, document.blurb, document.hasNameFromFile), view, publishing, now, said, paint, isTyping,
        ReviewWays(
            puzzle::press, puzzle::goTo, puzzle::goToClueWarning, puzzle::publish, puzzle::withdraw,
            onStartRoom = { scope.launch { puzzle.startRoom()?.let(rooms.onRoom) } }, rooms.onRoom, rooms.onShare, ways,
        ),
    )
}
/** "2 minutes ago" is not to stand for an hour. */
private const val HALF_A_MINUTE = 30_000L

/**
 * The grid, and a panel under it to the foot of the screen. Where a keyboard covers the foot, the panel has only what is being
 * written, stands on the keyboard, and takes what it needs from the grid.
 */
@Composable
private fun GridOverPanel(layout: StudioLayout, foot: Float, isShort: Boolean, grid: @Composable () -> Unit, panel: @Composable () -> Unit) {
    Layout(contents = listOf(grid, panel), Modifier.layoutFrame(layout.grid.copy(bottom = foot))) { (grids, panels), room ->
        val (wide, under) = room.maxWidth to room.maxHeight
        val whole = layout.grid.height.dp.roundToPx()
        val rest = (under - whole).coerceAtLeast(0)
        val lower = panels.single().measure(Constraints(wide, wide, rest, if (isShort) under else rest))
        val upper = grids.single().measure(Constraints.fixed(wide, (under - lower.height).coerceIn(0, whole)))
        layout(wide, under) {
            upper.place(0, 0)
            lower.place(0, under - lower.height)
        }
    }
}

/** What can be done on the grid without a hand that sees it. */
private fun gridActions(state: DeskState, onPress: (DeskPress) -> Unit): List<CustomAccessibilityAction> {
    val cursor = state.place?.cursor ?: return emptyList()
    val isBlack = cursor in state.puzzle?.blocks.orEmpty()
    fun action(name: String, press: DeskPress) = CustomAccessibilityAction(name) {
        onPress(press)
        true
    }
    return listOf(
        action(if (isBlack) Copy.studioControls.removeBlack else Copy.studioControls.addBlack, DeskPress.draw(!isBlack, listOf(cursor))),
        action(Copy.studioControls.switchEntry, DeskPress.command("select.switch")),
    )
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
