// The pencil bench, debug builds only: a live room on a 5 by 5 mini whose board mixes pencil and ink
// (D33), for review and screenshots without a backend. The room is the real RoomScreen over a seeded
// GameStore; the pencil key in the verb row turns pencil on. Not a product surface: the
// release build never carries it. Dark follows the system (`adb shell cmd uimode night yes`).
//
//   adb shell am start -n party.crossy.app/crossy.app.PencilLabActivity [--es state solved] [--es clues styled]
//
// `clues styled` gives the same words clues in italics, bold, superscript and subscript (PROTOCOL.md section 12).

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueRun
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.groundFor
import crossy.ui.RoomScreen
import crossy.ui.copy.CopyRuntime

class PencilLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val solved = intent.getStringExtra("state") == "solved"
        val puzzle = if (intent.getStringExtra("clues") == "styled") BENCH.copy(clues = STYLED) else BENCH
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val store = remember { benchStore(solved) }
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    RoomScreen(store = store, puzzle = puzzle, roomName = "Pencil bench")
                }
            }
        }
    }
}

private const val SELF = "me"
private const val MATE = "ada"
private const val FILL = "HEARTEMBERABUSERESINTREND"

/** A double word square: every row reads the same down its column. */
private val BENCH = ClientPuzzle(
    rows = 5,
    cols = 5,
    blocks = emptyList(),
    circles = emptyList(),
    clues = Clues(
        across = listOf(
            Clue(1, "Valentine shape", listOf(0, 1, 2, 3, 4)),
            Clue(6, "Glowing coal", listOf(5, 6, 7, 8, 9)),
            Clue(7, "Misuse", listOf(10, 11, 12, 13, 14)),
            Clue(8, "Pine tree output", listOf(15, 16, 17, 18, 19)),
            Clue(9, "What's hot right now", listOf(20, 21, 22, 23, 24)),
        ),
        down = listOf(
            Clue(1, "Valentine shape", listOf(0, 5, 10, 15, 20)),
            Clue(2, "Glowing coal", listOf(1, 6, 11, 16, 21)),
            Clue(3, "Misuse", listOf(2, 7, 12, 17, 22)),
            Clue(4, "Pine tree output", listOf(3, 8, 13, 18, 23)),
            Clue(5, "What's hot right now", listOf(4, 9, 14, 19, 24)),
        ),
    ),
)

private fun styled(number: Int, cells: List<Int>, vararg runs: ClueRun) = Clue(number, runs.joinToString("") { it.t }, cells, runs.toList())

private operator fun String.invoke(vararg styles: String) = ClueRun(this, styles.toList())

/** One clue in each style, two that mix them, and one long enough to need the bar's smaller size. */
private val STYLED = Clues(
    across = listOf(
        styled(1, listOf(0, 1, 2, 3, 4), "Le coeur"("i"), ", in "(), "Les Misérables"("i")),
        styled(6, listOf(5, 6, 7, 8, 9), "The last "(), "red"("b"), " one in the fire"()),
        styled(7, listOf(10, 11, 12, 13, 14), "Put x"(), "2"("sup"), " where x"(), "3"("sup"), " should go, say"()),
        styled(8, listOf(15, 16, 17, 18, 19), "It has no H"(), "2"("sub"), "O, for all that it drips"()),
        styled(9, listOf(20, 21, 22, 23, 24), "Hot"("b", "i"), " as 10"(), "6"("sup", "b"), " K"()),
    ),
    down = listOf(
        styled(1, listOf(0, 5, 10, 15, 20), "With 2-Down, what "(), "The Little Match Girl"("i"), " wants, what "(), "Jane Eyre"("i"), " keeps, and what the third verse of "(), "My Old Lamp"("i"), " is about"()),
        styled(2, listOf(1, 6, 11, 16, 21), "What is left of C"(), "6"("sub"), "H"(), "10"("sub"), "O"(), "5"("sub"), " once it has burned"()),
        styled(3, listOf(2, 7, 12, 17, 22), "Treat "(), "very"("i"), " badly"()),
        styled(4, listOf(3, 8, 13, 18, 23), "Violinist's need"()),
        styled(5, listOf(4, 9, 14, 19, 24), "What "(), "everyone"("b"), " is wearing, until they are not"()),
    ),
)

/** Ink in HEART and down its first column, your guesses across EMBER, Ada's pencil in RESIN, a few
 *  squares still empty. Solved: every square filled, the guesses still flagged, drawn in ink. */
private fun benchStore(solved: Boolean): GameStore {
    val ink = setOf(0, 1, 2, 3, 4, 10, 15, 20, 12)
    val minePencil = setOf(5, 6, 7, 8)
    val matePencil = setOf(16, 17, 18)
    val cells = (0 until 25).map { i ->
        val letter = FILL[i].toString()
        when {
            i in ink -> Cell(letter, if (i % 2 == 0) SELF else MATE)
            i in minePencil -> Cell(letter, SELF, p = true)
            i in matePencil -> Cell(letter, MATE, p = true)
            solved -> Cell(letter, SELF, p = i % 3 == 0)
            else -> Cell(null, null)
        }
    }
    val board = Board(
        seq = 40,
        status = if (solved) GameStatus.COMPLETED else GameStatus.ONGOING,
        firstFillAt = "2026-12-15T10:00:00Z",
        completedAt = if (solved) "2026-12-15T10:04:12Z" else null,
        abandonedAt = null,
        cells = cells,
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(
            Participant(SELF, "You", "#6F66D4", Role.SOLVER, connected = true),
            Participant(MATE, "Ada", "#DE5722", Role.SOLVER, connected = true),
        ),
        cursors = emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )
    return GameStore().also {
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, Role.SOLVER), board)))
    }
}
