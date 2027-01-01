package crossy.crews

import crossy.protocol.CrewBrief
import crossy.protocol.CrewName
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.protocol.Invitations
import crossy.protocol.PassedInvitation
import crossy.protocol.Role
import crossy.protocol.SlopLevel
import crossy.protocol.WaitingInvitation
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// Every case of vectors/crews that this app runs (its README, "Readers"), one dynamic test each. Strict:
// an object with a key the reader does not know, or without one it needs, fails by name, so a vector this
// reader half understands cannot pass. Each list's count is pinned, so none is skipped without a word.
// `whole` and `initial` of names.json are :protocol's (PersonNameVectorTests, PersonInitialVectorTests).
class CrewVectorTests {
    /** One JSON object and where it is, for the message. */
    private class Fields(val at: String, val json: JsonObject) {
        fun only(vararg needed: String, optional: Set<String> = emptySet()) {
            val wanted = needed.toSet()
            check(json.keys.containsAll(wanted) && (json.keys - wanted - optional).isEmpty()) { "$at: keys ${json.keys}" }
        }

        /** Null for null and for a key that is not there (README.md: absent is null, false for a flag). */
        private fun maybe(key: String): JsonElement? = json[key]?.takeUnless { it is JsonNull }
        fun text(key: String): String = textOrNull(key) ?: error("$at: $key is missing")
        fun textOrNull(key: String): String? =
            maybe(key)?.jsonPrimitive?.also { check(it.isString) { "$at: $key is not text" } }?.content
        fun flag(key: String): Boolean = maybe(key)?.jsonPrimitive?.boolean ?: false
        fun longOrNull(key: String): Long? = maybe(key)?.jsonPrimitive?.long
        fun number(key: String): Double = json.getValue(key).jsonPrimitive.double
        fun inside(key: String) = Fields("$at: $key", json.getValue(key).jsonObject)
        fun insideOrNull(key: String) = maybe(key)?.let { Fields("$at: $key", it.jsonObject) }
        fun each(key: String): List<Fields> =
            maybe(key)?.jsonArray?.map { Fields("$at: $key", it.jsonObject) }.orEmpty()
        fun texts(key: String): List<String> = maybe(key)?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
    }

    private val folder = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
        .map { File(it, "vectors/crews") }.first { it.isDirectory }

    private fun read(file: String): JsonElement = Json.parseToJsonElement(File(folder, file).readText())

    /** One list of cases in a file that holds several. */
    private fun cases(file: String, list: String, all: Set<String>): JsonArray {
        val lists = read(file).jsonObject
        check(lists.keys == all + "purpose") { "$file: ${lists.keys}" }
        return lists.getValue(list).jsonArray
    }

    private fun run(cases: JsonArray, count: Int, body: (Fields) -> Unit): List<DynamicTest> {
        assertEquals(count, cases.size, "case count")
        assertEquals(count, cases.map { it.jsonObject["name"] }.toSet().size, "names are unique")
        return cases.map { case ->
            val name = case.jsonObject.getValue("name").jsonPrimitive.content
            dynamicTest(name) { body(Fields(name, case.jsonObject).also { it.only("name", "given", "then") }) }
        }
    }

    @Test
    fun thisReaderKnowsEveryFileOfTheFamily() {
        assertEquals(
            setOf(
                "README.md", "names.json", "nearest.json", "offered.json", "inviting.json", "placement.json", "standing.json", "table.json",
                // The API's alone: what an invitation is, who is asked, and who may take a puzzle out.
                "quiet.json", "removing.json", "state.json",
                // The API's alone: a solved puzzle as colours, and where each one lies.
                "painting.json", "places.json", "stones.json",
                // The API's alone: the order a crew's solved puzzles are counted in.
                "numbers.json",
                // The session's, and :protocol's (CrewNotificationTests).
                "notification.json", "devices.json",
                // The API's alone: who may take a puzzle out of a crew.
                "removing.json",
                // Not run yet: this app does not offer to add a puzzle to a crew. It is a client's, so the offer
                // and a test of every case come together.
                "offered.json",
                // The API's alone: how full a board is, as an invitation says it.
                "filled.json",
            ),
            folder.list().orEmpty().toSet(),
        )
    }

