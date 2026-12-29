// People's pictures on the small faces: the room bar's, a room card's and the call line's. A picture that
// has loaded stands over its person's initial, inside a rim of their colour, and until then (no picture,
// one on its way, one that failed) the initial does (PROTOCOL.md §4). Nothing else on the screen moves or
// is drawn again when it arrives. Read off the pixels, on the real screens.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.GameSummary
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.LocalCrewAvatars
import java.time.Instant
import kotlin.math.abs
import kotlin.math.hypot
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PeoplePicturesTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    /** Whether Mara's picture is in the cache yet. */
    private var isLoaded by mutableStateOf(false)
    private val asked = mutableSetOf<String?>()
    private val avatars = RosterAvatars { url ->
        asked += url
        if (isLoaded && url == PICTURE_URL) PICTURE else null
    }

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun theRoomBarShowsAPersonsPictureOverTheirInitial() {
        show { Room(store()) }
        arrives(diameter = 22f, colour = GridGround.STUDIO.rosterColor(IdentityRoster.colorForWireColor(MARA_WIRE)!!))
    }

    @Test
    fun aRoomCardShowsAPersonsPictureOverTheirInitial_onEveryKindOfCard() {
        val now = Instant.now()
        val cards = mapOf(
            "live" to game(completedAt = null),
            "recent" to game(completedAt = now.minusSeconds(3600).toString()),
            "earlier" to game(completedAt = now.minusSeconds(40L * 86_400).toString()),
        )
        for ((_, card) in cards) {
            isLoaded = false
            show { CompositionLocalProvider(LocalCrewAvatars provides avatars) { Rooms(card) } }
            arrives(diameter = 22f, colour = GridGround.STUDIO.rosterColor(IdentityRoster.color("mara")))
            scenario?.close()
        }
    }

    @Test
    fun theCallLineShowsTheCallersPictureOverTheirInitial_F11() {
        val store = store()
        show { Room(store) }
        compose.mainClock.autoAdvance = false
        compose.runOnIdle { store.receive(ServerMessage.Flare(FlareNotice("mara", 4, Direction.DOWN))) }
        step(millis = 600)
        arrives(diameter = 24f, colour = GridGround.STUDIO.rosterColor(IdentityRoster.colorForWireColor(MARA_WIRE)!!))
    }

    // --- Harness ---

    /** The picture arrives: it is drawn once, round, inside a rim of the person's colour, and every pixel
     *  that changed on the way is under it. */
    private fun arrives(diameter: Float, colour: RGBColor) {
        val before = pixels()
        assertEquals("nothing is drawn before it has loaded", null, before.pictured())
        assertTrue("its picture is asked for, and nobody else's address is made up: $asked", asked.all { it == PICTURE_URL || it == null })
        compose.runOnIdle { isLoaded = true }
        step(millis = 64)
        val after = pixels()
        val box = after.pictured() ?: throw AssertionError("no picture is drawn")
        val side = (diameter - PersonRim.width(diameter) * 2) * DENSITY
        assertEquals("as wide as the face inside its rim", side, box.width().toFloat(), 3f)
        assertEquals("one face, and round", side, box.height().toFloat(), 3f)

        val x = box.exactCenterX()
        val y = box.exactCenterY()
        val rim = after.getPixel((x - side / 2 - 0.5f * DENSITY).toInt(), y.toInt())
        assertTrue("the rim is their colour: ${Integer.toHexString(rim)}", near(colour.toColor().toArgb(), rim))

        // The bar's own rows: a call's marks go on moving on the board under it.
        for (py in 0 until minOf(after.height, box.bottom + (20 * DENSITY).toInt())) for (px in 0 until after.width) {
            if (before.getPixel(px, py) != after.getPixel(px, py)) {
                assertTrue("$px,$py changed outside the picture", hypot(px + 0.5f - x, py + 0.5f - y) <= side / 2 + 2f)
            }
        }
    }

    private fun show(content: @Composable () -> Unit) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CrossyTheme(GridGround.STUDIO) { content() } }
        }
        compose.waitForIdle()
    }

    private fun step(millis: Long) {
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    private fun pixels(): Bitmap {
        var pixels: Bitmap? = null
        scenario!!.onActivity {
            val view = it.window.decorView
            pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return pixels!!
    }

    /** Where the picture's own colour is, or null where it is not. */
    private fun Bitmap.pictured(): android.graphics.Rect? {
        val box = android.graphics.Rect()
        for (y in 0 until height) for (x in 0 until width) {
            if (near(MAGENTA, getPixel(x, y))) box.union(x, y, x + 1, y + 1)
        }
        return box.takeUnless { it.isEmpty }
    }

    private fun near(a: Int, b: Int): Boolean = listOf(16, 8, 0).all { abs((a shr it and 0xFF) - (b shr it and 0xFF)) <= 6 }

    @Composable
    private fun Room(store: GameStore) = RoomScreen(
        store = store, puzzle = PUZZLE, roomName = "Pictures", avatars = avatars,
        flareClock = { compose.mainClock.currentTime / 1000.0 },
    )

    @Composable
    private fun Rooms(game: GameSummary) = RoomsListScreen(
        games = listOf(game), ground = GridGround.STUDIO, isLoading = false, isRefreshing = false, error = null,
        onOpen = {}, onRefresh = {}, onLoadMore = {}, onJoinByCode = {}, onCreate = {}, onOpenDemo = {},
    )

    /** Mara last, so nobody's face stands over hers. */
    private fun game(completedAt: String?) = GameSummary(
        gameId = "room", name = "Pictures", role = Role.SOLVER, createdAt = "2026-12-01T12:00:00.000Z", createdBy = "jun", memberCount = 2,
        puzzle = GameSummary.PuzzleRef("puzzle", rows = 3, cols = 3, title = null, mask = List(3) { "..." }),
        members = listOf(GameSummary.Member("jun", "Jun", Role.SOLVER), GameSummary.Member("mara", "Mara", Role.SOLVER, PICTURE_URL)),
        completedAt = completedAt,
    )

    private fun store() = GameStore().also {
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board())))
    }

    private fun board() = Board(
        seq = 1,
        status = GameStatus.ONGOING,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = null,
        cells = List(9) { Cell(null, null) },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        // By name along the bar, so Mara is last there too.
        participants = listOf(
            Participant("me", "Ada", "#6F66D4", Role.SOLVER, connected = true),
            Participant("mara", "Mara", MARA_WIRE, Role.SOLVER, connected = true, avatarUrl = PICTURE_URL),
        ),
        cursors = emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private companion object {
        const val DENSITY = 3f
        const val PICTURE_URL = "a picture"
        const val MARA_WIRE = "#DE5722"

        /** On no ground, and nobody's colour. */
        const val MAGENTA = 0xFFFF00FF.toInt()
        val PICTURE = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888).apply { eraseColor(MAGENTA) }.asImageBitmap()

        val PUZZLE = ClientPuzzle(
            rows = 3,
            cols = 3,
            blocks = emptyList(),
            circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
