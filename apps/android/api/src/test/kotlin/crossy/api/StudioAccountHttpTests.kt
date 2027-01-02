// What each call of a maker's account sends and what each answer means, by PROTOCOL.md section 12c. The cases of
// apps/web/src/studio/account/httpAccount.test.ts and httpPublishing.test.ts that have a caller here.

package crossy.api

import crossy.studio.StudioDocument
import crossy.studio.account.AccountAnswer
import crossy.studio.account.Found
import crossy.studio.account.Held
import crossy.studio.account.ListedPuzzle
import crossy.studio.account.NoAnswer
import crossy.studio.account.PublishAnswer
import crossy.studio.account.PublishedEdition
import crossy.studio.account.PuzzleSummary
import crossy.studio.account.Refusal
import crossy.studio.account.Reply
import crossy.studio.account.Room
import crossy.studio.account.Shelf
import crossy.studio.draw
import crossy.studio.opened
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.util.UUID

private const val TIME = "2026-12-21T10:00:00.250Z"
private const val AT = 1_797_847_200_250
private const val SAVED = """{"revision":4,"updatedAt":"$TIME"}"""

class StudioAccountHttpTests : MockServerTest() {
    private var signedIn: String? = "me"
    private val document: StudioDocument = opened(draw("""{"grid":["CAT"],"meta":{"title":"SECRET"}}"""))
    private val offline = AccountAnswer.None(NoAnswer.Offline())
    private val key = UUID.randomUUID()

    private fun port(meanwhile: () -> Unit = {}, longestWait: Long = 30_000): StudioAccountHttp {
        val tokens = object : BearerTokenProvider {
            override suspend fun currentToken() = "t".also { meanwhile() }
            override suspend fun refreshedToken(): String = throw SignedOutError()
        }
        return StudioAccountHttp("me", baseUrl(), tokens, { signedIn }, OkHttpClient(), longestWait)
    }
    private val mine by lazy { port() }

    private fun answer(status: Int, body: String = "") = server.enqueue(jsonResponse(status, body))
    private fun refuse(status: Int, code: String) = answer(status, """{"error":"$code","message":""}""")
    private fun sent(): RecordedRequest = server.takeRequest()
    private fun RecordedRequest.call() = "$method $path"
    private suspend fun save() = mine.save("p", document, from = 3, keepPrevious = false)

    // MARK: a maker's account

    @Test
    fun createsAndSaves_byTheRevisionTheyStartedFrom_INVS6(): Unit = runBlocking {
        answer(201, """{"revision":1,"updatedAt":"$TIME"}""")
        assertEquals(AccountAnswer.Saved(1), mine.create("p", document))
        with(sent()) {
            assertEquals("PUT /studio/puzzles/p", call())
            assertEquals("*", getHeader("If-None-Match"))
            assertNull(getHeader("If-Match"))
            assertEquals("""{"document":${document.json}}""", body.readUtf8())
        }
        // The revision is the body's. A proxy may have changed the tag.
        server.enqueue(jsonResponse(200, SAVED).setHeader("ETag", "W/\"r99\""))
        assertEquals(AccountAnswer.Saved(4), save())
        with(sent()) {
            assertEquals("\"r3\"", getHeader("If-Match"))
            assertNull(getHeader("If-None-Match"))
        }
        answer(200, SAVED)
        mine.save("p", document, from = 3, keepPrevious = true)
        assertEquals("""{"document":${document.json},"keepPrevious":"clash"}""", sent().body.readUtf8())
    }

    @Test
    fun opensAPuzzle_orHearsThatItIsWhereItWas_INVS15(): Unit = runBlocking {
        fun puzzle(document: String) = """{"id":"p","revision":4,"createdAt":"$TIME","updatedAt":"$TIME","document":$document}"""
        val later = document.json.toString().dropLast(1) + ""","later":9007199254740993}"""
        answer(200, puzzle(later))
        val answer = mine.open("p", known = 3) as AccountAnswer.Opened
        assertEquals(later, answer.held.document.json.toString())
        assertEquals(AccountAnswer.Opened(Held(4, answer.held.document), savedAt = AT, createdAt = AT), answer)
        assertEquals("\"r3\"", sent().getHeader("If-None-Match"))
        server.enqueue(MockResponse().setResponseCode(304))
        assertEquals(AccountAnswer.Unchanged, mine.open("p", known = 4))
        // From a newer Crossy (INV-S9), and ones that do not read.
        answer(200, puzzle("""{"schemaVersion":99}"""))
        assertEquals(AccountAnswer.TooNew, mine.open("p", known = null))
        for (damaged in listOf("7", document.json.toString().replace("SECRET", "\\ud83d"))) {
            answer(200, puzzle(damaged))
            assertEquals(offline, mine.open("p", known = null))
        }
    }

