package crossy.studio.ui

import crossy.studio.account.Held
import crossy.studio.account.PageState
import crossy.studio.account.Refusal
import crossy.studio.account.SyncNotice
import crossy.studio.account.SyncStatus
import crossy.studio.draw
import crossy.studio.opened
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class AccountNewsTests {
    private var now = 0L
    private val document = opened(draw(buildJsonObject { put("grid", JsonArray(listOf(JsonPrimitive("CAT")))) }))
    private val news = AccountNews { now }
    private val said get() = news.notice.value?.says

    private fun hear(status: SyncStatus?, clashes: Int = 0, copyId: String? = null) =
        news.hear(PageState(document, account = status?.let { SyncNotice(it, clashes, isThere = true, held = null as Held?) }, copyId = copyId))

    private fun press(after: Long) {
        now += after
        news.isPressed()
    }

    @Test
    fun saysNothingOfAPuzzleThatIsSavedOrWillBe() {
        for (status in listOf(null, SyncStatus.Saving, SyncStatus.Saved, SyncStatus.Offline, SyncStatus.Here)) {
            hear(status)
            assertNull(said, "$status")
        }
    }

    /** They have a sign of their own, and more to say once somebody asks. */
    @Test
    fun aPuzzleThatWaitsForANetwork_orWasNeverInTheAccount_isSaidWhenAskedFor() {
        assertEquals(listOf(AccountSays.Offline, AccountSays.OnlyHere), listOf(SyncStatus.Offline, SyncStatus.Here).map { it.trouble })
        hear(SyncStatus.Offline)
        news.say(AccountSays.Offline, inFull = true)
        assertEquals(AccountNotice(AccountSays.Offline, inFull = true), news.notice.value)
        hear(SyncStatus.Saving)
        assertNull(said)
    }

    @Test
    fun saysATroubleOnce_forLongEnoughToRead() {
        hear(SyncStatus.NotSignedIn)
        assertEquals(AccountSays.SignIn, said)
        press(after = 400)
        assertEquals(AccountSays.SignIn, said, "somebody was typing as it came")
        press(after = 5_000)
        assertNull(said)
        hear(SyncStatus.NotSignedIn)
        assertNull(said, "it has been said")
    }

    @Test
    fun takesBackWhatIsNoLongerSo_andSaysTheNextThing() {
        hear(SyncStatus.Refused(Refusal.TOO_MANY))
        hear(SyncStatus.Saving)
        assertNull(said)
        hear(SyncStatus.Deleted)
        hear(SyncStatus.Gone)
        assertEquals(AccountSays.Gone, said)
    }

    @Test
    fun saysEachClash_andEachCopyKeptApart() {
        hear(SyncStatus.Saved, clashes = 1)
        assertEquals(AccountSays.Clash, said)
        news.putAway()
        hear(SyncStatus.Saved, clashes = 1)
        assertNull(said)
        // The page follows its account afresh, after a sign-in, and counts from none.
        hear(null)
        hear(SyncStatus.Saved)
        hear(SyncStatus.Saved, clashes = 1)
        assertEquals(AccountSays.Clash, said)
        hear(SyncStatus.Saved, clashes = 1, copyId = "b")
        assertEquals(AccountSays.KeptApart("b"), said)
    }
}
