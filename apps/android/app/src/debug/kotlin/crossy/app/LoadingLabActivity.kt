// The loading lab (debug builds only): a list or Settings held in its first load for as long as you
// like, then landed on synthetic data, with no backend. The Android twin of the web's
// `?holdLoading=<ms>`. It draws the real screens; only the data and the clock are staged.
//
//   adb shell am start -n dev.crossy.android/crossy.app.LoadingLabActivity \
//       --es list rooms --es shape 3,1,1 --el hold 2000
//
//   list    rooms | puzzles | settings                          (default rooms)
//   shape   rooms: live,solved,ended; puzzles: a count; omit it for nothing remembered
//   hold    milliseconds before the data lands; omit it to hold forever
//   page    settings only: colors opens the Colours page (the choice is stored and repaints the lab)
//   mode, day, night, unlocked   the colours to store first (ThemeEvidence)
//
// The data that lands has the remembered shape (or the default plan's), so a hold then a landing
// shows whether anything moves. Reduced motion is the system's own switch (animator duration scale
// 0), read when the screen opens.

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.protocol.GameSummary
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.protocol.Role
import crossy.ui.AccountIdentity
import crossy.ui.AccountProvider
import crossy.ui.AppVersion
import crossy.ui.CrossyTheme
import crossy.ui.groundFor
import crossy.ui.LoadingPlan
import crossy.ui.PuzzlesScreen
import crossy.ui.ReactionSetEditorModel
import crossy.ui.ReactionSetOutcome
import crossy.ui.RoomShelfCounts
import crossy.ui.RoomsListScreen
import crossy.ui.SettingsLoading
import crossy.ui.SettingsRoute
import crossy.ui.SettingsScreen
import crossy.ui.SolvingPrefs
import crossy.ui.SwipeSensitivity
import crossy.ui.copy.CopyRuntime
import kotlinx.coroutines.delay

class LoadingLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val list = intent.getStringExtra("list") ?: "rooms"
        val shape = intent.getStringExtra("shape")?.split(",")?.mapNotNull { it.trim().toIntOrNull() }
        val hold = if (intent.hasExtra("hold")) intent.getLongExtra("hold", 0L) else null
        val page = if (intent.getStringExtra("page") == "colors") SettingsRoute.COLORS else null
        val version = AppVersion("0.1.0", "1")

        setContent {
            val themeStore = rememberThemeSettingsStore()
            val ground = groundFor(themeStore.choice)
            var landed by remember { mutableStateOf(false) }
            LaunchedEffect(Unit) {
                if (hold != null) {
                    delay(hold)
                    landed = true
                }
            }
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    when (list) {
                        "puzzles" -> {
                            val remembered = shape?.firstOrNull()
                            PuzzlesScreen(
                                puzzles = if (landed) LabLists.puzzles(LoadingPlan.puzzles(remembered)) else emptyList(),
                                ground = ground,
                                isLoading = !landed,
                                isRefreshing = false,
                                error = null,
                                startingId = null,
                                startFailures = emptyMap(),
                                onStart = {},
                                onRefresh = {},
                                onLoadMore = {},
                                onCreate = {},
                                rememberedCount = remembered,
                            )
                        }
                        "settings" -> if (landed) {
                            SettingsScreen(
                                identity = AccountIdentity("lab-self", "Ada", AccountProvider.DISCORD),
                                solving = SolvingPrefs(
                                    skipFilledInWord = true,
                                    endOfWordIsNextClue = true,
                                    backspaceIntoPreviousWord = true,
                                    swipeSensitivity = SwipeSensitivity.STANDARD,
                                    outlinedMarks = false,
                                ),
                                onSkipFilledChange = {},
                                onEndOfWordNextClueChange = {},
                                onBackspaceIntoPreviousWordChange = {},
                                onSwipeSensitivityChange = {},
                                onOutlinedMarksChange = {},
                                onSignOut = {},
                                onDone = {},
                                colours = themeStore,
                                initialRoute = page,
                                reactions = remember {
                                    ReactionSetEditorModel(initialPersonal = null, save = { ReactionSetOutcome.Saved(it) })
                                },
                                version = version,
                            )
                        } else {
                            SettingsLoading(onDone = {}, version = version)
                        }
                        else -> {
                            val remembered = shape?.takeIf { it.size == 3 }?.let { RoomShelfCounts(it[0], it[1], it[2]) }
                            RoomsListScreen(
                                games = if (landed) LabLists.rooms(LoadingPlan.rooms(remembered)) else emptyList(),
                                ground = ground,
                                isLoading = !landed,
                                isRefreshing = false,
                                error = null,
                                onOpen = {},
                                onRefresh = {},
                                onLoadMore = {},
                                onJoinByCode = {},
                                onCreate = {},
                                onOpenDemo = {},
                                rememberedShape = remembered,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** Synthetic lists in a given shape: plain 15x15 rooms and uploads with a symmetric block pattern. */
private object LabLists {
    private val titles = listOf("Tuesday Themeless", "Sunday Mini", "Late Shift", "Corner Store", "Night Owl", "Bone Paper", "Gold Cell")

    fun rooms(shape: RoomShelfCounts): List<GameSummary> {
        var n = 0
        fun room(completedAt: String? = null, abandonedAt: String? = null): GameSummary {
            val i = n++
            return GameSummary(
                gameId = "lab-$i",
                name = null,
                role = Role.SOLVER,
                createdAt = "2026-12-0${1 + i % 9}T12:00:00.000Z",
                createdBy = "lab-member-$i",
                memberCount = 2 + i % 3,
                puzzle = GameSummary.PuzzleRef("lab-p$i", rows = 15, cols = 15, title = titles[i % titles.size], mask = mask(i)),
                completedAt = completedAt,
                abandonedAt = abandonedAt,
            )
        }
        return List(shape.live) { room() } +
            List(shape.solved) { room(completedAt = "2026-12-10T12:00:00.000Z") } +
            List(shape.ended) { room(abandonedAt = "2026-12-10T12:00:00.000Z") }
    }

    fun puzzles(count: Int): List<PuzzleSummary> = List(count) { i ->
        PuzzleSummary(
            puzzleId = "lab-p$i",
            createdAt = "2026-12-0${1 + i % 9}T12:00:00.000Z",
            rows = 15,
            cols = 15,
            features = PuzzleFeatures(rebus = false, circles = false, shadedCircles = false),
            title = titles[i % titles.size],
            author = "Lab Constructor",
        )
    }

    /** A 15x15 pattern with the crossword's half-turn symmetry, varied by [seed]. */
    private fun mask(seed: Int): List<String> = List(15) { r ->
        String(
            CharArray(15) { c ->
                val (a, b) = if (r * 15 + c <= 112) r to c else (14 - r) to (14 - c)
                if ((a * 7 + b * 3 + seed * 5) % 11 == 0) '#' else '.'
            },
        )
    }
}
