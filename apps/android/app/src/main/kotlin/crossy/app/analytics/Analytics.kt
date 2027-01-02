// What the app says of how it is used (ANALYTICS.md), behind a port: PostHog is known to PostHogAnalytics alone.
//
// An event here is a name and nothing else. There is no place to put a letter, a clue, a title, a name or an
// address, so none can be sent (INV-6, INV-S11).

package crossy.app.analytics

import android.content.Context
import crossy.app.BuildConfig
import okhttp3.OkHttpClient

/** The events that ANALYTICS.md has clients send. The rest of its table is the servers'. */
enum class AnalyticsEvent(val wire: String) {
    APP_OPENED("app_opened"),
    SIGNED_IN("signed_in"),
}

/** Every call returns at once and none fails: losing an event is allowed, and holding up the app is not. */
interface Analytics {
    fun capture(event: AnalyticsEvent)

    /** What follows is this person's. [userId] is the account's ID, as everywhere else (DESIGN.md section 8). */
    fun identify(userId: String, isAnonymous: Boolean)

    /** What follows is nobody's. */
    fun reset()
}

object NoAnalytics : Analytics {
    override fun capture(event: AnalyticsEvent) = Unit
    override fun identify(userId: String, isAnonymous: Boolean) = Unit
    override fun reset() = Unit
}

/** PostHog in a release that has a token. Nothing is sent from a debug build, which the tests and the labs are
 *  too, nor from the dev flavor, which has no token. */
fun analyticsOfThisBuild(context: Context, http: OkHttpClient): Analytics =
    if (BuildConfig.DEBUG || BuildConfig.POSTHOG_TOKEN.isEmpty()) {
        NoAnalytics
    } else {
        PostHogAnalytics.of(context, http, token = BuildConfig.POSTHOG_TOKEN, host = BuildConfig.POSTHOG_HOST)
    }
