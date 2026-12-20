// The wire bench, debug builds only: the real RoomScreen over a GameStore fed scripted frames, for
// review and screenshots of the room's recovery paths without a backend. Not a product surface: the
// release build never carries it. Dark follows the stored Appearance, System by default
// (`adb shell cmd uimode night yes`); `--es mode`, `--es day`, `--es night` and `--ez unlocked` store
// the colours first (ThemeEvidence).
//
//   adb shell am start -n dev.crossy.android/crossy.app.WireLabActivity --es state <state>
//
// States:
//   spectator  a spectator's room; Join in seats them as a solver on the spot
//   joined     the same room after Join in: the keyboard and the solver's controls are up
//   vote       a teammate's check vote whose ballot was refused: the ballot controls are free again
//   redial     a square rewritten while the socket was down: the newer letter renders, waiting in
//              the overlay, and nothing is queued for the dead socket
//   rewelcome  the same room once the reconnect welcome lands: the older write is re-sent first
//   playback   a finished room whose replay is paused on a shown word, with one TV connected
//   solve      four people mid-solve, three friends' cursors on the board, no strip (theme review)
//
// A strip under the room prints what the store holds that the room does not draw yet: the sync
// state, the overlay, the frames queued to send, the playback and the screen count.

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.ErrorCode
import crossy.protocol.ErrorMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PlaybackState
import crossy.protocol.PlaybackWord
import crossy.protocol.Role
import crossy.protocol.RoomPlayback
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.groundFor
import crossy.ui.RoomScreen
import crossy.ui.copy.CopyRuntime
import java.time.Instant
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

class WireLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val state = intent.getStringExtra("state") ?: "spectator"
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val store = remember { benchStore(state) }
            val scope = rememberCoroutineScope()
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    Column(Modifier.fillMaxSize()) {
                        Box(Modifier.weight(1f)) {
                            RoomScreen(
                                store = store,
                                puzzle = BENCH,
                                roomName = "Wire bench",
                                // The REST promotion answers at once here; the store seats self as
                                // it would on the server's confirmed role.
                                onJoinIn = { scope.launch { store.joinIn { Role.SOLVER } } },
                            )
                        }
                        if (state != "solve") StoreStrip(store)
                    }
                }
            }
        }
    }
}

/** What the store holds, in plain text, for the screenshot's reader. */
@Composable
private fun StoreStrip(store: GameStore) {
    val model by store.render.collectAsState()
    val self = model.participants.firstOrNull { it.userId == model.selfUserId }
    val lines = buildList {
        add("sync ${model.sync.wire}  ·  you are ${self?.role?.name?.lowercase() ?: "?"}  ·  seq ${model.seq}")
        add("overlay " + model.overlay.joinToString { "${it.commandId} ${it.value ?: "clear"}@${it.cell}" }.ifEmpty { "empty" })
        add("to send " + store.outbox.joinToString { frame -> describe(frame) }.ifEmpty { "nothing" })
        model.checkVote?.let { add("vote by ${it.by}, ballot in flight: ${model.pendingVoteCommandId ?: "none"}") }
        val p = model.playback
        add(
            "playback " + (p?.let { "rev ${it.rev} ${it.state.name.lowercase()} at row ${it.row} by ${it.by}" + (it.word?.let { w -> ", showing ${w.num} ${w.dir.name.lowercase()}" } ?: "") } ?: "none") +
                "  ·  screens ${model.screens}",
        )
    }
    Text(
        text = lines.joinToString("\n"),
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        fontFamily = FontFamily.Monospace,
        fontSize = 11.sp,
        lineHeight = 15.sp,
    )
}

private fun describe(frame: ClientMessage): String = when (frame) {
    is ClientMessage.PlaceLetter -> "placeLetter ${frame.message.commandId}"
    is ClientMessage.ClearCell -> "clearCell ${frame.message.commandId}"
    else -> frame.type
}

private const val SELF = "me"
private const val ADA = "ada"
private const val BEN = "ben"
private const val CLEO = "cleo"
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

