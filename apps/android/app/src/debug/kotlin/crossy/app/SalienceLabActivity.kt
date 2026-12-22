// The salience bench, debug builds only: a busy room, you and four friends with their stickers, on a
// clue that names other clues (design/solve/SALIENCE.md), for review, screenshots and frame times
// without a backend. The room is the real RoomScreen over a seeded GameStore and a synthetic puzzle
// (fixtures/endgame). Not a product surface: the release build never carries it. Dark follows the system.
//
//   adb shell am start -n dev.crossy.android/crossy.app.SalienceLabActivity \
//       [--es clue plain|one|three|starred] [--ez room false] [--ez outlined true] [--ez call true]
//
// `room false` is the board with the rule off. `perf` walks the cursor round the 21 by 21 and logs what
// each move costs the UI thread, under the tag SaliencePerf: `arrow` inside a word, `clue` to the next,
// and `none`, no move at all, for what the stickers and the clock cost by themselves.
//
//   adb shell am start -n dev.crossy.android/crossy.app.SalienceLabActivity --es clue one --es perf clue
//   adb logcat -s SaliencePerf

package crossy.app

import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.FrameMetrics
import android.view.KeyEvent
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
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ProtocolJson
import crossy.protocol.ReactionMessage
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.BoardMarkStyle
import crossy.ui.CrossyTheme
import crossy.ui.RoomScreen
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class SalienceLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val clue = intent.getStringExtra("clue") ?: "one"
        val perf = intent.getStringExtra("perf")
        val room = SalienceBench(assets.open("endgame/${if (perf == null) "four" else "big"}.json").bufferedReader().readText(), clue, everywhere = perf != null)
        val makesRoom = intent.getBooleanExtra("room", true)
        val markStyle = BoardMarkStyle.of(outlined = intent.getBooleanExtra("outlined", false))
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    RoomScreen(
                        store = room.store,
                        puzzle = room.puzzle,
                        roomName = "Salience bench",
                        markStyle = markStyle,
                        makesRoom = makesRoom,
                    )
                }
            }
        }
        // Once the room is listening. A sticker leaves in five seconds; these keep coming.
        lifecycleScope.launch {
            delay(1_500)
            while (true) {
                room.react()
                delay(4_500)
            }
        }
        if (intent.getBooleanExtra("call", false)) lifecycleScope.launch {
            delay(3_000)
            room.call()
        }
        if (perf != null) measure(perf, "$clue room=$makesRoom")
    }

    /** Two hundred moves a tenth of a second apart: for each, the slowest frame's UI thread time
     *  (input, animation, layout and draw) and all its frames' together. */
    private fun measure(kind: String, name: String) {
        val thread = HandlerThread("salience-perf").apply { start() }
        val lock = Any()
        var frames = mutableListOf<Double>()
        window.addOnFrameMetricsAvailableListener({ _, m, _ ->
            val ui = listOf(
                FrameMetrics.INPUT_HANDLING_DURATION, FrameMetrics.ANIMATION_DURATION,
                FrameMetrics.LAYOUT_MEASURE_DURATION, FrameMetrics.DRAW_DURATION,
            ).sumOf { m.getMetric(it) } / 1e6
            synchronized(lock) { frames += ui }
        }, Handler(thread.looper))
        lifecycleScope.launch {
            delay(4_000)
            val slowest = mutableListOf<Double>()
            val all = mutableListOf<Double>()
            for (move in 0 until WARM + MOVES) {
                synchronized(lock) { frames = mutableListOf() }
                val key = when (kind) {
                    "arrow" -> if (move / 3 % 2 == 0) KeyEvent.KEYCODE_DPAD_RIGHT else KeyEvent.KEYCODE_DPAD_LEFT
                    else -> KeyEvent.KEYCODE_TAB
                }
                if (kind != "none") {
                    dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key))
                    dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key))
                }
                delay(100)
                val seen = synchronized(lock) { frames }
                if (move >= WARM && seen.isNotEmpty()) {
                    slowest += seen.max()
                    all += seen.sum()
                }
            }
            fun line(values: List<Double>): String = values.sorted().let { v ->
                fun at(p: Double) = "%.2f".format(v[((v.size - 1) * p).toInt()])
                "p50=${at(0.5)} p90=${at(0.9)} max=${at(1.0)}"
            }
            Log.i("SaliencePerf", "$kind $name moves=${slowest.size} slowest frame ${line(slowest)} all frames ${line(all)}")
        }
    }

    private companion object {
        const val WARM = 100
        const val MOVES = 200
    }
}

