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
    val holds = ArrayList<Int>()
    var releases = 0
    val catchUps = ArrayList<Int>()
    override var holdLeft = 0.0

    override fun hold(row: Int) {
        holds += row
    }

    override fun releaseHold() {
        releases += 1
    }

    override fun catchUp(row: Int) {
        catchUps += row
    }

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

    /** Play reaches `row`. */
    fun reach(row: Int) {
        this.row = row
        state = PlayState.PLAYING
        listener?.invoke(PlayerEvent.Moved(row, PlayState.PLAYING))
    }
}

/** The follower's timers on a clock the test turns. */
private class Timers {
    var now = 0L
    private val due = ArrayList<Pair<Long, () -> Unit>>()

    fun schedule(ms: Long, block: () -> Unit) {
        due += (now + ms) to block
    }

    fun run(to: Long) {
        while (true) {
            val next = due.filter { it.first <= to }.minByOrNull { it.first } ?: break
            due.remove(next)
            now = maxOf(now, next.first)
            next.second()
        }
        now = to
    }
}

class RoomFollowerTests {
    private val fp = "5-abcdef01"
    private val kinds = listOf(LogRowKind.Word, LogRowKind.Pick, LogRowKind.Word, LogRowKind.Pick, LogRowKind.End)
    private val sent = ArrayList<MovePlaybackMessage>()
    private val said = ArrayList<String>()
    private var nonces = 0
    private val handle = FakeHandle()
    private val timers = Timers()

    /** The solve clock at each row. */
    private val times = listOf(30.0, 95.0, 160.0, 401.0, 600.0)

    private fun follower(reduceMotion: Boolean = false) = RoomFollower(
        me = "u-me",
        fp = fp,
        kinds = kinds,
        handle = handle,
        send = { sent += it },
        reduceMotion = reduceMotion,
        nameOf = { mapOf("u-bo" to "Bo", "u-me" to "Ada")[it] },
        clueName = { "${it.num} ${if (it.dir == WordDirection.Across) "Across" else "Down"}" },
        schedule = timers::schedule,
        newNonce = { "n${nonces++}" },
        say = { said += it },
        times = times,
        now = { timers.now },
    )

