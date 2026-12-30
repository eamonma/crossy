// Signing out sends a leaving that was still waiting, as the person who left: the request has its token before
// the session is gone. The real model, port, REST client and session, with the network answered in the client.

package crossy.app

import crossy.api.AuthProvider
import crossy.api.InMemoryTokenStore
import crossy.api.SupabaseConfig
import crossy.api.SupabaseSession
import crossy.protocol.AccountFeature
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewPerson
import crossy.ui.copy.CopyRuntime
import crossy.ui.crews.CrewsModel
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CrewLeavingAtSignOutTests {
    @BeforeEach
    fun install() = CopyRuntime.install(KeyNames)

    @Test
    fun `signing out tells the server of a crew just left, as whoever left it`() {
        val asked = LinkedBlockingQueue<String>()
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            if (request.method == "DELETE") asked.put("${request.url.encodedPath} ${request.header("Authorization")}")
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(204).message("").body("".toResponseBody()).build()
        }.build()
        val store = InMemoryTokenStore().apply {
            write(SupabaseSession("access-tok", "refresh-tok", 4_102_444_800.0, "maya"))
            writeProvider(AuthProvider.DISCORD)
        }
        val session = AppSession(
            AppUrls("http://localhost/".toHttpUrl(), "ws://localhost/"),
            SupabaseConfig("http://localhost/auth/v1".toHttpUrl(), "sb_publishable_test", "https://ref.supabase.co/auth/v1"),
            http, turnstile = null, tokenStore = store,
        ).also { it.restore() }
        val scope = CoroutineScope(Dispatchers.Default)
        try {
            val crews = CrewsModel(RealCrews(session.api), scope)
            crews.account("maya", listOf(AccountFeature.CREWS))
            val maya = CrewPerson("maya", "Maya", null, 0, null, asked = false)
            crews.leave(
                Crew(CrewBrief("sun", "Sunday crew", listOf(maya)), "maya", "maya", Crew.You(CrewInvitations.On, emptyList()), emptyList(), lastSolvedAt = null),
                link = null,
            )
            crews.sendLeavings()
            session.clearSession()
            crews.forget()
            assertEquals("/crews/sun/me Bearer access-tok", asked.poll(5, TimeUnit.SECONDS))
        } finally {
            scope.cancel()
        }
    }
}
