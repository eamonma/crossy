package crossy.studio.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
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
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.studio.account.PuzzleSummary
import crossy.studio.account.ShownPuzzle
import crossy.ui.Silhouette
import crossy.ui.copy.Copy
import kotlinx.coroutines.launch

/** The Studio's first page: the puzzles a maker has on this phone and in their account. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PuzzleList(home: StudioHome, paint: StudioPaint, onPuzzle: (String) -> Unit, onDeleted: () -> Unit, onBack: () -> Unit) {
    val listing by home.listing.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val snacks = remember { SnackbarHostState() }
    var isCreating by rememberSaveable { mutableStateOf(false) }
    var isRefreshing by remember { mutableStateOf(false) }
    fun say(trouble: ListTrouble?) {
        if (trouble != null) scope.launch { snacks.showSnackbar(trouble.words) }
    }
    fun delete(puzzle: ShownPuzzle) {
        scope.launch {
            val trouble = home.remove(puzzle.id)
            if (trouble != null) return@launch say(trouble)
            val answer = snacks.showSnackbar(Copy.studio.list.deleted(puzzle.title), Copy.studio.actions.undo, duration = SnackbarDuration.Long)
            if (answer == SnackbarResult.ActionPerformed) say(home.restore(puzzle.id))
        }
    }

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
        snackbarHost = { Snacks(snacks, paint) },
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
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = inside.calculateBottomPadding() + UNDER_BUTTON)) {
                items(listing.kept, key = { it.id }) { puzzle ->
                    PuzzleRow(
                        puzzle, paint, { onPuzzle(puzzle.id) }, { delete(puzzle) },
                        { scope.launch { say(home.saveToAccount(puzzle.id)) } },
                    )
                }
                if (listing.deleted.isNotEmpty()) item(key = "deleted") {
                    PanelRow(Copy.studio.trash.title, paint, onClick = onDeleted) {
                        Text("${listing.deleted.size}", color = paint.quiet, fontSize = 15.sp)
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, Modifier.padding(start = 6.dp), tint = paint.quiet)
                    }
                }
                if (listing.kept.isNotEmpty() && !listing.isKeeping) {
                    item { Text(Copy.studio.list.kept, Modifier.padding(16.dp), color = paint.quiet, fontSize = 14.sp) }
                }
            }
            if (listing.isRead && listing.kept.isEmpty()) {
                // What to do stands at the button that does it.
                Column(
                    Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = inside.calculateBottomPadding() + UNDER_BUTTON),
                    horizontalAlignment = Alignment.End,
                ) {
                    Text(Copy.studioPhone.list.empty, color = paint.quiet, fontSize = 15.sp)
                    Text(Copy.studio.start.word, color = paint.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
    if (isCreating) NewPuzzleSheet(home, paint, { isCreating = false }) {
        isCreating = false
        onPuzzle(it)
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
        val isAway = puzzle.canSaveToAccount || puzzle.isGoneFromAccount
        PuzzleFace(puzzle, paint, Modifier.weight(1f), if (isAway) Copy.studio.list.goneFromAccount else Copy.studio.list.published.takeIf { puzzle.isPublished })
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

/** A puzzle by its black squares, its title, its size, and one thing to know of it. */
@Composable
internal fun PuzzleFace(puzzle: ShownPuzzle, paint: StudioPaint, modifier: Modifier, note: String?) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Silhouette(puzzle.summary.mask(), puzzle.summary.rows, puzzle.summary.cols, paint.ground, Modifier.size(56.dp).clearAndSetSemantics {})
        Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
            Text(puzzle.title, color = paint.ink, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(puzzle.summary.size, color = paint.quiet, fontSize = 14.sp)
            if (note != null) Text(note, color = paint.quiet, fontSize = 14.sp)
        }
    }
}

/** What just happened, in the app's own ink. It stands clear of the button under it. */
@Composable
internal fun Snacks(snacks: SnackbarHostState, paint: StudioPaint) = SnackbarHost(snacks, Modifier.padding(bottom = 10.dp)) {
    Snackbar(it, containerColor = paint.ink, contentColor = paint.canvas, actionColor = paint.canvas)
}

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