    // MARK: - names.json

    @TestFactory
    fun whatACrewIsCalled_PROTOCOL12d() = run(cases("names.json", "crew", setOf("crew", "whole", "initial")), 15) { c ->
        val given = c.inside("given").also { it.only("name", "people", "you") }
        val people = given.each("people").map { it.only("userId", "name"); NamedPerson(it.text("userId"), it.textOrNull("name")) }
        val title = when (val title = crewTitle(given.textOrNull("name"), people, given.textOrNull("you"))) {
            is CrewTitle.Named -> JsonObject(mapOf("name" to JsonPrimitive(title.name)))
            is CrewTitle.People -> JsonObject(mapOf("names" to texts(title.names), "more" to JsonPrimitive(title.more)))
        }
        assertEquals(c.json["then"], title)
    }

    private fun texts(values: List<String?>) = JsonArray(values.map { if (it == null) JsonNull else JsonPrimitive(it) })

    // MARK: - nearest.json

    @TestFactory
    fun whichCrewAFinishIs_PROTOCOL12d() = run(cases("nearest.json", "nearest", setOf("nearest")), 34) { c ->
        val given = c.inside("given").also { it.only("you", "people", "crews", "roomCrewId") }
        val people = given.each("people").map {
            it.only("userId", "role")
            RoomPerson(it.text("userId"), Role.valueOf(it.text("role").uppercase(java.util.Locale.ROOT)))
        }
        val near = nearestCrew(given.text("you"), people, given.textOrNull("roomCrewId"), given.each("crews").map(::crew))
        val json = near?.let {
            JsonObject(
                mapOf(
                    "crewId" to JsonPrimitive(it.crewId), "missing" to texts(it.missing), "extra" to texts(it.extra),
                    "fits" to JsonPrimitive(it.fits),
                ),
            )
        }
        assertEquals(c.json["then"], json ?: JsonNull)
    }

    // MARK: - offered.json

    @TestFactory
    fun whichCrewsAPuzzleCanBeAddedTo_PROTOCOL12d() = run(cases("offered.json", "offered", setOf("offered")), 23) { c ->
        val given = c.inside("given").also { it.only("you", "people", "crews", "roomCrewId") }
        val people = given.each("people").map {
            it.only("userId", "role", optional = setOf("late"))
            RoomPerson(it.text("userId"), Role.valueOf(it.text("role").uppercase(java.util.Locale.ROOT)), isLate = it.flag("late"))
        }
        val offered = crewsToOffer(given.text("you"), people, given.textOrNull("roomCrewId"), given.each("crews").map(::crew))
        assertEquals(
            c.json["then"], JsonArray(offered.map { JsonObject(mapOf("crewId" to JsonPrimitive(it.crewId), "missing" to texts(it.missing))) }),
        )
    }

    // MARK: - inviting.json

    @TestFactory
    fun whichCrewsCanBeInvitedMidway_PROTOCOL12d() = run(cases("inviting.json", "inviting", setOf("inviting")), 19) { c ->
        val given = c.inside("given").also { it.only("you", "people", "crews", "roomCrewId") }
        val people = given.each("people").map {
            it.only("userId", "role")
            RoomPerson(it.text("userId"), Role.valueOf(it.text("role").uppercase(java.util.Locale.ROOT)))
        }
        val invited = crewsToInvite(given.text("you"), people, given.textOrNull("roomCrewId"), given.each("crews").map(::crew))
        assertEquals(c.json["then"], texts(invited))
    }

    private fun crew(crew: Fields): CrewBrief {
        crew.only("crewId", "people")
        val people = crew.each("people").map {
            it.only("userId", "asked")
            CrewPerson(it.text("userId"), null, null, 0, null, it.flag("asked"))
        }
        return CrewBrief(crew.text("crewId"), null, people)
    }

    // MARK: - table.json

    private val tableLists = setOf("order", "seats", "longestIn")

