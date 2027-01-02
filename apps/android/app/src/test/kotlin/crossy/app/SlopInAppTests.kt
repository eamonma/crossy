// The app's end of Slop (PROTOCOL.md section 12e): what a failed call says, and that nothing of a waiting
// room's link outlives the person it was given to, nor leaves the phone.

package crossy.app

import crossy.app.analytics.ANALYTICS_PREFS
import crossy.app.liveroom.LIVE_ROOM_PREFS
import crossy.app.notifications.PUSH_PREFS
import crossy.api.CrossyApiError
import crossy.api.InMemoryTokenStore
import crossy.api.SupabaseConfig
import crossy.api.SupabaseSession
import crossy.protocol.APIErrorCode
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.AccountFeature
import crossy.protocol.MeResponse
import crossy.protocol.SlopToken
import crossy.ui.crews.CrewsModel
import crossy.ui.plan.PlanModel
import crossy.ui.slop.SlopFailure
import crossy.ui.slop.SlopLately
import crossy.ui.slop.SlopLatelyRoom
import crossy.ui.slop.SlopModel
import crossy.ui.slop.SlopShelf
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.CompletableDeferred
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SlopInAppTests {
    private fun envelope(code: String) = APIErrorEnvelope(
        error = code, message = "", waitingRoomId = "w", puzzleId = "p", no = "long", nextAt = "2026-08-01T00:00:00Z",
    )

    private fun why(error: Throwable) = slopFailure(error).why

    @Test
    fun `a refusal keeps its code and what it carries, also when it is a 429`() {
        val full = SlopFailure(APIErrorCode.SLOP_DAY_FULL, "w", "p", "long", "2026-08-01T00:00:00Z")
        assertEquals(full, slopFailure(CrossyApiError.RateLimited(null, envelope("SLOP_DAY_FULL"))))
        assertEquals(SlopFailure.Why.Code(APIErrorCode.SLOP_RUNNING), why(CrossyApiError.Api(409, envelope("SLOP_RUNNING"))))
    }

    @Test
    fun `without a code a screen knows, the status says why`() {
        assertEquals(SlopFailure.Why.Often, why(CrossyApiError.RateLimited(3.0, envelope("RATE_LIMITED"))))
        assertEquals(SlopFailure.Why.SignedOut, why(CrossyApiError.Api(401, envelope("UNAUTHORIZED"))))
        assertEquals(SlopFailure.Why.SignedOut, why(CrossyApiError.TokenUnavailable(Exception("none"))))
        assertEquals(SlopFailure.Why.Offline, why(CrossyApiError.Transport(Exception("down"))))
        assertEquals(SlopFailure.Why.Offline, why(CrossyApiError.Api(500, envelope("INTERNAL"))))
        assertEquals(SlopFailure.Why.NotOpen, why(CrossyApiError.InvalidResponse(404)))
        assertEquals(SlopFailure.Why.Offline, why(CrossyApiError.InvalidResponse(502)))
        assertEquals(SlopFailure.Why.Unknown, why(CrossyApiError.Api(409, envelope("NEW_ONE"))))
    }

    // MARK: Whose it is

    private class Signed(scope: CoroutineScope, tokenAnswer: Int) {
        val session = AppSession(
            AppUrls("http://localhost/".toHttpUrl(), "ws://localhost/"),
            SupabaseConfig("http://localhost/auth/v1".toHttpUrl(), "sb_publishable_test", "https://ref.supabase.co/auth/v1"),
            OkHttpClient.Builder().addInterceptor { chain ->
                Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(tokenAnswer).message("")
                    .body("""{"error":"invalid_grant"}""".toResponseBody("application/json".toMediaType())).build()
            }.build(),
            // Expired, so the first call asks for a new token.
            tokenStore = InMemoryTokenStore().apply { write(SupabaseSession("access", "refresh", 1_000.0, "me")) },
        ).apply { restore() }
        val lately = SlopLately(SlopShelf.InMemory())
        val slop = SlopModel(RealSlop(session.api), scope, lately)
        val models = AccountModels(CrewsModel(RealCrews(session.api), scope), PlanModel(RealPlan(session.api), scope), slop, studio = {})

        init {
            slop.account("me", listOf(AccountFeature.SLOP))
            lately.remember(SlopLatelyRoom("w", SlopToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!, mine = true), "me")
        }
    }

    private fun aSession(tokenAnswer: Int = 400, body: suspend Signed.() -> Unit) = runBlocking {
        val scope = CoroutineScope(Dispatchers.Unconfined)
        try {
            Signed(scope, tokenAnswer).body()
        } finally {
            scope.cancel()
        }
    }

    @Test
    fun `signing out forgets the waiting rooms and their links, INV-S11`() = aSession {
        models.are(null)
        assertTrue(lately.rooms("me").isEmpty())
        assertFalse(slop.isOn)
    }

    @Test
    fun `a session that ends by itself forgets the waiting rooms and their links, INV-S11`() = aSession {
        val isOut = CompletableDeferred<Unit>()
        val watch = CoroutineScope(Dispatchers.Unconfined).launch(start = CoroutineStart.UNDISPATCHED) {
            session.whenEnded {
                models.are(null)
                isOut.complete(Unit)
            }
        }
        assertEquals(1, lately.rooms("me").size)

        // Any call will do. The server refuses the refresh token, and there is no session any more.
        assertTrue(runCatching { session.api.me() }.exceptionOrNull() is CrossyApiError.TokenUnavailable)

        withTimeout(5_000) { isOut.await() }
        assertTrue(lately.rooms("me").isEmpty())
        assertFalse(slop.isOn)
        assertFalse(session.isSignedIn)
        assertNull(session.selfUserId)
        watch.cancel()
    }

    @Test
    fun `a network that is down ends nothing, INV-11`() = aSession(tokenAnswer = 503) {
        runCatching { session.api.me() }
        assertTrue(session.isSignedIn)
        assertEquals(1, lately.rooms("me").size)
    }

    @Test
    fun `the links, and what the server believes of this phone, and its air hockey and analytics, are kept out of backups and out of a move to another, and nothing else is`() {
        fun rules(name: String) = File("src/main/res/xml/$name.xml").readText()
        val now = rules("data_extraction_rules")
        for (prefs in listOf(SLOP_PREFS, PUSH_PREFS, LIVE_ROOM_PREFS, HOCKEY_PREFS, ANALYTICS_PREFS)) {
            val exclude = """<exclude domain="sharedpref" path="$prefs.xml" />"""
            assertEquals(2, now.split(exclude).size - 1, "the cloud and the other phone")
            assertTrue(exclude in rules("backup_rules"))
        }
        assertEquals(10, now.split("<exclude ").size - 1)
        assertEquals(5, rules("backup_rules").split("<exclude ").size - 1)
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertTrue("android:dataExtractionRules=\"@xml/data_extraction_rules\"" in manifest)
        assertTrue("android:fullBackupContent=\"@xml/backup_rules\"" in manifest)
    }
}
