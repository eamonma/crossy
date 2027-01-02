// The hands bench, debug builds only: a live room whose letters were written by nobody (MadeUpHands), in the real
// RoomScreen over a store that was handed a welcome, for stills and for timing the board. Not a product surface.
//
//   adb shell am start -n party.crossy.app/crossy.app.HandsLabActivity \
//       --es state some|full|typed|solved|finish [--ei size 21] [--es board lanterns] [--ez pinch true]
//
//   some     typed and written together, guesses among both and some marked wrong (the default)
//   full     every square written; typed is the same board in print
//   solved   a room opened after its finish, with a play log
//   finish   a room of the titles fixtures, written by hand and solved two seconds in: its titles fire the board
//   board    one of fixtures/boards, which its maker dressed: some, full or typed, and finish plays what it ends with
//   show     one of the website's lab puzzles that end with a show, as board is
//   pinch    two fingers go out and in on the board for six seconds, and the frame times are logged (HandsPerf)

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.protocol.WireTitles
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.EndgameHost
import crossy.ui.RoomScreen
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor
import crossy.ui.pictures.RoomDressing
import crossy.ui.show.puzzleWithShow
import crossy.ui.toColor
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class HandsLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val state = intent.getStringExtra("state") ?: "some"
        fun asset(name: String) = assets.open(name).bufferedReader().readText()
        val dressed = intent.getStringExtra("board")?.let { asset("boards/$it.json") } ?: intent.getStringExtra("show")?.let { puzzleWithShow(assets, it)!!.toString() }
        val bench = when {
            dressed != null -> HandsBench.dressed(dressed, state)
            state == "finish" -> HandsBench.of(TitlesLabRoom.read(asset("titles/rooms.json"), intent.getStringExtra("room") ?: "five-quick")!!)
            else -> HandsBench.made(intent.getIntExtra("size", 15), state)
        }
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val store = remember { bench.store(isFinishing = state == "finish") }
            LaunchedEffect(Unit) {
                if (state != "finish") return@LaunchedEffect
                delay(2_000)
                bench.lastLetter?.let(store::receive)
                store.receive(ServerMessage.GameCompleted(GameCompletedMessage(seq = 42, at = FINISHED, stats = bench.stats)))
            }
            CrossyTheme(ground) {
                Box(Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()).windowInsetsPadding(WindowInsets.safeDrawing)) {
                    RoomScreen(store, bench.puzzle, "Hands", endgame = remember { bench.endgame() }, dressing = bench.dressing)
                }
            }
        }
        if (intent.getBooleanExtra("pinch", false)) HandsPerf(this, "$state ${bench.puzzle.rows}").start()
    }
}

private const val STARTED = "2027-01-01T10:00:00Z"
private const val FINISHED = "2027-01-01T10:12:34Z"

