// Puzzles, the library tab (iOS PuzzlesScreen): the caller's puzzles from GET /puzzles,
// newest first, cursor-paginated, the RoomsListScreen grammar exactly (a big title in the scroll,
// paper cards, pull to refresh, quiet state lines). Each card's one action starts a fresh game from
// that upload (POST /games, the replay-without-reupload path the web gallery mirrors): on success
// the composition root pushes the created room, the same navigation an opened room card takes; a
// failure reads inline on the card and the card recovers. Open a file, at the top, adds another puzzle
// (files/). Android keeps a manual New game entry too (the named-create screen, a deliberate extra),
// reached from the header here.
//
// A pure function of the loaded list plus its loading/refreshing state and the per-card start
// progress; the composition root owns the fetch, the paging, the start call, and the navigation.

package crossy.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalMinimumInteractiveComponentSize
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.PuzzleSummary
import crossy.ui.copy.Copy
import crossy.ui.crews.PlayWith
import crossy.ui.crews.PlayWithMenu
import crossy.ui.files.FileNewsCard
import crossy.ui.files.FilesOnPage
import crossy.ui.files.OpenFileRow
import crossy.ui.inplace.PageHeading
import crossy.ui.inplace.PageMoves
import crossy.ui.inplace.Places
import crossy.ui.inplace.pageTitle
import crossy.ui.plan.LocalPageFoot
import crossy.ui.slop.SlopOnPuzzles
import crossy.ui.slop.SlopRow
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PuzzlesScreen(
    puzzles: List<PuzzleSummary>,
    ground: GridGround,
    isLoading: Boolean,
    isRefreshing: Boolean,
    error: String?,
    // The puzzleId whose POST /games is currently out; null when none. One start at a time is enough
    // (a person taps one card) and it keeps the disabled control unambiguous (iOS PuzzlesScreen.starting).
    startingId: String?,
    // A per-card inline failure sentence, keyed by puzzleId; the host clears it when that card is
    // tapped again (iOS PuzzlesScreen.startFailures).
    startFailures: Map<String, String>,
    onStart: (PuzzleSummary) -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onCreate: () -> Unit,
    // How many puzzles the library held when it last loaded, or null when nothing is remembered: the
    // first load draws that many loading cards (LoadingPlan.puzzles). The composition root reads it.
    rememberedCount: Int? = null,
    // The puzzle somebody is brought to, a crossy://play link's or an opened file's, once the host holds it
    // in the list (iOS toShow): the list scrolls to its card and rings it briefly so the solver sees which
    // one to start. The start stays a manual tap; adding a puzzle never creates a game (D22).
    focusId: String? = null,
    // The account has crews: a card draws its puzzle's black squares, as the New game sheet does.
    showsBlocks: Boolean = false,
    // Who a long press on a card offers to play its puzzle with. Null, or somebody with nobody to choose
    // between, has none.
    playWith: PlayWith? = null,
    // Slop, for an account that has it or somebody in one of its waiting rooms (PROTOCOL.md section 12e).
    slop: SlopOnPuzzles? = null,
    // Where what a press came to is said, for the page's heading.
    places: Places? = null,
    // Adding puzzles from files.
    files: FilesOnPage? = null,
    // To the Studio, for an account that has it. Null draws nothing.
    onStudio: (() -> Unit)? = null,
) {
    val hasSlop = slop != null && slop.slop.hasRow
    val lastId = puzzles.lastOrNull()?.puzzleId
    val listState = rememberLazyListState()
    var ringed by remember { mutableStateOf<String?>(null) }
    // What is said at the top of a file that was not added is read before its neighbours are looked at.
    val hasRefusals = files?.files?.news?.hasRefusals == true
    LaunchedEffect(hasRefusals) { if (hasRefusals) listState.animateScrollToItem(0) }
    LaunchedEffect(focusId) {
        val id = focusId ?: return@LaunchedEffect
        val item = playFocusItem(puzzles, id, above = listOf(true, files != null, hasSlop).count { it }) ?: return@LaunchedEffect
        if (!hasRefusals) listState.bringIntoSight(item)
        ringed = id
        delay(PLAY_RING_MS)
        if (ringed == id) ringed = null
    }
    val showsSkeleton = isLoading && puzzles.isEmpty()
    PageMoves(places, listState.interactionSource)
    PageHeading(places, Modifier.fillMaxSize()) { PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        CompositionLocalProvider(LocalSkeletonClock provides if (showsSkeleton) rememberSkeletonClock() else null) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(bottom = LocalPageFoot.current),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item(key = "header") {
                    Column {
                        // In large text the buttons go under the title.
                        FlowRow(
                            modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            itemVerticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                Copy.shell.nav.puzzles,
                                fontSize = 32.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.pageTitle(places),
                            )
                            Row {
                                if (onStudio != null) TextButton(onClick = onStudio) { Text(Copy.shell.nav.studio) }
                                // Android's deliberate extra: the screen where a new room is given a name.
                                TextButton(onClick = onCreate) { Text(Copy.shell.nav.newGame) }
                            }
                        }
                        if (error != null && puzzles.isEmpty()) {
                            Text(
                                error,
                                color = MaterialTheme.colorScheme.error,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(bottom = 8.dp),
                            )
                        }
                    }
                }

                if (files != null) item(key = "files") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OpenFileRow(files)
                        files.files.news?.let { FileNewsCard(it, files.files) }
                    }
                }

                if (slop != null && hasSlop) item(key = "slop") { SlopRow(slop) }

                when {
                    // The first load: the library's own cards in their loading form, as many as it held
                    // last visit (docs/design/loading.md), so the list lands where the cards stand. A
                    // refresh over a standing list rides the pull-to-refresh indicator instead.
                    showsSkeleton -> libraryLoading(LoadingPlan.puzzles(rememberedCount), ground)
                    puzzles.isEmpty() -> item(key = "empty") {
                        Text(
                            Copy.puzzles.empty,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 14.sp,
                            modifier = Modifier.padding(vertical = 16.dp),
                        )
                    }
                    else -> items(puzzles, key = { it.puzzleId }) { puzzle ->
                        PlayWithMenu(puzzle, playWith, isStarting = startingId != null) { held ->
                            LibraryPuzzleCard(
                                puzzle = puzzle,
                                ground = ground,
                                starting = startingId == puzzle.puzzleId,
                                failure = startFailures[puzzle.puzzleId],
                                onStart = { onStart(puzzle) },
                                modifier = held,
                                ringed = ringed == puzzle.puzzleId,
                                showsBlocks = showsBlocks,
                            )
                        }
                        if (puzzle.puzzleId == lastId) {
                            LaunchedEffect(lastId) { onLoadMore() }
                        }
                    }
                }
            }
        }
    } }
}

