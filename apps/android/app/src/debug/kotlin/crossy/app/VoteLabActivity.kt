// The vote lab, debug builds only: the room asks whether to check its puzzle (design/check-vote/UX.md U11), on the app's
// own room over a stand-in for the server, for review and screenshots without a backend. Never a product surface.
//
//   adb shell am start -n party.crossy.app/crossy.app.VoteLabActivity --ei people 6
//     --ei people  2 to 12, the reader among them (3)
//     --es by      other (default) | you, who asks
//     --es others  wait (default) | yes | no | split, how the rest answer once the reader has
//     --ei early   how many of them have answered before that (0)
//     --ez refuse true     the first answer is refused
//     --ez watch true      the reader came after the vote opened
//     --ez message true    a crew is about to be invited, and can be taken back
//     --ez again true      another vote opens four seconds after each ends
//     --ei wait    seconds until the vote opens (2)
//     --es mode    light | dark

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
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CheckVoteCastMessage
import crossy.protocol.CheckVoteClosedMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.ClientMessage
import crossy.protocol.ErrorCode
import crossy.protocol.ErrorMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PuzzleCheckedMessage
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import java.time.Instant
import kotlinx.coroutines.delay

class VoteLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        ThemeEvidence.apply(this, intent)
        val room = CrewsLabRoom(assets, listOf("maya", "theo", "priya"), FixtureCrews("three"), isFinished = false, isUnderWay = true)
        val puzzle = room.puzzle.worded()
        val server = VoteLabServer(puzzle.rows * puzzle.cols, room.store, intent.getIntExtra("people", 3).coerceIn(2, 12))
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            SystemBarsFollow(ground.isDark)
            val scope = rememberCoroutineScope()
            val notices = remember { RoomNoticeModel(Places(scope), "lab") }
            LaunchedEffect(Unit) {
                delay(intent.getIntExtra("wait", 2) * 1_000L)
                if (intent.getBooleanExtra("message", false)) notices.places.post(Copy.crews.invite.inviting(crew = "Sunday crew"), Place.Room("lab"), undo = {})
                do {
                    server.vote(
                        byReader = intent.getStringExtra("by") == "you", others = intent.getStringExtra("others") ?: "wait", early = intent.getIntExtra("early", 0),
                        refuses = intent.getBooleanExtra("refuse", false), watches = intent.getBooleanExtra("watch", false),
                    )
                    delay(4_000)
                } while (intent.getBooleanExtra("again", false))
            }
            CrossyTheme(ground) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
                    RoomScreen(server.store, puzzle, "Loose Change", notices = notices, supportsRoomCheck = true, gameId = "lab")
                }
            }
        }
    }
}

/** Counts one vote as the server does: a strict majority, or thirty seconds. */
private class VoteLabServer(squares: Int, fixture: GameStore, count: Int) {
    private val people = listOf(
        "me" to "Eleanor", "mara" to "Mara Lindqvist-Hughes", "leon" to "Leon", "ana" to "Ana", "greg" to "Greg Olsen", "priya" to "Priya", "tomas" to "Tomás",
        "will" to "Wilhelmina Fitzwilliam-Oyelaran", "sam" to "Sam", "noor" to "Noor", "jules" to "Jules", "ingrid" to "Ingrid",
    ).take(count)
    private var seq = 1
    private val filled = (0 until squares).filter { fixture.render.value.renderValue(it) != null }
    val store = GameStore().also { store ->
        val cells = List(squares) { i -> fixture.render.value.renderValue(i)?.let { Cell(it, people[i % people.size].first) } ?: Cell(null, null) }
        val seats = people.mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i), if (i == 0) Role.HOST else Role.SOLVER, connected = true) }
        store.receive(
            ServerMessage.Welcome(
                WelcomeMessage(
                    1, WelcomeMessage.SelfIdentity("me", Role.HOST),
                    Board(
                        seq = 1, status = GameStatus.ONGOING, firstFillAt = Instant.now().minusSeconds(900).toString(), completedAt = null, abandonedAt = null, cells = cells,
                        checkedWrongCells = emptyList(), checkCount = 0, participants = seats, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                    ),
                ),
            ),
        )
    }

    private fun now(after: Long = 0) = Instant.now().plusSeconds(after).toString()

    suspend fun vote(byReader: Boolean, others: String, early: Int, refuses: Boolean, watches: Boolean) {
        val asker = if (byReader) "me" else "mara"
        val electors = people.map { it.first }.filter { !watches || it != "me" }
        val needed = electors.size / 2 + 1
        val vote = ++seq
        val ballots = linkedMapOf(asker to true)
        store.receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(vote, asker, electors.sorted(), needed, now(30), "o", now())))
        fun cast(id: String, approve: Boolean, command: String = "b") {
            ballots[id] = approve
            store.receive(ServerMessage.CheckVoteCast(CheckVoteCastMessage(++seq, vote, id, approve, command, now())))
        }
        fun close(outcome: String, reason: String?) = store.receive(ServerMessage.CheckVoteClosed(CheckVoteClosedMessage(++seq, vote, outcome, now(), reason)))
        var refusals = if (refuses) 1 else 0
        var heard = store.outbox.size
        var waited = 0L
        val isAnswered = { byReader || watches || "me" in ballots }
        while (waited < 30_000) {
            delay(150)
            waited += 150
            for (sent in store.outbox.drop(heard).also { heard = store.outbox.size }.filterIsInstance<ClientMessage.CastCheckVote>()) {
                val ballot = sent.message
                if (refusals-- > 0) store.receive(ServerMessage.Error(ErrorMessage(ErrorCode.RATE_LIMITED, "slow down", fatal = false, commandId = ballot.commandId)))
                else cast("me", ballot.approve, ballot.commandId)
            }
            val left = electors.filter { it != "me" && it !in ballots }
            val before = ballots.keys.count { it != "me" && it != asker }
            if (left.isNotEmpty() && waited % 900 == 0L && (before < early || isAnswered() && others != "wait")) {
                cast(left.first(), if (others == "split" || others == "wait") ballots.size % 2 == 0 else others == "yes")
            }
            val yes = ballots.count { it.value }
            if (yes >= needed) {
                close("passed", null)
                store.receive(ServerMessage.PuzzleChecked(PuzzleCheckedMessage(++seq, filled.filterIndexed { i, _ -> i % 9 == 4 }, 1, "o", now(), by = asker)))
                return
            }
            if (ballots.size - yes > electors.size - needed) return close("failed", "REJECTED")
        }
        close("failed", "EXPIRED")
    }
}
