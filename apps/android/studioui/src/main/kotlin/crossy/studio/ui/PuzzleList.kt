package crossy.studio.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.studio.account.NoAnswer
import crossy.studio.account.PuzzleSummary
import crossy.studio.account.ShownPuzzle
import crossy.studio.account.Waits
import crossy.ui.Silhouette
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The Studio's first page: the puzzles a maker has on this phone and in their account. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PuzzleList(home: StudioHome, paint: StudioPaint, onPuzzle: (String) -> Unit, onDeleted: () -> Unit, onSignIn: () -> Unit, onBack: () -> Unit) {
    val listing by home.listing.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val snacks = remember { SnackbarHostState() }
    var isCreating by rememberSaveable { mutableStateOf(false) }
    var isRefreshing by remember { mutableStateOf(false) }
    fun say(trouble: ListTrouble?) {
        if (trouble != null) scope.launch { snacks.showSnackbar(trouble.words) }
    }
    var asksAbout by remember { mutableStateOf<ShownPuzzle?>(null) }
    fun delete(puzzle: ShownPuzzle) {
        scope.launch {
            val trouble = home.remove(puzzle.id)
            if (trouble != null) return@launch say(trouble)
            val answer = snacks.showSnackbar(Copy.studio.list.deleted(puzzle.title), Copy.studio.actions.undo, duration = SnackbarDuration.Long)
            if (answer == SnackbarResult.ActionPerformed) say(home.restore(puzzle.id))
        }
    }

    val list = rememberLazyListState()
    var barHeight by remember { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text(Copy.studio.title, fontWeight = FontWeight.Bold) },
                navigationIcon = { IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, Copy.settings.back) } },
                colors = TopAppBarDefaults.largeTopAppBarColors(containerColor = paint.canvas, scrolledContainerColor = paint.canvas),
                scrollBehavior = scroll,
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                { isCreating = true }, containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
            ) {
                Icon(Icons.Filled.Add, contentDescription = null)
                Text(Copy.studio.list.new, Modifier.padding(start = 12.dp))
            }
        },
        snackbarHost = { Snacks(snacks, paint, Modifier.onSizeChanged { with(density) { barHeight = it.height.toDp() } }) },
        containerColor = paint.canvas,
    ) { inside ->
        PullToRefreshBox(
            isRefreshing,
            {
                isRefreshing = true
                scope.launch {
                    say(home.refresh())
                    isRefreshing = false
                }
            },
            Modifier.fillMaxSize().padding(top = inside.calculateTopPadding()),
        ) {
            LazyColumn(Modifier.fillMaxSize(), list, contentPadding = PaddingValues(bottom = inside.calculateBottomPadding() + UNDER_BUTTON)) {
                if (listing.unanswered == NoAnswer.NotSignedIn) item(key = "signIn") { SignInAgain(paint, onSignIn) }
                items(listing.kept, key = { it.id }) { puzzle ->
                    PuzzleRow(
                        puzzle, paint, { onPuzzle(puzzle.id) }, { if (puzzle.isPublished) asksAbout = puzzle else delete(puzzle) },
                        { scope.launch { say(home.saveToAccount(puzzle.id)) } },
                    )
                }
                if (listing.deleted.isNotEmpty()) item(key = "deleted") {
                    PanelRow(Copy.studio.trash.title, paint, onClick = onDeleted) {
                        Text("${listing.deleted.size}", color = paint.quiet, fontSize = 15.sp)
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, Modifier.padding(start = 6.dp), tint = paint.quiet)
                    }
                }
                listing.foot?.let { words -> item(key = "foot") { Text(words, Modifier.padding(16.dp), color = paint.quiet, fontSize = 14.sp) } }
            }
            if (listing.isRead && listing.kept.isEmpty()) NoPuzzles(list, paint, foot = inside.calculateBottomPadding() + UNDER_BUTTON, barHeight)
        }
    }
    asksAbout?.let { puzzle ->
        DeletePublished(puzzle, paint, onDismiss = { asksAbout = null }, onDelete = { delete(puzzle) }) {
            scope.launch { if (home.withdraw(puzzle.id) == null) delete(puzzle) else snacks.showSnackbar(Copy.studioPublish.delete.failed) }
        }
    }
    if (isCreating) NewPuzzleSheet(home, paint, { isCreating = false }) {
        isCreating = false
        onPuzzle(it)
    }
}