    /** `order` is the API's, which sends `people` in that order. */
    @TestFactory
    fun whereEachChairIsDrawn_PROTOCOL12d() = run(cases("table.json", "seats", tableLists), 16) { c ->
        val given = c.inside("given").also { it.only("people", "you") }
        val seats = tableSeats(given.texts("people"), given.textOrNull("you"))
        val then = c.inside("then").also { it.only("seats") }.each("seats").onEach { it.only("userId", "angle") }
        assertEquals(then.map { it.text("userId") }, seats.map { it.userId })
        for ((wanted, seat) in then zip seats) assertEquals(wanted.number("angle"), seat.angle, 0.001, seat.userId)
    }

    @TestFactory
    fun whoHasBeenInLongest_PROTOCOL12d() = run(cases("table.json", "longestIn", tableLists), 6) { c ->
        val people = c.inside("given").also { it.only("people") }.each("people").map {
            it.only("userId", optional = setOf("askedAt", "joinedAt"))
            ChairTimes(it.text("userId"), it.textOrNull("joinedAt"))
        }
        assertEquals(c.textOrNull("then"), longestIn(people))
        assertEquals(c.textOrNull("then"), longestIn(people.reversed()))
    }

    @Test
    fun anEmptyTableHasNoChairs() = assertEquals(emptyList<Seat>(), tableSeats(emptyList(), null))

    // MARK: - placement.json

    @TestFactory
    fun whereAnInvitationShows_PROTOCOL12d() = run(read("placement.json").jsonArray, 64) { c ->
        val given = c.inside("given").also { it.only("list", "place", optional = setOf("shown", "lessMotion")) }
        val got = placeInvitations(
            list(given.inside("list")), place(given.inside("place")), given.insideOrNull("shown")?.let(::home),
            given.flag("lessMotion"),
        )
        assertEquals(c.json["then"], json(got))
    }

    private fun list(list: Fields): InvitationsToPlace {
        list.only("waiting", "passed", "ended", "notices")
        fun others(key: String) =
            list.each(key).map { it.only("id", "crewId"); InvitationsToPlace.Row(it.text("id"), it.text("crewId")) }
        return InvitationsToPlace(
            waiting = list.each("waiting").map {
                it.only("id", "kind", "crewId", "askedAt", "toast", optional = setOf("fromGameId"))
                InvitationsToPlace.Waiting(
                    it.text("id"), kinds.getValue(it.text("kind")), it.text("crewId"), it.text("askedAt"),
                    it.flag("toast"), it.textOrNull("fromGameId"),
                )
            },
            passed = others("passed"),
            ended = others("ended"),
            notices = list.each("notices").map { it.only("id"); it.text("id") },
        )
    }

    private val kinds = mapOf(
        "puzzle" to InvitationsToPlace.Kind.PUZZLE, "wait" to InvitationsToPlace.Kind.WAIT,
        "crew" to InvitationsToPlace.Kind.CREW,
    )

    private fun place(place: Fields): InvitationPlace = when (val at = place.text("at")) {
        "home" -> {
            place.only("at", "top", "sincePress", optional = setOf("undo"))
            InvitationPlace.Home(place.flag("top"), place.longOrNull("sincePress"), place.textOrNull("undo"))
        }
        "elsewhere" -> {
            place.only("at", optional = setOf("covered"))
            InvitationPlace.Elsewhere(place.flag("covered"))
        }
        "board" -> InvitationPlace.Board.also { place.only("at") }
        "finish" -> {
            place.only("at", "gameId", "crewId", "completedAt", optional = setOf("playing"))
            InvitationPlace.Finish(
                place.text("gameId"), place.textOrNull("crewId"), place.text("completedAt"), place.flag("playing"),
            )
        }
        else -> error("${place.at}: at $at")
    }

    private fun home(shown: Fields): ShownAtHome {
        shown.only(optional = setOf("band", "notices"))
        return ShownAtHome(
            band = shown.each("band").map { group ->
                group.only("crewId", "cards")
                BandGroup(
                    group.text("crewId"),
                    group.each("cards").map { it.only("id", optional = setOf("ended")); BandCard(it.text("id"), it.flag("ended")) },
                )
            },
            notices = shown.texts("notices"),
        )
    }

