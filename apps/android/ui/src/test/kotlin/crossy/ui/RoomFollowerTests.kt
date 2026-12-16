package crossy.ui

import crossy.party.LogRowKind
import crossy.party.PlaybackWord
import crossy.party.WordDirection
import crossy.protocol.MovePlaybackMessage
import crossy.protocol.PlaybackMessage
import crossy.protocol.PlaybackState
import crossy.protocol.PlaybackVia
import crossy.protocol.RoomPlayback
import crossy.store.PartyFrame
import crossy.store.endgame.PlayState
import crossy.store.endgame.PlayerEvent
import crossy.store.endgame.Touch
import crossy.ui.copy.Copy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The phone remote (PROTOCOL.md §9a; twin of iOS RoomFollowerTests): with a TV in the room the
// endgame's own controls drive the room's shared replay and follow it, through the follow fold. With
// no TV nothing is sent. A word's view offers Show on TV while this phone is in date, and Close while
// that word is up; the room's line says who is showing which word.

private class FakeHandle : RemoteHandle {
    override var row = 4
    override var state = PlayState.PAUSED
    val seeks = ArrayList<Int>()
    var listener: ((PlayerEvent) -> Unit)? = null

    override fun seek(row: Int, glide: Boolean) {
        this.row = row
        seeks += row
    }

    override fun play() {
        state = PlayState.PLAYING
    }

    override fun pause() {
        state = PlayState.PAUSED
    }

    override fun subscribe(listener: (PlayerEvent) -> Unit): () -> Unit {
        this.listener = listener
        return { this.listener = null }
    }

    fun touch(t: Touch) = listener?.invoke(t)
}

class RoomFollowerTests {
    private val fp = "5-abcdef01"
    private val kinds = listOf(LogRowKind.Word, LogRowKind.Pick, LogRowKind.Word, LogRowKind.Pick, LogRowKind.End)
    private val sent = ArrayList<MovePlaybackMessage>()
    private val said = ArrayList<String>()
    private var nonces = 0
    private val handle = FakeHandle()

    private fun follower() = RoomFollower(
        me = "u-me",
        fp = fp,
        kinds = kinds,
        handle = handle,
        send = { sent += it },
        reduceMotion = false,
        nameOf = { mapOf("u-bo" to "Bo", "u-me" to "Ada")[it] },
        clueName = { "${it.num} ${if (it.dir == WordDirection.Across) "Across" else "Down"}" },
        schedule = { _, _ -> },
        newNonce = { "n${nonces++}" },
        say = { said += it },
    )

    private fun notice(rev: Int, row: Int, by: String, state: PlaybackState = PlaybackState.PLAYING, nonce: String = "x$rev", word: crossy.protocol.PlaybackWord? = null) =
        PartyFrame.Notice(PlaybackMessage(rev, rev, fp, row, state, by, PlaybackVia.PRESS, nonce, word))

    @Test
    fun withNoTvAPressSendsNothing() {
        follower()
        handle.touch(Touch.Press(2, PlayState.PLAYING))
        assertEquals(emptyList<MovePlaybackMessage>(), sent)
    }

    @Test
    fun withATvAPressDrivesTheRoom_PROTOCOL9a() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(null, 1))
        handle.touch(Touch.Press(2, PlayState.PLAYING))
        assertEquals(1, sent.size)
        assertEquals(fp, sent[0].fp)
        assertEquals(2, sent[0].row)
        assertEquals(PlaybackState.PLAYING, sent[0].state)
        assertEquals(PlaybackVia.PRESS, sent[0].via)
        assertTrue(f.watching)
    }

    @Test
    fun anotherMembersPressMovesThisPhoneAndNamesThem() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.heard(notice(2, 1, "u-bo"))
        assertEquals(1, handle.row, "the phone goes where the room went")
        assertEquals(PlayState.PLAYING, handle.state)
        assertEquals(Copy.endgame.remote.moved(verb = "played", name = "Bo"), f.mover?.line)
    }

    @Test
    fun showOnTvIsOfferedWithATvAndInDate_andBecomesClose() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Across, 1)
        assertNull(f.wordControl(word), "no TV, no Show on TV")
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        assertEquals(WordControl.SHOW, f.wordControl(word))
        f.show(word)
        val press = sent.last()
        assertEquals(PlaybackState.PAUSED, press.state)
        assertEquals(crossy.protocol.PlaybackWord(crossy.protocol.Direction.ACROSS, 1), press.word)
        // The room answers with the word up.
        f.heard(notice(2, 4, "u-me", PlaybackState.PAUSED, nonce = press.nonce, word = press.word))
        assertEquals(Copy.endgame.remote.youreShowing(label = "1 Across"), f.shown?.line)
        assertEquals(WordControl.CLOSE, f.wordControl(word))
        assertEquals(WordControl.SHOW, f.wordControl(PlaybackWord(WordDirection.Down, 2)))
        f.closeShown()
        assertNull(sent.last().word, "Close is the same press without a word")
    }

    @Test
    fun anotherMembersWordIsSaidAndNamed() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.heard(notice(2, 4, "u-bo", PlaybackState.PAUSED, word = crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2)))
        assertEquals(Copy.endgame.remote.showing(name = "Bo", label = "2 Down"), f.shown?.line)
        assertEquals(listOf(f.shown?.line), said.filter { it == f.shown?.line })
        f.heard(notice(3, 4, "u-bo", PlaybackState.PAUSED))
        assertNull(f.shown, "a press without a word takes it down")
    }

    @Test
    fun aPhoneOutOfDateIsOfferedNoWord() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, "9-ffffffff", 4, PlaybackState.PAUSED, "u-bo"), 1))
        assertNull(f.wordControl(PlaybackWord(WordDirection.Across, 1)))
    }
}
