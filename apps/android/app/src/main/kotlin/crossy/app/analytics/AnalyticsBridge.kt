// When the app's two events are said (ANALYTICS.md): the website's identityBridge.ts and its boot, here.

package crossy.app.analytics

import crossy.app.IdentityChange

class AnalyticsBridge(private val analytics: Analytics) {
    private var isOpened = false

    /** Somebody is looking at the app. It was opened the first time in a process, as on an iPhone: coming back to
     *  it is not opening it, and a process that only brings a notification was never opened. */
    fun cameToFront() {
        if (isOpened) return
        isOpened = true
        analytics.capture(AnalyticsEvent.APP_OPENED)
    }

    fun identityChanged(change: IdentityChange) {
        when (change) {
            is IdentityChange.Restored -> identify(change.userId)
            is IdentityChange.SignedIn -> {
                identify(change.userId)
                analytics.capture(AnalyticsEvent.SIGNED_IN)
            }
            IdentityChange.SignedOut -> analytics.reset()
        }
    }

    /** There is no way to be a guest on Android. */
    private fun identify(userId: String) = analytics.identify(userId, isAnonymous = false)
}