private const val SELF = "me"

/** Late in a solve: most letters in, a few in pencil, four friends about the board and one of them on
 *  an entry the clues name. You start on 1 Across, whose text is the bench's. */
private class SalienceBench(fixture: String, clue: String, everywhere: Boolean) {
    private val root = ProtocolJson.parseToJsonElement(fixture).jsonObject
    private val given = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), root.getValue("puzzle"))
    private val letters: Map<Int, String> = root.getValue("keystrokes").jsonObject.getValue("events").jsonArray
        .map { it.jsonObject }.filter { it.getValue("correct").jsonPrimitive.boolean }
        .associate { it.getValue("cell").jsonPrimitive.int to it.getValue("value").jsonPrimitive.content }

    private val across = given.clues.across

    /** The entry with that number on the 15 by 15, or the next one there is on the 21 by 21. */
    private fun entry(number: Int): Clue = across.first { it.number >= number }
    private fun square(number: Int, at: Int): Int = entry(number).cellIndices.let { it[at.coerceAtMost(it.size - 1)] }

    private val text = when (clue) {
        "plain" -> "Fit of pique"
        "three" -> "With 18-, 37- and 64-Across, what a good room makes"
        "starred" -> "What the answers to the starred clues share"
        else -> "See ${entry(35).number}-Across"
    }

    val puzzle: ClientPuzzle = given.copy(
        clues = Clues(
            across = across.map { c ->
                val star = if (c.number in STARRED) "*" else ""
                c.copy(text = if (c.number == 1 || everywhere) text else "${star}Clue for ${c.number} across")
            },
            down = given.clues.down.map { it.copy(text = if (everywhere) text else "Clue for ${it.number} down") },
        ),
    )

    private val friends = listOf(
        Participant("mara", "Mara", "#000002", Role.SOLVER, connected = true),
        Participant("ivo", "Ivo", "#000001", Role.SOLVER, connected = true),
        Participant("sena", "Sena", "#000005", Role.SOLVER, connected = true),
        Participant("dario", "Dario", "#000003", Role.SOLVER, connected = true),
    )

    private val seats: List<Cursor> = listOf(
        Cursor("mara", square(35, 2), Direction.DOWN),
        Cursor("ivo", square(25, 1), Direction.ACROSS),
        Cursor("sena", square(48, 1), Direction.ACROSS),
        Cursor("dario", square(37, 0), Direction.DOWN),
    )

    val store = GameStore().also { store ->
        val pencil = entry(35).cellIndices.take(2) + entry(64).cellIndices.drop(3) + entry(26).cellIndices.take(3)
        val open = given.clues.down.filter { it.number % 9 == 4 }.flatMap { it.cellIndices }.toSet() + entry(1).cellIndices
        val cells = (0 until given.rows * given.cols).map { i ->
            letters[i]?.takeIf { i !in open }?.let { Cell(it, friends[i % 4].userId, p = i in pencil) } ?: Cell(null, null)
        }
        val board = Board(
            seq = 90,
            status = GameStatus.ONGOING,
            firstFillAt = "2026-12-22T10:00:00Z",
            completedAt = null,
            abandonedAt = null,
            cells = cells,
            checkedWrongCells = listOf(square(16, 1)),
            checkCount = 1,
            participants = friends + Participant(SELF, "You", "#000004", Role.SOLVER, connected = true),
            cursors = seats,
            recentCommandIds = emptyList(),
            stats = null,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, Role.SOLVER), board)))
    }

    fun react() {
        val stickers = listOf(
            Triple("ivo", "🔥", square(18, 3)),
            Triple("sena", "👀", square(52, 1)),
            Triple("dario", "🎉", square(36, 0)),
            Triple("mara", "😂", square(66, 2)),
        )
        for ((who, emoji, cell) in stickers) store.receive(ServerMessage.Reaction(ReactionMessage(who, emoji, cell)))
    }

    fun call() = store.receive(ServerMessage.Flare(FlareNotice("sena", square(48, 1), Direction.ACROSS)))

    private companion object {
        /** About a quarter of the open squares. */
        val STARRED = setOf(14, 22, 25, 31, 34, 44, 48, 49, 54, 67, 68)
    }
}