private fun board(
    selfRole: Role,
    filled: (Int) -> Boolean,
    status: GameStatus = GameStatus.ONGOING,
    playback: RoomPlayback? = null,
    screens: Int = 0,
    friends: List<Participant> = emptyList(),
    cursors: List<Cursor> = emptyList(),
): Board = Board(
    seq = 40,
    status = status,
    firstFillAt = "2026-12-15T10:00:00Z",
    completedAt = if (status == GameStatus.COMPLETED) "2026-12-15T10:21:40Z" else null,
    abandonedAt = null,
    cells = (0 until 25).map { i -> if (filled(i)) Cell(FILL[i].toString(), if (i % 3 == 0) ADA else BEN) else Cell(null, null) },
    checkedWrongCells = emptyList(),
    checkCount = 0,
    participants = listOf(
        Participant(ADA, "Ada", "#DE5722", Role.HOST, connected = true),
        Participant(BEN, "Ben", "#1D9E75", Role.SOLVER, connected = true),
        Participant(SELF, "You", "#6F66D4", selfRole, connected = true),
    ) + friends,
    cursors = cursors,
    recentCommandIds = emptyList(),
    stats = if (status == GameStatus.COMPLETED) Stats(1300, 60, 3, 0, activeSolveSeconds = 1300, sittingCount = 1) else null,
    playback = playback,
    screens = screens,
)

private fun welcome(selfRole: Role, board: Board) =
    ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, selfRole), board))

private fun benchStore(state: String): GameStore {
    val store = GameStore()
    when (state) {
        "solve" -> {
            val cleo = Participant(CLEO, "Cleo", "#C2497D", Role.SOLVER, connected = true)
            val filled = setOf(0, 1, 2, 3, 4, 5, 6, 10, 11, 15, 20, 7, 12)
            store.receive(
                welcome(
                    Role.SOLVER,
                    board(
                        Role.SOLVER,
                        { it in filled },
                        friends = listOf(cleo),
                        cursors = listOf(
                            Cursor(ADA, 8, Direction.ACROSS),
                            Cursor(BEN, 16, Direction.DOWN),
                            Cursor(CLEO, 23, Direction.ACROSS),
                        ),
                    ),
                ),
            )
        }
        "joined" -> {
            store.receive(welcome(Role.SPECTATOR, board(Role.SPECTATOR, { it < 12 })))
            runBlocking { store.joinIn { Role.SOLVER } }
        }
        "vote" -> {
            store.receive(welcome(Role.SOLVER, board(Role.SOLVER, { it != 24 })))
            val expires = Instant.now().plusSeconds(25).toString()
            store.receive(
                ServerMessage.CheckVoteOpened(
                    CheckVoteOpenedMessage(41, ADA, listOf(ADA, BEN, SELF), 2, expires, "c-open", Instant.now().toString()),
                ),
            )
            store.castCheckVote(approve = true, commandId = "ballot")
            // The ballot was refused before it counted: the controls must be free for another go.
            store.receive(ServerMessage.Error(ErrorMessage(ErrorCode.RATE_LIMITED, "slow down", fatal = false, commandId = "ballot")))
        }
        "redial", "rewelcome" -> {
            val start = board(Role.SOLVER, { it < 5 || it == 10 })
            store.receive(welcome(Role.SOLVER, start))
            store.placeLetter(6, "N", commandId = "older")
            store.connectionLost()
            store.placeLetter(6, "M", commandId = "newer")
            if (state == "rewelcome") store.receive(welcome(Role.SOLVER, start))
        }
        "playback" -> {
            val shown = RoomPlayback(8, 8, "212-4be1a09c", 14, PlaybackState.PAUSED, ADA, PlaybackWord(Direction.ACROSS, 7))
            store.receive(welcome(Role.SOLVER, board(Role.SOLVER, { true }, GameStatus.COMPLETED, shown, screens = 1)))
        }
        else -> store.receive(welcome(Role.SPECTATOR, board(Role.SPECTATOR, { it < 12 })))
    }
    return store
}
