// The crews and invitations routes (PROTOCOL.md section 12d) over the section 12 client: each one's
// method, path and body, what an empty 204 answers, the refusals that carry something, and the link's
// token, which no error may repeat. Twin of apps/ios CrewsRoutesTests.swift.

package crossy.api

import crossy.protocol.PuzzleIn
import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.CreateGameRequest
import crossy.protocol.CrewBrief
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewNotice
import crossy.protocol.CrewToken
import crossy.protocol.InvitationMark
import crossy.protocol.JoinedGame
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.MakeCrewRequest
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.io.PrintWriter
import java.io.StringWriter

private const val SECRET = "AbCdEfGhIjKlMnOpQrSt_-"
private val TOKEN = CrewToken.of(SECRET)!!

private const val CREW = """{"crewId":"c-1","name":"Sunday crew","madeBy":"u-maya","canRemove":"u-maya","people":[],
    "you":{"invitations":"on","asked":[]},"on":[],"making":[],"lastSolvedAt":null}"""
private const val PAGE = """{"crew":$CREW,"link":"https://crossy.party/crew/$SECRET","games":[],"nextBefore":null}"""
private const val NO_INVITATIONS = """{"waiting":[],"passed":[],"ended":[],"notices":[]}"""

class CrewsRoutesTests : MockServerTest() {
    private fun answer(status: Int, body: String) = server.enqueue(jsonResponse(status, body))
    private fun answerNothing() = server.enqueue(MockResponse().setResponseCode(204))

    /** What was sent: `METHOD /path?query`, and the body. */
    private fun assertSent(call: String, body: String? = null): RecordedRequest {
        val request = server.takeRequest()
        assertEquals(call, "${request.method} ${request.path}")
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
        val sent = request.body.readUtf8()
        if (body == null) assertEquals("", sent, call)
        else assertEquals(ProtocolJson.parseToJsonElement(body), ProtocolJson.parseToJsonElement(sent), call)
        return request
    }

    // MARK: - Reading

