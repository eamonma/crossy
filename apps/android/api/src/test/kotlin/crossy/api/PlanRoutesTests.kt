// The plan's two routes (PROTOCOL.md section 12f) over the section 12 client. Twin of apps/ios
// PlanRoutesTests.swift.

package crossy.api

import crossy.protocol.Plan
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class PlanRoutesTests : MockServerTest() {
    private fun assertSent(call: String) {
        val request = server.takeRequest()
        assertEquals(call, "${request.method} ${request.path}")
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
    }

    @Test
    fun thePlan_andTheCardClosed_PROTOCOL12f(): Unit = runBlocking {
        server.enqueue(
            jsonResponse(
                200,
                """{"plan":"free","limits":[{"name":"slopPuzzles","count":2,"hours":720,"left":2,"resetsAt":null,
                "lastUsedAt":null,"puzzles":[]}],"card":false}""",
            ),
        )
        val usage = client().usage()
        assertEquals(Plan.FREE, usage.plan)
        assertEquals(2, usage.limits.single().left)
        assertSent("GET /me/usage")

        server.enqueue(MockResponse().setResponseCode(204))
        client().closePlanCard()
        assertSent("DELETE /me/usage/card")
    }

    @Test
    fun aPlanWithNoName_isNoAnswer_PROTOCOL12f() {
        server.enqueue(jsonResponse(200, """{"plan":"grand","limits":[],"card":false}"""))
        assertThrows<CrossyApiError.DecodingFailed> { runBlocking { client().usage() } }
    }
}
