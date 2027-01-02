// What leaves the phone, read off the wire by a server on this machine: whose each event is, every field it
// carries, and what becomes of it when it could not go.

package crossy.app.analytics

import android.content.Context
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

private const val MAYA = "5b0c9d8e-0000-4000-8000-000000000001"
private const val PRIYA = "5b0c9d8e-0000-4000-8000-000000000002"

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class PostHogAnalyticsTests {
    private val server = MockWebServer()

    /** What PostHog says of each event, or the status of its refusal. */
    private var result = "ok"
    private var status = 200
    private var now = Instant.parse("2027-01-01T20:00:00Z")
    private lateinit var analytics: PostHogAnalytics

    @Before
    fun setUp() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val events = eventsOf(request.body.clone().readUtf8())
                val results = events.joinToString { """"${it.text("uuid")}":{"result":"$result"}""" }
                return MockResponse().setResponseCode(status).setBody("""{"results":{$results}}""")
            }
        }
        server.start()
        analytics = anotherRun()
    }

    @After
    fun tearDown() = server.shutdown()

    /** The app started again on the same phone. Everything runs where it is called, so a request is over by then. */
    private fun anotherRun() = PostHogAnalytics(
        OkHttpClient(), "phc_test", server.url("/").toString().trimEnd('/'),
        openPrefs = { RuntimeEnvironment.getApplication().getSharedPreferences(ANALYTICS_PREFS, Context.MODE_PRIVATE) },
        background = { it.run() },
        now = { now },
    )

    private fun eventsOf(body: String): List<JsonObject> =
        Json.parseToJsonElement(body).jsonObject.getValue("batch").jsonArray.map { it.jsonObject }

    private fun JsonObject.text(name: String) = getValue(name).jsonPrimitive.content
    private fun JsonObject.under(name: String) = getValue(name).jsonObject

    /** A request that is already here, or null: nothing is waited for. */
    private fun asked(): RecordedRequest? = server.takeRequest(0, TimeUnit.SECONDS)
    private fun sent(): List<JsonObject> = eventsOf(asked()!!.body.readUtf8())
    private fun names(events: List<JsonObject>) = events.map { it.text("event") }

    @Test
    fun anEventIsItsNameItsMomentAndTheSystem_andNothingElse_INV6() {
        analytics.capture(AnalyticsEvent.APP_OPENED)
        val event = sent().single()
        assertEquals(setOf("event", "uuid", "distinct_id", "timestamp", "options", "properties"), event.keys)
        assertEquals("app_opened", event.text("event"))
        assertEquals("2027-01-01T20:00:00.000Z", event.text("timestamp"))
        assertEquals(setOf("\$os_name", "\$os_version", "\$app_version"), event.under("properties").keys)
        assertEquals(setOf("process_person_profile"), event.under("options").keys)
    }

    @Test
    fun aRequestCarriesWhatPostHogRequires() {
        analytics.capture(AnalyticsEvent.APP_OPENED)
        val request = asked()!!
        assertEquals("POST /i/v1/analytics/events HTTP/1.1", request.requestLine)
        assertEquals("Bearer phc_test", request.getHeader("Authorization"))
        assertTrue(request.getHeader("PostHog-Sdk-Info")!!.startsWith("crossy-android/"))
        assertEquals("1", request.getHeader("PostHog-Attempt"))
        assertEquals("2027-01-01T20:00:00.000Z", request.getHeader("PostHog-Request-Timestamp"))
        UUID.fromString(request.getHeader("PostHog-Request-Id"))
        val body = Json.parseToJsonElement(request.body.readUtf8()).jsonObject
        assertEquals(setOf("created_at", "batch"), body.keys)
    }

    @Test
    fun whatWasDoneBeforeSigningInIsJoinedToWhoeverSignsIn() {
        analytics.capture(AnalyticsEvent.APP_OPENED)
        val before = sent().single()
        assertEquals(false, before.under("options").getValue("process_person_profile").jsonPrimitive.boolean)

        analytics.identify(MAYA, isAnonymous = false)
        assertNull("it goes with the event after it", asked())
        analytics.capture(AnalyticsEvent.SIGNED_IN)
        val (identify, signedIn) = sent()
        assertEquals("\$identify", identify.text("event"))
        assertEquals(MAYA, identify.text("distinct_id"))
        assertEquals(before.text("distinct_id"), identify.under("properties").text("\$anon_distinct_id"))
        assertEquals("""{"isAnonymous":false}""", identify.under("properties").under("\$set").toString())
        assertEquals("signed_in", signedIn.text("event"))
        assertEquals(MAYA, signedIn.text("distinct_id"))
        assertEquals(true, signedIn.under("options").getValue("process_person_profile").jsonPrimitive.boolean)
    }

    @Test
    fun somebodyAlreadyKnownIsNotSaidAgainOnTheNextLaunch() {
        analytics.identify(MAYA, isAnonymous = false)
        analytics.capture(AnalyticsEvent.APP_OPENED)
        sent()
        val later = anotherRun()
        later.identify(MAYA, isAnonymous = false)
        later.capture(AnalyticsEvent.APP_OPENED)
        val event = sent().single()
        assertEquals("app_opened", event.text("event"))
        assertEquals(MAYA, event.text("distinct_id"))
    }

    @Test
    fun afterSigningOutNothingLeadsBackToWhoItWas() {
        analytics.identify(MAYA, isAnonymous = false)
        analytics.reset()
        analytics.identify(PRIYA, isAnonymous = false)
        analytics.capture(AnalyticsEvent.SIGNED_IN)
        val (_, priya) = sent()
        assertEquals(PRIYA, priya.text("distinct_id"))
        assertNotEquals(MAYA, priya.under("properties").text("\$anon_distinct_id"))
    }

    @Test
    fun onePersonAfterAnotherIsNeverJoinedToThem() {
        analytics.identify(MAYA, isAnonymous = false)
        analytics.identify(PRIYA, isAnonymous = false)
        analytics.capture(AnalyticsEvent.SIGNED_IN)
        assertTrue("\$anon_distinct_id" !in sent()[1].under("properties"))
    }

    @Test
    fun whatCouldNotGoGoesWithTheNextEvent_asItWas() {
        status = 503
        analytics.capture(AnalyticsEvent.APP_OPENED)
        val first = sent().single()
        status = 200
        now = now.plusSeconds(86_400)
        anotherRun().capture(AnalyticsEvent.APP_OPENED)
        val (again, next) = sent()
        assertEquals(first, again)
        assertEquals("2027-01-02T20:00:00.000Z", next.text("timestamp"))
        anotherRun().capture(AnalyticsEvent.APP_OPENED)
        assertEquals(1, sent().size)
    }

    @Test
    fun withNoNetworkNothingFails_andTheNewestAreKept() {
        server.shutdown()
        repeat(PostHogKept.MOST_UNSENT + 1) {
            now = now.plusSeconds(1)
            analytics.capture(AnalyticsEvent.APP_OPENED)
        }
        val prefs = RuntimeEnvironment.getApplication().getSharedPreferences(ANALYTICS_PREFS, Context.MODE_PRIVATE)
        val unsent = PostHogKept(prefs).unsent
        assertEquals(PostHogKept.MOST_UNSENT, unsent.size)
        assertEquals("2027-01-01T20:00:02.000Z", unsent.first().text("timestamp"))
    }

    @Test
    fun anEventPostHogAsksForAgainIsSentAgain() {
        result = "retry"
        analytics.capture(AnalyticsEvent.APP_OPENED)
        sent()
        result = "ok"
        analytics.capture(AnalyticsEvent.SIGNED_IN)
        assertEquals(listOf("app_opened", "signed_in"), names(sent()))
    }

    @Test
    fun whatPostHogRefusesIsNotSentAgain() {
        result = "drop"
        analytics.capture(AnalyticsEvent.APP_OPENED)
        sent()
        status = 401
        analytics.capture(AnalyticsEvent.APP_OPENED)
        assertEquals(1, sent().size)
        analytics.capture(AnalyticsEvent.APP_OPENED)
        assertEquals(1, sent().size)
    }

    @Test
    fun nothingIsReadOrSentWhereItIsCalled() {
        val waiting = mutableListOf<Runnable>()
        var isOpen = false
        val quiet = PostHogAnalytics(
            OkHttpClient(), "phc_test", server.url("/").toString().trimEnd('/'),
            openPrefs = {
                isOpen = true
                RuntimeEnvironment.getApplication().getSharedPreferences(ANALYTICS_PREFS, Context.MODE_PRIVATE)
            },
            background = waiting::add,
            now = { now },
        )
        quiet.identify(MAYA, isAnonymous = false)
        quiet.capture(AnalyticsEvent.APP_OPENED)
        assertEquals(false, isOpen)
        assertNull(asked())
        now = now.plusSeconds(60)
        waiting.forEach(Runnable::run)
        assertEquals("the moment is the event's, not its sending's", listOf("2027-01-01T20:00:00.000Z"), sent().map { it.text("timestamp") }.distinct())
    }
}
