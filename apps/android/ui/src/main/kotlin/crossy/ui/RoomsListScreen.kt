// The rooms list (iOS RoomsScreen): the caller's games, most-recently-active first. The few most
// recent live rooms lead as a featured wall (a 2x2 grid of large FeaturedRoomCard silhouettes, iOS
// featuredCount = 4, one row of two when the recent rail follows), the rest fall to compact
// PuzzleCards, then the solves of the last week stand on a rail with Watch replay, older solves fold
// into "Earlier solves", and ended rooms wait behind an "N ended rooms" disclosure. Your own puck at
// the top opens Settings. Pull to refresh, and cursor pagination loads the next
// page when the last raw card scrolls into view. The first load draws the shelves' own cards in
// their loading form, in the shape the list had last visit (docs/design/loading.md). A pure function
// of the loaded list plus its loading/refreshing/error state and that remembered shape; the
// composition root owns the fetch, the activity re-sort, the memory, and every intent (paging
// included).

package crossy.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items as rowItems
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.layout.layout
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import crossy.protocol.AskedRoom
import crossy.protocol.GameSummary
import crossy.ui.asks.AskHomeModel
import crossy.ui.asks.AskedCard
import crossy.ui.asks.AskedNote
import crossy.ui.asks.AskedNoteTurned
import crossy.ui.asks.AskedOnHome
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewPaper
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.CrewsPassed
import crossy.ui.crews.CrewsSection
import crossy.ui.crews.hasPassed
import crossy.ui.inplace.PageHeading
import crossy.ui.inplace.PageMoves
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceHeights
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places
import crossy.ui.inplace.pageTitle
import crossy.ui.plan.LocalPageFoot
import java.util.Locale

/** The featured wall: the few most-recently-active live rooms as large silhouette cards. Four fills
 *  a clean 2x2 on a phone (each face ~half width, still legible for a 15x15), so the compact list
 *  appears only at five or more live rooms (iOS RoomsScreen.featuredCount). The loading shelf
 *  splits its cards the same way (LoadingPlan.featuredSplit). */
