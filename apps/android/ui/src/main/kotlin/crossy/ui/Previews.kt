// Compose previews over a scripted render model (ARCHITECTURE.md §7, the replay-is-the-superpower
// pattern): the store is pure over an injected transport, so a preview seeds it a scripted `welcome`
// frame and renders the real screens with no server. The same fixtures drive the grid preview
// directly and the room preview through a live GameStore. These are @Preview-only; nothing here
// ships in the app. The loading previews at the end read the copy catalog, so they install it first.

package crossy.ui

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import crossy.design.IdentityRoster
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.GameSummary
import crossy.protocol.Participant
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.CopyRuntime

/** Shared scripted fixtures for previews: a 5x5 mini, its roster, and a `welcome` frame with a few
 *  filled cells and a live teammate cursor. */
internal object PreviewFixtures {
    const val SELF = "self-1"
    const val MATE = "mate-2"

    val puzzle = ClientPuzzle(
        rows = 5,
        cols = 5,
        blocks = emptyList(),
        circles = listOf(12),
        shadedCircles = null,
        clues = Clues(
            across = listOf(
                Clue(1, "Friendly greeting", listOf(0, 1, 2, 3, 4)),
                Clue(6, "Put off", listOf(5, 6, 7, 8, 9)),
                Clue(7, "Steady flame", listOf(10, 11, 12, 13, 14)),
                Clue(8, "Garden crawler", listOf(15, 16, 17, 18, 19)),
                Clue(9, "Not hard", listOf(20, 21, 22, 23, 24)),
            ),
            down = listOf(
                Clue(1, "Round shape", listOf(0, 5, 10, 15, 20)),
                Clue(2, "Curved letter", listOf(1, 6, 11, 16, 21)),
                Clue(3, "Frozen water", listOf(2, 7, 12, 17, 22)),
                Clue(4, "Make use of", listOf(3, 8, 13, 18, 23)),
                Clue(5, "Slippery fish", listOf(4, 9, 14, 19, 24)),
            ),
        ),
    )

    private val participants = listOf(
        Participant(SELF, "You", "#6F66D4", Role.SOLVER, connected = true),
        Participant(MATE, "Ada", "#DE5722", Role.SOLVER, connected = true),
    )

    private fun board(): Board {
        val filled = mapOf(0 to "H", 1 to "E", 2 to "L", 3 to "L", 4 to "O", 5 to "D")
        val writers = mapOf(0 to SELF, 1 to SELF, 2 to SELF, 3 to SELF, 4 to SELF, 5 to MATE)
        val cells = (0 until 25).map { i -> Cell(v = filled[i], by = writers[i]) }
        return Board(
            seq = 6,
            status = GameStatus.ONGOING,
            firstFillAt = "2026-07-13T12:00:00Z",
            completedAt = null,
            abandonedAt = null,
            cells = cells,
            checkedWrongCells = emptyList(),
            checkCount = 0,
            participants = participants,
            cursors = listOf(Cursor(MATE, cell = 6, direction = Direction.DOWN)),
            recentCommandIds = emptyList(),
            stats = null,
        )
    }

    fun welcome(): ServerMessage.Welcome =
        ServerMessage.Welcome(WelcomeMessage(protocolVersion = 1, self = WelcomeMessage.SelfIdentity(SELF, Role.SOLVER), board = board()))

    /** A store already seeded with the scripted welcome, live and ready to render. */
    fun seededStore(): GameStore = GameStore().apply { receive(welcome()) }
}

@Preview(name = "Grid (Studio)", showBackground = true, widthDp = 360, heightDp = 360)
@Composable
private fun GridStudioPreview() {
    val geometry = remember { GridGeometry.from(PreviewFixtures.puzzle) }
    val ground = GridGround.STUDIO
    CrossyTheme(ground) {
        CrossyGrid(
            geometry = geometry,
            values = mapOf(0 to "H", 1 to "E", 2 to "L", 3 to "L", 4 to "O", 5 to "D"),
            selection = GridSelection(2, isAcross = true),
            activeWord = geometry.wordCells(2, true),
            presence = mapOf(6 to listOf(PresenceMark(PreviewFixtures.MATE, "A", ground.rosterColor(IdentityRoster.poppy), isAcross = false))),
            ground = ground,
            cursorTint = ground.rosterColor(IdentityRoster.violet),
            modifier = Modifier.fillMaxSize(),
        )
    }
}

@Preview(name = "Grid (Observatory)", showBackground = true, widthDp = 360, heightDp = 360)
@Composable
private fun GridObservatoryPreview() {
    val geometry = remember { GridGeometry.from(PreviewFixtures.puzzle) }
    val ground = GridGround.OBSERVATORY
    CrossyTheme(ground) {
        CrossyGrid(
            geometry = geometry,
            values = mapOf(0 to "H", 1 to "E", 2 to "L", 3 to "L", 4 to "O", 5 to "D"),
            selection = GridSelection(11, isAcross = false),
            activeWord = geometry.wordCells(11, false),
            presence = mapOf(6 to listOf(PresenceMark(PreviewFixtures.MATE, "A", ground.rosterColor(IdentityRoster.poppy), isAcross = false))),
            ground = ground,
            cursorTint = ground.rosterColor(IdentityRoster.cobalt),
            modifier = Modifier.fillMaxSize(),
        )
    }
}

