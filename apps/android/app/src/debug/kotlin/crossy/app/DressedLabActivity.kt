// The lab of dressed puzzles, debug builds only: a room with one letter to go on a puzzle that its maker had dressed, over
// a stand-in for the server, for review, stills and frame times without a backend. Never a product surface.
//
//   adb shell am start -n party.crossy.app/crossy.app.DressedLabActivity --es puzzle window-box
//     --es puzzle    a file of fixtures/boards: current | window-box | lanterns (default) | quilt | window-box-21 |
//                    window-box-25 | moonrise
//     --es show      one of the website's shows in place of a file: goose | pirates | bees | clocks, and each with a 2
//     --ei finish    seconds until a friend writes the last letter; without it the reader does
//     --ez solved true    the room was solved before the reader came
//     --ei screens   how many TVs are in the room (0)
//     --ez plain true     Plain grid is on
//     --ei perf      how long the ending is, in ms: log its frame times and those of the finish after it (KilnPerf)
//     --es mode      light | dark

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
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.EndgameHost
import crossy.ui.RoomScreen
import crossy.ui.ShareCardAct
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor
import crossy.ui.pictures.RoomDressing
import crossy.ui.reactionNow
import crossy.ui.show.puzzleWithShow
import java.security.MessageDigest
import java.time.Instant
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class DressedLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val files = FOLDER_FILES.filter { it.endsWith(".png") || it.endsWith(".gif") }.map { assets.open("boards/$it").readBytes() }
            .associateBy { file -> MessageDigest.getInstance("SHA-256").digest(file).joinToString("") { "%02x".format(it) } }
        val told = intent.getStringExtra("show")?.let { puzzleWithShow(assets, it) } ?: ProtocolJson.parseToJsonElement(
            assets.open("boards/${intent.getStringExtra("puzzle") ?: "lanterns"}.json").readBytes().decodeToString(),
        ).jsonObject
        val puzzle = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), told.getValue("puzzle"))
        val server = DressedLabServer(
            puzzle, told.getValue("letters").jsonPrimitive.content, isSolved = intent.getBooleanExtra("solved", false), screens = intent.getIntExtra("screens", 0),
        )
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            SystemBarsFollow(ground.isDark)
            var isPlain by remember { mutableStateOf(intent.getBooleanExtra("plain", false)) }
            LaunchedEffect(Unit) {
                if (intent.hasExtra("finish")) {
                    delay(intent.getIntExtra("finish", 0) * 1_000L)
                    val over = SETTLED + intent.getIntExtra("perf", 0) / 1_000.0
                    if (over > SETTLED) KilnPerf(reactionNow(), mapOf("ending" to SETTLED..over, "finish" to over + FINISH_BEGINS..over + FINISH_ENDS)).start(window)
                    server.finish(by = "bee")
                } else {
                    while (!server.hearsTheLastLetter()) delay(50)
                }
            }
            CrossyTheme(ground) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
                    RoomScreen(
                        server.store, puzzle, "A dressed puzzle", endgame = server.endgame, shareCard = remember { ShareCardAct(MainScope()) {} }, onShare = {},
                        dressing = RoomDressing(
                            readPicture = { files[it] },
                            askEnding = {
                                // About as long as a room takes to answer.
                                delay(150)
                                told.getValue("ending")
                            },
                            isPlain = isPlain,
                            onPlain = { isPlain = it },
                        ),
                    )
                }
            }
        }
    }

    private companion object {
        val FOLDER_FILES = listOf("moonrise-board.png", "moonrise.gif")

        /** When an ending begins after the last letter, and which part of the finish after it is timed, in seconds. */
        const val SETTLED = 0.5
        const val FINISH_BEGINS = 1.0
        const val FINISH_ENDS = 3.0
    }
}

/** Three people and a puzzle with its last square to go, or none. */
private class DressedLabServer(puzzle: ClientPuzzle, private val letters: String, isSolved: Boolean, screens: Int) {
    private val people = listOf("you" to "You", "bee" to "Bee", "ada" to "Ada")
    private val last = letters.indices.last { letters[it] != '#' }

    /** Each to a part of the board. */
    private fun solver(cell: Int) = people[(cell / puzzle.cols * 3 / puzzle.rows + cell % puzzle.cols * 2 / puzzle.cols) % 3].first
    private val puzzle = puzzle

    val store = GameStore().also { store ->
        val cells = letters.mapIndexed { i, letter -> if (letter == '#' || (i == last && !isSolved)) Cell(null, null) else Cell("$letter", solver(i)) }
        val board = Board(
            seq = 1, status = if (isSolved) GameStatus.COMPLETED else GameStatus.ONGOING, firstFillAt = Instant.now().minusSeconds(1_260).toString(),
            completedAt = if (isSolved) Instant.now().toString() else null, abandonedAt = null, cells = cells, checkedWrongCells = emptyList(), checkCount = 0,
            participants = people.mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i * 3), if (i == 0) Role.HOST else Role.SOLVER, connected = true) },
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("you", Role.HOST), board)))
    }

    val endgame = EndgameHost(
        keystrokes = {
            val open = letters.indices.filter { letters[it] != '#' }
            RouteResult.Ok(
                KeystrokesResponse(
                    durationSeconds = open.size * 2.0,
                    events = open.mapIndexed { i, cell -> EndgameKeystroke(cell, solver(cell), "${letters[cell]}", i * 2.0, correct = true, first = true) },
                    rows = emptyList(),
                ),
            )
        },
        picks = { RouteResult.Ok(PicksResponse(emptyList(), null, emptyList())) },
    )

    fun finish(by: String, command: String = "last") {
        val at = Instant.now().toString()
        store.receive(ServerMessage.CellSet(CellSetMessage(2, last, "${letters[last]}", by, command, at)))
        store.receive(ServerMessage.GameCompleted(GameCompletedMessage(3, at, Stats(1_260, letters.count { it != '#' }, people.size, 0))))
    }

    /** Whether the reader has written it, which finishes the game. */
    fun hearsTheLastLetter(): Boolean {
        val written = store.outbox.filterIsInstance<ClientMessage.PlaceLetter>().map { it.message }
            .firstOrNull { it.cell == last && it.value == "${letters[last]}" } ?: return false
        finish(by = "you", command = written.commandId)
        return true
    }
}
