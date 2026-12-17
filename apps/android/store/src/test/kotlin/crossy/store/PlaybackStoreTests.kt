// The room's playback and screen count in the store (PROTOCOL.md §4, §7, §9a, §12b). Both are
// ephemeral: a `playback` notice is ordered by `rev`, never `seq`, and a snapshot resets the order;
// a `screens` notice replaces the count. `movePlayback` is a presence-family touch, never re-sent.
// The client-store vectors carry no playback cases (the follower's are vectors/party/follow.json,
// bound in :party), so these are unit tests named for the section they defend.

package crossy.store

import kotlinx.coroutines.launch

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientMessage
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.MovePlaybackMessage
import crossy.protocol.Participant
import crossy.protocol.PlaybackMessage
import crossy.protocol.PlaybackState
import crossy.protocol.PlaybackVia
import crossy.protocol.PlaybackWord
import crossy.protocol.Role
import crossy.protocol.RoomPlayback
import crossy.protocol.ScreensMessage
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.SyncMessage
import crossy.protocol.WelcomeMessage
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlaybackStoreTests {
    private val fp = "212-4be1a09c"

    private fun board(seq: Int, playback: RoomPlayback? = null, screens: Int = 0) = Board(
        seq = seq,
        status = GameStatus.COMPLETED,
        firstFillAt = "2026-07-07T19:00:00Z",
        completedAt = "2026-07-07T19:30:00Z",
        abandonedAt = null,
        cells = List(4) { Cell("A", "me") },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(Participant("me", "Me", "#7F77DD", Role.SOLVER, connected = true)),
        cursors = emptyList<Cursor>(),
        recentCommandIds = emptyList(),
        stats = Stats(1800, 4, 1, 0),
        playback = playback,
        screens = screens,
    )

    private fun welcome(seq: Int = 5, playback: RoomPlayback? = null, screens: Int = 0) =
        ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board(seq, playback, screens)))

    private fun room(rev: Int, row: Int = 14, word: PlaybackWord? = null) =
        RoomPlayback(rev, rev, fp, row, PlaybackState.PAUSED, "u2", word)

    private fun notice(rev: Int, row: Int = 14, via: PlaybackVia = PlaybackVia.PRESS, word: PlaybackWord? = null) =
        ServerMessage.Playback(
            PlaybackMessage(rev, rev, fp, row, PlaybackState.PAUSED, "u2", via, "n$rev", word),
        )

    @Test
    fun aSnapshotCarriesThePlaybackAndTheScreenCount_PROTOCOL4() {
        val store = GameStore()
        val shown = PlaybackWord(Direction.ACROSS, 14)
        store.receive(welcome(playback = room(7, word = shown), screens = 2))
        assertEquals(room(7, word = shown), store.render.value.playback)
        assertEquals(2, store.render.value.screens)
    }

    @Test
    fun aSnapshotWithoutPlaybackRestsTheRoomAndCountsNoScreens_PROTOCOL4_PROTOCOL14() {
        val store = GameStore()
        store.receive(welcome(playback = room(7), screens = 1))
        store.receive(ServerMessage.Sync(SyncMessage(board(5))))
        assertNull(store.render.value.playback)
        assertEquals(0, store.render.value.screens)
    }

    @Test
    fun aNoticeAppliesOnlyPastTheLastRev_PROTOCOL9a() {
        val store = GameStore().apply { receive(welcome(playback = room(7))) }
        store.receive(notice(7, row = 3))
        assertEquals(14, store.render.value.playback?.row, "a notice at the snapshot's rev is stale")
        store.receive(notice(9, row = 20))
        assertEquals(room(9, row = 20), store.render.value.playback, "a jump in rev is not a gap")
        store.receive(notice(8, row = 3))
        assertEquals(20, store.render.value.playback?.row, "an older rev is discarded")
    }

    @Test
    fun aPlaybackNoticeNeverTouchesTheBoardSequence_PROTOCOL7() {
        val store = GameStore().apply { receive(welcome(seq = 5)) }
        store.receive(notice(40))
        assertEquals(5, store.render.value.seq)
        assertEquals(SyncState.LIVE, store.render.value.sync)
        assertTrue(store.outbox.isEmpty(), "a rev jump never sends requestSync")
    }

    @Test
    fun aReconnectSnapshotResetsTheOrderAfterARestart_PROTOCOL9a() {
        val store = GameStore().apply { receive(welcome(playback = room(30))) }
        // The actor restarted: rev starts over, and the reconnect snapshot is what resets it.
        store.receive(welcome(playback = null))
        store.receive(notice(1, row = 2))
        assertEquals(room(1, row = 2), store.render.value.playback)
    }

    @Test
    fun aNoticeAppliesWhileResyncing_PROTOCOL7_PROTOCOL9a() {
        val store = GameStore().apply { receive(welcome(seq = 5)) }
        store.receive(ServerMessage.CellSet(CellSetMessage(9, 0, "B", "u2", "c9", "2026-07-07T19:31:00Z")))
        assertEquals(SyncState.RESYNCING, store.render.value.sync)
        store.receive(notice(1))
        assertEquals(room(1), store.render.value.playback)
    }

    @Test
    fun theShownWordComesAndGoesWithTheNotice_PROTOCOL9a() {
        val store = GameStore().apply { receive(welcome()) }
        store.receive(notice(1, word = PlaybackWord(Direction.DOWN, 3)))
        assertEquals(PlaybackWord(Direction.DOWN, 3), store.render.value.playback?.word)
        store.receive(notice(2))
        assertNull(store.render.value.playback?.word, "a touch without a word clears it")
    }

    @Test
    fun theScreensNoticeReplacesTheCount_PROTOCOL6_PROTOCOL12b() {
        val store = GameStore().apply { receive(welcome(screens = 1)) }
        store.receive(ServerMessage.Screens(ScreensMessage(2)))
        assertEquals(2, store.render.value.screens)
        store.receive(ServerMessage.Screens(ScreensMessage(0)))
        assertEquals(0, store.render.value.screens)
    }

    @Test
    fun movePlaybackIsSentAsATouchAndNeverReplayed_PROTOCOL9a() {
        val store = GameStore().apply { receive(welcome()) }
        val press = MovePlaybackMessage.touch(fp, 14, PlaybackState.PAUSED, PlaybackVia.PRESS, "t1", PlaybackWord(Direction.ACROSS, 14))
        store.movePlayback(press)
        assertEquals(listOf<ClientMessage>(ClientMessage.MovePlayback(press)), store.outbox)
        assertTrue(store.render.value.overlay.isEmpty(), "a touch is not a mutation")

        store.connectionLost()
        store.movePlayback(MovePlaybackMessage.cue(fp, 20, since = 1, nonce = "c1"))
        assertTrue(store.outbox.isEmpty(), "one made while offline is lost")
        store.receive(welcome())
        assertTrue(store.outbox.isEmpty(), "nothing is re-sent")
    }

    @Test
    fun movePlaybackWaitsForTheFirstSnapshot_PROTOCOL9a() {
        val store = GameStore()
        store.movePlayback(MovePlaybackMessage.touch(fp, 0, PlaybackState.PLAYING, PlaybackVia.PRESS, "t1"))
        assertTrue(store.outbox.isEmpty())
    }

    @Test
    fun aFollowerHearsEveryNoticeScreenCountAndSnapshot_PROTOCOL9a() {
        val store = GameStore()
        val heard = ArrayList<PartyFrame>()
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Unconfined)
        val job = scope.launch { store.partyFrames.collect { heard += it } }
        store.receive(welcome(playback = room(3), screens = 1))
        store.receive(notice(5))
        // An older notice is still the follower's to order: the fold reads `rev` itself.
        store.receive(notice(4))
        store.receive(ServerMessage.Screens(ScreensMessage(2)))
        job.cancel()
        assertEquals(
            listOf(
                PartyFrame.Snapshot(room(3), 1),
                PartyFrame.Notice((notice(5) as ServerMessage.Playback).message),
                PartyFrame.Notice((notice(4) as ServerMessage.Playback).message),
                PartyFrame.Screens(2),
            ),
            heard,
        )
    }
}
