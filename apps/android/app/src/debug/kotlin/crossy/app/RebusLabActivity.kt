// The rebus bench, debug builds only: a live room on a 7 by 7 board busy with rebus squares of every
// length (design/solve/REBUS.md), a friend's puck on one, a pencil rebus and a checked one, for review
// and screenshots without a backend. The room is the real RoomScreen over a seeded GameStore, so every
// state comes from the real keys: the REBUS key, a held square, or a hardware Escape and typed letters
// over adb. Not a product surface: the release build never carries it. Dark follows the system.
//
//   adb shell am start -n dev.crossy.android/crossy.app.RebusLabActivity [--ez fresh true]
//   adb shell input keyevent KEYCODE_ESCAPE      opens an entry on the cursor's square (R3)
//   adb shell input text heart                   types into it
//   adb shell input keyevent KEYCODE_ENTER       writes it (R12)
//
// `fresh` forgets the first-time line, so it shows again (R25).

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
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.RebusHintMemory
import crossy.ui.RoomScreen
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor

class RebusLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val fresh = intent.getBooleanExtra("fresh", false)
        val prefs = getSharedPreferences(ReactionSettingsStore.PREFS_NAME, MODE_PRIVATE)
        if (fresh) prefs.edit().remove(SharedPrefsRebusHint.KEY).apply()
        val hint: RebusHintMemory = SharedPrefsRebusHint(prefs)
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val store = remember { benchStore() }
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    RoomScreen(store = store, puzzle = BENCH, roomName = "Rebus bench", rebusHint = hint)
                }
            }
        }
    }
}

private const val SELF = "me"
private const val MATE = "ada"
private const val SIZE = 7

private val ACROSS = listOf(
    "Card suit with a pointed top", "Second-largest planet", "What a rebus square holds",
    "Lucky number", "Glowing coal", "Valentine shape", "Ten-letter answer",
)
private val DOWN = listOf(
    "Shining", "Sweet course", "Sixteen-year span", "Number after twelve", "Wall hanging", "Pine tree output", "Two-letter answer",
)

/** An open 7 by 7: every row an across word, every column a down word. */
private val BENCH = ClientPuzzle(
    rows = SIZE,
    cols = SIZE,
    blocks = emptyList(),
    circles = emptyList(),
    clues = Clues(
        across = (0 until SIZE).map { r -> Clue(r + 1, ACROSS[r], (0 until SIZE).map { r * SIZE + it }) },
        down = (0 until SIZE).map { c -> Clue(c + 1, DOWN[c], (0 until SIZE).map { it * SIZE + c }) },
    ),
)

/** Single letters around rebus squares of every length (R20), ink and pencil, one under Ada's puck
 *  (R22), one checked wrong (R23). The cursor starts on the empty top-left square. */
private fun benchStore(): GameStore {
    val values = mapOf(
        1 to "A", 2 to "ST", 3 to "R", 4 to "S", 5 to "E", 6 to "T",
        8 to "ONE", 9 to "N", 10 to "E", 11 to "STAR", 12 to "O", 13 to "K",
        15 to "HEART", 16 to "U", 17 to "D", 18 to "SEVEN", 19 to "I",
        22 to "SIXTEEN", 23 to "R", 24 to "THIRTEEN", 25 to "E", 26 to "D",
        29 to "VALENTINE", 30 to "E", 31 to "A", 33 to "TENLETTERS",
        36 to "B", 37 to "OK", 38 to "E", 40 to "N", 41 to "THREE",
        43 to "A", 44 to "R", 45 to "IN", 47 to "Y",
    )
    val pencil = setOf(18, 37, 44)
    val cells = (0 until SIZE * SIZE).map { i ->
        values[i]?.let { Cell(it, if (i % 3 == 0) MATE else SELF, p = i in pencil) } ?: Cell(null, null)
    }
    val board = Board(
        seq = 40,
        status = GameStatus.ONGOING,
        firstFillAt = "2026-12-20T10:00:00Z",
        completedAt = null,
        abandonedAt = null,
        cells = cells,
        checkedWrongCells = listOf(24),
        checkCount = 1,
        participants = listOf(
            Participant(SELF, "You", "#6F66D4", Role.SOLVER, connected = true),
            Participant(MATE, "Ada", "#DE5722", Role.SOLVER, connected = true),
        ),
        cursors = listOf(Cursor(MATE, 15, Direction.ACROSS)),
        recentCommandIds = emptyList(),
        stats = null,
    )
    return GameStore().also {
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, Role.SOLVER), board)))
    }
}
