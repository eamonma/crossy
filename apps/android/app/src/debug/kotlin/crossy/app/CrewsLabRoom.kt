// A crew's room for the crews lab: the app's own RoomScreen over a room of the endgame fixtures, with the
// fixture's people taken for the crew's. It opens with a place for each of them, or stands at its finish.

package crossy.app

import android.content.res.AssetManager
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.EndgameWire
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PlayerConnectedMessage
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.EndgameHost
import crossy.ui.RoomAnalysis
import crossy.ui.RoomMomentum
import java.time.Instant
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

/** [people]: who else is in the room, by the ids of FixtureCrews. [isLate]: the reader came after the finish, and
 *  the replay is not theirs. */
internal class CrewsLabRoom(
    assets: AssetManager, people: List<String>, fixtures: FixtureCrews, private val isFinished: Boolean, isLate: Boolean = false,
) {
    private val ids = listOf(FixtureCrews.YOU) + people
    private val root = ids.foldIndexed(assets.open("endgame/four.json").bufferedReader().readText()) { i, text, id ->
        text.replace("\"fixture-user-${i + 1}\"", "\"$id\"")
    }.let { ProtocolJson.parseToJsonElement(it).jsonObject }
    private val seats = root.getValue("members").jsonArray.map { it.jsonObject }.take(ids.size).indices.map { i ->
        Participant(
            ids[i], fixtures.nameOf(ids[i]), fixtures.colorOf(ids[i]), if (i == 0) Role.HOST else Role.SOLVER,
            // Whoever starts a game is there first.
            connected = isFinished || i == 0,
        )
    }

    val puzzle: ClientPuzzle = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), root.getValue("puzzle"))
    private val keystrokes = root.getValue("keystrokes").toString()
    private val picks = root.getValue("picks").toString()
    val endgame = EndgameHost(
        keystrokes = { if (isLate) RouteResult.Forbidden else RouteResult.Ok(EndgameWire.readKeystrokes(keystrokes)!!) },
        picks = { EndgameWire.readPicksResponse(picks)?.let { RouteResult.Ok(it) } ?: RouteResult.Absent },
    )

    /** Who put each square right first, as the server's analysis says. */
    val analysis = EndgameWire.readKeystrokes(keystrokes)!!.let { played ->
        RoomAnalysis(
            owners = played.events.filter { it.first }.associate { it.cell to it.userId },
            momentum = RoomMomentum(played.durationSeconds, List(60) { 0.5 + 0.5 * sin(it / 6.0) }), turningPoint = null, titles = emptyList(),
        )
    }

    val store = GameStore().also { store ->
        val letters = HashMap<Int, String>()
        if (isFinished) for (e in EndgameWire.readKeystrokes(keystrokes)!!.events) {
            val value = e.value
            if (value == null) letters.remove(e.cell) else letters[e.cell] = value
        }
        val start = Instant.now().minusSeconds(3_600)
        val board = Board(
            seq = 1,
            status = if (isFinished) GameStatus.COMPLETED else GameStatus.ONGOING,
            firstFillAt = start.toString().takeIf { isFinished },
            completedAt = start.plusSeconds(1_670).toString().takeIf { isFinished },
            abandonedAt = null,
            cells = List(puzzle.rows * puzzle.cols) { i -> Cell(letters[i], ids[0].takeIf { i in letters }) },
            checkedWrongCells = emptyList(), checkCount = 0, participants = seats, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(FixtureCrews.YOU, Role.HOST), board)))
    }

    /** The others come in one at a time, the last of them never. */
    suspend fun fill() {
        if (isFinished) return
        for (seat in seats.drop(1).dropLast(1)) {
            delay(1_500)
            store.receive(ServerMessage.PlayerConnected(PlayerConnectedMessage(seat.userId, seat.displayName, seat.color, seat.role)))
        }
    }
}

/** The room a waiting room of the lab has become: empty, live, and with whoever waited in it. */
internal fun slopLabStore(): GameStore = GameStore().apply {
    // A colour names its place in the roster.
    val people = listOf(FixtureCrews.YOU to "Ada Lovelace", "maya" to "Maya Lindqvist").mapIndexed { i, (id, name) ->
        Participant(id, name, "#00000$i", if (i == 0) Role.HOST else Role.SOLVER, connected = true)
    }
    val puzzle = FixtureSlop.PUZZLE
    val board = Board(
        seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(puzzle.rows * puzzle.cols) { Cell(null, null) },
        checkedWrongCells = emptyList(), checkCount = 0, participants = people, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
    )
    receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(FixtureCrews.YOU, Role.HOST), board)))
}