internal const val FeaturedCount = 4

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RoomsListScreen(
    games: List<GameSummary>,
    ground: GridGround,
    isLoading: Boolean,
    isRefreshing: Boolean,
    error: String?,
    onOpen: (GameSummary) -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onJoinByCode: () -> Unit,
    onCreate: () -> Unit,
    onOpenDemo: () -> Unit,
    // The shelf's shape when the list last loaded, or null when nothing is remembered: the first load
    // draws that many loading cards per shelf (LoadingPlan.rooms). The composition root reads it.
    rememberedShape: RoomShelfCounts? = null,
    // The developer doors this build may show (DevAffordances): the demo room button is a debug
    // build's alone, and the default keeps it out.
    dev: DevAffordances = DevAffordances.None,
    // Watch replay on a recent solve: the room, its replay playing from the top.
    onReplay: (GameSummary) -> Unit = onOpen,
    // The host invite links are built against, and the clipboard write Copy invite asks of the root.
    inviteHost: String = "crossy.ing",
    onCopyInvite: (String) -> Unit = {},
    // You, at the top of Rooms; a tap opens Settings. Null draws no puck (previews, tests).
    self: SelfPuck? = null,
    onOpenSettings: () -> Unit = {},
    // The account's crews and invitations, over the rooms (PROTOCOL.md section 12d). Null, or an account
    // without the feature, draws the page as it was before crews.
    crews: CrewsOnRooms? = null,
    // Whoever asked this account about a clue (design/solve/ASKING.md A20). Null says nothing of anybody.
    asks: AskHomeModel? = null,
) {
    // The shelf grammar (Home.tsx GamesList): live rooms lead, then solved, then host-ended, each
    // gathered off the ONE activity-ordered list by the pure helper. The featured slice leads the
    // live rooms; the rest and the terminal shelves stay compact. Partitioned at render time, never a
    // second paging list, so appended pages stay stable (§12).
    val shelves = homeShelves(games, java.time.Instant.now())
    val (featured, restLive) = featuredSplit(shelves.live, hasRecent = shelves.recent.isNotEmpty())
    var endedOpen by rememberSaveable { mutableStateOf(false) }
    // The load-more trigger keys off the LAST raw appended card (not the visually last, which the
    // featured slice and the terminal sections reorder), so paging fires once per page (iOS roomTap).
    val lastId = games.lastOrNull()?.gameId
    val showsSkeleton = isLoading && games.isEmpty()

    val page = rememberLazyGridState()
    // No card moves the page under somebody who has scrolled away from its top.
    LaunchedEffect(page, crews?.model, asks) {
        snapshotFlow { page.firstVisibleItemIndex == 0 && page.firstVisibleItemScrollOffset == 0 }
            .collect {
                crews?.model?.homeAtTop = it
                asks?.isAtTop = it
            }
    }
    val touched = remember(crews?.model, asks) {
        {
            crews?.model?.pressed()
            asks?.pressed()
            Unit
        }
    }
    val asked = AskedOnHome.of(asks?.rooms.orEmpty(), shelf = if (isLoading && games.isEmpty()) null else games.mapTo(HashSet()) { it.gameId })

    // Where what a press came to is said. The asks and the crews have it between them.
    val places = crews?.model?.places ?: asks?.places
    PageMoves(places, page.interactionSource)
    val heights = remember { PlaceHeights() }
    // The cards of rooms the reader is not in, with any that has just been dismissed where it was. One under a room's
    // card is there.
    val stood = remember { arrayOf(emptyList<String>()) }
    val shelf = games.mapTo(HashSet()) { it.gameId }
    val ownCards = Places.keeping(stood[0], asked.own.map { it.face.gameId }) { places != null && places.stands(Place.Note(it)) && it !in shelf }
    SideEffect { stood[0] = ownCards }

    Scaffold { inner ->
        // Your puck stands at the end of the title's line.
        PageHeading(places, Modifier.fillMaxSize().padding(inner), trailing = if (self == null) 0.dp else 68.dp) { PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize().hearsTouch(touched),
        ) {
            CompositionLocalProvider(LocalSkeletonClock provides if (showsSkeleton) rememberSkeletonClock() else null) {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    state = page,
                    modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                    contentPadding = PaddingValues(bottom = LocalPageFoot.current),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    fullSpan("header") {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    Copy.shell.nav.rooms,
                                    fontSize = 32.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.weight(1f).padding(top = 8.dp, bottom = 8.dp).pageTitle(places),
                                )
                                if (self != null) SelfAvatarButton(self, ground, onOpenSettings)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Button(onClick = onCreate, modifier = Modifier.weight(1f)) { Text(Copy.shell.nav.newGame) }
                                OutlinedButton(onClick = onJoinByCode, modifier = Modifier.weight(1f)) { Text(Copy.rooms.join) }
                            }
                            if (dev.demoRoom) DemoRoomButton(onOpenDemo)
                            if (error != null) {
                                Text(
                                    // Already a coded sentence (the composition root maps the §12 code
                                    // through ArrivalFailure onto its catalog key); the raw exception
                                    // never reaches here.
                                    error,
                                    color = MaterialTheme.colorScheme.error,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(top = 8.dp),
                                )
                            }
                        }
                    }

                    if (crews != null && crews.model.isOn) fullSpan("crews") { CrewsSection(crews) }
                    // After invitations and before the rest.
                    if (asks != null) {
                        items(ownCards, key = { "asked-$it" }, span = { GridItemSpan(maxLineSpan) }) { gameId ->
                            val room = asked.own.firstOrNull { it.face.gameId == gameId }
                            val place = Place.Note(gameId)
                            if (room != null && place !in asks.places.said) AskedCard(room, asks, Modifier.animateItem().then(heights.measured(place)))
                            else PlaceTurned(asks.places, place, heights.of(place, 120.dp), Modifier.animateItem(), shape = CrewPaper)
                        }
                    }

                    when {
                        // The first load: the shelves' own cards in their loading form, in the shape the
                        // list had last visit (docs/design/loading.md), so the rooms land where the cards
                        // stand. A refresh over a standing list rides the pull-to-refresh indicator.
                        showsSkeleton -> loadingShelf(LoadingPlan.rooms(rememberedShape), ground)
                        games.isEmpty() -> if (ownCards.isEmpty()) fullSpan("empty") {
                            if (crews != null && crews.model.hasPassed) CrewsPassed(crews.model)
                            else Text(
                                Copy.rooms.empty,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 14.sp,
                                modifier = Modifier.padding(vertical = 16.dp),
                            )
                        }
                        else -> {
                            // The featured wall keeps its grid-cell face no matter the count: a single
                            // live room sits in the first cell at the same size as a full 2x2, never
                            // ballooning to a lone full-width hero.
                            items(featured, key = { it.gameId }) { game ->
                                AskedUnder(game.gameId, asked.onCards[game.gameId], asks, heights, isNarrow = true) {
                                    FeaturedRoomCard(
                                        game, ground, onOpen = { onOpen(game) },
                                        inviteLink = game.inviteLink(inviteHost), onCopyInvite = onCopyInvite,
                                    )
                                }
                                LoadMoreOnLast(game.gameId, lastId, onLoadMore)
                            }
                            fullSpanItems(restLive) { game ->
                                AskedUnder(game.gameId, asked.onCards[game.gameId], asks, heights) {
                                    PuzzleCard(
                                        game, ground, onOpen = { onOpen(game) },
                                        inviteLink = game.inviteLink(inviteHost), onCopyInvite = onCopyInvite,
                                    )
                                }
                                LoadMoreOnLast(game.gameId, lastId, onLoadMore)
                            }
                            if (crews != null && crews.model.hasPassed) fullSpan("crews-passed") { CrewsPassed(crews.model) }
                            if (shelves.recent.isNotEmpty()) {
                                fullSpan("section-recent") {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        ShelfHeading(Copy.rooms.section.recent)
                                        // The rail runs to the screen's edges, its first card on the
                                        // column's margin.
                                        LazyRow(
                                            modifier = Modifier.fillMaxWidth().layout { m, c ->
                                                val bleed = 16.dp.roundToPx()
                                                val p = m.measure(c.copy(maxWidth = c.maxWidth + bleed * 2))
                                                layout(c.maxWidth, p.height) { p.place(-bleed, 0) }
                                            },
                                            contentPadding = PaddingValues(horizontal = 16.dp),
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            rowItems(shelves.recent, key = { it.gameId }) { game ->
                                                RecentRoomCard(game, ground, onOpen = { onOpen(game) }, onReplay = { onReplay(game) })
                                                LoadMoreOnLast(game.gameId, lastId, onLoadMore)
                                            }
                                        }
                                    }
                                }
                            }
                            if (shelves.archive.isNotEmpty()) {
                                fullSpan("section-archive") { SectionHeader(Copy.rooms.section.archive) }
                                fullSpanItems(shelves.archive) { game ->
                                    PuzzleCard(game, ground, onOpen = { onOpen(game) })
                                    LoadMoreOnLast(game.gameId, lastId, onLoadMore)
                                }
                            }
                            if (shelves.ended.isNotEmpty()) {
                                fullSpan("section-ended") {
                                    EndedDisclosure(shelves.ended.size, ground, endedOpen) { endedOpen = !endedOpen }
                                }
                                if (endedOpen) {
                                    fullSpanItems(shelves.ended) { game ->
                                        PuzzleCard(game, ground, onOpen = { onOpen(game) })
                                    }
                                }
                                // Paging must not wait on a closed fold.
                                shelves.ended.lastOrNull()?.let { last ->
                                    fullSpan("ended-pager") { LoadMoreOnLast(last.gameId, lastId, onLoadMore) }
                                }
                            }
                        }
                    }
                }
            }
        } }
    }
}