    @Test
    fun readsEveryPageOfTheList_andThePictureWithoutItsLetters_INVS10(): Unit = runBlocking {
        fun row(id: String, more: String = "", picture: String = "o.#") =
            """{"id":"$id","title":" Pets ","rows":2,"cols":3,"preset":"custom",
            "progress":{"squares":4,"filled":1,"entries":1,"clued":0},"picture":["$picture","_.."],"revision":4,"editions":0,
            "published":true,"createdAt":"$TIME","updatedAt":"2026-12-21T10:00:00Z"$more}"""
        answer(200, """{"puzzles":[${row("p")},7,${row("leaky", picture = "AB#")}],"next":"a/b"}""")
        answer(200, """{"puzzles":[${row("q", ""","deletedAt":"$TIME"""")}],"next":null}""")
        val summary = PuzzleSummary("Pets", 2, 3, blocks = listOf(2, 3), filled = listOf(0), openSquares = 4)
        val first = ListedPuzzle("p", summary, 4, createdAt = AT, savedAt = AT - 250, isPublished = true)
        assertEquals(Reply.Said(listOf(first, first.copy(id = "q", deletedAt = AT))), mine.list(Shelf.DELETED))
        assertEquals("GET /studio/puzzles?limit=100&trash=1", sent().call())
        assertEquals("GET /studio/puzzles?limit=100&cursor=a%2Fb&trash=1", sent().call())
        answer(200, """{"puzzles":[],"next":"more"}""")
        answer(503)
        assertEquals(Reply.None(NoAnswer.Offline()), mine.list(Shelf.KEPT))
        assertEquals("GET /studio/puzzles?limit=100", sent().call())
    }

