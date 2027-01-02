// PostHog behind the Analytics port, by its capture API (https://posthog.com/docs/api/capture-v1) and not its
// Android SDK. The SDK also asks for feature flags and project settings, hands PostHog this phone's Firebase ID,
// and reads links, taps and screens; some of that cannot be turned off. Here what is sent is what is written below.
//
// All of it runs on one background thread, the reading of its file included.

package crossy.app.analytics

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import crossy.app.BuildConfig
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.util.UUID
import java.util.concurrent.Executor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

class PostHogAnalytics(
    private val http: OkHttpClient,
    private val token: String,
    private val host: String,
    openPrefs: () -> SharedPreferences,
    /** Runs one thing at a time, in the order given. */
    private val background: Executor,
    private val now: () -> Instant = Instant::now,
) : Analytics {
    private val kept by lazy { PostHogKept(openPrefs()) }

    override fun capture(event: AnalyticsEvent) = inBackground { at ->
        keep(event.wire, at)
        send()
    }

    /** Goes with the next event, and only when it is news. */
    override fun identify(userId: String, isAnonymous: Boolean) = inBackground { at ->
        val before = kept.who
        if (before == Who(userId, isKnown = true)) return@inBackground
        kept.who = Who(userId, isKnown = true)
        keep(IDENTIFY, at) {
            // What was done here before anybody was known is this person's. What another person did is not.
            if (!before.isKnown) put("\$anon_distinct_id", before.id)
            putJsonObject("\$set") { put("isAnonymous", isAnonymous) }
        }
    }

    override fun reset() = inBackground { kept.who = Who.nobody() }

    /** The moment is the caller's, since an earlier event may still be on its way. */
    private fun inBackground(work: (at: Instant) -> Unit) {
        val at = now()
        background.execute { runCatching { work(at) } }
    }

    private fun keep(name: String, at: Instant, more: JsonObjectBuilder.() -> Unit = {}) {
        val who = kept.who
        kept.unsent += buildJsonObject {
            put("event", name)
            put("uuid", UUID.randomUUID().toString())
            put("distinct_id", who.id)
            put("timestamp", RFC_3339.format(at))
            putJsonObject("options") { put("process_person_profile", who.isKnown) }
            putJsonObject("properties") {
                put("\$os_name", "Android")
                put("\$os_version", Build.VERSION.RELEASE)
                put("\$app_version", BuildConfig.VERSION_NAME)
                more()
            }
        }
    }

    /** Everything unsent, in one request. With no network it stays, and goes with the next event. */
    private fun send() {
        val events = kept.unsent
        kept.unsent = http.newCall(request(events)).execute().use { stillUnsent(events, it) }
    }

    private fun request(events: List<JsonObject>): Request {
        val at = RFC_3339.format(now())
        val body = buildJsonObject {
            put("created_at", at)
            put("batch", JsonArray(events))
        }
        return Request.Builder().url("$host/i/v1/analytics/events")
            .header("Authorization", "Bearer $token")
            .header("PostHog-Sdk-Info", "crossy-android/${BuildConfig.VERSION_NAME}")
            .header("PostHog-Request-Id", UUID.randomUUID().toString())
            .header("PostHog-Attempt", "1")
            .header("PostHog-Request-Timestamp", at)
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()
    }

    companion object {
        fun of(context: Context, http: OkHttpClient, token: String, host: String) = PostHogAnalytics(
            http, token, host,
            openPrefs = { context.getSharedPreferences(ANALYTICS_PREFS, Context.MODE_PRIVATE) },
            background = Dispatchers.IO.limitedParallelism(1).asExecutor(),
        )

        private const val IDENTIFY = "\$identify"

        /** PostHog wants milliseconds even when there are none. */
        private val RFC_3339: DateTimeFormatter = DateTimeFormatterBuilder().appendInstant(3).toFormatter()
    }
}

/** What to send again of [events]: PostHog answers for each, or says that it could not take any just now. What it
 *  refuses, it would refuse again. */
private fun stillUnsent(events: List<JsonObject>, answer: Response): List<JsonObject> = when {
    answer.isSuccessful -> {
        val results = runCatching { Json.parseToJsonElement(answer.body!!.string()).jsonObject.getValue("results").jsonObject }.getOrNull()
        events.filter { results.resultOf(it) == "retry" }
    }
    answer.code >= 500 || answer.code in listOf(404, 408, 429) -> events
    else -> emptyList()
}

private fun JsonObject?.resultOf(event: JsonObject): String? =
    this?.get(event.getValue("uuid").jsonPrimitive.content)?.jsonObject?.get("result")?.jsonPrimitive?.content