/** The shelf's first load in [plan]'s shape: featured cells and compact rows for the live rooms
 *  (split as the loaded wall splits them), then the Solved and Ended sections under their real
 *  headers. A section planned at zero draws nothing, its header included. The first card carries the
 *  region's one label; a plan of zero draws no card, only the label, since the empty state lands. */
private fun LazyGridScope.loadingShelf(plan: RoomShelfCounts, ground: GridGround) {
    val label = Copy.rooms.loading
    if (plan.live + plan.solved == 0) {
        fullSpan("loading") { Box(Modifier.fillMaxWidth().height(1.dp).loadingRegion(label)) }
        return
    }
    fun region(index: Int): Modifier = if (index == 0) Modifier.loadingRegion(label) else Modifier
    val (featured, compact) = LoadingPlan.featuredSplit(plan.live)
    items(featured, key = { "loading-featured-$it" }) { FeaturedRoomCardLoading(ground, region(it)) }
    loadingRows("live", compact, ground, first = featured, ::region)
    if (plan.solved > 0) {
        fullSpan("loading-section-solved") { SectionHeader(Copy.rooms.section.archive) }
        loadingRows("solved", plan.solved, ground, first = plan.live, ::region)
    }
    // Ended rooms load folded, as they land: no cards to stand in for.
}

