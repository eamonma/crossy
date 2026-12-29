package crossy.protocol

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.SerializationException
import kotlinx.serialization.SerializationStrategy
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

// The crews answers (PROTOCOL.md section 12d), read as packages/protocol/src/crews/read.ts reads them: a
// field nobody knows is dropped, so a letter a wrong server sent goes no further (INV-6), and a row that
// does not read is dropped alone, since a newer server may send a kind this build has never heard of
// (section 14). Twin of apps/ios CrewsWireTests.swift.
class CrewsWireTests {
    private fun <T> read(type: DeserializationStrategy<T>, name: String): T =
        ProtocolJson.decodeFromString(type, Fixtures.text(FixtureGroup.REST, name))

    private fun <T> read(type: DeserializationStrategy<T>, json: JsonElement): T =
        ProtocolJson.decodeFromJsonElement(type, json)

    private fun json(text: String): JsonElement = ProtocolJson.parseToJsonElement(text)

    /** The fixture as plain JSON, to change before it is read. */
    private fun fixture(name: String): JsonObject = json(Fixtures.text(FixtureGroup.REST, name)).jsonObject

    /** The object with some of its keys changed; a null takes the key out. */
    private fun JsonObject.with(vararg changes: Pair<String, JsonElement?>): JsonObject =
        JsonObject((this + changes).mapNotNull { (key, value) -> value?.let { key to it } }.toMap())

    private fun JsonObject.first(key: String): JsonObject = getValue(key).jsonArray[0].jsonObject

    /** The crews list with its one crew changed. */
    private fun crews(change: (JsonObject) -> JsonObject): List<Crew> {
        val list = fixture("crews-list")
        return read(CrewList, list.with("crews" to JsonArray(listOf(change(list.first("crews")))))).crews
    }

    // MARK: - Crews

    @Test
    fun theCrewsList_readsEveryField_PROTOCOL12d() {
        val crew = read(CrewList, "crews-list").crews.single()
        assertEquals("c0000000-0000-4000-8000-000000000001", crew.crewId)
        assertNull(crew.name)
        assertEquals("u-maya", crew.madeBy)
        assertEquals("u-maya", crew.canRemove)
        assertEquals("2026-12-22T19:41:00.000Z", crew.lastSolvedAt)
        assertEquals(Crew.You(CrewInvitations.On, listOf("u-theo")), crew.you)
        assertEquals(
            listOf(
                CrewPerson("u-maya", "Maya", null, 0, "2026-12-22T19:42:00.000Z", asked = false),
                CrewPerson("u-theo", "Theo", "https://example.com/theo.png", 3, null, asked = true),
            ),
            crew.people,
        )
        assertEquals(
            listOf(
                CrewPuzzleOn(
                    CrewPuzzleFace("g-1", "Second Breakfast", 3, 3, listOf("..#", "...", "#..")),
                    startedBy = "u-maya", startedAt = "2026-12-22T20:00:00.000Z", here = listOf("u-maya"), inRoom = false,
                ),
            ),
            crew.on,
        )
        assertEquals(
            listOf(
                CrewMaking(
                    "w-1", askedBy = "u-maya", askedAt = "2026-12-22T20:05:00.000Z", size = 9, level = SlopLevel.HARD,
                    words = null, here = listOf("u-maya"), inRoom = false,
                ),
            ),
            crew.making,
        )
    }

    @Test
    fun aPuzzleBeingMadeThatDoesNotRead_isDroppedAlone_andAnOlderServerHasNone_PROTOCOL12d() {
        val whole = fixture("crews-list").first("crews").first("making")
        for (odd in listOf("size" to JsonPrimitive(21), "level" to JsonPrimitive("fiendish"))) {
            val read = crews { it.with("making" to JsonArray(listOf(whole.with(odd), whole))) }
            assertEquals(read(CrewList, "crews-list").crews, read)
        }
        assertEquals(emptyList<CrewMaking>(), crews { it.with("making" to null) }.single().making)
    }

    @Test
    fun theCrewsPage_readsItsLinkAndItsSolvedPuzzles_PROTOCOL12d() {
        val page = read(CrewPage, "crew-page")
        assertEquals("Sunday crew", page.crew.name)
        assertEquals(CrewInvitations.Quiet, page.crew.you.invitations)
        assertEquals(11, page.crew.people.single().slot)
        assertEquals("https://crossy.party/crew/AbCdEfGhIjKlMnOpQrSt_-", page.link.address)
        assertEquals("2026-12-22T19:41:00.000Z", page.nextBefore)
        val solved = page.games.single()
        assertNull(solved.face.title)
        assertEquals("2026-12-22T19:41:00.000Z", solved.completedAt)
        assertEquals(CrewSolve(754.5, listOf("u-maya", "u-theo"), others = 1), solved.solve)
        assertTrue(solved.open)
    }