    @Test
    fun crewsAPageAndItsOlderPuzzles_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"crews":[$CREW]}""")
        assertEquals(listOf("c-1"), client().crews().map { it.crewId })
        assertSent("GET /crews")

        answer(200, PAGE)
        assertEquals("https://crossy.party/crew/$SECRET", client().crew("c-1").link.address)
        assertSent("GET /crews/c-1")

        answer(200, """{"games":[],"nextBefore":null}""")
        assertNull(client().crewGames("c-1", "2026-12-22T19:41:00.000Z").nextBefore)
        assertSent("GET /crews/c-1/games?before=2026-12-22T19%3A41%3A00.000Z")
    }

    @Test
    fun theLaidPuzzles_areAskedForByTheNumberTheLastPageEndedAt_PROTOCOL12d(): Unit = runBlocking {
        repeat(2) { answer(200, """{"tiles":[],"places":[],"stones":[],"nextBefore":51}""") }
        assertEquals(51, client().crewTiles("c-1", before = null).nextBefore)
        assertSent("GET /crews/c-1/tiles")
        client().crewTiles("c-1", before = 51)
        assertSent("GET /crews/c-1/tiles?before=51")
    }

    // MARK: - Changing a crew

    @Test
    fun makingNamingAndAdding_answerTheCrew_PROTOCOL12d(): Unit = runBlocking {
        repeat(2) { answer(200, """{"crew":$CREW,"puzzleIn":null}""") }
        answer(200, """{"crew":$CREW}""")
        val made = client().makeCrew(MakeCrewRequest(fromGameId = "g-1", people = listOf("u-theo")))
        assertEquals("Sunday crew" to PuzzleIn.Nowhere, made.crew.name to made.puzzleIn)
        assertSent("POST /crews", """{"fromGameId":"g-1","people":["u-theo"]}""")
        client().addPeople("c-1", AddPeopleRequest("g-1", listOf("u-oskar")))
        assertSent("POST /crews/c-1/people", """{"fromGameId":"g-1","people":["u-oskar"]}""")
        client().nameCrew("c-1", null)
        assertSent("PATCH /crews/c-1", """{"name":null}""")
    }

    @Test
    fun theSwitchLeavingAndRemoving_answerNothing_PROTOCOL12d(): Unit = runBlocking {
        repeat(4) { answerNothing() }
        client().updateCrewMe("c-1", CrewMeRequest.invitations(on = false))
        assertSent("PATCH /crews/c-1/me", """{"invitations":"muted"}""")
        client().updateCrewMe("c-1", CrewMeRequest.seen(CrewNotice.Kind.QUIET))
        assertSent("PATCH /crews/c-1/me", """{"seen":"quiet"}""")
        client().leaveCrew("c-1")
        assertSent("DELETE /crews/c-1/me")
        client().removePerson("c-1", "u-theo")
        assertSent("DELETE /crews/c-1/people/u-theo")
    }

    @Test
    fun takingAPuzzleOut_PROTOCOL12d(): Unit = runBlocking {
        answerNothing()
        client().removePuzzle("c-1", "g-1")
        assertSent("DELETE /crews/c-1/games/g-1")
    }

    /** No body, and answered as asking people in is. */
    @Test
    fun invitingACrewMidway_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"crew":$CREW,"puzzleIn":{"crewId":"c-1","name":"Sunday crew","people":[],"canRemovePuzzle":true}}""")
        val answer = client().inviteCrew("c-1", "g-1")
        assertEquals(PuzzleIn.InCrew(RoomCrew(CrewBrief("c-1", "Sunday crew", emptyList()), canRemovePuzzle = true)), answer.puzzleIn)
        assertSent("POST /crews/c-1/games/g-1/invite")
        answer(200, """{"crew":$CREW,"puzzleIn":null}""")
        assertEquals(PuzzleIn.Nowhere, client().inviteCrew("c-1", "g-1").puzzleIn)
    }

    @Test
    fun aNewLink_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"link":"https://crossy.party/crew/$SECRET"}""")
        assertEquals("https://crossy.party/crew/$SECRET", client().newCrewLink("c-1").address)
        assertSent("POST /crews/c-1/link")
    }

    // MARK: - Coming in

    @Test
    fun comingIn_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"crewId":"c-1"}""")
        assertEquals("c-1", client().joinCrew(TOKEN))
        assertSent("POST /crews/join", """{"token":"$SECRET"}""")

        val seat = """{"gameId":"g-1","role":"solver"}"""
        answer(200, seat)
        assertEquals(JoinedGame("g-1", Role.SOLVER), client().joinCrewPuzzle("c-1", "g-1"))
        assertSent("POST /crews/c-1/games/g-1/join")
        answer(200, seat)
        assertEquals(JoinedInvitation.Game(JoinedGame("g-1", Role.SOLVER)), client().joinInvitation("i-1"))
        assertSent("POST /invitations/i-1/join")
    }

    @Test
    fun intoAPuzzleBeingMade_isTheWaitingRoom_orTheGameItBecame_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"waitingRoomId":"w-1"}""")
        assertEquals(JoinedInvitation.WaitingRoom("w-1"), client().joinInvitation("i-1"))
        assertSent("POST /invitations/i-1/join")
        answer(200, """{"waitingRoomId":"w-1"}""")
        assertEquals(JoinedSlop.WaitingRoom("w-1"), client().joinCrewSlop("c-1", "w-1"))
        assertSent("POST /crews/c-1/slop/w-1/join")
        answer(200, """{"gameId":"g-1","role":"solver"}""")
        assertEquals(JoinedSlop.Game("g-1"), client().joinCrewSlop("c-1", "w-1"))
    }

    @Test
    fun anInvitationThatIsOver_saysHow_PROTOCOL12d() {
        answer(409, """{"error":"INVITATION_ENDED","message":"m","how":"solved"}""")
        val error = assertThrows<CrossyApiError.Api> { runBlocking { client().joinInvitation("i-1") } }
        assertEquals(APIErrorCode.INVITATION_ENDED, error.apiCode)
        assertEquals("solved", error.envelope.how)
    }

    @Test
    fun startingForACrew_sendsItsId_PROTOCOL12d(): Unit = runBlocking {
        answer(201, """{"gameId":"g","inviteCode":"BQ7XKM2A","puzzleId":"p-1","name":null,"createdBy":"u","role":"host"}""")
        client().createGame(CreateGameRequest("p-1", crewId = "c-1"))
        assertSent("POST /games", """{"puzzleId":"p-1","crewId":"c-1"}""")
        Unit
    }

    // MARK: - The list and its tag

    @Test
    fun theInvitations_comeWithTheirTag_andTheSameAgainAreNotSentTwice_PROTOCOL12d(): Unit = runBlocking {
        server.enqueue(jsonResponse(200, NO_INVITATIONS).setHeader("ETag", "\"t-1\""))
        val read = client().invitations(ifNoneMatch = null) as InvitationsRead.Listed
        assertEquals("\"t-1\"", read.tag)
        assertNull(assertSent("GET /invitations").getHeader("If-None-Match"))

        server.enqueue(MockResponse().setResponseCode(304).setHeader("ETag", "\"t-1\""))
        assertEquals(InvitationsRead.Unchanged, client().invitations(ifNoneMatch = "\"t-1\""))
        assertEquals("\"t-1\"", assertSent("GET /invitations").getHeader("If-None-Match"))
    }

    @Test
    fun marks_PROTOCOL12d(): Unit = runBlocking {
        answerNothing()
        client().markInvitation("i-1", InvitationMark.PASSED)
        assertSent("PATCH /invitations/i-1", """{"mark":"passed"}""")
        Unit
    }

    // MARK: - The link, to anyone who holds it

    @Test
    fun aLinksView_isAskedAsNobody_soItReadsSignedOut_PROTOCOL12d(): Unit = runBlocking {
        answer(200, """{"name":null,"people":[{"name":"Maya","firstName":"Maya","slot":0}],"full":false}""")
        val view = client(NoSessionTokenProvider()).crewLinkView(TOKEN)
        assertEquals(listOf("Maya"), view.people.map { it.name })
        val request = server.takeRequest()
        assertEquals("GET /crews/link/$SECRET", "${request.method} ${request.path}")
        assertNull(request.getHeader("Authorization"))
    }

    @Test
    fun aReplacedLink_saysSo_PROTOCOL12d() {
        answer(410, """{"error":"CREW_LINK_REPLACED","message":"m"}""")
        val error = assertThrows<CrossyApiError.Api> { runBlocking { client().crewLinkView(TOKEN) } }
        assertEquals(APIErrorCode.CREW_LINK_REPLACED, error.apiCode)
    }

    /** An error is what gets logged, its causes with it. */
    @Test
    fun noFailureRepeatsTheToken_INVS11() {
        val failures = mapOf(
            "offline" to MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START),
            "a proxy's page" to MockResponse().setResponseCode(502).setBody("/crews/link/$SECRET"),
            "not JSON" to jsonResponse(200, "<a href=\"https://crossy.party/crew/$SECRET\">"),
            "not a crew" to jsonResponse(200, "[\"$SECRET\"]"),
        )
        val asks = mapOf<String, suspend CrossyApiClient.() -> Any>(
            "view" to { crewLinkView(TOKEN) }, "join" to { joinCrew(TOKEN) }, "page" to { crew("c-1") },
            "new link" to { newCrewLink("c-1") },
        )
        for ((failure, response) in failures) {
            for ((ask, call) in asks) {
                server.enqueue(response)
                // Without it the client tries a broken connection again, and takes the next answer.
                val client = CrossyApiClient(
                    baseUrl(), InjectedTokenProvider("test-token"),
                    okhttp3.OkHttpClient.Builder().retryOnConnectionFailure(false).build(),
                )
                val error = assertThrows<CrossyApiError>("$failure, $ask") { runBlocking { client.call() } }
                val printed = StringWriter().also { error.printStackTrace(PrintWriter(it)) }.toString()
                assertFalse(printed.contains(SECRET), "$failure, $ask: $printed")
            }
        }
        assertTrue(failures.isNotEmpty())
    }
}
