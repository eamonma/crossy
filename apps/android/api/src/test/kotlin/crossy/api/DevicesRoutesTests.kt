// `POST /devices` and `POST /devices/forget` (PROTOCOL.md section 12d, "Notifications"). The twin of iOS
// DevicesRoutesTests.

package crossy.api

import crossy.protocol.ProtocolJson
import crossy.protocol.PushToken
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.SocketPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class DevicesRoutesTests : MockServerTest() {
    private val token = PushToken("fJq3xT0kR2m_Zb-9aLwQeY")
    private val nobody = object : BearerTokenProvider {
        override suspend fun currentToken(): String = throw SignedOutError()
        override suspend fun refreshedToken(): String = throw SignedOutError()
    }

    private fun json(text: String) = ProtocolJson.parseToJsonElement(text)

    @Test
    fun registering_isTheAccounts_andTheTokenIsInTheBody_PROTOCOL12d(): Unit = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        assertEquals(DeviceOutcome.DONE, client().registerDevice(token))
        val sent = server.takeRequest()
        assertEquals("POST /devices", "${sent.method} ${sent.path}")
        assertEquals("Bearer test-token", sent.getHeader("Authorization"))
        assertEquals(json("""{"token":"${token.value}","platform":"android"}"""), json(sent.body.readUtf8()))
    }

    @Test
    fun forgetting_needsNoSession_andTheTokenIsNotInTheAddress_PROTOCOL12d(): Unit = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        assertEquals(DeviceOutcome.DONE, client(nobody).forgetDevice(token))
        val sent = server.takeRequest()
        assertEquals("POST /devices/forget", "${sent.method} ${sent.path}")
        assertNull(sent.getHeader("Authorization"))
        assertEquals(json("""{"token":"${token.value}"}"""), json(sent.body.readUtf8()))
    }

    /** A refusal will be the same next time. Anything else may not be. */
    @Test
    fun whatIsWorthSendingAgain(): Unit = runBlocking {
        for ((status, body, outcome) in listOf(
            Triple(400, """{"error":"VALIDATION","message":"m"}""", DeviceOutcome.REFUSED),
            Triple(403, """{"error":"FULL_ACCOUNT_REQUIRED","message":"m"}""", DeviceOutcome.REFUSED),
            Triple(429, """{"error":"RATE_LIMITED","message":"m"}""", DeviceOutcome.LATER),
            Triple(500, """{"error":"INTERNAL","message":"m"}""", DeviceOutcome.LATER),
            Triple(502, "<html>", DeviceOutcome.LATER),
            // An API from before this.
            Triple(404, "404 Not Found", DeviceOutcome.LATER),
        )) {
            server.enqueue(jsonResponse(status, body))
            assertEquals(outcome, client().registerDevice(token), "$status")
        }
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        assertEquals(DeviceOutcome.LATER, client().forgetDevice(token))
        assertEquals(DeviceOutcome.LATER, client(nobody).registerDevice(token))
    }

    @Test
    fun followingARoom_andLeavingIt_carryTheTokenInTheBody_PROTOCOL12a(): Unit = runBlocking {
        repeat(2) { server.enqueue(MockResponse().setResponseCode(204)) }
        client().followRoom("g-1", token)
        client().forgetRoom("g-1", token)
        for ((path, body) in listOf(
            "/games/g-1/live-activity-tokens" to """{"token":"${token.value}","platform":"android"}""",
            "/games/g-1/live-activity-tokens/forget" to """{"token":"${token.value}"}""",
        )) {
            val sent = server.takeRequest()
            assertEquals("POST $path", "${sent.method} ${sent.path}")
            assertEquals("Bearer test-token", sent.getHeader("Authorization"))
            assertEquals(json(body), json(sent.body.readUtf8()))
        }
    }
}