    /** A room with a TV, this phone following it paused at row 1. */
    private fun following(reduceMotion: Boolean = false): RoomFollower {
        val f = follower(reduceMotion)
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 1, PlaybackState.PAUSED, "u-bo"), 1))
        return f
    }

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
    fun whileTheWordIsUpItsViewHoldsShowAgainAndClose_PROTOCOL9a() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Across, 1)
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        assertEquals(listOf(WordKey.SHOW), f.wordControl(word)?.keys)
        f.show(word)
        assertEquals(listOf(WordKey.AGAIN, WordKey.CLOSE), f.wordControl(word)?.keys)
        assertEquals(listOf(WordKey.SHOW), f.wordControl(PlaybackWord(WordDirection.Down, 2))?.keys, "another word is only shown")
    }

    @Test
    fun showAgainSendsTheWordAgain_PROTOCOL9a() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Across, 1)
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.show(word)
        val first = sent.last()
        f.heard(notice(2, 4, "u-me", PlaybackState.PAUSED, nonce = first.nonce, word = first.word))
        f.show(word)
        val again = sent.last()
        assertEquals(PlaybackState.PAUSED, again.state)
        assertEquals(first.word, again.word, "the same word, pressed again")
        assertTrue(again.nonce != first.nonce)
        assertEquals(WordControl.CLOSE, f.wordControl(word))
    }

    // While a word is up on the TV its view keeps only the word's controls: its name, the pager,
    // Show again, Close and the transport; Story's rows, tape and replay fold away until it closes.

    @Test
    fun theWordUpFoldsItsViewForTheSenderUntilItCloses_PROTOCOL9a() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Across, 1)
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        assertEquals(false, f.folds(word), "nothing is up: the whole of Story")
        f.show(word)
        assertEquals(true, f.folds(word), "shown from here: the word's controls alone")
        assertEquals(false, f.folds(PlaybackWord(WordDirection.Down, 2)), "another word's view stays whole")
        f.closeShown()
        assertEquals(false, f.folds(word), "closed: Story comes back")
    }

    @Test
    fun anotherMembersWordUpFoldsTheViewTheirLineOpens_PROTOCOL9a() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.heard(notice(2, 4, "u-bo", PlaybackState.PAUSED, word = crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2)))
        assertEquals(true, f.folds(PlaybackWord(WordDirection.Down, 2)), "the line opens the same controls")
        f.heard(notice(3, 4, "u-bo", PlaybackState.PLAYING))
        assertEquals(false, f.folds(PlaybackWord(WordDirection.Down, 2)), "play takes the word down")
    }

    @Test
    fun noFoldWithNoTvOrOutOfDate_PROTOCOL9a() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Down, 2)
        assertEquals(false, f.folds(word))
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, "9-ffffffff", 4, PlaybackState.PAUSED, "u-bo", crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2)), 1))
        assertEquals(false, f.folds(word), "a phone that cannot send keeps its own Story")
    }

    // Folded, the pager sends the word it turns to up on the TV in the last one's place
    // (WORD-ON-TV.md); unfolded it only turns the page.

    @Test
    fun turningThePageWhileTheWordIsUpSendsTheNewWordUp_PROTOCOL9a() {
        val f = follower()
        val word = PlaybackWord(WordDirection.Across, 1)
        val next = PlaybackWord(WordDirection.Down, 2)
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.show(word)
        val first = sent.last()
        f.heard(notice(2, 4, "u-me", PlaybackState.PAUSED, nonce = first.nonce, word = first.word))
        f.turned(from = word, to = next)
        val turned = sent.last()
        assertEquals(PlaybackState.PAUSED, turned.state)
        assertEquals(crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2), turned.word)
        assertEquals(true, f.folds(next), "the view folds onto the new word")
    }

    @Test
    fun turningThePageOfAnotherMembersWordSendsItUpAsThisMember_PROTOCOL9a() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        f.heard(notice(2, 4, "u-bo", PlaybackState.PAUSED, word = crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2)))
        f.turned(from = PlaybackWord(WordDirection.Down, 2), to = PlaybackWord(WordDirection.Across, 1))
        assertEquals(crossy.protocol.PlaybackWord(crossy.protocol.Direction.ACROSS, 1), sent.last().word)
        assertEquals(PlaybackWord(WordDirection.Across, 1), f.shown?.word)
    }

    @Test
    fun turningThePageUnfoldedSendsNothing_PROTOCOL9a() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, fp, 4, PlaybackState.PAUSED, "u-bo"), 1))
        val before = sent.size
        f.turned(from = PlaybackWord(WordDirection.Across, 1), to = PlaybackWord(WordDirection.Down, 2))
        assertEquals(before, sent.size, "nothing is up: the pager only turns the page")
        f.heard(notice(2, 4, "u-bo", PlaybackState.PAUSED, word = crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 3)))
        f.turned(from = PlaybackWord(WordDirection.Across, 1), to = PlaybackWord(WordDirection.Down, 2))
        assertEquals(before, sent.size, "another word is up: this view was never folded")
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

    // ---- Watching together, the TV menu's line ------------------------------------------------

    @Test
    fun watchingOffIsThePersonsOwn_sendingNothing() {
        val f = following()
        assertEquals(RemoteFace.FOLLOWING, f.face)
        f.setWatching(false)
        assertEquals(RemoteFace.ALONE, f.face)
        sent.clear()
        handle.touch(Touch.Press(3, PlayState.PAUSED))
        assertEquals(emptyList<MovePlaybackMessage>(), sent)
        f.heard(notice(9, 0, "u-bo", PlaybackState.PAUSED))
        assertEquals(1, handle.row, "the room no longer moves this phone")
    }

    @Test
    fun theLastScreenLeavingTurnsWatchingOff_PROTOCOL12b() {
        val f = following()
        f.heard(PartyFrame.Screens(0))
        assertEquals(RemoteFace.HIDDEN, f.face)
        assertEquals(false, f.watching)
    }

    @Test
    fun theTvMenusLineSaysTheRoomsStateAndTime_thenTheWordUp_thenAlone_PROTOCOL9a() {
        val f = following()
        val paused = Copy.endgame.remote.tvState(state = "paused", time = "1:35")
        assertEquals("1:35", f.roomTime)
        assertEquals(paused, f.stateLine)
        f.heard(notice(2, 1, "u-bo", PlaybackState.PAUSED, word = crossy.protocol.PlaybackWord(crossy.protocol.Direction.DOWN, 2)))
        assertEquals(Copy.endgame.remote.showing(name = "Bo", label = "2 Down"), f.stateLine, "another member's word, by name")
        f.heard(notice(3, 1, "u-bo", PlaybackState.PAUSED))
        assertEquals(paused, f.stateLine, "the word down, the pause again")
        f.heard(notice(4, 3, "u-bo", PlaybackState.PLAYING))
        assertEquals(Copy.endgame.remote.tvState(state = "playing", time = "6:41"), f.stateLine)
        f.setWatching(false)
        assertEquals(Copy.endgame.remote.alone, f.stateLine, "off, the line says this phone is its own")
    }

    @Test
    fun beforeAnyPressTheRoomStandsAtTheEnd() {
        val f = follower()
        f.heard(PartyFrame.Snapshot(null, 1))
        assertEquals("10:00", f.roomTime)
    }

    // ---- The TV stages, the phones glance (ENDGAME-SURFACE.md 2.8 rule 17) ---------------------

    @Test
    fun quietWhileTheRoomPlaysOnATv_andThePhonesWhenItPauses() {
        val f = following()
        assertEquals(false, f.quiet, "paused: the page is the phone's")
        f.heard(notice(2, 1, "u-bo", PlaybackState.PLAYING))
        assertEquals(true, f.quiet, "the room plays on the TV: board, strip and bar")
        f.heard(notice(3, 1, "u-bo", PlaybackState.PAUSED))
        assertEquals(false, f.quiet)
        f.heard(notice(4, 1, "u-bo", PlaybackState.PLAYING))
        f.setWatching(false)
        assertEquals(false, f.quiet, "Watching together off: the page is the phone's")
    }

    @Test
    fun quietEndsWhenThePlayRunsOutToTheEnd() {
        val f = following()
        f.heard(notice(2, 1, "u-bo", PlaybackState.PLAYING))
        assertEquals(true, f.quiet)
        f.heard(notice(3, kinds.size - 1, "u-bo", PlaybackState.PLAYING))
        assertEquals(false, f.quiet, "the room's play stays playing on the end row: the page is the phone's")
    }

    @Test
    fun quietNeverWithNoTv() {
        val f = following()
        f.heard(notice(2, 1, "u-bo", PlaybackState.PLAYING))
        f.heard(PartyFrame.Screens(0))
        assertEquals(false, f.quiet)
    }

    // ---- Scrubs --------------------------------------------------------------------------------

    @Test
    fun scrubsGoOutAtMostEvery250ms_andTheReleaseAtOnce_PROTOCOL9a() {
        following()
        sent.clear()
        handle.touch(Touch.Scrub(2))
        handle.touch(Touch.Scrub(3))
        handle.touch(Touch.Scrub(4))
        assertEquals(listOf(2), sent.filter { it.via == PlaybackVia.SCRUB }.map { it.row }, "one scrub in the first 250 ms")
        timers.run(260)
        assertEquals(listOf(2, 4), sent.filter { it.via == PlaybackVia.SCRUB }.map { it.row }, "the window sends the latest row")
        handle.touch(Touch.Release(3, PlayState.PAUSED))
        assertEquals(1, sent.count { it.via == PlaybackVia.RELEASE })
    }

    // ---- Pacing: the hold and the catch-up -------------------------------------------------------

    @Test
    fun aPickReachedHoldsForTheTvsCue_thenPlaysOnWhenTheHoldLapses() {
        val f = following()
        f.heard(notice(2, 0, "u-bo", PlaybackState.PLAYING))
        handle.holdLeft = 1.5
        handle.reach(1)
        assertEquals(listOf(1), handle.holds, "the player holds at the pick's floor")
        assertEquals(1, f.state.holding)
        timers.run(1_500 + RoomFollower.HOLD_WAIT_MS - 10)
        assertEquals(0, handle.releases, "still waiting for the TV")
        timers.run(1_500 + RoomFollower.HOLD_WAIT_MS + 10)
        assertEquals(1, handle.releases, "the wait lapses and it plays on")
        assertNull(f.state.holding)
    }

    @Test
    fun theTvsCueAtTheHeldPickReleasesTheHold() {
        val f = following()
        f.heard(notice(2, 0, "u-bo", PlaybackState.PLAYING))
        handle.reach(1)
        f.heard(PartyFrame.Notice(PlaybackMessage(3, 2, fp, 1, PlaybackState.PLAYING, "tv", PlaybackVia.CUE, "c", null)))
        assertEquals(1, handle.releases)
        assertNull(f.state.holding)
    }

    @Test
    fun aCueAheadCatchesUpAfterTheFloor() {
        val f = following()
        f.heard(notice(2, 0, "u-bo", PlaybackState.PLAYING))
        handle.reach(1)
        f.heard(PartyFrame.Notice(PlaybackMessage(3, 2, fp, 3, PlaybackState.PLAYING, "tv", PlaybackVia.CUE, "c", null)))
        assertEquals(listOf(3), handle.catchUps)
    }

    @Test
    fun underReduceMotionACatchUpStepsToThePickAndNeverPlays() {
        val f = following(reduceMotion = true)
        f.heard(notice(2, 0, "u-bo", PlaybackState.PLAYING))
        handle.state = PlayState.PLAYING
        handle.reach(1)
        f.heard(PartyFrame.Notice(PlaybackMessage(3, 2, fp, 3, PlaybackState.PLAYING, "tv", PlaybackVia.CUE, "c", null)))
        assertEquals(emptyList<Int>(), handle.catchUps)
        assertEquals(3, handle.row)
        assertEquals(PlayState.PAUSED, handle.state)
    }

    // ---- Lift a moment to the TV (ENDGAME-SURFACE.md 2.8, rule 18) ------------------------------

    @Test
    fun liftAMoment_offersTheWordItNamesFirst_andNothingForOneThatNamesNone() {
        val wire = crossy.protocol.WirePick("run", "run", 10.0, 8.0, listOf(1), emptyList())
        val clues = listOf(crossy.protocol.ClueRef(17, crossy.protocol.Direction.ACROSS), crossy.protocol.ClueRef(3, crossy.protocol.Direction.DOWN))
        val named = crossy.store.endgame.LogRow.Pick(10.0, crossy.store.endgame.RenderedPick(wire, emptyList(), "Ana ran.", clues))
        assertEquals(clues.first(), EndgameLift.word(named))
        val none = crossy.store.endgame.LogRow.Pick(10.0, crossy.store.endgame.RenderedPick(wire, emptyList(), "Quiet.", emptyList()))
        assertNull(EndgameLift.word(none), "a moment that names no word offers nothing")
        assertNull(EndgameLift.word(crossy.store.endgame.LogRow.End(12.0)), "the end row is no moment")
        assertNull(EndgameLift.word(null))
    }

    @Test
    fun liftAMoment_sendsTodaysShowAWordPress_forItsWord_PROTOCOL9a() {
        val f = following()
        val word = crossy.protocol.ClueRef(17, crossy.protocol.Direction.ACROSS).tvWord()
        assertEquals(WordControl.SHOW, f.wordControl(word))
        sent.clear()
        f.show(word)
        assertEquals(1, sent.size)
        assertEquals(PlaybackState.PAUSED, sent[0].state)
        assertEquals(crossy.protocol.PlaybackWord(crossy.protocol.Direction.ACROSS, 17), sent[0].word)
    }
}
