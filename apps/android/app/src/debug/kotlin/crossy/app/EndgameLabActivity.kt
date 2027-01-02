// The endgame's review lab (debug builds only): the surface mounted on a synthetic room with no
// backend, the Android twin of the web's `?demo=endgame`. It draws the real room bar and the real
// EndgameRoom over apps/android/fixtures/endgame, which the debug build packs as assets. Release
// builds carry neither this activity nor the rooms.
//
//   adb shell am start -n party.crossy.app/crossy.app.EndgameLabActivity \
//       --es room seven --es form play
//
//   room   four | seven | big | solo | sittings          (default four)
//   form   play | list | rest | loading                  (default play)
//   live   1: as at a live finish, the reader's own squares lit under the sentence that says what
//          everyone was like (invented, FixturePersonalities)
//   perf   1: the frame times of the replay's first seconds, a baseline for KilnPerf's
//
// The titles reveal over a room of apps/android/fixtures/titles, the finished board at rest:
//
//   adb shell am start -n party.crossy.app/crossy.app.EndgameLabActivity \
//       --es titles five-quick --es scene tv|remote|solo [--es viewer zoe] [--ef at 12.5]
//
//   titles  a room key in titles/rooms.json (solo-daily for a solver alone)
//   scene   how this phone stages them (default remote); viewer, whose phone it is (default the
//           first person the first title names); at, the reveal held at that second for a still
//   finish  1: the live finish first, the board fired to bisque in place of the bloom, then the
//           reveal (finishAt holds the finish's wave at that second for a still)
//   extra   slow-cooker: a squareless room title added last, its animal on a spare tile
//   moment  the index of a title whose moment the Marquee plays again once the reveal is over, held
//           at momentAt
//   atName  a named moment in place of at: lead, thrown, beat, pour, named (of the title at index
//           card, default 0), closing, quietglaze, rest
//   perf    1: with finish, logs each frame's time (FrameMetrics) through the finish's wave and the
//           closing wave, tagged KilnPerf, and a summary of each once it ends
//
// The squares' owners in these rooms are invented: each across answer one person's.
//
// With a TV paired in the room, the phone remote over a stand-in party: the room's TV count is one,
// and every movePlayback this phone sends comes straight back as the room's notice, as the session
// would echo it. Nobody else presses and no TV paces, so a hold at a pick lapses after its wait.
//
//   adb shell am start -n party.crossy.app/crossy.app.EndgameLabActivity --es room seven --es party tv
//
// `--es party other` is a room that plays rows this phone does not have.
//
// `list` is a person who joined after the game completed: the picks with no keystrokes. Reduced
// motion follows the device setting. Reactions echo locally and the share-card action reports
// its invocation, so neither requires a live room or a signed-in account.

package crossy.app

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.design.crosstopher.FinishWake
import crossy.design.crosstopher.FinishWakeBeats
import crossy.design.crosstopher.FinishWakeChooser
import crossy.protocol.ClientPuzzle
import crossy.protocol.EndgameWire
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ProtocolJson
import crossy.protocol.PlaybackMessage
import crossy.protocol.PlaybackVia
import crossy.protocol.Role
import crossy.protocol.RoomPlayback
import crossy.store.PartyFrame
import crossy.ui.EndgameRemote
import crossy.store.SyncState
import crossy.store.endgame.EndgameData
import crossy.store.endgame.OpeningSlot
import crossy.store.endgame.RoomOpening
import crossy.ui.CrossyTheme
import crossy.ui.EndgamePerson
import crossy.ui.EndgameRoom
import crossy.ui.EndgamePeople
import crossy.ui.KilnFinish
import crossy.ui.TitlesStaging
import crossy.store.endgame.Reveal
import crossy.ui.FinishWakeLayer
import crossy.ui.GridGeometry
import crossy.ui.groundFor
import crossy.ui.ReactionBook
import crossy.ui.ReactionSticker
import crossy.ui.ReactionStickerLayer
import crossy.ui.RoomBar
import crossy.ui.ShareCardAct
import crossy.ui.copy.CopyRuntime
import crossy.ui.personalities.PersonalitiesStaging
import crossy.ui.reactionNow
import crossy.ui.rememberReduceMotion
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant

class EndgameLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val titled = intent.getStringExtra("titles")?.let {
            TitlesLabRoom.read(assets.open("titles/rooms.json").bufferedReader().readText(), it, intent.getStringExtra("extra"))
        }
        if (titled != null) {
            showTitles(titled)
            return
        }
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
        val geometry = GridGeometry.from(puzzle)
        val reactionCell = keystrokes.events.last().cell
        val party = intent.getStringExtra("party")
        val remote = if (party == "tv" || party == "other") partyStandIn(members.first().first, members, isOther = party == "other") else null
        // A baseline for the kiln's frame times: today's play, its first seconds of replay.
        if (intent.getStringExtra("perf") == "1") KilnPerf(reactionNow(), mapOf("replay" to 2.0..12.0)).start(window)
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val reduceMotion = rememberReduceMotion()
            var stickers by remember { mutableStateOf(emptyList<ReactionSticker>()) }
            var replayWake by remember { mutableStateOf<Pair<FinishWake, Double>?>(null) }
            LaunchedEffect(stickers) {
                ReactionBook.nextExpiry(stickers)?.let { expiry ->
                    val waitMs = ((expiry - reactionNow()) * 1000).toLong()
                    if (waitMs > 0) delay(waitMs + 20)
                    stickers = ReactionBook.sweep(stickers, reactionNow())
                }
            }
            LaunchedEffect(replayWake, reduceMotion) {
                if (replayWake == null) return@LaunchedEffect
                if (!reduceMotion) delay((FinishWakeBeats.DURATION * 1000).toLong())
                replayWake = null
            }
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
                            reduceMotion = reduceMotion,
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                            shareCard = remember {
                                ShareCardAct(MainScope()) { Toast.makeText(this@EndgameLabActivity, "Share card requested", Toast.LENGTH_SHORT).show() }
                            },
                            onReact = { emoji, cell ->
                                stickers = ReactionBook.place(stickers, members.first().first, emoji, cell ?: reactionCell, reactionNow())
                            },
                            boardOverlay = {
                                ReactionStickerLayer(stickers, geometry, Modifier.matchParentSize(), reduceMotion = reduceMotion)
                                if (!reduceMotion) replayWake?.let { (wake, startedAt) ->
                                    FinishWakeLayer(wake, startedAt, geometry, ground, Modifier.matchParentSize(), fitBoard = true)
                                }
                            },
                            onReplayFinish = { cell ->
                                FinishWakeChooser.wake(true, cell, reduceMotion, geometry.cols, geometry.blocks)?.let {
                                    replayWake = it to reactionNow()
                                }
                            },
                            remote = remote,
                            // The first right letter in each square, as the analysis sends it.
                            owners = keystrokes.events.filter { it.first }.associate { it.cell to it.userId },
                            personalities = PersonalitiesStaging(
                                FixturePersonalities.of(keystrokes.events), members.first().first, finish.toString(),
                                live = intent.getStringExtra("live") == "1",
                            ),
                            // The baseline plays the replay from the top, as Watch replay does.
                            opening = if (intent.getStringExtra("perf") == "1") OpeningSlot(RoomOpening.REPLAY) else null,
                        )
                    }
                }
            }
        }
    }

    /** The room's party with one TV paired and nobody else pressing: each movePlayback comes back at
     *  once as the room's notice from this member, as the session echoes it (PROTOCOL.md §9a). */
    private fun partyStandIn(me: String, members: List<Triple<String, String, String>>, isOther: Boolean): EndgameRemote {
        val frames = kotlinx.coroutines.flow.MutableSharedFlow<PartyFrame>(extraBufferCapacity = 64)
        var rev = 0
        var room: RoomPlayback? = if (isOther) RoomPlayback(1, 1, "0-other", 0, crossy.protocol.PlaybackState.PAUSED, me) else null
        return EndgameRemote(
            me = me,
            frames = frames,
            now = { PartyFrame.Snapshot(room, 1) },
            send = { m ->
                if (m.via != PlaybackVia.CUE) {
                    rev += 1
                    val notice = PlaybackMessage(rev, rev, m.fp, m.row, m.state, me, m.via, m.nonce, m.word)
                    room = notice.playback
                    frames.tryEmit(PartyFrame.Notice(notice))
                }
            },
            nameOf = { id -> members.firstOrNull { it.first == id }?.second },
        )
    }

    /** A titled room, its titles staged as [scene] says: at rest, or from a live finish. */
    private fun showTitles(room: TitlesLabRoom) {
        val scene = Reveal.Scene.entries.firstOrNull { it.name.lowercase() == intent.getStringExtra("scene") }
            ?: if (room.people.size == 1) Reveal.Scene.SOLO else Reveal.Scene.REMOTE
        val viewer = intent.getStringExtra("viewer") ?: room.titles.reveal.firstOrNull { it.userIds.isNotEmpty() }?.userIds?.first()
        val named = intent.getStringExtra("atName")?.let { LabTimeline(room, scene).at(it, intent.getIntExtra("card", 0)) }
        val holdAt = named ?: if (intent.hasExtra("at")) intent.getFloatExtra("at", 0f).toDouble() else null
        val finish = intent.getStringExtra("finish") == "1"
        val finishHold = if (intent.hasExtra("finishAt")) intent.getFloatExtra("finishAt", 0f).toDouble() else null
        val holdMoment = if (intent.hasExtra("moment")) intent.getIntExtra("moment", 0) to intent.getFloatExtra("momentAt", 2f).toDouble() else null
        val participants = room.people.mapIndexed { i, p ->
            Participant(p.userId, p.name, p.wireColor, if (i == 0) Role.HOST else Role.SOLVER, connected = true)
        }
        val firstFill = Instant.parse("2026-12-10T20:00:00Z")
        val finishedAt = firstFill.plusMillis((room.finishSeconds * 1000).toLong())
        val geometry = GridGeometry.from(room.puzzle)
        val owners = room.owners()
        val firedAt = reactionNow()
        if (finish && intent.getStringExtra("perf") == "1") KilnPerf(room, scene, firedAt).start(window)
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val reduceMotion = rememberReduceMotion()
            var settled by remember { mutableStateOf(!finish) }
            LaunchedEffect(finish, finishHold) {
                if (!finish || finishHold != null) return@LaunchedEffect
                delay((Reveal.AFTER_FINISH * 1000).toLong())
                settled = true
            }
            CrossyTheme(ground) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    Column(Modifier.fillMaxSize()) {
                        RoomBar(
                            title = room.label,
                            participants = participants,
                            cursors = emptyMap(),
                            selfUserId = viewer,
                            sync = SyncState.LIVE,
                            status = GameStatus.COMPLETED,
                            firstFillAt = firstFill.toString(),
                            freezeAt = finishedAt.toString(),
                            ground = ground,
                            company = if (room.people.size == 1) "solo" else "together",
                        )
                        EndgameRoom(
                            puzzle = room.puzzle,
                            data = EndgameData.Rest,
                            roster = room.people,
                            letters = room.letters,
                            ground = ground,
                            reduceMotion = reduceMotion,
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                            settled = settled,
                            bloomBoard = { boardModifier ->
                                KilnFinish(
                                    geometry, ground, remember(ground) { EndgamePeople(room.people, ground) }, room.letters,
                                    firedAt, reduceMotion, boardModifier, holdAt = finishHold,
                                )
                            },
                            titles = TitlesStaging(
                                titles = room.titles,
                                scene = scene,
                                me = viewer,
                                solveSeconds = room.finishSeconds,
                                holdAt = holdAt,
                                holdMoment = holdMoment,
                            ),
                            owners = owners,
                        )
                    }
                }
            }
        }
    }
}