@Preview(name = "Room", showBackground = true, widthDp = 380, heightDp = 780)
@Composable
private fun RoomPreview() {
    val store = remember { PreviewFixtures.seededStore() }
    CrossyTheme(GridGround.STUDIO) {
        RoomScreen(store = store, puzzle = PreviewFixtures.puzzle, roomName = "Sunday Mini")
    }
}

// The loading forms (docs/design/loading.md): each loading card under its loaded twin so drift shows
// at a glance, and the two lists and Settings in their first load. A preview's skeleton clock stands
// settled with the sheen partway across (rememberSkeletonClock).

private val previewRoom = GameSummary(
    gameId = "preview-room",
    name = null,
    role = Role.SOLVER,
    createdAt = "2026-12-01T12:00:00.000Z",
    createdBy = PreviewFixtures.MATE,
    memberCount = 2,
    puzzle = GameSummary.PuzzleRef("preview-puzzle", rows = 5, cols = 5, title = "Sunday Mini", mask = listOf("#....", ".....", ".....", ".....", "....#")),
)

private val previewUpload = PuzzleSummary(
    puzzleId = "preview-upload",
    createdAt = "2026-12-01T12:00:00.000Z",
    rows = 15,
    cols = 15,
    features = PuzzleFeatures(rebus = false, circles = false, shadedCircles = false),
    title = "Tuesday Themeless",
    author = "A. Constructor",
)

@Composable
private fun LoadingCardsPreview(ground: GridGround) {
    CopyRuntime.install(LocalContext.current)
    CrossyTheme(ground) {
        Column(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                FeaturedRoomCard(previewRoom, ground, Modifier.weight(1f))
                FeaturedRoomCardLoading(ground, Modifier.weight(1f))
            }
            PuzzleCard(previewRoom, ground)
            PuzzleCardLoading(ground)
            LibraryPuzzleCard(previewUpload, ground, starting = false, failure = null, onStart = {})
            LibraryPuzzleCardLoading(ground)
        }
    }
}

@Preview(name = "Loading cards (Studio)", widthDp = 380, heightDp = 720)
@Composable
private fun LoadingCardsStudioPreview() = LoadingCardsPreview(GridGround.STUDIO)

@Preview(name = "Loading cards (Observatory)", widthDp = 380, heightDp = 720)
@Composable
private fun LoadingCardsObservatoryPreview() = LoadingCardsPreview(GridGround.OBSERVATORY)

@Composable
private fun RoomsLoadingPreview(ground: GridGround) {
    CopyRuntime.install(LocalContext.current)
    CrossyTheme(ground) {
        RoomsListScreen(
            games = emptyList(),
            ground = ground,
            isLoading = true,
            isRefreshing = false,
            error = null,
            onOpen = {},
            onRefresh = {},
            onLoadMore = {},
            onJoinByCode = {},
            onCreate = {},
            onOpenDemo = {},
            rememberedShape = RoomShelfCounts(live = 3, solved = 1, ended = 1),
        )
    }
}

@Preview(name = "Rooms loading (Studio)", widthDp = 380, heightDp = 820)
@Composable
private fun RoomsLoadingStudioPreview() = RoomsLoadingPreview(GridGround.STUDIO)

@Preview(name = "Rooms loading (Observatory)", widthDp = 380, heightDp = 820)
@Composable
private fun RoomsLoadingObservatoryPreview() = RoomsLoadingPreview(GridGround.OBSERVATORY)

@Composable
private fun PuzzlesLoadingPreview(ground: GridGround) {
    CopyRuntime.install(LocalContext.current)
    CrossyTheme(ground) {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            PuzzlesScreen(
                puzzles = emptyList(),
                ground = ground,
                isLoading = true,
                isRefreshing = false,
                error = null,
                startingId = null,
                startFailures = emptyMap(),
                onStart = {},
                onRefresh = {},
                onLoadMore = {},
                onCreate = {},
                rememberedCount = 5,
            )
        }
    }
}

@Preview(name = "Puzzles loading (Studio)", widthDp = 380, heightDp = 820)
@Composable
private fun PuzzlesLoadingStudioPreview() = PuzzlesLoadingPreview(GridGround.STUDIO)

@Preview(name = "Puzzles loading (Observatory)", widthDp = 380, heightDp = 820)
@Composable
private fun PuzzlesLoadingObservatoryPreview() = PuzzlesLoadingPreview(GridGround.OBSERVATORY)

@Preview(name = "Settings loading (Studio)", widthDp = 380, heightDp = 820)
@Composable
private fun SettingsLoadingStudioPreview() {
    CopyRuntime.install(LocalContext.current)
    CrossyTheme(GridGround.STUDIO) { SettingsLoading(onDone = {}, version = AppVersion("0.1.0", "1")) }
}

@Preview(name = "Settings loading (Observatory)", widthDp = 380, heightDp = 820, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SettingsLoadingObservatoryPreview() {
    CopyRuntime.install(LocalContext.current)
    CrossyTheme(GridGround.OBSERVATORY) { SettingsLoading(onDone = {}, version = AppVersion("0.1.0", "1")) }
}