/** A puzzle, who is in its room and what stands in it. */
private class HandsBench(
    val puzzle: ClientPuzzle, val people: List<Participant>, val cells: List<Cell>, val status: GameStatus = GameStatus.ONGOING,
    val wrong: List<Int> = emptyList(), val titles: WireTitles? = null, val dressing: RoomDressing = RoomDressing.NONE,
) {
    val stats = Stats(solveTimeSeconds = 754, totalEvents = cells.count { it.v != null }, participantCount = people.size, checkCount = 0)

    /** Somebody writes it as the finish begins. */
    val lastLetter: ServerMessage? = if (status == GameStatus.COMPLETED) null else cells.indices.lastOrNull { cells[it].v != null }?.let { cell ->
        cells[cell].let { ServerMessage.CellSet(CellSetMessage(seq = 41, cell, it.v, by = it.by!!, commandId = "last", at = FINISHED, hand = it.h)) }
    }

    fun store(isFinishing: Boolean) = GameStore().also {
        val last = (lastLetter as? ServerMessage.CellSet)?.message?.cell.takeIf { isFinishing }
        val board = Board(
            seq = 40, status = status, firstFillAt = STARTED, completedAt = FINISHED.takeIf { status == GameStatus.COMPLETED }, abandonedAt = null,
            cells = cells.mapIndexed { cell, held -> if (cell == last) Cell(null, null) else held }, checkedWrongCells = wrong, checkCount = if (wrong.isEmpty()) 0 else 1, participants = people, cursors = emptyList(),
            recentCommandIds = emptyList(), stats = stats.takeIf { status == GameStatus.COMPLETED },
        )
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(people.first().userId, Role.SOLVER), board)))
    }

    /** A keystroke for each letter, in the order of the squares. */
    fun endgame() = EndgameHost(
        keystrokes = {
            val events = cells.withIndex().filter { it.value.v != null }.mapIndexed { i, (cell, held) ->
                EndgameKeystroke(cell, held.by!!, held.v, atSeconds = i * 3.0, correct = true, first = true)
            }
            RouteResult.Ok(KeystrokesResponse(events.size * 3.0, events, emptyList()))
        },
        picks = { RouteResult.Ok(PicksResponse(emptyList(), titles)) },
    )

    companion object {
        private const val WORDS = "HANDWRITINGQUICKFOXJUMPSOVERLAZYBED"
        private val PEOPLE = listOf("me" to "You", "ada" to "Ada", "bo" to "Bo", "cleo" to "Cleo")
        private val COLOURS = listOf("#6F66D4", "#DE5722", "#2B9C8F", "#D9A400")

        private fun hand(letter: String, cell: Int) = MadeUpHands.text(letter.first(), seed = cell % 9 + 1)

        fun made(size: Int, state: String): HandsBench {
            val blocks = (0 until size * size).filter { it / size % 4 == 3 && it % size % 4 == 3 }.toSet()
            val puzzle = ClientPuzzle(size, size, blocks.toList(), circles = emptyList(), clues = Clues(runs(size, blocks, 1), runs(size, blocks, size)))
            return of(puzzle, (0 until size * size).filter { it !in blocks }.associateWith { WORDS[it % WORDS.length].toString() }, state)
        }

        fun dressed(told: String, state: String): HandsBench {
            val sample = ProtocolJson.parseToJsonElement(told).jsonObject
            val letters = sample.getValue("letters").jsonPrimitive.content.withIndex().filter { it.value != '#' }.associate { it.index to "${it.value}" }
            val dressing = RoomDressing(readPicture = { null }, askEnding = { sample.getValue("ending") })
            return of(ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), sample.getValue("puzzle")), letters, state, dressing)
        }

        private fun of(puzzle: ClientPuzzle, letters: Map<Int, String>, state: String, dressing: RoomDressing = RoomDressing.NONE): HandsBench {
            val isWhole = state == "solved" || state == "finish"
            val isSome = state == "some"
            val cells = List(puzzle.rows * puzzle.cols) { cell ->
                val letter = letters[cell]
                if (letter == null || !isWhole && cell == letters.keys.max() || isSome && cell % 5 == 4) return@List Cell(null, null)
                Cell(
                    letter, PEOPLE[cell / 2 % PEOPLE.size].first, p = isSome && cell % 11 == 6,
                    h = if (state == "typed" || isSome && cell % 3 == 1) null else hand(letter, cell),
                )
            }
            return HandsBench(
                puzzle, PEOPLE.mapIndexed { i, (id, name) -> Participant(id, name, COLOURS[i], Role.SOLVER, connected = true) }, cells,
                status = if (state == "solved") GameStatus.COMPLETED else GameStatus.ONGOING,
                wrong = if (isSome) cells.indices.filter { cells[it].v != null && it % 13 == 2 }.take(6) else emptyList(), dressing = dressing,
            )
        }

        fun of(room: TitlesLabRoom) = HandsBench(
            room.puzzle, room.people.map { Participant(it.userId, it.name, it.wireColor, Role.SOLVER, connected = true) },
            room.owners().let { owners ->
                List(room.puzzle.rows * room.puzzle.cols) { cell ->
                    room.letters[cell]?.let { Cell(it, owners[cell] ?: room.people.first().userId, h = hand(it, cell)) } ?: Cell(null, null)
                }
            },
            titles = room.titles,
        )

        /** A clue for every run of two squares or more, [step] from one square to the next, each numbered by its first. */
        private fun runs(size: Int, blocks: Set<Int>, step: Int): List<Clue> {
            fun isOpen(cell: Int) = cell in 0 until size * size && cell !in blocks
            fun next(cell: Int) = (cell + step).takeIf { isOpen(it) && (step != 1 || it % size != 0) }
            fun begins(cell: Int) = isOpen(cell) && ((if (step == 1) cell % size == 0 else cell < size) || !isOpen(cell - step)) && next(cell) != null
            return (0 until size * size).filter(::begins).map { first ->
                Clue(first + 1, "Written by nobody, from square ${first + 1}", generateSequence(first, ::next).toList())
            }
        }
    }
}
