// What PostHogAnalytics keeps between one run of the app and the next: whose the events are, and the ones that
// have yet to go. A file of its own, in no backup (res/xml/data_extraction_rules.xml): on another phone it would
// send the same events again, as somebody who has not signed in there.

package crossy.app.analytics

import android.content.SharedPreferences
import java.util.UUID
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

internal const val ANALYTICS_PREFS = "crossy.analytics"

/** Whose an event is: an account's ID, or a random one until somebody signs in. */
data class Who(val id: String, val isKnown: Boolean) {
    companion object {
        fun nobody() = Who(UUID.randomUUID().toString(), isKnown = false)
    }
}

/** Written at once and not with `apply`, whose writing the main thread waits for when a screen stops. */
class PostHogKept(private val prefs: SharedPreferences) {
    var who: Who
        get() = prefs.getString(ID, null)?.let { Who(it, prefs.getBoolean(IS_KNOWN, false)) } ?: Who.nobody().also { who = it }
        set(who) {
            prefs.edit().putString(ID, who.id).putBoolean(IS_KNOWN, who.isKnown).commit()
        }

    /** Oldest first, and the oldest go when a phone has been without a network for very long. */
    var unsent: List<JsonObject>
        get() = prefs.getString(UNSENT, null)?.let { Json.parseToJsonElement(it).jsonArray.map { event -> event.jsonObject } }.orEmpty()
        set(events) {
            prefs.edit().putString(UNSENT, JsonArray(events.takeLast(MOST_UNSENT)).toString()).commit()
        }

    companion object {
        const val MOST_UNSENT = 100
        private const val ID = "id"
        private const val IS_KNOWN = "isKnown"
        private const val UNSENT = "unsent"
    }
}