/**
 * What to do stands at the button that does it, and makes way at once for the bar that says a puzzle was deleted. A low screen in
 * large text has no room between that bar and the list, and then these words wait until the bar is gone.
 */
@Composable
private fun NoPuzzles(list: LazyListState, paint: StudioPaint, foot: Dp, barHeight: Dp) {
    val raised by animateDpAsState(barHeight, if (barHeight > BAR_GAP) snap() else spring())
    Layout({
        Column(horizontalAlignment = Alignment.End) {
            Text(Copy.studioPhone.list.empty, color = paint.quiet, fontSize = 15.sp)
            Text(Copy.studio.start.word, color = paint.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End)
        }
    }, Modifier.fillMaxSize()) { content, room ->
        val side = 20.dp.roundToPx()
        val words = content.single().measure(room.copy(minWidth = 0, maxWidth = room.maxWidth - side * 2, minHeight = 0))
        layout(room.maxWidth, room.maxHeight) {
            val top = room.maxHeight - (foot + raised).roundToPx() - words.height
            val listEnd = list.layoutInfo.visibleItemsInfo.lastOrNull()?.run { offset + size } ?: 0
            if (top >= listEnd) words.placeRelative(room.maxWidth - side - words.width, top)
        }
    }
}

/** To delete a puzzle takes nothing from the people who solve it, and the maker may want that too. */
@Composable
private fun DeletePublished(puzzle: ShownPuzzle, paint: StudioPaint, onDismiss: () -> Unit, onDelete: () -> Unit, onWithdrawAndDelete: () -> Unit) {
    val words = Copy.studioPublish.delete
    @Composable
    fun button(name: String, color: Color, run: () -> Unit) = TextButton({
        onDismiss()
        run()
    }) { Text(name, color = color) }
    AlertDialog(
        onDismiss, title = { Text(words.title(puzzle.title)) }, text = { Text(words.body) },
        // One under the other: the longest of them has a line to itself on a phone.
        confirmButton = {
            Column(horizontalAlignment = Alignment.End) {
                button(words.confirm, paint.trouble, onDelete)
                button(Copy.studioPhone.withdrawAndDelete, paint.trouble, onWithdrawAndDelete)
                button(words.cancel, paint.ink) {}
            }
        },
    )
}

/** What is so of every puzzle in the list. */
private val StudioListing.foot: String?
    get() = when {
        !isRead -> null
        !isKeeping -> Copy.studio.list.kept.takeIf { kept.isNotEmpty() }
        unanswered is NoAnswer.Offline -> Copy.studioPhone.list.offline
        else -> null
    }

@Composable
private fun SignInAgain(paint: StudioPaint, onSignIn: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp), Arrangement.spacedBy(10.dp)) {
        Text(Copy.studio.account.signIn, color = paint.ink, fontSize = 15.sp)
        StudioButton(Copy.studioPhone.signIn, paint, isFilled = true, onClick = onSignIn)
    }
}

/** The last row can be scrolled clear of the button that stands over the list. */
private val UNDER_BUTTON = 96.dp

internal val ListTrouble.words: String
    get() = when (this) {
        ListTrouble.UNREACHABLE -> Copy.studio.list.unreachable
        ListTrouble.FULL -> Copy.studio.list.full
        ListTrouble.FAILED -> Copy.studio.list.failed
    }

internal val ShownPuzzle.title: String get() = summary.title.ifEmpty { Copy.studio.list.untitled }