/** How long the ring stands on the card of the puzzle somebody is brought to (iOS's 1.8 s). */
private const val PLAY_RING_MS = 1_800L

/** The list item a puzzle's card is, with so many [above] the first (the header, Open a file, Slop's row), or
 *  null when the library does not hold it (foreign, deleted, stale): then nothing scrolls and nothing
 *  rings. */
internal fun playFocusItem(puzzles: List<PuzzleSummary>, puzzleId: String, above: Int): Int? =
    puzzles.indexOfFirst { it.puzzleId == puzzleId }.takeIf { it >= 0 }?.plus(above)

/** Scroll to an item that is not wholly in sight, and no further than it takes, so that what stands over the first
 *  cards (Open a file, and what is said of the files) stays in sight with them. */
internal suspend fun LazyListState.bringIntoSight(item: Int) {
    // The list may have been given its items in this same moment.
    withFrameNanos {}
    val info = layoutInfo
    val at = info.visibleItemsInfo.firstOrNull { it.index == item }
    if (at != null && at.offset >= info.viewportStartOffset && at.offset + at.size <= info.viewportEndOffset) return
    if (item <= firstVisibleItemIndex) return animateScrollToItem(item)
    val size = at?.size ?: info.visibleItemsInfo.lastOrNull()?.size ?: 0
    // Half a card more, so that it does not stand on the very edge.
    animateScrollToItem(item, scrollOffset = size * 3 / 2 - info.viewportSize.height)
}

/** The library's first load: [count] loading cards, the first carrying the region's one label. A
 *  remembered zero draws no card, only the label, since the empty state is what will land. */
