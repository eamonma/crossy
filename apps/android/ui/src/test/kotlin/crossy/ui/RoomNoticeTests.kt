// The room's notice (RoomNotice.kt): the one short line the room says after an action whose own
// surface has already closed. End game confirms in the facts sheet, remove confirms in the roster
// sheet, the Share card button fires and walks away, and Copy link closes the share sheet, so when
// the request fails (or the link lands on the clipboard) the room itself says what happened. Pinned
// against the catalog accessors, never their English.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomNoticeTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    // ID-5, errors say what went wrong: each failure reads its catalog sentence, and Copy link the
    // catalog's Copied.
    @Test
    fun eachNoticeReadsItsCatalogLine_ID5() {
        assertEquals(Copy.room.endGame.failed, RoomNotice.END_GAME_FAILED.text)
        assertEquals(Copy.room.roster.remove.failed, RoomNotice.REMOVE_FAILED.text)
        assertEquals(Copy.share.card.failed, RoomNotice.SHARE_CARD_FAILED.text)
        assertEquals(Copy.room.share.copied, RoomNotice.LINK_COPIED.text)
    }

    // The website's times for the same words (useLiveFlare.tsx, ShowOnTv.tsx).
    @Test
    fun theCallsLinesAndTheTvsStandAsLongAsOnTheWeb_F3_F5() {
        val clue = FlareClue(12, isAcross = true, prose = AnnotatedString(""), cells = listOf(0))
        assertEquals(RoomNotice(FlareWords.sent(clue), 2_500), RoomNotice.flareSent(clue))
        assertEquals(RoomNotice(Copy.room.flare.holdHint, 2_500), RoomNotice.FLARE_HOLD_HINT)
        assertEquals(4_000, RoomNotice.TV_CONNECTED.durationMs)
    }

    // Join in says why it did not happen: no connection, or the server's no.
    @Test
    fun aFailedJoinInReadsTheSentenceOfItsFailure_ID5() {
        assertEquals(Copy.common.errors.network, RoomNotice.joinInFailed(ArrivalFailure.offline).text)
        assertEquals(Copy.common.errors.unknown, RoomNotice.joinInFailed(ArrivalFailure("INTERNAL")).text)
        assertTrue(RoomNotice.joinInFailed(ArrivalFailure.offline).durationMs >= 3_000)
    }

    // A failure stands long enough to read a sentence; the copy confirmation is a blink.
    @Test
    fun aFailureStandsLongerThanTheCopyConfirmation_ID5() {
        for (failure in listOf(RoomNotice.END_GAME_FAILED, RoomNotice.REMOVE_FAILED, RoomNotice.SHARE_CARD_FAILED)) {
            assertTrue(failure.durationMs >= 3_000)
            assertTrue(failure.durationMs > RoomNotice.LINK_COPIED.durationMs)
        }
        assertTrue(RoomNotice.LINK_COPIED.durationMs <= 2_000)
    }

    // Android 13 and later confirms every copy to the clipboard itself, so the app adds nothing there
    // (a second confirmation would double it); before 13 the system says nothing, so the room does.
    @Test
    fun copyLinkIsConfirmedOnlyWhereTheSystemDoesNot_ID5() {
        assertEquals(RoomNotice.LINK_COPIED, RoomNotice.afterCopy(sdkInt = 29))
        assertEquals(RoomNotice.LINK_COPIED, RoomNotice.afterCopy(sdkInt = 32))
        assertNull(RoomNotice.afterCopy(sdkInt = 33))
        assertNull(RoomNotice.afterCopy(sdkInt = 36))
    }

    // Posting says the line at once, in the room's clue bar, and it leaves on its own when its time is up.
    @Test
    fun aPostedLineStandsForItsTimeThenClears_ID5() = runTest {
        val model = RoomNoticeModel(Places(backgroundScope), "g")
        val bar = Place.Room("g")
        model.post(RoomNotice.END_GAME_FAILED)
        assertEquals(RoomNotice.END_GAME_FAILED.text, model.places.said[bar]?.text)
        assertEquals(true, model.places.said[bar]?.isFailure)
        advanceTimeBy(RoomNotice.END_GAME_FAILED.durationMs - 1)
        runCurrent()
        assertEquals(RoomNotice.END_GAME_FAILED.text, model.places.said[bar]?.text)
        advanceTimeBy(2)
        runCurrent()
        assertTrue(model.places.said.isEmpty())
    }

    // A newer line takes the place of the standing one, and the older one's clock never takes the newer line
    // down early.
    @Test
    fun aNewerNoticeReplacesTheOldAndKeepsItsOwnClock_ID5() = runTest {
        val model = RoomNoticeModel(Places(backgroundScope), "g")
        model.post(RoomNotice.LINK_COPIED)
        advanceTimeBy(1_000)
        model.post(RoomNotice.SHARE_CARD_FAILED)
        advanceTimeBy(RoomNotice.LINK_COPIED.durationMs)
        runCurrent()
        assertEquals(RoomNotice.SHARE_CARD_FAILED.text, model.places.said[Place.Room("g")]?.text)
        advanceTimeBy(RoomNotice.SHARE_CARD_FAILED.durationMs)
        runCurrent()
        assertTrue(model.places.said.isEmpty())
    }

    // The same line twice is read out twice: a second Copy link is confirmed again.
    @Test
    fun theSameNoticeTwiceIsTwoPosts_ID5() = runTest {
        val spoken = ArrayList<String>()
        val model = RoomNoticeModel(Places(backgroundScope) { spoken += it }, "g")
        repeat(2) { model.post(RoomNotice.LINK_COPIED) }
        assertEquals(2, spoken.size)
    }

    // Join in is still there to say why it did nothing.
    @Test
    fun aJoinInThatFailedIsSaidOnTheButton_andNotInTheBar() = runTest {
        val model = RoomNoticeModel(Places(backgroundScope), "g")
        model.post(RoomNotice.joinInFailed(ArrivalFailure.offline))
        assertEquals(setOf(Place.JoinIn("g")), model.places.said.keys)
    }

    // What a room said is there for whoever comes back in time.
    @Test
    fun anotherRoomSaysNothingOfThisOne() = runTest {
        val places = Places(backgroundScope)
        RoomNoticeModel(places, "g").post(RoomNotice.LINK_COPIED)
        assertNull(places.heading("h"))
        assertEquals(RoomNotice.LINK_COPIED.text, places.heading("g")?.second?.text)
    }
}