/** [count] compact loading cards, each spanning the row; [first] is the shelf-wide index of the
 *  first, so only the shelf's first card takes the label. */
private fun LazyGridScope.loadingRows(
    section: String,
    count: Int,
    ground: GridGround,
    first: Int,
    region: (Int) -> Modifier,
) = items(count, key = { "loading-$section-$it" }, span = { GridItemSpan(maxLineSpan) }) {
    PuzzleCardLoading(ground, region(first + it))
}

/** The scripted demo room, a developer affordance shown in debug builds only. Its label is left for
 *  later (docs/design/copy-catalog.md §9: whether it stays is an owner call), so it lives in its own
 *  function and the lobby ratchet cuts this one out by name. */
@Composable
private fun DemoRoomButton(onOpenDemo: () -> Unit) {
    OutlinedButton(
        onClick = onOpenDemo,
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    ) { Text("Open demo room (scripted)") }
}

/** A room's card, over the note that says who asked about its clues where somebody has. */
@Composable
private fun AskedUnder(gameId: String, room: AskedRoom?, asks: AskHomeModel?, heights: PlaceHeights, isNarrow: Boolean = false, card: @Composable () -> Unit) {
    val place = Place.Note(gameId)
    if (asks == null || (room == null && !asks.places.stands(place))) return card()
    Column {
        Box(Modifier.zIndex(1f)) { card() }
        // A note left at this person's place, or what its press came to.
        if (place in asks.places.said || room == null) AskedNoteTurned(asks.places, gameId, heights.of(place, 60.dp), isNarrow)
        else Box(heights.measured(place)) { AskedNote(room, asks, isNarrow) }
    }
}

/** Hears that a finger came down, and takes nothing from whatever is under the finger. */
private fun Modifier.hearsTouch(onTouch: () -> Unit): Modifier = pointerInput(onTouch) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        onTouch()
    }
}

/** Fire the next page's fetch when the LAST raw appended card enters composition (the lazy grid
 *  composes on scroll, so this is the Compose twin of iOS's `onAppear` on `rooms.last`). Keyed on the
 *  last id, so it re-arms once per appended page and never fires for an interior card. The composition
 *  root owns the guard (no cursor, already loading): a spurious call is a cheap no-op there. */
@Composable
private fun LoadMoreOnLast(gameId: String, lastId: String?, onLoadMore: () -> Unit) {
    if (gameId == lastId) {
        LaunchedEffect(lastId) { onLoadMore() }
    }
}

/** A quiet caps label over a trailing shelf (the web's CapsLabel, Home.tsx): the section copy in the
 *  theme's subtle ink (onSurfaceVariant maps to the :design `number` token) and rendered uppercase
 *  (ROOT locale: ASCII-only, INV-1-clean), so a "Solved" or "Ended" section reads as a divider, never
 *  a loud header. Drawn only when its group is non-empty. */
@Composable
private fun SectionHeader(text: String) {
    Text(
        text.uppercase(Locale.ROOT),
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.8.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 8.dp, bottom = 2.dp),
    )
}

/** One full-width row inside the 2-column grid (the title, the action buttons, a section header, a
 *  compact card): spans both columns via `maxLineSpan`, so the grid mixes the featured wall's cells
 *  with full-width content in one scroll container. */
private fun LazyGridScope.fullSpan(
    key: String,
    content: @Composable () -> Unit,
) = item(key = key, span = { GridItemSpan(maxLineSpan) }) { content() }

/** The list form of [fullSpan]: each row of [rows] spans both columns, keyed by gameId. */
private fun LazyGridScope.fullSpanItems(
    rows: List<GameSummary>,
    content: @Composable (GameSummary) -> Unit,
) = items(rows, key = { it.gameId }, span = { GridItemSpan(maxLineSpan) }) { content(it) }