@Composable
private fun PuzzleRow(puzzle: ShownPuzzle, paint: StudioPaint, onOpen: () -> Unit, onDelete: () -> Unit, onSave: () -> Unit) {
    var hasMenu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onOpen).padding(start = 16.dp, top = 10.dp, bottom = 10.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PuzzleFace(puzzle, paint, Modifier.weight(1f), puzzle.note(isSlow = lasts(puzzle.waits == Waits.SENDING)))
        Box {
            IconButton({ hasMenu = true }) { Icon(Icons.Filled.MoreVert, Copy.studio.list.options(puzzle.title), tint = paint.quiet) }
            DropdownMenu(hasMenu, { hasMenu = false }) {
                fun choose(what: () -> Unit) {
                    hasMenu = false
                    what()
                }
                if (puzzle.canSaveToAccount) DropdownMenuItem({ Text(Copy.studio.account.save) }, { choose(onSave) })
                DropdownMenuItem({ Text(Copy.studio.list.delete, color = paint.trouble) }, { choose(onDelete) })
            }
        }
    }
}

internal class PuzzleNote(val words: String, val isTrouble: Boolean = false)

/** One thing to know of a puzzle, and nothing when all is well. What keeps it from its account comes first. */
internal fun ShownPuzzle.note(isSlow: Boolean): PuzzleNote? {
    val words = Copy.studio.list
    val waiting = when (waits) {
        null -> null
        Waits.SENDING -> if (isSlow) PuzzleNote(Copy.studioPhone.list.waits.sending) else null
        Waits.OFFLINE, Waits.SIGN_IN -> PuzzleNote(Copy.studioPhone.list.waits.changes)
        Waits.TOO_LARGE -> PuzzleNote(Copy.studio.list.refused.tooLarge, isTrouble = true)
        Waits.TOO_MANY -> PuzzleNote(Copy.studio.list.refused.tooMany, isTrouble = true)
        Waits.REFUSED -> PuzzleNote(Copy.studio.list.refused.other, isTrouble = true)
        Waits.TOO_NEW -> PuzzleNote(Copy.studioPhone.list.waits.newer, isTrouble = true)
        Waits.DELETED -> PuzzleNote(Copy.studioPhone.list.waits.deleted, isTrouble = true)
    }
    return when {
        waiting != null -> waiting
        isGoneFromAccount -> PuzzleNote(words.goneFromAccount)
        canSaveToAccount -> PuzzleNote(words.onlyHere)
        isPublished -> PuzzleNote(words.published)
        else -> null
    }
}

/** It has been so for a second. What is over sooner is not worth a word. */
@Composable
internal fun lasts(isOn: Boolean): Boolean {
    var isLong by remember { mutableStateOf(false) }
    LaunchedEffect(isOn) {
        isLong = false
        if (!isOn) return@LaunchedEffect
        delay(A_SECOND)
        isLong = true
    }
    return isLong
}
private const val A_SECOND = 1_000L

/** A puzzle by its black squares, its title, its size, and one thing to know of it. */
@Composable
internal fun PuzzleFace(puzzle: ShownPuzzle, paint: StudioPaint, modifier: Modifier, note: PuzzleNote?) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Silhouette(puzzle.summary.mask(), puzzle.summary.rows, puzzle.summary.cols, paint.ground, Modifier.size(56.dp).clearAndSetSemantics {})
        Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
            Text(puzzle.title, color = paint.ink, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(puzzle.summary.size, color = paint.quiet, fontSize = 14.sp)
            if (note != null) Text(note.words, color = if (note.isTrouble) paint.trouble else paint.quiet, fontSize = 14.sp)
        }
    }
}

/** What just happened, in the app's own ink. It stands clear of the button under it. */
@Composable
internal fun Snacks(snacks: SnackbarHostState, paint: StudioPaint, modifier: Modifier = Modifier) = SnackbarHost(snacks, modifier.padding(bottom = BAR_GAP)) {
    Snackbar(it, containerColor = paint.ink, contentColor = paint.canvas, actionColor = paint.canvas)
}
private val BAR_GAP = 10.dp

/** As a room's card draws one: a row of text for each row, with # for a black square. */
private fun PuzzleSummary.mask(): List<String> {
    val black = blocks.toSet()
    return List(rows) { row -> String(CharArray(cols) { col -> if (row * cols + col in black) '#' else '.' }) }
}

private val PuzzleSummary.size: String
    get() {
        val percent = if (openSquares == 0) 0 else filled.size * 100 / openSquares
        return "${Copy.studio.list.size(cols, rows)}, ${Copy.studio.list.filled("$percent")}"
    }
