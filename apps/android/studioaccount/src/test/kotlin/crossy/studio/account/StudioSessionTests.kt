package crossy.studio.account

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Words kept for as long as the test lasts. */
class TestWords : KeptWords {
    private val words = mutableMapOf<String, String>()
    override fun read() = words.toMap()
    override fun keep(name: String, word: String?) {
        if (word == null) words.remove(name) else words[name] = word
    }
}

/** Who is signed in to the app, and what `GET /me` would say of them. */
class TestIdentity(var account: String?, private val hasFeature: Boolean = false) {
    var isOffline = false
    var asked = 0
        private set

    fun session(time: StudioTime, kept: KeptWords = TestWords()) = StudioSession(
        account = { account },
        profile = {
            asked += 1
            account?.takeIf { !isOffline }?.let { StudioSession.Profile(it, hasFeature) }
        },
        kept, time,
    )
}

/** The cases of apps/web/src/studio/account/session.test.ts and identity/deletingAccount.test.ts. */
class StudioSessionTests {
    // MARK: who may keep puzzles in an account

    @Test
    fun nobodySignedIn() = inWorld {
        val session = TestIdentity(null, hasFeature = true).session(time)
        breathe()
        assertEquals(MakerSession.NOBODY, session.now)
    }

    @Test
    fun anAccountWithTheFeatureMayPutNewPuzzlesThere_onceThatIsKnown() = inWorld {
        val session = TestIdentity("ada", hasFeature = true).session(time)
        var told = 0
        session.changed.add { told += 1 }
        assertEquals(MakerSession("ada", mayStart = false), session.now)
        breathe()
        assertEquals(MakerSession("ada", mayStart = true), session.now)
        assertEquals(1, told)
        // Without it, an account still reads and saves what is there.
        val without = TestIdentity("ada").session(time)
        breathe()
        assertEquals(MakerSession("ada", mayStart = false), without.now)
    }

    @Test
    fun remembersTheAnswerForAnAppThatStartsOffline_forThatAccountAlone() = inWorld {
        val kept = TestWords()
        TestIdentity("ada", hasFeature = true).session(time, kept)
        breathe()
        val identity = TestIdentity("ada")
        val session = identity.session(time, kept)
        assertTrue(session.now.mayStart)
        breathe() // and hears that it is off now
        assertFalse(session.now.mayStart)
        session.moment(Moment.ONLINE)
        breathe()
        assertEquals(1, identity.asked)
        TestIdentity("ada", hasFeature = true).session(time, kept)
        breathe()
        assertFalse(TestIdentity("bo").session(time, kept).now.mayStart)
    }

    @Test
    fun asksAgainOnceOnlineWhenItCouldNotBeTold() = inWorld {
        val identity = TestIdentity("ada", hasFeature = true)
        identity.isOffline = true
        val session = identity.session(time)
        breathe()
        assertFalse(session.now.mayStart)
        identity.isOffline = false
        session.moment(Moment.ONLINE)
        breathe()
        assertEquals(2, identity.asked)
        assertTrue(session.now.mayStart)
    }

    @Test
    fun tellsOfASignInAndASignOut_andOfNothingElse() = inWorld {
        val identity = TestIdentity("ada", hasFeature = true)
        val session = identity.session(time)
        breathe()
        var told = 0
        session.changed.add { told += 1 }
        session.look()
        assertEquals(0, told)
        identity.account = null
        session.look()
        assertEquals(1, told)
        assertNull(session.now.account)
    }

    // MARK: an account being deleted on this phone

    @Test
    fun nothingIsSentForAnAccountThatIsBeingDeleted_fromTheMomentItIsAskedFor() = inWorld {
        val session = TestIdentity("ada").session(time)
        var told = 0
        session.changed.add { told += 1 }
        session.isDeleting("bo")
        assertFalse(session.now.isPaused)
        assertEquals(0, told)
        session.isDeleting("ada")
        assertTrue(session.now.isPaused)
        assertEquals("ada", session.now.account)
        assertEquals(1, told)
        session.isNotDeleting("ada")
        assertFalse(session.now.isPaused)
    }

    @Test
    fun theMarkStaysThroughARelaunch_andGoesWhenItsMakerSignsInAfresh() = inWorld {
        val kept = TestWords()
        fun signedIn(account: String?) = TestIdentity(account).session(time, kept)
        signedIn("a").isDeleting("a")
        assertTrue(signedIn("a").now.isPaused)
        signedIn(null)
        assertFalse(signedIn("a").now.isPaused)
        // Another account in between is a sign-out too.
        signedIn("a").isDeleting("a")
        assertFalse(signedIn("b").now.isPaused)
        assertFalse(signedIn("a").now.isPaused)
    }

    @Test
    fun theMarkIsClearedByThatAccountAlone() = inWorld {
        val identity = TestIdentity("a")
        val session = identity.session(time)
        session.isDeleting("a")
        session.isDeleting("b")
        session.look()
        assertTrue(session.now.isPaused)
        identity.account = null
        session.look()
        identity.account = "a"
        session.look()
        assertFalse(session.now.isPaused)
        session.isDeleting("a")
        assertTrue(session.now.isPaused)
    }
}