    @Test
    fun aSolvedPuzzle_saysWhetherTheReaderMayTakeItOut_PROTOCOL12d() {
        val page = fixture("crew-page")
        assertEquals(listOf(false), read(CrewPage, page).games.map { it.canRemovePuzzle }, "absent is no")
        val may = page.with("games" to JsonArray(listOf(page.first("games").with("canRemovePuzzle" to json("true")))))
        assertEquals(listOf(true), read(CrewPage, may).games.map { it.canRemovePuzzle })
    }

    /** Null is a crew the reader is not told of. No key is a server that says nothing at all. */
    @Test
    fun whereAPuzzleIsNow_isACrew_nowhere_orUnsaid_PROTOCOL12d() {
        val answer = JsonObject(mapOf("crew" to fixture("crew-page").getValue("crew")))
        assertEquals(PuzzleIn.Unsaid, read(CrewAndPuzzle, answer).puzzleIn)
        assertEquals(PuzzleIn.Nowhere, read(CrewAndPuzzle, answer.with("puzzleIn" to json("null"))).puzzleIn)
        val lunch = json("""{"crewId":"c-2","name":"Lunch","people":[],"canRemovePuzzle":true}""")
        assertEquals(
            PuzzleIn.InCrew(RoomCrew(CrewBrief("c-2", "Lunch", emptyList()), canRemovePuzzle = true)),
            read(CrewAndPuzzle, answer.with("puzzleIn" to lunch)).puzzleIn,
        )
    }

    @Test
    fun nobodyKnownToBeHereIsNotNobodyHere_PROTOCOL12d() {
        val on = fixture("crews-list").first("crews").first("on")
        for ((sent, expected) in listOf(JsonNull to null, JsonArray(emptyList()) to emptyList<String>())) {
            assertEquals(expected, crews { it.with("on" to JsonArray(listOf(on.with("here" to sent)))) }.single().on.single().here)
        }
    }

    @Test
    fun theLinksView_callsPeopleByTheirWholeNames_PROTOCOL12d() {
        val view = read(CrewLinkView, "crew-link-view")
        assertNull(view.name)
        assertEquals(listOf(CrewLinkPerson("Maya Lindqvist", 0), CrewLinkPerson(null, 4)), view.people)
        assertFalse(view.full)
    }

    @Test
    fun theLinksView_fromAServerThatSendsOnlyFirstName_stillHasItsNames_PROTOCOL12d() {
        val sent = json("""{"name":null,"full":false,"people":[{"firstName":"Maya","slot":0},{"firstName":null,"slot":4}]}""")
        assertEquals(listOf(CrewLinkPerson("Maya", 0), CrewLinkPerson(null, 4)), read(CrewLinkView, sent).people)
    }

    // MARK: - Invitations

    @Test
    fun theInvitations_readEveryList_PROTOCOL12d() {
        val list = read(Invitations, "invitations")
        assertEquals(listOf("i-1", "i-2", "i-10"), list.waiting.map { it.invitation.invitationId })
        assertEquals(listOf(true, false, true), list.waiting.map { it.toast })
        val (puzzle, question, wait) = list.waiting.map { it.invitation }
        assertEquals(Invitation.Asker("u-maya", "Maya", inCrew = true), puzzle.askedBy)
        assertEquals("Sunday crew", puzzle.crew.name)
        val game = puzzle.subject as Invitation.Puzzle
        assertEquals("g-1", game.face.gameId)
        assertEquals(listOf("u-maya"), game.here)
        assertEquals(Invitation.ToCrew, question.subject)
        assertNull(question.askedBy, "that account is gone")
        assertEquals("g-0", question.fromGameId)
        assertEquals(listOf("u-theo"), question.crew.people.map { it.userId })
        assertEquals(
            Invitation.Wait("w-1", 15, SlopLevel.MEDIUM, "birds of the north", listOf("u-maya")), wait.subject,
        )

        assertEquals("2026-12-31T19:00:00.000Z", list.passed.single().keptUntil)
        assertEquals(false, list.passed.single().invitation.askedBy?.inCrew)
        assertEquals(
            listOf(
                EndedInvitation.End.Solved(CrewSolve(null, listOf("u-maya"), 2)),
                EndedInvitation.End.Closed("u-maya"),
                EndedInvitation.End.CrewGone,
            ),
            list.ended.map { it.end },
        )
        assertEquals(listOf("quiet:c-1", "removed:c-5"), list.notices.map { it.id })
    }