    @Test
    fun deletesAndRestores(): Unit = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        assertEquals(AccountAnswer.Removed, mine.remove("p"))
        assertEquals("DELETE /studio/puzzles/p", sent().call())
        answer(200, SAVED)
        assertEquals(AccountAnswer.Restored, mine.restore("p"))
        assertEquals("POST /studio/puzzles/p/undelete", sent().call())
        refuse(404, "STUDIO_PUZZLE_NOT_FOUND")
        assertEquals(AccountAnswer.Gone, mine.remove("p"))
        refuse(422, "LIMIT_REACHED")
        assertEquals(AccountAnswer.Refused(Refusal.TOO_MANY), mine.restore("p"))
        refuse(422, "SOMETHING_NEW")
        assertEquals(offline, mine.restore("p"))
    }

    @Test
    fun whatARefusedSaveMeans(): Unit = runBlocking {
        for ((status, code, meaning) in listOf(
            Triple(409, "PUZZLE_DELETED", AccountAnswer.Deleted),
            Triple(404, "STUDIO_PUZZLE_NOT_FOUND", AccountAnswer.Gone),
            Triple(412, "REVISION_MISMATCH", AccountAnswer.ChangedElsewhere),
            Triple(409, "SCHEMA_TOO_OLD", AccountAnswer.TooNew),
            Triple(422, "SCHEMA_UNKNOWN", AccountAnswer.TooNew),
            Triple(413, "DOCUMENT_TOO_LARGE", AccountAnswer.Refused(Refusal.TOO_LARGE)),
            Triple(422, "LIMIT_REACHED", AccountAnswer.Refused(Refusal.TOO_MANY)),
            Triple(422, "DOCUMENT_INVALID", AccountAnswer.Refused(Refusal.OTHER)),
            Triple(409, "PUZZLE_EXISTS", AccountAnswer.Refused(Refusal.OTHER)),
            Triple(422, "SOMETHING_NEW", AccountAnswer.Refused(Refusal.OTHER)),
            Triple(403, "FULL_ACCOUNT_REQUIRED", AccountAnswer.None(NoAnswer.NotSignedIn)),
        )) {
            refuse(status, code)
            assertEquals(meaning, save(), code)
        }
    }

    @Test
    fun aMakerWithoutTheFeatureIsRefused_andAMissingRouteIsNotAMissingPuzzle(): Unit = runBlocking {
        answer(404, """{"message":"Not Found"}""")
        assertEquals(AccountAnswer.Refused(Refusal.OTHER), mine.create("p", document))
        // An API that is older than this app. The puzzle must not be taken for gone.
        for (call in listOf<suspend () -> AccountAnswer>({ save() }, { mine.open("p", 3) }, { mine.remove("p") }, { mine.restore("p") })) {
            answer(404)
            assertEquals(offline, call())
        }
    }

    @Test
    fun waitsWhenTheServerIsDown_slow_orAsksForTime(): Unit = runBlocking {
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
        answer(502)
        answer(200, "<html>")
        repeat(3) { assertEquals(offline, save()) }
        server.enqueue(jsonResponse(429, """{"error":"RATE_LIMITED","message":""}""").setHeader("Retry-After", "12"))
        assertEquals(AccountAnswer.None(NoAnswer.Offline(retryAfter = 12_000)), save())
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
        assertEquals(offline, port(longestWait = 20).open("p", known = null))
    }

    @Test
    fun sendsNothingForAMakerWhoIsNotTheOneSignedIn_INVS10(): Unit = runBlocking {
        val none = AccountAnswer.None(NoAnswer.NotSignedIn)
        answer(401)
        assertEquals(none, save())
        for (someone in listOf("other", null)) {
            signedIn = someone
            assertEquals(listOf(none, none, none), listOf(save(), mine.create("p", document), mine.open("p", known = null)))
            val replies = listOf(mine.list(Shelf.KEPT), mine.publish("p", 1, key), mine.startRoom("z"))
            assertEquals(List(3) { Reply.None(NoAnswer.NotSignedIn) }, replies)
        }
        // Someone else signs in while the token is being fetched.
        signedIn = "me"
        assertEquals(none, port(meanwhile = { signedIn = "other" }).save("p", document, from = 3, keepPrevious = false))
        assertEquals(1, server.requestCount)
    }

    /** A transport error names the address it failed on, and a JSON error quotes the body. */
    @Test
    fun noFailureRepeatsAMakersWork_INVS11(): Unit = runBlocking {
        for (body in listOf("SECRET", """{"revision":"SECRET"}""")) {
            answer(200, body)
            val failure = runCatching { client().putStudioPuzzle("p", document.json, from = 3) }.exceptionOrNull()
            assertFalse("SECRET" in failure!!.stackTraceToString())
        }
    }

    // MARK: publishing

    private fun edition(withdrawn: String = "null") =
        """{"number":2,"puzzleId":"z","change":"clues","revision":7,"publishedAt":"$TIME","withdrawnAt":$withdrawn}"""
    private val published = PublishedEdition(2, "z", revision = 7, publishedAt = AT, withdrawnAt = null)
    private suspend fun publish() = mine.publish("p", revision = 7, key)

    @Test
    fun publishesARevisionUnderOneKey(): Unit = runBlocking {
        for (body in listOf("""{"edition":${edition()}}""", """{"edition":${edition()},"unchanged":true}""")) {
            answer(201, body)
            assertEquals(Reply.Said(PublishAnswer.Published(published)), publish())
            with(sent()) {
                assertEquals("POST /studio/puzzles/p/editions", call())
                assertEquals("$key", getHeader("Idempotency-Key"))
                assertEquals("""{"revision":7}""", this.body.readUtf8())
            }
        }
    }

    @Test
    fun whatARefusedPublishMeans(): Unit = runBlocking {
        for ((status, code, meaning) in listOf(
            Triple(412, "REVISION_MISMATCH", Reply.Said(PublishAnswer.MovedOn)),
            Triple(409, "PUZZLE_DELETED", Reply.Said(PublishAnswer.Deleted)),
            Triple(404, "STUDIO_PUZZLE_NOT_FOUND", Reply.Said(PublishAnswer.Gone)),
            Triple(422, "SCHEMA_UNKNOWN", Reply.Said(PublishAnswer.TooNew)),
            Triple(422, "NOT_PUBLISHABLE", Reply.Said(PublishAnswer.NotReady)),
            Triple(429, "RATE_LIMITED", Reply.Said(PublishAnswer.TooOften)),
            Triple(403, "FULL_ACCOUNT_REQUIRED", Reply.None(NoAnswer.NotSignedIn)),
            Triple(500, "INTERNAL", Reply.None(NoAnswer.Offline())),
        )) {
            refuse(status, code)
            assertEquals(meaning, publish(), code)
        }
        // What the feature's guard says.
        answer(404, """{"message":"Not Found"}""")
        assertEquals(Reply.Said(PublishAnswer.NotAllowed), publish())
    }

    @Test
    fun listsAndWithdrawsEditions(): Unit = runBlocking {
        val withdrawn = published.copy(withdrawnAt = AT)
        answer(200, """{"editions":[${edition()},${edition("\"$TIME\"")}]}""")
        assertEquals(Reply.Said(Found.There(listOf(published, withdrawn))), mine.editions("p"))
        answer(200, """{"edition":${edition("\"$TIME\"")}}""")
        assertEquals(Reply.Said(Found.There(withdrawn)), mine.withdraw("p", number = 2))
        assertEquals("GET /studio/puzzles/p/editions", sent().call())
        assertEquals("POST /studio/puzzles/p/editions/2/withdraw", sent().call())
        refuse(404, "EDITION_NOT_FOUND")
        assertEquals(Reply.Said(Found.Gone), mine.withdraw("p", number = 2))
        refuse(409, "PUZZLE_DELETED")
        assertEquals(Reply.Said(Found.Deleted), mine.editions("p"))
    }

    @Test
    fun findsTheVersionKeptAtPublishing(): Unit = runBlocking {
        fun version(id: String, kind: String, revision: Int, more: String = "") =
            """{"id":"$id","kind":"$kind","name":null,"revision":$revision,"createdAt":"$TIME"$more}"""
        answer(200, """{"versions":[${version("a", "clash", 7)},${version("b", "edition", 9)}],"next":"more"}""")
        // There is a page after it, and nobody asks for that.
        answer(200, """{"versions":[${version("c", "edition", 7)}],"next":"evenMore"}""")
        answer(200, version("c", "edition", 7, ""","document":${document.json}"""))
        assertEquals(Reply.Said(document), mine.published("p", revision = 7))
        assertEquals("GET /studio/puzzles/p/versions?limit=100", sent().call())
        assertEquals("GET /studio/puzzles/p/versions?limit=100&cursor=more", sent().call())
        assertEquals("GET /studio/puzzles/p/versions/c", sent().call())
        answer(200, """{"versions":[],"next":null}""")
        assertEquals(Reply.Said(null), mine.published("p", revision = 7))
    }

    @Test
    fun startsARoom_andFindsTheMakersNewestOneStillGoing(): Unit = runBlocking {
        answer(201, """{"gameId":"g","inviteCode":"ABC","puzzleId":"z","name":null,"createdBy":"me","role":"host"}""")
        assertEquals(Reply.Said(Room("g", "ABC")), mine.startRoom("z"))
        assertEquals("""{"puzzleId":"z"}""", sent().body.readUtf8())
        refuse(404, "PUZZLE_NOT_FOUND")
        assertEquals(Reply.Said(null), mine.startRoom("z"))

        fun game(id: String, by: String = "me", at: String = TIME, of: String = "z", more: String = "") =
            """{"gameId":"$id","name":null,"role":"host","memberCount":1,"createdBy":"$by","createdAt":"$at",
            "inviteCode":"code-$id","puzzle":{"puzzleId":"$of","rows":3,"cols":3,"title":null}$more}"""
        val games = listOf(
            game("theirs", by = "other"), game("done", more = ""","completedAt":"$TIME""""),
            game("ended", more = ""","abandonedAt":"$TIME""""), game("another", of = "y"),
            game("old", at = "2026-12-01T00:00:00Z"), game("new"),
        )
        answer(200, """{"games":[${games.joinToString(",")}]}""")
        assertEquals(Reply.Said(Room("new", "code-new")), mine.room("z"))
        answer(200, """{"games":[]}""")
        assertEquals(Reply.Said(null), mine.room("z"))
    }
}