private fun LazyListScope.libraryLoading(count: Int, ground: GridGround) {
    val label = Copy.puzzles.loading
    if (count == 0) {
        item(key = "loading") { Box(Modifier.fillMaxWidth().height(1.dp).loadingRegion(label)) }
        return
    }
    items(count, key = { "loading-$it" }) { index ->
        LibraryPuzzleCardLoading(ground, if (index == 0) Modifier.loadingRegion(label) else Modifier)
    }
}

/** One library puzzle card (iOS PuzzleCard): geometry fingerprint, title, author, and the one action
 *  that starts a fresh game from this upload (POST /games). No people row (a puzzle has no members,
 *  and people are the only color a card earns), so the start action is the card's only tint-free
 *  control. In flight it reads its progress label and disables, so a double tap never fires a
 *  second create.
 *  A per-card failure line reads beneath, inline, no toast. */
@Composable
internal fun LibraryPuzzleCard(
    puzzle: PuzzleSummary,
    ground: GridGround,
    starting: Boolean,
    failure: String?,
    onStart: () -> Unit,
    modifier: Modifier = Modifier,
    // A play link's ring (iOS: a 2 pt ink stroke on the card's edge), faded in and out.
    ringed: Boolean = false,
    showsBlocks: Boolean = false,
) {
    val ring by animateFloatAsState(if (ringed) 1f else 0f, tween(200))
    LibraryCardFrame(
        modifier = modifier,
        border = if (ring > 0f) BorderStroke(2.dp, MaterialTheme.colorScheme.onSurface.copy(alpha = ring)) else null,
        // Decorative geometry, hidden from the reader (iOS PuzzleSilhouette accessibilityHidden).
        face = {
            if (showsBlocks) PuzzleFace(puzzle, ground, LibraryFace)
            else GeometryFingerprint(puzzle.rows, puzzle.cols, ground, LibraryFace.clearAndSetSemantics {})
        },
        lines = {
            Text(
                puzzle.headline,
                style = LocalTextStyle.current.merge(CardType.headline),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.onSurface,
            )
            puzzle.subline?.let {
                Text(
                    it,
                    style = LocalTextStyle.current.merge(CardType.subline),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        action = {
            // Name the action with the card it starts, so the reader hears which puzzle (iOS
            // PuzzleCard: accessibilityLabel puzzles.startLabel).
            Button(
                onClick = onStart,
                enabled = !starting,
                modifier = Modifier.semantics {
                    contentDescription = puzzleStartSpokenLabel(puzzle)
                },
            ) {
                Text(puzzleStartButtonLabel(starting))
            }
        },
        footer = failure?.let { { Text(it, fontSize = 13.sp, color = MaterialTheme.colorScheme.error) } },
    )
}

/** A library card before its puzzle arrives (docs/design/loading.md): the same frame, a plain block
 *  at the fingerprint's footprint, a bar in each line a typical upload carries (title and author),
 *  and a block where the start button stands. Not tappable. [modifier] is where the list puts its
 *  loading label. */
@Composable
internal fun LibraryPuzzleCardLoading(ground: GridGround, modifier: Modifier = Modifier) {
    LibraryCardFrame(
        modifier = modifier,
        face = { SkeletonBlock(ground, LibraryFace, FingerprintShape) },
        lines = {
            SkeletonLine(CardType.headline, ground, Modifier.fillMaxWidth(0.72f))
            SkeletonLine(CardType.subline, ground, Modifier.fillMaxWidth(0.44f))
        },
        action = { StartButtonFootprint(ground) },
        footer = null,
    )
}

/** The library card's frame, shared by [LibraryPuzzleCard] and [LibraryPuzzleCardLoading] so the
 *  two cannot drift: the filled card, its padding, the face, lines and action ([WordsAndAction]), and an
 *  optional line beneath. */
@Composable
private fun LibraryCardFrame(
    face: @Composable () -> Unit,
    lines: @Composable ColumnScope.() -> Unit,
    action: @Composable () -> Unit,
    footer: (@Composable () -> Unit)?,
    modifier: Modifier = Modifier,
    border: BorderStroke? = null,
) {
    androidx.compose.material3.Card(modifier = modifier.fillMaxWidth(), border = border) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            WordsAndAction(
                face, words = { Column(verticalArrangement = Arrangement.spacedBy(4.dp), content = lines) }, action, gap = 14.dp, least = A_WORD,
                text = CardType.headline.fontSize, modifier = Modifier.fillMaxWidth(),
            )
            footer?.invoke()
        }
    }
}

/** The start button's footprint as a block: the real button, unseen and unheard, sets the size, so
 *  the block cannot drift from the button that lands. The block keeps to the button's visible
 *  height inside its touch target. */
@Composable
private fun StartButtonFootprint(ground: GridGround) {
    val inset = ((LocalMinimumInteractiveComponentSize.current - ButtonDefaults.MinHeight) / 2).coerceAtLeast(0.dp)
    Box(Modifier.clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Button(
            onClick = {},
            enabled = false,
            colors = ButtonDefaults.buttonColors(
                disabledContainerColor = Color.Transparent,
                disabledContentColor = Color.Transparent,
            ),
        ) {
            Text(puzzleStartButtonLabel(starting = false))
        }
        SkeletonBlock(ground, Modifier.matchParentSize().padding(vertical = inset), ButtonDefaults.shape)
    }
}

/** Room for "Themeless", so that a name of two words is whole on two lines. */
private const val A_WORD = 5f

/** The fingerprint's footprint and corners, worn by its loading block too. */
private val LibraryFace = Modifier.size(52.dp)
private val FingerprintShape = RoundedCornerShape(6.dp)

/** The headline: the title when the document carried one, else the honest geometry, width first
 *  (the RoomCard fallback's words). Internal so LobbyCopyLogicTests can pin the fallback. */
internal val PuzzleSummary.headline: String
    get() = title?.takeIf { it.isNotBlank() } ?: Copy.puzzles.untitled(cols = cols, rows = rows)

// The labels below map an in-flight state or a puzzle onto its catalog key (copy/puzzles.yaml).
// Internal so LobbyCopyLogicTests can pin the mapping.

/** The start button reads its progress label while the game is being started. */
internal fun puzzleStartButtonLabel(starting: Boolean): String =
    if (starting) Copy.puzzles.starting else Copy.puzzles.start

/** The start button's spoken label names the puzzle it starts, so the reader hears which one. */
internal fun puzzleStartSpokenLabel(puzzle: PuzzleSummary): String =
    Copy.puzzles.startLabel(title = puzzle.headline)

/** The author under the title, absent rather than empty when the document carried none. */
private val PuzzleSummary.subline: String?
    get() = author?.takeIf { it.isNotBlank() }

/** A puzzle by its black squares, or by its size alone where the server sent no pattern. Hidden from the
 *  reader: the words beside it name the puzzle. */
@Composable
internal fun PuzzleFace(puzzle: PuzzleSummary, ground: GridGround, modifier: Modifier = Modifier) {
    val silent = modifier.clearAndSetSemantics {}
    if (puzzle.mask.isEmpty()) GeometryFingerprint(puzzle.rows, puzzle.cols, ground, silent)
    else Silhouette(puzzle.mask, puzzle.rows, puzzle.cols, ground, silent)
}

/** A bare geometry lattice (iOS GeometryFingerprintView): only the grid's shape, `rows` by `cols`,
 *  cell-toned with quiet interior lines. Geometry only, so INV-6 holds structurally. */
@Composable
private fun GeometryFingerprint(rows: Int, cols: Int, ground: GridGround, modifier: Modifier = Modifier) {
    val cell = ground.tokens.cell.toColor()
    val line = ground.tokens.gridLine.toColor()
    Canvas(modifier = modifier.clip(FingerprintShape)) {
        if (rows <= 0 || cols <= 0) return@Canvas
        val step = minOf(size.width / cols, size.height / rows)
        val w = step * cols
        val h = step * rows
        drawRect(color = cell, topLeft = Offset(0f, 0f), size = androidx.compose.ui.geometry.Size(w, h))
        for (c in 0..cols) {
            drawLine(line, Offset(c * step, 0f), Offset(c * step, h), strokeWidth = 1f)
        }
        for (r in 0..rows) {
            drawLine(line, Offset(0f, r * step), Offset(w, r * step), strokeWidth = 1f)
        }
    }
}