    /** What somebody typed is nobody's to read in a log. */
    @Test
    fun theWordsOfAPuzzleBeingMade_areNeverPrinted_INVS11() {
        assertFalse("${read(Invitations, "invitations")}".contains("birds of the north"))
        val making = CrewMaking("w-1", "u", "2026-12-22T20:05:00.000Z", 9, SlopLevel.EASY, "birds", emptyList(), true)
        assertFalse("${listOf(making)}".contains("birds"))
    }

    @Test
    fun whatJoiningAnswers_isARoomAWaitingRoomOrACrew_PROTOCOL12d() {
        fun joined(text: String) = read(JoinedInvitation, json(text))
        assertEquals(JoinedInvitation.WaitingRoom("w-1"), joined("""{"waitingRoomId":"w-1"}"""))
        assertEquals(JoinedInvitation.Game(JoinedGame("g-1", Role.SOLVER)), joined("""{"gameId":"g-1","role":"solver"}"""))
        assertEquals(JoinedInvitation.IntoCrew("c-1"), joined("""{"crewId":"c-1"}"""))
        // They are in, whatever a later server calls their seat.
        assertEquals(JoinedInvitation.Game(JoinedGame("g-1", null)), joined("""{"gameId":"g-1","role":"conductor"}"""))
        assertThrows<SerializationException> { joined("""{"ok":true}""") }
    }

    // MARK: - What a newer server may send (section 14)

    /** `extra` in every object, at every depth. */
    private fun plant(extra: JsonObject, value: JsonElement): JsonElement = when (value) {
        is JsonArray -> JsonArray(value.map { plant(extra, it) })
        is JsonObject -> JsonObject(extra + value.mapValues { plant(extra, it.value) })
        else -> value
    }

    @Test
    fun aLetterAClueOrACodeInAnAnswerGoesNoFurther_INV6() {
        val leak = json(
            """{"inviteCode":"QQQQ7777","solution":["QQQQ7777"],"clues":{"across":[{"text":"QQQQ7777"}]}}""",
        ).jsonObject
        for ((type, name) in listOf(
            CrewList to "crews-list", CrewPage to "crew-page", CrewLinkView to "crew-link-view", Invitations to "invitations",
        )) {
            val got = read(type, plant(leak, fixture(name)))
            assertEquals(read(type, name), got, "$name: a field nobody knows changes nothing")
            assertFalse("$got".contains("QQQQ7777"), name)
        }
    }

    @Test
    fun aMaskWithAnythingButSquaresInItDoesNotRead_INV6() {
        val page = fixture("crew-page")
        val game = page.first("games")
        for (mask in listOf(listOf("A."), listOf(".1"), listOf("o."), listOf("..", ".."), listOf("."), listOf(".é"))) {
            val odd = game.with("mask" to JsonArray(mask.map(::JsonPrimitive)))
            assertEquals(emptyList<CrewPuzzleSolved>(), read(CrewPage, page.with("games" to JsonArray(listOf(odd)))).games, "$mask")
        }
    }

    /** How full the board is stands beside the puzzle. A word this build does not know, and anything that is not a word,
     *  says nothing, and the invitation reads as it always did. */
    @Test
    fun anInvitationSaysHowFullTheBoardIs_orNothing_PROTOCOL12d() {
        val list = fixture("invitations")
        val first = list.first("waiting")
        fun with(filled: String): Invitations {
            val game = first.getValue("game").jsonObject.with("filled" to json(filled))
            return read(Invitations, list.with("waiting" to JsonArray(listOf(first.with("game" to game)) + list.getValue("waiting").jsonArray.drop(1))))
        }
        fun said(list: Invitations) = (list.waiting.first().invitation.subject as Invitation.Puzzle).filled
        val words = listOf("quarter", "third", "half", "twoThirds", "threeQuarters", "nearly")
        assertEquals(words, BoardFilled.entries.map { it.wire })
        for (part in BoardFilled.entries) assertEquals(part, said(with("\"${part.wire}\"")))
        val unsaid = read(Invitations, "invitations").also { assertNull(said(it)) }
        for (odd in listOf("\"sevenEighths\"", "null", "0.4", "true", """{"part":"half"}""", """["half"]""")) assertEquals(unsaid, with(odd), odd)
    }

    @Test
    fun aRowThatDoesNotReadIsDroppedAlone() {
        val list = fixture("invitations")
        val unknown = json("""{"kind":"tournament","crew":{"crewId":"c-9"}}""")
        val sold = list.getValue("ended").jsonArray[2].jsonObject.with("how" to JsonPrimitive("sold"))
        val odd = JsonObject(
            list.mapValues { (key, rows) ->
                val more = listOf(JsonPrimitive(7)) + listOfNotNull(sold.takeIf { key == "ended" })
                JsonArray(listOf(JsonNull, unknown) + rows.jsonArray + more)
            },
        )
        assertEquals(read(Invitations, "invitations"), read(Invitations, odd))
    }

