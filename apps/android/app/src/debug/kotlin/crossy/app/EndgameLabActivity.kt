// The endgame's review lab (debug builds only): the surface mounted on a synthetic room with no
// backend, the Android twin of the web's `?demo=endgame`. It draws the real room bar and the real
// EndgameRoom over apps/android/fixtures/endgame, which the debug build packs as assets. Release
// builds carry neither this activity nor the rooms.
//
//   adb shell am start -n dev.crossy.android/crossy.app.EndgameLabActivity \
//       --es room seven --es form play
//
//   room   four | seven | big | solo | sittings          (default four)
//   form   play | list | rest | loading                  (default play)
//
// `list` is a person who joined after the game completed: the picks with no keystrokes. Reduced
// motion is the system's own switch (animator duration scale 0), read when the room opens.

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import crossy.protocol.ClientPuzzle
import crossy.protocol.EndgameWire
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.store.SyncState
import crossy.store.endgame.EndgameData
import crossy.ui.CrossyTheme
import crossy.ui.EndgamePerson
import crossy.ui.EndgameRoom
import crossy.ui.GridGround
import crossy.ui.RoomBar
import crossy.ui.copy.CopyRuntime
import crossy.ui.rememberReduceMotion
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant

class EndgameLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val key = intent.getStringExtra("room") ?: "four"
        val form = intent.getStringExtra("form") ?: "play"
        val root = ProtocolJson.parseToJsonElement(assets.open("endgame/$key.json").bufferedReader().readText()).jsonObject
        val puzzle = ProtocolJson.decodeFromJsonElement(ClientPuzzle.serializer(), root.getValue("puzzle"))
        val members = root.getValue("members").jsonArray.map {
            val o = it.jsonObject
            Triple(o.getValue("userId").jsonPrimitive.content, o.getValue("name").jsonPrimitive.content, o.getValue("color").jsonPrimitive.content)
        }
        val name = root.getValue("name").jsonPrimitive.content
        val keystrokes = EndgameWire.readKeystrokes(root.getValue("keystrokes").toString())!!
        val picks = EndgameWire.readPicks(root.getValue("picks").toString())!!
        val data = when (form) {
            "list" -> EndgameData.List(picks)
            "rest" -> EndgameData.Rest
            "loading" -> EndgameData.Loading
            else -> EndgameData.Play(keystrokes, picks)
        }
        // The finished board as the game view holds it: the last letter standing in each square.
        val letters = HashMap<Int, String>()
        for (e in keystrokes.events) if (e.value == null) letters.remove(e.cell) else letters[e.cell] = e.value!!
        val participants = members.mapIndexed { i, (id, who, color) ->
            Participant(id, who, color, if (i == 0) Role.HOST else Role.SOLVER, connected = true)
        }
        val firstFill = Instant.parse("2026-12-10T20:00:00Z")
        val finish = firstFill.plusMillis((keystrokes.durationSeconds * 1000).toLong())
        setContent {
            val ground = if (isSystemInDarkTheme()) GridGround.OBSERVATORY else GridGround.STUDIO
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    Column(Modifier.fillMaxSize()) {
                        RoomBar(
                            title = name,
                            participants = participants,
                            cursors = emptyMap(),
                            selfUserId = members.first().first,
                            sync = SyncState.LIVE,
                            status = GameStatus.COMPLETED,
                            firstFillAt = firstFill.toString(),
                            freezeAt = finish.toString(),
                            ground = ground,
                            company = if (members.size == 1) "solo" else "together",
                        )
                        EndgameRoom(
                            puzzle = puzzle,
                            data = data,
                            roster = members.map { (id, who, color) -> EndgamePerson(id, who, color) },
                            letters = letters,
                            ground = ground,
                            reduceMotion = rememberReduceMotion(),
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}
