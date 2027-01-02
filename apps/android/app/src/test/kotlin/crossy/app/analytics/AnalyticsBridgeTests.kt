// What is said, and when: the website's identityBridge tests with Android's own session, and the app opening.

package crossy.app.analytics

import crossy.api.AuthProvider
import crossy.api.InMemoryTokenStore
import crossy.api.SupabaseConfig
import crossy.api.SupabaseSession
import crossy.app.AppSession
import crossy.app.AppUrls
import java.util.Base64
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private const val ISSUER = "https://ref.supabase.co/auth/v1"

class AnalyticsBridgeTests {
    private val said = mutableListOf<String>()
    private val bridge = AnalyticsBridge(
        object : Analytics {
            override fun capture(event: AnalyticsEvent) {
                said += event.wire
            }

            override fun identify(userId: String, isAnonymous: Boolean) {
                said += "identify $userId isAnonymous=$isAnonymous"
            }

            override fun reset() {
                said += "reset"
            }
        },
    )
    private val store = InMemoryTokenStore()
    private var answer = 200 to grant("maya")
    private val session = AppSession(
        AppUrls("http://localhost/".toHttpUrl(), "ws://localhost/"),
        SupabaseConfig("http://localhost/auth/v1".toHttpUrl(), "sb_publishable_test", ISSUER),
        OkHttpClient.Builder().addInterceptor { chain ->
            val (code, body) = answer
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(code).message("")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build(),
        tokenStore = store,
        onIdentityChanged = bridge::identityChanged,
    )

    private fun grant(userId: String): String {
        val claims = Base64.getUrlEncoder().withoutPadding().encodeToString("""{"iss":"$ISSUER","sub":"$userId"}""".toByteArray())
        return """{"access_token":"e30.$claims.sig","refresh_token":"r","expires_in":3600,"user":{"id":"$userId"}}"""
    }

    private val mayaSignsIn = listOf("identify maya isAnonymous=false", "signed_in")

    @Test
    fun `a session kept from last time is known, and is no sign-in`() {
        store.write(SupabaseSession("access", "refresh", 4_102_444_800.0, "maya"))
        session.restore()
        session.restore()
        assertEquals(listOf("identify maya isAnonymous=false"), said)
    }

    @Test
    fun `nobody kept from last time says nothing`() {
        session.restore()
        assertTrue(said.isEmpty())
    }

    @Test
    fun `coming back from a provider is a sign-in`() = runBlocking {
        session.beginOAuth(AuthProvider.DISCORD)
        session.completeOAuth("crossy://auth/callback?code=c")
        assertEquals(mayaSignsIn, said)
    }

    @Test
    fun `a code from an email is a sign-in`() = runBlocking {
        session.verifyEmailOtp("maya@example.com", "12345678")
        assertEquals(mayaSignsIn, said)
    }

    @Test
    fun `a link from an email is a sign-in, once`() = runBlocking {
        session.completeMagicLink("hash", "email")
        session.completeMagicLink("hash", "email")
        assertEquals(mayaSignsIn, said)
    }

    @Test
    fun `a code that is refused says nothing`() = runBlocking {
        answer = 403 to """{"error_code":"otp_expired","msg":"no"}"""
        runCatching { session.verifyEmailOtp("maya@example.com", "12345678") }
        assertTrue(said.isEmpty())
    }

    @Test
    fun `signing out forgets who it was, and the next person signs in`() = runBlocking {
        session.verifyEmailOtp("maya@example.com", "12345678")
        session.auth.purgeForAccountDeletion()
        session.clearSession()
        answer = 200 to grant("priya")
        session.verifyEmailOtp("priya@example.com", "12345678")
        assertEquals(mayaSignsIn + "reset" + listOf("identify priya isAnonymous=false", "signed_in"), said)
    }

    @Test
    fun `a session the server ends forgets who it was, once`() = runBlocking {
        // Expired, so the next token is asked for, and refused.
        store.write(SupabaseSession("access", "refresh", 1_000.0, "maya"))
        session.restore()
        answer = 400 to """{"error":"invalid_grant"}"""
        runCatching { session.bearerToken() }
        session.clearSession()
        assertEquals(listOf("identify maya isAnonymous=false", "reset"), said)
    }

    @Test
    fun `the app is opened once in a process, however often somebody comes back to it`() {
        bridge.cameToFront()
        bridge.cameToFront()
        assertEquals(listOf("app_opened"), said)
    }
}