    @Test
    fun anUnknownValueNeverBreaksACrew() {
        // A switch this build has never heard of, and a server from before people could be added.
        val crew = crews { it.with("you" to json("""{"invitations":"weekends"}""")) }.single()
        assertEquals(Crew.You(CrewInvitations.Other("weekends"), emptyList()), crew.you)
    }

    @Test
    fun aTimeThatIsNotOneDoesNotRead() {
        val list = fixture("invitations")
        val rows = list.getValue("waiting").jsonArray
        val odd = rows[0].jsonObject.with("askedAt" to JsonPrimitive("yesterday"))
        val read = read(Invitations, list.with("waiting" to JsonArray(listOf(odd) + rows.drop(1))))
        assertEquals(listOf("i-2", "i-10"), read.waiting.map { it.invitation.invitationId })
    }

    // MARK: - Requests

    private fun <T> sent(type: SerializationStrategy<T>, body: T): JsonElement =
        json(ProtocolJson.encodeToString(type, body))

    @Test
    fun makingACrew_sendsOnlyWhatIsGiven_PROTOCOL12d() {
        assertEquals(json("{}"), sent(MakeCrewRequest.serializer(), MakeCrewRequest()))
        assertEquals(
            json("""{"name":"Sunday crew","fromGameId":"g-1","people":["u-theo"]}"""),
            sent(MakeCrewRequest.serializer(), MakeCrewRequest("Sunday crew", "g-1", listOf("u-theo"))),
        )
    }

    @Test
    fun takingANameOff_sendsNullAndNeverLeavesTheKeyOut_PROTOCOL12d() {
        assertEquals(json("""{"name":null}"""), sent(NameCrewRequest.serializer(), NameCrewRequest(null)))
        assertEquals(json("""{"name":"Us"}"""), sent(NameCrewRequest.serializer(), NameCrewRequest("Us")))
    }

    @Test
    fun theOtherRequests_PROTOCOL12d() {
        assertEquals(
            json("""{"fromGameId":"g-1","people":[]}"""),
            sent(AddPeopleRequest.serializer(), AddPeopleRequest("g-1", emptyList())),
        )
        assertEquals(json("""{"invitations":"on"}"""), sent(CrewMeRequest.serializer(), CrewMeRequest.invitations(on = true)))
        assertEquals(json("""{"invitations":"muted"}"""), sent(CrewMeRequest.serializer(), CrewMeRequest.invitations(on = false)))
        assertEquals(json("""{"seen":"removed"}"""), sent(CrewMeRequest.serializer(), CrewMeRequest.seen(CrewNotice.Kind.REMOVED)))
        assertEquals(
            listOf("passed", "waiting", "aside", "told").map { json("""{"mark":"$it"}""") },
            InvitationMark.entries.map { sent(MarkInvitationRequest.serializer(), MarkInvitationRequest(it)) },
        )
    }

    // MARK: - The link is a secret

    @Test
    fun aTokenIsTwentyTwoCharactersOfBase64url_PROTOCOL12d() {
        assertEquals("AbCdEfGhIjKlMnOpQrSt_-", CrewToken.of("AbCdEfGhIjKlMnOpQrSt_-")?.value)
        for (wrong in listOf(
            "", "AbCdEfGhIjKlMnOpQrSt_", "AbCdEfGhIjKlMnOpQrSt_-x", "AbCdEfGhIjKlMnOpQrSt+/",
            "AbCdEfGhIjKlMnOpQrSté", "AbCdEfGhIjKlMnOpQrSt_\n", "AbCdEfGhIjKlMnOpQrSt_-\n",
        )) {
            assertNull(CrewToken.of(wrong), wrong)
        }
    }

    @Test
    fun theTokenIsNeverPrinted() {
        val secret = "AbCdEfGhIjKlMnOpQrSt_-"
        val token = CrewToken.of(secret)!!
        val page = read(CrewPage, "crew-page")
        for (value in listOf(token, page.link, page, JoinCrewRequest(token))) {
            assertFalse("$value".contains(secret), "${value::class.simpleName}")
        }
        // It goes where it is meant to.
        assertEquals(json("""{"token":"$secret"}"""), sent(JoinCrewRequest.serializer(), JoinCrewRequest(token)))
    }

    /** An error is what gets logged, and a body may hold the link or what somebody typed. */
    @Test
    fun aBodyThatDoesNotRead_isNotQuoted_INVS11() {
        val page = fixture("crew-page").with("crew" to JsonPrimitive("AbCdEfGhIjKlMnOpQrSt_-"))
        val error = assertThrows<SerializationException> { read(CrewPage, page) }
        assertFalse("$error".contains("AbCdEf"), "$error")
    }
}