    /** As the vectors write a placement: a key that is empty is left out. */
    private fun json(placement: Placement): JsonObject {
        val out = LinkedHashMap<String, JsonElement>()
        out["count"] = JsonPrimitive(placement.count)
        placement.band?.let { band ->
            out["band"] = JsonObject(
                mapOf(
                    "heading" to JsonPrimitive(if (band.heading == InvitationBand.Heading.WAITING) "waiting" else "away"),
                    "as" to JsonPrimitive(if (band.form == InvitationBand.Form.CARD) "card" else "lines"),
                    "groups" to JsonArray(band.groups.map(::json)),
                ),
            )
        }
        when (val toast = placement.toast) {
            is InvitationToast.One -> out["toast"] = JsonObject(mapOf("id" to JsonPrimitive(toast.id)))
            is InvitationToast.Several ->
                out["toast"] = JsonObject(mapOf("several" to JsonPrimitive(toast.count), "ids" to texts(toast.ids)))
            null -> Unit
        }
        placement.card?.let { out["card"] = JsonPrimitive(it) }
        placement.arrives?.let {
            out["arrives"] = JsonObject(mapOf("ids" to texts(it.ids), "slides" to JsonPrimitive(it.slides)))
        }
        for ((key, ids) in listOf(
            "passed" to placement.passed, "notices" to placement.notices, "aside" to placement.aside, "told" to placement.told,
        )) {
            if (ids.isNotEmpty()) out[key] = texts(ids)
        }
        return JsonObject(out)
    }

    private fun json(group: BandGroup) = JsonObject(
        mapOf(
            "crewId" to JsonPrimitive(group.crewId),
            "cards" to JsonArray(
                group.cards.map {
                    JsonObject(mapOf("id" to JsonPrimitive(it.id)) + if (it.ended) mapOf("ended" to JsonPrimitive(true)) else emptyMap())
                },
            ),
        ),
    )

    // MARK: - standing.json

    @TestFactory
    fun whichPuzzleEachAnimalStandsOn_PROTOCOL12d() = run(cases("standing.json", "standing", setOf("standing")), 5) { c ->
        val given = c.inside("given").also { it.only("leads", "shown") }
        val leads = given.json.getValue("leads").jsonArray.map { if (it is JsonNull) null else it.jsonPrimitive.content }
        val then = c.inside("then").json.mapValues { it.value.jsonPrimitive.long.toInt() }
        assertEquals(then, standingOn(leads, given.longOrNull("shown")!!.toInt()))
    }

    // MARK: - From the wire

    @Test
    fun theListIsPlacedByItsOwnIds() {
        val crew = CrewBrief("c-1", null, emptyList())
        val at = "2026-12-22T20:00:00.000Z"
        fun invitation(id: String, subject: Invitation.Subject) = Invitation(id, at, null, crew, "g-0", subject)
        val puzzle = Invitation.Puzzle(CrewPuzzleFace("g-1", null, 1, 1, listOf(".")), here = null)
        val wait = Invitation.Wait("w-1", 9, SlopLevel.EASY, words = null, here = emptyList())
        val list = Invitations(
            waiting = listOf(
                WaitingInvitation(invitation("i-1", puzzle), toast = true),
                WaitingInvitation(invitation("i-2", Invitation.ToCrew), toast = false),
                WaitingInvitation(invitation("i-5", wait), toast = true),
            ),
            passed = listOf(PassedInvitation(invitation("i-3", puzzle), keptUntil = null)),
            ended = listOf(EndedInvitation(invitation("i-4", Invitation.ToCrew), EndedInvitation.End.CrewGone)),
            notices = listOf(CrewNotice.Quiet(crew), CrewNotice.Removed(CrewName("c-2", null))),
        )
        assertEquals(
            InvitationsToPlace(
                waiting = listOf(
                    InvitationsToPlace.Waiting("i-1", InvitationsToPlace.Kind.PUZZLE, "c-1", at, true, "g-0"),
                    InvitationsToPlace.Waiting("i-2", InvitationsToPlace.Kind.CREW, "c-1", at, false, "g-0"),
                    InvitationsToPlace.Waiting("i-5", InvitationsToPlace.Kind.WAIT, "c-1", at, true, "g-0"),
                ),
                passed = listOf(InvitationsToPlace.Row("i-3", "c-1")),
                ended = listOf(InvitationsToPlace.Row("i-4", "c-1")),
                notices = listOf("quiet:c-1", "removed:c-2"),
            ),
            InvitationsToPlace.of(list),
        )
    }
}
