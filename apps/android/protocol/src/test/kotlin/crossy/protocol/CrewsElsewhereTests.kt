package crossy.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// What crews add to the routes that were there before (PROTOCOL.md section 12d, "What changes elsewhere").
// All of it is additive (section 14): an older server leaves it out and nothing changes. Twin of apps/ios
// CrewsElsewhereTests.swift.
class CrewsElsewhereTests {
    private fun json(text: String) = ProtocolJson.parseToJsonElement(text)

    // MARK: - GET /me

    private fun me(features: String): MeResponse = ProtocolJson.decodeFromString(
        MeResponse.serializer(),
        """{"userId":"u-1","displayName":null,"isAnonymous":false,"avatarUrl":null,"needsName":true$features}""",
    )

    @Test
    fun me_namesTheFeaturesThatAreOn_PROTOCOL12() {
        val known = me(""","features":["slop","crews"]""")
        assertEquals(listOf("slop", "crews"), known.features)
        assertTrue(known.has(AccountFeature.CREWS))
        assertFalse(me(""","features":["slop"]""").has(AccountFeature.CREWS))
    }

    @Test
    fun me_withoutFeatures_orWithSomethingElseThere_stillReads() {
        for (features in listOf("", ""","features":null""", ""","features":{"crews":true}""")) {
            assertEquals(emptyList<String>(), me(features).features, features)
        }
        // One entry this build cannot read costs that entry alone.
        assertEquals(listOf("crews"), me(""","features":["crews",{"name":"x"}]""").features)
    }

    // MARK: - POST /games

    @Test
    fun startingForACrew_namesTheCrew_andARoomAloneSendsNoKey_PROTOCOL12d() {
        fun sent(body: CreateGameRequest) = json(ProtocolJson.encodeToString(CreateGameRequest.serializer(), body))
        assertEquals(json("""{"puzzleId":"p-1","crewId":"c-1"}"""), sent(CreateGameRequest("p-1", crewId = "c-1")))
        assertEquals(json("""{"puzzleId":"p-1"}"""), sent(CreateGameRequest("p-1")))
    }

    // MARK: - GET /games and GET /games/{id}

    @Test
    fun aRoomsRow_namesItsCrew_PROTOCOL12d() {
        val list = json(Fixtures.text(FixtureGroup.REST, "games-list")).jsonObject
        val rows = list.getValue("games").jsonArray
        fun read(crew: String): GamesListResponse {
            val first = JsonObject(rows[0].jsonObject + ("crew" to json(crew)))
            val body = JsonObject(list + ("games" to JsonArray(listOf(first) + rows.drop(1))))
            return ProtocolJson.decodeFromJsonElement(GamesListResponse.serializer(), body)
        }
        assertNull(ProtocolJson.decodeFromJsonElement(GamesListResponse.serializer(), list).games[0].crew, "an older server")
        for ((sent, expected) in listOf(
            """{"crewId":"c-1","name":null}""" to CrewName("c-1", null),
            """{"crewId":"c-1","name":"Us","people":[]}""" to CrewName("c-1", "Us"),
            "null" to null, """{"name":"no id"}""" to null, "\"c-1\"" to null,
        )) {
            val read = read(sent)
            assertEquals(expected, read.games[0].crew, sent)
            assertEquals(rows.size, read.games.size, "the row is there whatever its crew is")
        }
    }

    @Test
    fun aRoomsView_carriesItsCrewsPeople_PROTOCOL12d() {
        val view = json(Fixtures.text(FixtureGroup.REST, "game-view")).jsonObject
        fun read(crew: String) =
            ProtocolJson.decodeFromJsonElement(GameView.serializer(), JsonObject(view + ("crew" to json(crew))))
        val person =
            """{"userId":"u-1","name":"Maya","avatarUrl":null,"slot":2,"joinedAt":"2026-12-22T19:42:00.000Z","asked":false}"""
        val read = read("""{"crewId":"c-1","name":null,"people":[$person]}""")
        assertEquals("c-1", read.crew?.crewId)
        assertEquals(listOf(2), read.crew?.people?.map { it.slot })
        val again = ProtocolJson.encodeToString(GameView.serializer(), read)
        assertEquals(read, ProtocolJson.decodeFromString(GameView.serializer(), again))
        for (nothing in listOf("null", "\"c-1\"")) assertNull(read(nothing).crew, nothing)
        assertEquals(false, read.crew?.canRemovePuzzle, "a server that has no way to")
        for ((said, may) in listOf("true" to true, "false" to false, "null" to false)) {
            val sent = read("""{"crewId":"c-1","name":null,"people":[$person],"canRemovePuzzle":$said}""")
            assertEquals(may, sent.crew?.canRemovePuzzle, said)
            assertEquals(sent, ProtocolJson.decodeFromString(GameView.serializer(), ProtocolJson.encodeToString(GameView.serializer(), sent)))
        }
    }

    // MARK: - Errors

    private fun refusal(text: String) = ProtocolJson.decodeFromString(APIErrorEnvelope.serializer(), text)

    @Test
    fun aRefusal_carriesWhatItsCodeCarries_PROTOCOL12d() {
        val kept = refusal("""{"error":"CREW_KEPT","message":"m","crewId":"c-1"}""")
        assertEquals(APIErrorCode.CREW_KEPT, kept.code)
        assertEquals("c-1", kept.crewId)
        val over = refusal("""{"error":"INVITATION_ENDED","message":"m","how":"withdrawn"}""")
        assertEquals(APIErrorCode.INVITATION_ENDED, over.code)
        assertEquals("withdrawn", over.how)
    }

    @Test
    fun aFieldOfTheWrongKindNeverCostsTheCode() {
        val odd = refusal("""{"error":"GAME_ENDED","message":"m","how":3,"crewId":[]}""")
        assertEquals(APIErrorCode.GAME_ENDED, odd.code)
        assertNull(odd.how)
        assertNull(odd.crewId)
    }
}
